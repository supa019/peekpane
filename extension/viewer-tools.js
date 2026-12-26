// Advanced toolbar for the viewer. Loaded by viewer.js, whose variables it shares.
(() => {
  const IMAGE = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;
  const frameTool = (tool, arg) => (frameId === undefined ? undefined : send({ type: 'tool', frameId, tool, arg }));
  const button = (name) => document.querySelector(`[data-tool="${name}"]`);
  const pressed = (el, on) => el.setAttribute('aria-pressed', String(Boolean(on)));

  for (const id of ['nav', 'star', 'pin', 'more']) $(id).hidden = false;

  let toastTimer;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2500);
  }

  // ---------- back / forward ----------
  // Addresses seen in this preview. The site's own history is used first, but
  // it can't cross from one site to another, and must never move the user's tab.
  let trail = [], at = -1;
  function visited(address) {
    if (address === trail[at]) return;
    if (address === trail[at - 1]) at--;
    else if (address === trail[at + 1]) at++;
    else {
      trail = [...trail.slice(0, at + 1), address];
      at = trail.length - 1;
    }
  }
  async function travel(delta) {
    if (await frameTool('travel', delta)) return;
    if (trail[at + delta]) {
      at += delta;
      load(trail[at]);
    } else toast(delta < 0 ? 'Nothing to go back to' : 'Nothing to go forward to');
  }
  $('back').addEventListener('click', () => travel(-1));
  $('forward').addEventListener('click', () => travel(1));

  $('pin').addEventListener('click', async () => {
    const result = await send({ type: 'command', command: 'pin', pane });
    if (!result) return;
    pressed($('pin'), result.pinned);
    $('pin').textContent = result.pinned ? 'Pinned' : 'Pin';
    toast(result.message);
  });

  // ---------- star and note ----------
  // They belong to the link that was opened, even after moving around its site.
  let saved = {};
  async function showSaved() {
    const id = peekLinkKey(state.url);
    saved = (await chrome.storage.local.get(id))[id] ?? {};
    pressed($('star'), saved.star);
    $('star').textContent = saved.star ? '\u2605' : '\u2606';
    $('star').title = saved.star ? 'Remove the star' : 'Star this link';
    pressed(button('note'), saved.note);
  }
  const change = (what) => send({ type: 'link', url: state.url, title: state.title, change: what });
  $('star').addEventListener('click', async () => {
    const star = !saved.star;
    await change({ star });
    toast(star ? 'Starred. Find it in Saved links.' : 'Star removed');
  });
  $('noteBox').addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = $('noteText').value.trim();
    await change({ note });
    $('noteBox').hidePopover();
    toast(note ? 'Note saved' : 'Note removed');
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && state && peekLinkKey(state.url) in changes) showSaved();
  });

  // ---------- auto-advance ----------
  let auto = 0, left = 0, over = false; // auto: interval id while running
  $('stage').addEventListener('mouseenter', () => { over = true; });
  $('stage').addEventListener('mouseleave', () => { over = false; });
  function setAuto(on, message) {
    clearInterval(auto);
    auto = on ? setInterval(tick, 1000) : 0;
    left = settings.autoSeconds;
    $('auto').hidden = !on;
    $('auto').textContent = `Auto ${left}s`;
    pressed(button('auto'), on);
    if (message) toast(message);
  }
  function tick() {
    // Wait for the site, and for anyone who is using it.
    if (document.body.classList.contains('loading')) return;
    if (over || document.hidden || document.querySelector(':popover-open')) {
      $('auto').textContent = 'Auto paused';
      return;
    }
    left--;
    $('auto').textContent = `Auto ${Math.max(left, 0)}s`;
    if (left > 0) return;
    if ($('next').disabled) return setAuto(false, 'End of the list');
    left = settings.autoSeconds;
    send({ type: 'command', command: 'next', pane });
  }
  $('auto').addEventListener('click', () => setAuto(false));

  // ---------- load the next link early ----------
  let ahead = null, aheadTimer = 0; // { url, frame }
  function dropAhead() {
    clearTimeout(aheadTimer);
    ahead?.frame.remove();
    ahead = null;
  }
  function loadAhead() {
    clearTimeout(aheadTimer);
    aheadTimer = setTimeout(() => {
      const next = state.next;
      if (!settings.preload || !next || ahead?.url === next || IMAGE.test(new URL(next).pathname)) return;
      dropAhead();
      ahead = { url: next, frame: makeFrame(next) };
      // A site nobody is looking at yet must not start playing.
      ahead.frame.allow = ahead.frame.allow.replace('autoplay; ', '');
      ahead.frame.style.cssText = `visibility:hidden;width:${frame.style.width};height:${frame.style.height}`;
      $('holder').append(ahead.frame);
    }, 1000);
  }

  // ---------- sync scrolling ----------
  // Previews in one tab share this channel; positions are 0 to 1.
  const channel = new BroadcastChannel('peekpane-sync');
  let syncing = false;
  async function setSync(on) {
    syncing = on;
    pressed(button('sync'), on);
    await frameTool('sync', on);
  }
  channel.onmessage = ({ data }) => {
    if (data.tabId !== tabId) return;
    if ('on' in data) setSync(data.on);
    else if (syncing) frame?.contentWindow.postMessage({ peekScroll: data.position }, '*');
  };
  addEventListener('message', (e) => {
    if (!syncing || e.source !== frame?.contentWindow || typeof e.data?.peekScroll !== 'number') return;
    channel.postMessage({ tabId, position: e.data.peekScroll });
  });

  // ---------- image viewer ----------
  function imageView(target) {
    const img = new Image();
    let scale = 1, x = 0, y = 0;
    const draw = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; };
    img.draggable = false;
    img.alt = '';
    img.title = 'Scroll to zoom, drag to move, double-click to reset';
    img.addEventListener('wheel', (e) => {
      const next = Math.min(20, Math.max(1, scale * Math.exp(-e.deltaY / 400)));
      const box = $('holder').getBoundingClientRect();
      // Keep the point under the cursor still.
      const cx = e.clientX - box.x - box.width / 2, cy = e.clientY - box.y - box.height / 2;
      x = next === 1 ? 0 : cx - (cx - x) * next / scale;
      y = next === 1 ? 0 : cy - (cy - y) * next / scale;
      scale = next;
      draw();
    });
    img.addEventListener('pointerdown', (e) => img.setPointerCapture(e.pointerId));
    img.addEventListener('pointermove', (e) => { if (e.buttons & 1) { x += e.movementX; y += e.movementY; draw(); } });
    img.addEventListener('dblclick', () => { scale = 1; x = y = 0; draw(); });
    img.addEventListener('load', () => {
      loaded = true;
      clearTimeout(slowTimer);
      document.body.classList.remove('loading');
    });
    // Not an image after all, such as a page whose address ends in .png.
    img.addEventListener('error', () => {
      if (!img.isConnected) return;
      notImage = target;
      load(target);
    });
    img.src = frameUrl(target);
    $('holder').append(img);
  }
  let notImage = null;

  // ---------- tools menu ----------
  async function screenshot() {
    $('toast').hidden = true;
    // Let the menu disappear before the picture is taken.
    await new Promise((r) => setTimeout(r, 150));
    const shot = await send({ type: 'screenshot', pane });
    if (!shot?.where) return toast('Could not take a screenshot');
    const picture = new Image();
    picture.src = shot.image;
    await picture.decode();
    const ratio = picture.naturalWidth / shot.where.pageWidth;
    const box = $('stage').getBoundingClientRect();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    canvas.getContext('2d').drawImage(picture,
      -(shot.where.left + box.x) * ratio, -(shot.where.top + box.y) * ratio);
    const link = document.createElement('a');
    link.download = `${new URL(url).hostname}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast('Screenshot saved to your downloads');
  }

  let original = null; // the address before translating
  const actions = {
    list: () => send({ type: 'command', command: 'list', pane }),
    note() {
      $('noteText').value = saved.note ?? '';
      $('noteBox').showPopover();
      $('noteText').focus();
    },
    auto() {
      if (auto) return setAuto(false);
      setAuto(true, 'Moving on by itself. It waits while your mouse is over the site.');
    },
    async copy() {
      try {
        await navigator.clipboard.writeText(original ?? url);
        toast('Link copied');
      } catch { toast('The browser blocked copying'); }
    },
    async reader() {
      const result = await frameTool('reader');
      pressed(button('reader'), result?.on);
      if (!result?.on && !result?.closed) toast('No article found on this page');
    },
    async video() {
      const result = await frameTool('video');
      pressed(button('video'), result?.on);
      if (!result?.on && !result?.closed) toast('No video found on this page');
    },
    screenshot,
    sync() {
      const on = !syncing;
      setSync(on);
      channel.postMessage({ tabId, on });
      toast(on ? 'Pinned previews now scroll together' : 'Scrolling separately');
    },
    translate() {
      if (original) {
        const back = original;
        original = null;
        load(back);
      } else {
        original = url;
        const to = navigator.language.startsWith('zh') ? navigator.language : navigator.language.split('-')[0];
        load(`https://translate.google.com/translate?sl=auto&tl=${to}&u=${encodeURIComponent(url)}`);
      }
      pressed(button('translate'), original);
    }
  };
  $('menu').addEventListener('click', (e) => {
    const name = e.target.closest('[data-tool]')?.dataset.tool;
    if (!name) return;
    $('menu').hidePopover();
    actions[name]();
  });

  // ---------- called by viewer.js ----------
  tools = {
    reset() { // a new link is about to be shown
      trail = [];
      at = -1;
      original = notImage = null;
      pressed(button('translate'), false);
      left = settings.autoSeconds;
      if ($('noteBox').matches(':popover-open')) $('noteBox').hidePopover();
      showSaved();
    },
    takeAhead(target) {
      const ready = ahead?.url === target ? ahead.frame : undefined;
      if (ready) ahead = null;
      dropAhead();
      return ready;
    },
    showImage(target) {
      for (const img of $('holder').querySelectorAll('img')) img.remove();
      pressed(button('reader'), false);
      pressed(button('video'), false);
      const isImage = target !== notImage && (state.kind === 'image' || IMAGE.test(new URL(target).pathname));
      if (isImage) {
        dropAhead();
        imageView(target);
      }
      return isImage;
    },
    onLoaded(address) {
      visited(address);
      pressed(button('reader'), false);
      pressed(button('video'), false);
      if (syncing) frameTool('sync', true);
      loadAhead();
    }
  };
})();
