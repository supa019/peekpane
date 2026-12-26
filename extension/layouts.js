// Advanced window layouts: left or floating, pinned previews, remembered
// sizes and backdrops. Injected only while Advanced mode is on.
(() => {
  if (globalThis.peekLayoutsLoaded) return;
  globalThis.peekLayoutsLoaded = true;

  const MAX_PANES = 3;
  const DEFAULT_BOX = { x: 0.42, y: 0.07, w: 0.55, h: 0.86 };

  const css = new CSSStyleSheet();
  css.replaceSync(`
    .backdrop { position: fixed; inset: 0; pointer-events: none; background: #0006; }
    .backdrop.blur { background: #0003; backdrop-filter: blur(5px); }
    .panel.float { border-radius: 12px; overflow: hidden; border: 1px solid #0004; min-width: 0; }
    .bar { display: none; height: 18px; background: #27303f; cursor: move; touch-action: none; }
    .bar::after { content: ''; display: block; width: 44px; height: 4px; border-radius: 2px;
      background: #fff8; position: relative; top: 7px; margin: auto; }
    .float .bar { display: block; }
    .panel.float iframe { height: calc(100% - 18px); }
    .handle { display: none; position: absolute; touch-action: none; }
    .float .handle { display: block; }
    .handle.r { right: 0; top: 18px; bottom: 16px; width: 5px; cursor: ew-resize; }
    .handle.b { bottom: 0; left: 5px; right: 16px; height: 5px; cursor: ns-resize; }
    .handle.br { right: 0; bottom: 0; width: 16px; height: 16px; cursor: nwse-resize; }
    .handle:hover { background: #0273b666; }
  `);

  function start(peek) {
    let s = { layout: 'right', backdrop: 'none' };
    let list = [], backdrop = null, top = 1;
    const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

    // ---------- remembered sizes ----------
    const saved = (key) => (s.perSite && s.sizes[location.hostname]?.[key]) || s[key];
    const remember = (key, value) => chrome.storage.local.set(s.perSite
      ? { sizes: { ...s.sizes, [location.hostname]: { ...s.sizes[location.hostname], [key]: value } } }
      : { [key]: value });

    // ---------- placing ----------
    function place(panes) {
      list = panes;
      showBackdrop();
      panes.forEach((pane, i) => {
        prepare(pane);
        const float = s.layout === 'float';
        pane.el.classList.toggle('float', float);
        pane.el.removeAttribute('style');
        pane.grip.removeAttribute('style');
        if (float) placeFloat(pane, i);
        else placeDocked(pane, i, panes.length);
      });
    }

    // Several docked previews share a wider area, side by side.
    function placeDocked(pane, i, count, width = saved('width')) {
      const side = s.layout === 'left' ? 'left' : 'right';
      const total = Math.min(96, width + 20 * (count - 1));
      const each = total / count;
      const style = pane.el.style;
      style.right = style.left = 'auto';
      style[side] = `${each * i}vw`;
      style.width = `${each}vw`;
      if (count > 1) style.minWidth = '0';
      const outer = i === count - 1;
      pane.grip.style.display = outer ? '' : 'none';
      if (side === 'left') Object.assign(pane.grip.style, { left: 'auto', right: '-5px' });
    }

    function placeFloat(pane, i) {
      pane.box ??= { ...DEFAULT_BOX, ...saved('floatBox') };
      const w = clamp(pane.box.w * innerWidth, Math.min(340, innerWidth), innerWidth);
      const h = clamp(pane.box.h * innerHeight, Math.min(240, innerHeight), innerHeight);
      const shift = pane.moved ? 0 : 36 * i; // cascade until it is moved
      Object.assign(pane.el.style, {
        width: `${w}px`, height: `${h}px`, right: 'auto', zIndex: pane.z ??= top++,
        left: `${clamp(pane.box.x * innerWidth - shift, 0, innerWidth - w)}px`,
        top: `${clamp(pane.box.y * innerHeight + shift, 0, innerHeight - h)}px`
      });
      pane.grip.style.display = 'none';
    }

    function prepare(pane) {
      if (pane.bar) return;
      const root = peek.root();
      if (!root.adoptedStyleSheets.includes(css)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, css];
      const add = (name, edit) => {
        const el = document.createElement('div');
        el.className = name;
        el.addEventListener('pointerdown', (e) => {
          pane.el.style.zIndex = pane.z = top++;
          const from = pane.el.getBoundingClientRect();
          pane.box = { x: from.x / innerWidth, y: from.y / innerHeight, w: from.width / innerWidth, h: from.height / innerHeight };
          pane.moved = true;
          const start = { ...pane.box };
          peek.track(el, e, (m) => {
            edit(pane.box, start, (m.clientX - e.clientX) / innerWidth, (m.clientY - e.clientY) / innerHeight);
            placeFloat(pane, 0);
          }, () => remember('floatBox', pane.box));
        });
        return el;
      };
      pane.bar = add('bar', (box, was, dx, dy) => {
        box.x = clamp(was.x + dx, 0, 1 - was.w);
        box.y = clamp(was.y + dy, 0, 1 - was.h);
      });
      pane.bar.title = 'Drag to move';
      const wider = (box, was, dx) => { box.w = clamp(was.w + dx, 0.1, 1 - was.x); };
      const taller = (box, was, dy) => { box.h = clamp(was.h + dy, 0.1, 1 - was.y); };
      pane.el.prepend(pane.bar);
      pane.el.append(
        add('handle r', (box, was, dx) => wider(box, was, dx)),
        add('handle b', (box, was, dx, dy) => taller(box, was, dy)),
        add('handle br', (box, was, dx, dy) => { wider(box, was, dx); taller(box, was, dy); }));
    }

    function showBackdrop() {
      if (!list.length || s.backdrop === 'none') {
        backdrop?.remove();
        backdrop = null;
        return;
      }
      if (!backdrop) {
        backdrop = document.createElement('div');
        peek.root().prepend(backdrop);
      }
      backdrop.className = `backdrop ${s.backdrop}`;
    }

    // ---------- hooks used by content.js ----------
    peek.hooks.place = place;
    peek.hooks.grab = (pane, e) => {
      let width = saved('width');
      peek.track(pane.grip, e, (m) => {
        const reach = (s.layout === 'left' ? m.clientX : innerWidth - m.clientX) / innerWidth * 100;
        width = clamp(reach - 20 * (list.length - 1), 20, 96);
        list.forEach((p, i) => placeDocked(p, i, list.length, width));
      }, () => remember('width', Math.round(width)));
    };
    peek.hooks.pin = (pane, panes) => {
      if (!pane.pinned && panes.filter((p) => p.pinned).length >= MAX_PANES - 1) {
        return { pinned: false, message: `Up to ${MAX_PANES} previews can be open. Unpin one first.` };
      }
      // Only one unpinned preview at a time: it is the one new links replace.
      if (pane.pinned && panes.some((p) => !p.pinned)) {
        return { pinned: true, message: 'Close the other unpinned preview first.' };
      }
      pane.pinned = !pane.pinned;
      return { pinned: pane.pinned, message: pane.pinned ? 'Pinned. The next link opens beside it.' : 'Unpinned' };
    };
    peek.hooks.clean = (raw) => (s.stripTracking ? peekClean(raw) : raw);
    peek.onSettings((next) => { s = next; if (list.length) place(list); });
    addEventListener('resize', () => { if (list.length && s.layout === 'float') place(list); });
  }

  if (globalThis.peekPane) start(globalThis.peekPane);
  else (globalThis.peekWaiting ??= []).push(start);
})();
