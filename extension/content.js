(() => {
  if (window !== top || globalThis.peekPane) return;
  // Clear what an older version left on this page (see onInstalled in background.js).
  for (const old of document.querySelectorAll('peek-pane')) old.remove();

  let settings = { ...PEEK_DEFAULTS, ...PEEK_BASIC };
  const settingsListeners = [];
  let host, shadow, chip;            // UI, created on first use
  // Open previews: { id, el, link, pinned }. Basic mode only ever has one.
  let panes = [];
  let nextId = 1;
  const outlines = new WeakMap();    // link -> its own outline style
  const hooks = {};                  // filled in by layouts.js in Advanced mode
  let hovered = null, timer = 0;

  const send = (msg) => {
    // Throws if the extension was reloaded while this page stayed open.
    try { return chrome.runtime.sendMessage(msg).catch(() => {}); } catch { }
  };
  // The id disappears once this copy has been replaced by a reload or update;
  // from then on it must do nothing.
  const enabled = () => Boolean(chrome.runtime?.id) && peekEnabled(settings, location);

  const ready = loadSettings();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && peekIsSetting(changes)) loadSettings();
  });
  async function loadSettings() {
    settings = await peekSettings();
    if (!enabled()) { hideChip(); closeAll(); }
    for (const fn of settingsListeners) fn(settings);
  }
  send({ type: 'end' }); // clear anything left over from the previous page

  // ---------- links ----------
  const isExternal = (a) => a.hostname !== location.hostname;

  function isPreviewable(a) {
    if (!/^https?:$/.test(a.protocol)) return false;
    return a.href.split('#')[0] !== location.href.split('#')[0];
  }

  const inScope = (a) => settings.scope === 'all' || isExternal(a);

  function linkFrom(e) {
    const a = e.composedPath().find((n) => n instanceof HTMLAnchorElement && n.href);
    return a && isPreviewable(a) ? a : null;
  }

  function titleOf(a) {
    const text = a.innerText || a.getAttribute('aria-label') || a.title || a.querySelector('img')?.alt || '';
    return text.trim().replace(/\s+/g, ' ').slice(0, 150) || a.hostname;
  }

  // The links Next/Previous step through: same content area, same kind.
  function siblings(link) {
    const root = link.closest('article, main, [role="main"]') || document.body;
    const external = isExternal(link);
    let last = '';
    return [...root.querySelectorAll('a[href]')].filter((a) => {
      if (a !== link) {
        if (!isPreviewable(a) || isExternal(a) !== external) return false;
        if (a.href === last || !a.getClientRects().length) return false;
      }
      last = a.href;
      return true;
    });
  }

  // ---------- UI ----------
  function ensureUI() {
    if (host?.isConnected) return;
    host = document.createElement('peek-pane');
    host.style.cssText = 'all:initial;position:fixed;inset:0 0 auto auto;z-index:2147483647';
    shadow = host.attachShadow({ mode: 'closed' });
    // A constructed stylesheet is not blocked by the page's CSP.
    const css = new CSSStyleSheet();
    css.replaceSync(`
      .chip { position: fixed; display: none; width: 26px; height: 26px; padding: 0;
        border: 0; border-radius: 7px; background: #0273b6; color: #fff; cursor: pointer;
        box-shadow: 0 2px 8px #0005; place-items: center; }
      .chip.on { display: grid; }
      .chip:hover { background: #015a8f; }
      .panel { position: fixed; top: 0; right: 0; height: 100vh; min-width: 340px;
        max-width: 96vw; box-shadow: 0 0 28px #0006; background: #fff; }
      .panel iframe { width: 100%; height: 100%; border: 0; display: block; }
      .grip { position: absolute; left: -5px; top: 0; width: 10px; height: 100%;
        cursor: ew-resize; touch-action: none; }
      .grip:hover, .dragging .grip { background: #0273b666; }
      .dragging iframe { pointer-events: none; }
    `);
    shadow.adoptedStyleSheets = [css];

    chip = document.createElement('button');
    chip.className = 'chip';
    chip.setAttribute('aria-label', 'Preview this link');
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '17');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0');
    svg.append(path);
    chip.append(svg);
    chip.addEventListener('click', (e) => {
      if (!e.isTrusted || !hovered) return;
      const link = hovered;
      hideChip();
      open(link);
    });
    chip.addEventListener('mouseenter', () => clearTimeout(timer));
    chip.addEventListener('mouseleave', hideSoon);
    shadow.append(chip);
    document.documentElement.append(host);
  }

  const KEY_NAMES = { alt: 'Alt', ctrl: 'Ctrl', shift: 'Shift', meta: 'Cmd/Win' };

  function showChip(link, x) {
    ensureUI();
    // Use the line of the link under the cursor (links can wrap).
    const rects = [...link.getClientRects()];
    const r = rects.find((q) => x >= q.left && x <= q.right) || rects[0];
    if (!r) return;
    chip.style.left = `${Math.min(r.right + 3, innerWidth - 30)}px`;
    chip.style.top = `${Math.max(2, r.top + r.height / 2 - 13)}px`;
    chip.title = `Preview (or ${KEY_NAMES[settings.clickKey]}+click the link)`;
    chip.classList.add('on');
  }
  function hideChip() {
    clearTimeout(timer);
    chip?.classList.remove('on');
    hovered = null;
  }
  function hideSoon() {
    clearTimeout(timer);
    timer = setTimeout(hideChip, 350);
  }

  // Follows a drag that began on `handle`. `move` gets each pointer event.
  function track(handle, e, move, done) {
    handle.setPointerCapture(e.pointerId);
    for (const p of panes) p.el.classList.add('dragging');
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => {
      handle.removeEventListener('pointermove', move);
      for (const p of panes) p.el.classList.remove('dragging');
      done();
    }, { once: true });
  }

  function buildPane(id) {
    ensureUI();
    const el = document.createElement('div');
    el.className = 'panel';
    el.style.width = `${settings.width}vw`;
    const frame = document.createElement('iframe');
    frame.allow = 'fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; accelerometer; gyroscope';
    frame.src = `${chrome.runtime.getURL('viewer.html')}#${id}`;
    const grip = document.createElement('div');
    grip.className = 'grip';
    const pane = { id, el, frame, grip, link: null, pinned: false };
    grip.addEventListener('pointerdown', (e) => {
      if (hooks.grab) return hooks.grab(pane, e);
      let width = settings.width;
      track(grip, e, (m) => {
        width = Math.min(96, Math.max(20, (1 - m.clientX / innerWidth) * 100));
        el.style.width = `${width}vw`;
      }, () => chrome.storage.local.set({ width: Math.round(width) }));
    });
    el.append(frame, grip);
    return pane;
  }

  // ---------- actions ----------
  const activePane = () => panes.find((p) => !p.pinned);

  function mark(pane, link) {
    const old = pane.link;
    pane.link = link;
    if (old && !panes.some((p) => p.link === old)) old.style.outline = outlines.get(old);
    if (link) {
      if (!outlines.has(link)) outlines.set(link, link.style.outline);
      link.style.outline = '2px solid #0273b6';
    }
  }

  // link is null when only the address is known (a link inside a frame).
  // queue and at are set when Next/Previous follow the link list instead of the page.
  async function open(link, { url = link.href, kind, title = link ? titleOf(link) : '', pane = activePane(), queue, at } = {}) {
    hideChip();
    url = hooks.clean?.(url) ?? url;
    if (settings.mode !== 'panel') return send({ type: settings.mode, url, kind, title });
    if (!pane) {
      pane = buildPane(`p${nextId++}`);
      panes.push(pane);
    }
    mark(pane, link);
    Object.assign(pane, { queue, at });
    const list = queue ?? (link ? siblings(link) : [null]);
    const index = queue ? at : list.indexOf(link);
    const after = settings.preload && list[index + 1];
    const next = after ? hooks.clean?.(after.url ?? after.href) : undefined;
    await send({ type: 'open', pane: pane.id, url, kind, title, index, total: list.length, next });
    if (panes.includes(pane) && !pane.el.isConnected) {
      shadow.append(pane.el);
      hooks.place?.(panes);
    }
  }

  function close(pane = activePane()) {
    if (!pane) return;
    panes = panes.filter((p) => p !== pane);
    pane.el.remove(); // destroys the frame, so the site's memory is released
    mark(pane, null);
    send({ type: 'end', pane: pane.id });
    hooks.place?.(panes);
  }
  function closeAll() {
    for (const pane of panes) close(pane);
  }

  function openAt(queue, at, pane = activePane()) {
    const item = queue[at];
    if (!item) return;
    const link = item.link?.isConnected ? item.link : null;
    link?.scrollIntoView({ block: 'center' });
    open(link, { url: item.url, title: item.title, kind: item.kind, pane, queue, at });
  }

  function step(pane, delta) {
    if (pane.queue) return openAt(pane.queue, pane.at + delta, pane);
    if (!pane.link?.isConnected) return;
    const list = siblings(pane.link);
    const next = list[list.indexOf(pane.link) + delta];
    if (!next) return;
    next.scrollIntoView({ block: 'center' });
    open(next, { pane });
  }

  function run(command, pane = activePane() ?? panes.at(-1)) {
    if (command === 'list') return hooks.list?.();
    if (!pane) return;
    if (command === 'close') close(pane);
    if (command === 'next') step(pane, 1);
    if (command === 'prev') step(pane, -1);
    if (command === 'pin') return hooks.pin?.(pane, panes);
    if (command === 'where') { // for screenshots
      const { left, top } = pane.frame.getBoundingClientRect();
      return { left, top, pageWidth: innerWidth };
    }
  }

  // ---------- events ----------
  // isTrusted checks stop pages from opening previews with fake events.
  document.addEventListener('mouseover', (e) => {
    if (!e.isTrusted || !enabled() || settings.trigger === 'alt') return;
    if (e.target === host) return;
    const link = linkFrom(e);
    if (!link || (!inScope(link))) {
      if (hovered) hideSoon();
      return;
    }
    if (link === hovered && chip?.classList.contains('on')) return clearTimeout(timer);
    hideChip();
    if (panes.some((p) => p.link === link)) return;
    hovered = link;
    timer = setTimeout(() => {
      if (settings.trigger === 'hover') { hideChip(); open(link); }
      else showChip(link, e.clientX);
    }, settings.trigger === 'hover' ? settings.hoverDelay : 120);
  }, true);

  document.addEventListener('click', (e) => {
    if (!e.isTrusted || e.button !== 0 || !enabled()) return;
    // Exactly the chosen key, so Ctrl+Shift+click and so on keep working.
    if (['alt', 'ctrl', 'shift', 'meta'].some((k) => e[`${k}Key`] !== (k === settings.clickKey))) return;
    const link = linkFrom(e);
    if (!link) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    hideChip();
    open(link);
  }, true);

  addEventListener('scroll', () => { if (hovered) hideChip(); }, { passive: true, capture: true });
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    const command = peekCommand(e, settings);
    if (!command || !(command === 'list' ? hooks.list && enabled() : panes.length || command === 'close')) return;
    const listClosed = command === 'close' && hooks.closeList?.();
    if (command === 'close' && !listClosed && !panes.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (!listClosed) run(command);
  }, true);
  addEventListener('pagehide', closeAll);

  let rightClicked = null;
  document.addEventListener('contextmenu', (e) => { rightClicked = linkFrom(e); }, true);

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.type === 'command') reply(run(msg.command, panes.find((p) => p.id === msg.pane)));
    if (msg.type === 'list') reply(hooks.fromList?.(msg));
    if (msg.type === 'menu') {
      const link = !msg.kind && rightClicked?.href === msg.url ? rightClicked : null;
      open(link, { url: msg.url, kind: msg.kind });
      reply(true);
    }
  });

  // Used by advanced.js and layouts.js, which share this isolated world. Pages can't see it.
  globalThis.peekPane = {
    open, openAt, linkFrom, inScope, isPreviewable, titleOf, enabled, hooks, track,
    close: () => close(),
    isOpen: () => Boolean(activePane()),
    root: () => { ensureUI(); return shadow; },
    isOwn: (node) => node === host,
    onSettings(fn) { settingsListeners.push(fn); ready.then(() => fn(settings)); }
  };
  for (const start of globalThis.peekWaiting ?? []) start(globalThis.peekPane);
})();
