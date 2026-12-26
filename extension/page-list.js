// List tools on the page: the link list / quick launcher, and the small marks
// on viewed and starred links. Injected only while Advanced mode is on.
(() => {
  if (globalThis.peekListLoaded) return;
  globalThis.peekListLoaded = true;

  const css = new CSSStyleSheet();
  css.replaceSync(`
    .scrim { position: fixed; inset: 0; background: #0006; z-index: 2147483647; }
    .scrim iframe { position: absolute; top: 8vh; left: 50%; transform: translateX(-50%); border: 0;
      width: min(680px, 94vw); height: min(640px, 84vh); border-radius: 14px; box-shadow: 0 16px 60px #0008; color-scheme: normal; }
  `);
  const markCss = new CSSStyleSheet();
  markCss.replaceSync(`
    i { position: absolute; width: 12px; height: 12px; margin: -5px 0 0 -4px; border-radius: 50%; pointer-events: none;
      font: bold 9px/12px system-ui, sans-serif; text-align: center; color: #fff; background: #0273b6; box-shadow: 0 0 0 1px #fff; }
    i.star { background: #b45309; }
  `);

  function start(peek) {
    let s = null;
    const active = () => s?.ui === 'advanced' && peek.enabled();

    // ---------- link list ----------
    let scrim = null, links = [], query = '', filter = 'all';

    function pageLinks() {
      const all = [...document.querySelectorAll('a[href]')]
        .filter((a) => peek.isPreviewable(a) && peek.inScope(a) && a.getClientRects().length);
      // Skip menus and footers when one content area holds most of the links.
      const areas = [...document.querySelectorAll('article, main, [role="main"]')];
      const area = areas.findLast((el) => all.filter((a) => el.contains(a)).length >= all.length * 0.7);
      const seen = new Set();
      return all.filter((a) => {
        const key = peekLinkKey(a.href);
        if ((area && !area.contains(a)) || seen.has(key)) return false;
        return seen.add(key);
      });
    }

    function closeList() {
      if (!scrim) return false;
      scrim.remove();
      scrim = null;
      links = [];
      window.focus();
      return true;
    }

    function openList() {
      const root = peek.root();
      if (!root.adoptedStyleSheets.includes(css)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, css];
      query = getSelection().toString().trim().replace(/\s+/g, ' ').slice(0, 200);
      links = pageLinks();
      scrim = document.createElement('div');
      scrim.className = 'scrim';
      scrim.addEventListener('click', closeList);
      const frame = document.createElement('iframe');
      frame.title = 'PeekPane link list';
      frame.src = chrome.runtime.getURL('list.html');
      frame.addEventListener('load', () => frame.focus());
      scrim.append(frame);
      root.append(scrim);
    }

    peek.hooks.closeList = closeList;
    peek.hooks.list = () => { if (!closeList() && active()) openList(); };
    // Answers only while the list is really open, so a page that embeds
    // list.html by itself gets nothing.
    peek.hooks.fromList = (msg) => {
      if (!scrim) return;
      if (msg.action === 'close') closeList();
      if (msg.action === 'data') {
        return { query, filter, host: location.hostname, links: links.map((a) => ({ url: a.href, title: peek.titleOf(a) })) };
      }
      if (msg.action === 'open') {
        filter = msg.filter;
        const queue = msg.items.map(({ url, title, kind, i }) => ({ url, title, kind, link: links[i] ?? null }));
        closeList();
        peek.openAt(queue, msg.at);
      }
    };

    // ---------- marks ----------
    // Drawn in a closed shadow root instead of on the links themselves, so a
    // page can't find out which links you have viewed or starred.
    let host = null, layer = null, drawing = 0, timer = 0;

    function clearMarks() {
      host?.remove();
      host = layer = null;
    }

    const moves = (a) => {
      for (let el = a; el; el = el.parentElement) if (/fixed|sticky/.test(getComputedStyle(el).position)) return true;
      return false;
    };

    async function draw() {
      const turn = ++drawing;
      if (!active()) return clearMarks();
      const keys = new Map();
      for (const a of document.querySelectorAll('a[href]')) if (peek.isPreviewable(a)) keys.set(a, peekLinkKey(a.href));
      const records = await chrome.storage.local.get([...new Set(keys.values())]);
      if (turn !== drawing || !active()) return;
      const wanted = [...keys].filter(([a, key]) => records[key] && (records[key].star || (s.markViewed && records[key].seen))
        && a.getClientRects().length && !moves(a));
      if (!wanted.length) return clearMarks();
      if (!host?.isConnected) {
        host = document.createElement('peek-pane');
        host.style.cssText = 'all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:2147483646;pointer-events:none';
        layer = host.attachShadow({ mode: 'closed' });
        layer.adoptedStyleSheets = [markCss];
        document.documentElement.append(host);
      }
      const origin = host.getBoundingClientRect();
      layer.replaceChildren(...wanted.map(([a, key]) => {
        const box = [...a.getClientRects()].at(-1);
        const mark = document.createElement('i');
        mark.textContent = records[key].star ? '★' : '✓';
        if (records[key].star) mark.className = 'star';
        mark.style.left = `${box.right - origin.x}px`;
        mark.style.top = `${box.top - origin.y}px`;
        return mark;
      }));
    }
    const drawSoon = (ms = 300) => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (chrome.runtime?.id) draw().catch(() => {}); else clearMarks(); }, ms);
    };

    peek.onSettings((next) => {
      s = next;
      if (!active()) closeList();
      drawSoon(0);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && Object.keys(changes).some((key) => key.startsWith('link:'))) drawSoon(50);
    });
    new MutationObserver(() => { if (active()) drawSoon(); }).observe(document.body, { childList: true, subtree: true });
    new ResizeObserver(() => { if (host) drawSoon(100); }).observe(document.body);
    // The page itself carries the marks along; inner scrolling areas don't.
    addEventListener('scroll', (e) => { if (host && e.target !== document) drawSoon(60); }, { capture: true, passive: true });
  }

  if (globalThis.peekPane) start(globalThis.peekPane);
  else (globalThis.peekWaiting ??= []).push(start);
})();
