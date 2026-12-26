// Runs inside a previewed site, only after one of the viewer's tools is used.
(() => {
  if (globalThis.peekTools) return;
  const own = chrome.runtime.getURL('').replace(/\/$/, '');

  // ---------- reader ----------
  const KEEP = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'EM',
    'STRONG', 'B', 'I', 'A', 'IMG', 'FIGURE', 'FIGCAPTION', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'BR', 'HR',
    'SUP', 'SUB', 'DL', 'DT', 'DD']);
  const DROP = 'script, style, noscript, template, nav, aside, footer, form, button, input, select, textarea, iframe, '
    + 'dialog, svg, canvas, video, audio, [hidden], [aria-hidden="true"], [role="navigation"], [role="complementary"]';
  const textIn = (el) => [...el.querySelectorAll('p, li, pre')].reduce((n, p) => n + p.textContent.trim().length, 0);

  function findArticle() {
    const marked = [...document.querySelectorAll('article, main, [role="main"], [itemprop="articleBody"]')];
    let best = marked.sort((a, b) => textIn(b) - textIn(a))[0];
    if (!best || textIn(best) < 250) best = document.body;
    // Go down while one child still holds nearly all the text.
    for (let child; (child = [...best.children].find((c) => textIn(c) > textIn(best) * 0.85));) best = child;
    return textIn(best) >= 250 ? best : null;
  }

  // Rebuilds the content from a short list of safe tags and attributes.
  function copy(from, to) {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) to.append(node.data);
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(DROP)) continue;
      if (!KEEP.has(node.tagName)) {
        copy(node, to);
        if (node.tagName === 'DIV' || node.tagName === 'SECTION') to.append(document.createElement('br'));
        continue;
      }
      const el = document.createElement(node.tagName);
      if (node.tagName === 'A' && /^https?:/.test(node.href)) el.href = node.href;
      if (node.tagName === 'IMG') {
        const src = node.currentSrc || node.src || node.dataset.src;
        if (!src || (node.naturalWidth && node.naturalWidth < 80)) continue;
        el.src = src;
        el.alt = node.alt;
      }
      copy(node, el);
      to.append(el);
    }
  }

  let page = null;
  function reader() {
    if (page) {
      page.remove();
      page = null;
      return { closed: true };
    }
    const source = findArticle();
    if (!source) return { on: false };
    page = document.createElement('peek-reader');
    page.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647';
    const root = page.attachShadow({ mode: 'closed' });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      main { position: absolute; inset: 0; overflow: auto; overscroll-behavior: contain; color-scheme: light dark;
        background: light-dark(#fdfcf9, #16191f); color: light-dark(#22262e, #dfe3ea);
        font: 19px/1.65 Georgia, serif; outline: 0; }
      div { max-width: 680px; margin: 0 auto; padding: 40px 24px 80px; overflow-wrap: anywhere; }
      header { font: 14px system-ui, sans-serif; opacity: .7; }
      h1, h2, h3, h4 { line-height: 1.25; } img { max-width: 100%; height: auto; }
      a { color: light-dark(#0273b6, #45bfe6); } pre { overflow: auto; font-size: 15px; padding: 12px; background: #8882; }
      table { display: block; overflow: auto; } blockquote { margin-left: 0; padding-left: 18px; border-left: 3px solid #8886; }
      br + br + br { display: none; }`);
    root.adoptedStyleSheets = [css];
    const scroller = document.createElement('main');
    const body = document.createElement('div');
    const info = document.createElement('header');
    const words = source.textContent.trim().split(/\s+/).length;
    info.textContent = `${location.hostname} · about ${Math.max(1, Math.round(words / 230))} min`;
    body.append(info);
    if (!source.querySelector('h1')) {
      const title = document.createElement('h1');
      title.textContent = document.title;
      body.append(title);
    }
    copy(source, body);
    scroller.tabIndex = 0;
    scroller.append(body);
    root.append(scroller);
    document.documentElement.append(page);
    scroller.focus();
    return { on: true };
  }

  // ---------- video focus ----------
  const VIDEO_STYLE = { position: 'fixed', inset: '0', width: '100%', height: '100%', 'max-width': 'none',
    'max-height': 'none', margin: '0', padding: '0', border: '0', background: '#000', 'object-fit': 'contain',
    transform: 'none', opacity: '1' };
  let focused = null;
  function video() {
    if (focused) {
      const { el, style, controls } = focused;
      focused = null;
      if (el.isConnected) el.hidePopover();
      el.removeAttribute('popover');
      el.setAttribute('style', style);
      if ('controls' in el) el.controls = controls;
      return { closed: true };
    }
    const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    const el = [...document.querySelectorAll('video, iframe[src*="youtube"], iframe[src*="vimeo"]')]
      .filter((v) => area(v) > 10000).sort((a, b) => area(b) - area(a))[0];
    if (!el) return { on: false };
    focused = { el, style: el.getAttribute('style') ?? '', controls: el.controls };
    // The top layer sits above everything, whatever the site's own styles do.
    el.popover = 'manual';
    for (const [name, value] of Object.entries(VIDEO_STYLE)) el.style.setProperty(name, value, 'important');
    if (el.tagName === 'VIDEO') el.controls = true;
    el.showPopover();
    return { on: true };
  }

  // ---------- back / forward ----------
  // navigation covers this frame only, so it can't move the user's tab.
  function travel(delta) {
    const nav = globalThis.navigation;
    if (delta < 0 ? !nav?.canGoBack : !nav?.canGoForward) return false;
    const step = delta < 0 ? nav.back() : nav.forward();
    step.committed.catch(() => {});
    step.finished.catch(() => {});
    return true;
  }

  // ---------- sync scrolling ----------
  let syncing = false, expected = -1;
  const range = () => document.scrollingElement.scrollHeight - innerHeight;
  addEventListener('scroll', () => {
    if (!syncing || range() <= 0) return;
    if (Math.abs(scrollY - expected) < 2) return; // caused by the other preview
    expected = -1;
    parent.postMessage({ peekScroll: scrollY / range() }, own);
  }, { passive: true });
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== own || typeof e.data?.peekScroll !== 'number' || !syncing) return;
    expected = Math.round(e.data.peekScroll * range());
    scrollTo({ top: expected, behavior: 'instant' });
  });

  globalThis.peekTools = { reader, video, travel, sync: (on) => { syncing = on; } };
})();
