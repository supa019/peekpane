// Advanced ways to open a preview. The service worker injects this file only
// while Advanced mode is on, and only the enabled features add listeners.
(() => {
  if (globalThis.peekAdvancedLoaded) return;
  globalThis.peekAdvancedLoaded = true;

  const HOLD_KEY_MS = 150, LONG_PRESS_MS = 500, DOUBLE_CLICK_MS = 250;
  const MIN_DRAG_PX = 40, MOVE_TOLERANCE_PX = 6;

  function start(peek) {
    let active = new AbortController();
    peek.onSettings((s) => {
      active.abort(); // removes every listener from the previous settings
      active = new AbortController();
      // Checked per event: some sites change page without reloading.
      const on = (type, fn) => addEventListener(type, (e) => { if (e.isTrusted && peek.enabled()) fn(e); },
        { capture: true, signal: active.signal });

      if (s.hoverKey !== 'off') hoverWithKey(on, s, active.signal);
      if (s.longPress) longPress(on, active.signal);
      if (s.doubleClick) doubleClick(on, active.signal);
      if (s.dragLink) dragLink(on, active.signal);
      if (s.clickOutside) clickOutside(active.signal);
    });

    const plain = (e) => e.button === 0 && !e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey;
    const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };

    function hoverWithKey(on, s, signal) {
      const isSpace = s.hoverKey === 'Space';
      let link = null, timer = 0;
      const cancel = () => clearTimeout(timer);
      // A short hold, so Ctrl+C or Alt+Tab over a link doesn't open it.
      const arm = () => {
        cancel();
        const target = link;
        timer = setTimeout(() => peek.open(target), HOLD_KEY_MS);
      };
      on('mouseover', (e) => {
        cancel();
        const found = peek.linkFrom(e);
        link = found && peek.inScope(found) ? found : null;
        if (link && !isSpace && e.getModifierState(s.hoverKey)) arm();
      });
      on('keydown', (e) => {
        cancel();
        if (!link || e.repeat) return;
        if (isSpace) {
          if (e.code !== 'Space' || e.target.closest?.('input, textarea, select, button, [contenteditable]')) return;
          stop(e);
          peek.open(link);
        } else if (e.key === s.hoverKey) arm();
      });
      on('keyup', cancel);
      on('mousedown', cancel);
      on('blur', cancel);
      signal.addEventListener('abort', cancel);
    }

    function longPress(on, signal) {
      let timer = 0, from = null, opened = false;
      const cancel = () => clearTimeout(timer);
      on('mousedown', (e) => {
        cancel();
        opened = false;
        const link = plain(e) && peek.linkFrom(e);
        if (!link || !peek.inScope(link)) return;
        from = e;
        timer = setTimeout(() => { opened = true; peek.open(link); }, LONG_PRESS_MS);
      });
      on('mousemove', (e) => {
        if (from && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > MOVE_TOLERANCE_PX) cancel();
      });
      on('mouseup', cancel);
      on('dragstart', cancel);
      on('click', (e) => { if (opened) { opened = false; stop(e); } });
      signal.addEventListener('abort', cancel);
    }

    // The first click has to wait to see whether a second one follows.
    function doubleClick(on, signal) {
      let timer = 0, waiting = null;
      on('click', (e) => {
        const link = plain(e) && e.detail > 0 && peek.linkFrom(e);
        if (!link || !peek.inScope(link)) return;
        stop(e);
        clearTimeout(timer);
        if (waiting === link) {
          waiting = null;
          peek.open(link);
          return;
        }
        const target = e.target;
        waiting = link;
        timer = setTimeout(() => {
          waiting = null;
          target.click(); // a normal click after all; not trusted, so ignored here
        }, DOUBLE_CLICK_MS);
      });
      signal.addEventListener('abort', () => clearTimeout(timer));
    }

    function dragLink(on, signal) {
      let link = null, from = null;
      on('dragstart', (e) => { link = peek.linkFrom(e); from = e; });
      on('dragend', () => { link = null; });
      // Bubble phase: the page's own drop targets and text fields come first.
      const usable = (e) => link && peek.enabled() && e.isTrusted && !e.defaultPrevented
        && !e.target.closest?.('input, textarea, [contenteditable]')
        && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) >= MIN_DRAG_PX;
      addEventListener('dragover', (e) => { if (usable(e)) e.preventDefault(); }, { signal });
      addEventListener('drop', (e) => {
        if (!usable(e)) return;
        e.preventDefault();
        peek.open(link);
        link = null;
      }, { signal });
    }

    function clickOutside(signal) {
      // Bubble phase, so clicks that open another preview are handled first.
      addEventListener('click', (e) => {
        if (e.isTrusted && peek.isOpen() && !peek.isOwn(e.target) && !peek.linkFrom(e)) peek.close();
      }, { signal });
    }
  }

  // Either script may run first.
  if (globalThis.peekPane) start(globalThis.peekPane);
  else (globalThis.peekWaiting ??= []).push(start);
})();
