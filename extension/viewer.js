const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => {});

// Which preview this is, when several are open: viewer.html#p1
const pane = location.hash.slice(1);
let tabId, state, url, view = PEEK_DEFAULTS.view;
let frame, frameId, loaded = false, slowTimer;
let loadAt = 0, reportAt = 0; // the site's last load event, and when it last reported in
let tools = null; // viewer-tools.js, in Advanced mode
let settings = { ...PEEK_DEFAULTS, ...PEEK_BASIC };

// An https page may not frame http content, so try https first.
function frameUrl(raw) {
  const u = new URL(raw);
  if (u.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/.test(u.hostname)) {
    u.protocol = 'https:';
  }
  return u.href;
}

function setUrl(value) {
  url = value;
  $('url').textContent = value.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  $('url').title = value;
  $('tab').href = value;
}

function failed(broken) {
  if (loaded) return;
  if (broken && settings.autoWindow) {
    openWindow();
    send({ type: 'command', command: 'close', pane });
    return;
  }
  document.body.classList.remove('loading');
  $('notice').hidden = false;
}

function load(target) {
  setUrl(target);
  loaded = false;
  frameId = undefined;
  $('notice').hidden = true;
  document.body.classList.add('loading');
  clearTimeout(slowTimer);
  slowTimer = setTimeout(failed, 15000);

  // A new frame each time: frees the last site and keeps previews out of the
  // page's Back history.
  frame?.remove();
  frame = null;
  if (tools?.showImage(target)) return;
  frame = tools?.takeAhead(target) ?? makeFrame(target);
  if (frame.isConnected) { // loaded early: show it and tell it which preview it is
    frame.style.visibility = '';
    frame.contentWindow.postMessage({ peekPane: pane }, '*');
    if (frame.done) settled();
  } else $('holder').append(frame);
  layout();
}

function makeFrame(target) {
  const made = document.createElement('iframe');
  // Everything allowed except navigating the user's own tab away.
  made.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups '
    + 'allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock '
    + 'allow-orientation-lock allow-presentation allow-storage-access-by-user-activation');
  made.allow = 'fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; accelerometer; gyroscope';
  made.addEventListener('load', () => {
    made.done = true;
    if (made === frame) settled();
  });
  made.src = frameUrl(target);
  return made;
}

function settled() {
  const mine = frame, since = loadAt;
  loadAt = Date.now();
  document.body.classList.remove('loading');
  // Browser error pages also fire "load", but never report in via frame.js.
  setTimeout(() => {
    if (mine !== frame) return;
    if (!loaded) failed(true);
    else if (reportAt < since) $('notice').hidden = false; // failed after moving on inside the site
  }, 1000);
}

function layout() {
  if (!frame) return;
  const { clientWidth: w, clientHeight: h } = $('stage');
  let width = w, scale = 1, left = 0;
  if (view === 'desktop' && w < 1280) { width = 1280; scale = w / 1280; }
  if (view === 'mobile') { width = Math.min(390, w); left = (w - width) / 2; }
  frame.style.width = `${width}px`;
  frame.style.height = `${h / scale}px`;
  frame.style.left = `${left}px`;
  frame.style.transform = scale === 1 ? '' : `scale(${scale})`;
}

function show(next) {
  state = next;
  $('count').textContent = `${state.index + 1} / ${state.total}`;
  $('prev').disabled = state.index <= 0;
  $('next').disabled = state.index >= state.total - 1;
  tools?.reset();
  load(state.url);
}

// frame.js asks which preview it belongs to.
addEventListener('message', (e) => {
  if (frame && e.source === frame.contentWindow && e.data === 'peekpane:hello') {
    e.source.postMessage({ peekPane: pane }, '*');
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (tabId === undefined || msg.tabId !== tabId || msg.pane !== pane) return;
  if (msg.type === 'show') show(msg.state);
  if (msg.type === 'go' && msg.frameId === frameId) load(msg.url);
  if (msg.type === 'loaded') {
    loaded = true;
    reportAt = Date.now();
    clearTimeout(slowTimer);
    $('notice').hidden = true;
    setUrl(msg.url);
    frameId = msg.frameId;
    tools?.onLoaded(msg.url);
  }
});

for (const command of ['prev', 'next', 'close']) {
  $(command).addEventListener('click', () => send({ type: 'command', command, pane }));
}
const openWindow = () => send({ type: 'window', url: loaded ? url : state.url });
$('window').addEventListener('click', openWindow);
$('fallback').addEventListener('click', openWindow);
$('reload').addEventListener('click', () => load(url));
$('view').addEventListener('change', () => {
  view = $('view').value;
  chrome.storage.local.set({ view });
  layout();
});
addEventListener('resize', layout);
// Over the toolbar there is nothing to scroll, so don't scroll the page behind.
addEventListener('wheel', (e) => { if (!e.ctrlKey) e.preventDefault(); }, { passive: false });
addEventListener('keydown', (e) => {
  const command = peekCommand(e, settings);
  if (command) { e.preventDefault(); send({ type: 'command', command, pane }); }
});

async function loadSettings() {
  settings = await peekSettings();
  document.documentElement.dataset.theme = settings.theme;
  $('next').title = `Next link (${settings.nextKey.replace('Arrow', '')})`;
  $('prev').title = `Previous link (${settings.prevKey.replace('Arrow', '')})`;
}

(async () => {
  await loadSettings();
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && peekIsSetting(changes)) loadSettings(); });
  if (settings.ui === 'advanced') {
    for (const src of ['links.js', 'viewer-tools.js']) {
      await new Promise((done) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = done;
        document.body.append(script);
      });
    }
  }
  view = $('view').value = settings.view;
  // No state means some page embedded this viewer itself: show nothing.
  const ready = await send({ type: 'viewer-ready', pane });
  tabId = ready?.tabId;
  if (ready?.state) show(ready.state);
})();
