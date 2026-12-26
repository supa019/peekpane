importScripts('defaults.js', 'links.js');

// Per-tab preview state lives in storage.session because the worker can be
// shut down at any time: { hosts, panes: { id: { url, kind, index, total } } }.
const VIEWER = chrome.runtime.getURL('viewer.html');
const LIST = chrome.runtime.getURL('list.html');
const key = (tabId) => `tab:${tabId}`;
const isWeb = (url) => /^https?:\/\//i.test(url);

async function getState(tabId) {
  return (await chrome.storage.session.get(key(tabId)))[key(tabId)];
}

// Many sites refuse to be framed. Lift that only in this tab, only for frames,
// and only for what our viewer loads or a previewed site loads from itself.
// A site that previewed page embeds from elsewhere keeps its protection.
async function setRule(tabId, hosts) {
  const rules = await chrome.declarativeNetRequest.getSessionRules();
  const free = Math.max(0, ...rules.map((rule) => rule.id)) + 1;
  const lift = (id, who) => ({
    id,
    action: {
      type: 'modifyHeaders',
      responseHeaders: [
        { header: 'x-frame-options', operation: 'remove' },
        { header: 'content-security-policy', operation: 'remove' }
      ]
    },
    condition: { tabIds: [tabId], resourceTypes: ['sub_frame'], ...who }
  });
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: rulesOf(rules, tabId),
    addRules: [
      lift(free, { initiatorDomains: [chrome.runtime.id] }),
      ...(hosts.length ? [lift(free + 1, { initiatorDomains: hosts, domainType: 'firstParty' })] : [])
    ]
  });
}
const rulesOf = (rules, tabId) => rules.filter((rule) => rule.condition.tabIds?.includes(tabId)).map((rule) => rule.id);

async function endPreview(tabId) {
  const rules = await chrome.declarativeNetRequest.getSessionRules();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: rulesOf(rules, tabId) });
  await chrome.storage.session.remove(key(tabId));
}

const toViewer = (msg) => chrome.runtime.sendMessage(msg).catch(() => {});
const toPage = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});

// One reusable window: a real top-level page, so everything works in it.
// Advanced mode reopens it where it was last left, on any monitor.
async function openWindow(url) {
  const { rememberWindow, windowBox } = await peekSettings();
  const { previewWindow } = await chrome.storage.session.get('previewWindow');
  if (previewWindow) {
    try {
      await chrome.tabs.update(previewWindow.tabId, { url });
      await chrome.windows.update(previewWindow.id, { focused: true });
      return;
    } catch { /* it was closed */ }
  }
  const create = (box) => chrome.windows.create({ url, type: 'popup', width: 1200, height: 850, ...box });
  // Refused if the saved spot is off screen, such as on a monitor since unplugged.
  const win = rememberWindow && windowBox ? await create(windowBox).catch(() => create()) : await create();
  await chrome.storage.session.set({ previewWindow: { id: win.id, tabId: win.tabs[0].id } });
}

chrome.windows.onBoundsChanged.addListener(async ({ id, state, left, top, width, height }) => {
  const { previewWindow } = await chrome.storage.session.get('previewWindow');
  if (previewWindow?.id !== id || state !== 'normal') return;
  if ((await peekSettings()).rememberWindow) {
    await chrome.storage.local.set({ windowBox: { left, top, width, height } });
  }
});

// Chrome's own split view (version 155+): this tab and the preview side by side.
async function openSplit(tab, url) {
  const memo = `split:${tab.id}`;
  const partnerId = (await chrome.storage.session.get(memo))[memo];
  const current = await chrome.tabs.get(tab.id);
  const splitId = current.splitViewId ?? -1;
  if (splitId !== -1) {
    const partner = (await chrome.tabs.query({ splitViewId: splitId })).find((t) => t.id === partnerId);
    // Never replace a page the user put beside this one themselves.
    if (!partner) return openWindow(url);
    await chrome.tabs.update(partner.id, { url });
    return;
  }
  if (!chrome.tabs.createSplit) return openWindow(url);
  try {
    const made = await chrome.tabs.create({ url, splitWithTabId: tab.id, active: false });
    await chrome.storage.session.set({ [memo]: made.id });
  } catch {
    await openWindow(url);
  }
}

// Runs one function from tools.js inside a previewed site, loading it if needed.
async function runTool(tabId, { frameId, tool, arg }) {
  const target = { tabId, frameIds: [frameId] };
  await chrome.scripting.executeScript({ target, files: ['tools.js'] });
  const [{ result }] = await chrome.scripting.executeScript({
    target, args: [tool, arg ?? null], func: (name, value) => globalThis.peekTools[name]?.(value)
  });
  return result;
}

// Adds to what is remembered about a link; forgets it once nothing is left.
async function saveLink({ url, title, from }, change) {
  const id = peekLinkKey(url);
  const old = (await chrome.storage.local.get(id))[id];
  const link = { url, title: title || new URL(url).hostname, from, at: Date.now(), ...old, ...change };
  if (link.star || link.note || link.seen) await chrome.storage.local.set({ [id]: link });
  else await chrome.storage.local.remove(id);
}

async function markViewed(msg, tab) {
  if (tab.incognito || msg.kind === 'search' || !(await peekSettings()).markViewed) return;
  await saveLink({ url: msg.url, title: msg.title, from: tab.url }, { seen: Date.now() });
}

async function handle(msg, sender) {
  const tabId = sender.tab?.id;
  if (tabId === undefined) return;
  const fromViewer = sender.url?.startsWith(VIEWER);
  const fromList = sender.url?.startsWith(LIST);
  const fromTop = sender.frameId === 0;

  switch (msg.type) {
    case 'open': {
      if (!fromTop || !isWeb(msg.url)) return;
      const state = await getState(tabId) ?? { hosts: [], panes: {} };
      const shown = { url: msg.url, kind: msg.kind, index: msg.index, total: msg.total,
        title: msg.title, next: msg.next };
      // Forget the last site's hosts, unless other previews may still need theirs.
      if (Object.keys(state.panes).every((id) => id === msg.pane)) state.hosts = [];
      state.panes[msg.pane] = shown;
      await setRule(tabId, state.hosts);
      await chrome.storage.session.set({ [key(tabId)]: state });
      await toViewer({ type: 'show', tabId, pane: msg.pane, state: shown });
      await markViewed(msg, sender.tab);
      return;
    }
    case 'end':
      if (fromTop) {
        const state = msg.pane && await getState(tabId);
        if (state) delete state.panes[msg.pane];
        if (state && Object.keys(state.panes).length) await chrome.storage.session.set({ [key(tabId)]: state });
        else await endPreview(tabId);
      }
      return;
    case 'window':
      if ((fromTop || fromViewer) && isWeb(msg.url)) {
        await openWindow(msg.url);
        if (fromTop) await markViewed(msg, sender.tab);
      }
      return;
    case 'viewer-ready':
      if (fromViewer) return { tabId, state: (await getState(tabId))?.panes[msg.pane] };
      return;
    case 'split':
      if (fromTop && isWeb(msg.url)) {
        await openSplit(sender.tab, msg.url);
        await markViewed(msg, sender.tab);
      }
      return;
    case 'link': // star or note, from the viewer or the link list
      if ((fromViewer || fromList) && isWeb(msg.url)) {
        const { star, note } = msg.change;
        await saveLink({ url: msg.url, title: msg.title, from: fromList && fromTop ? '' : sender.tab.url },
          { ...(star !== undefined && { star: Boolean(star) }), ...(note !== undefined && { note: String(note).slice(0, 1000) }) });
      }
      return;
    case 'list':
      if (fromList) return toPage(tabId, msg);
      return;
    case 'tool':
      if (fromViewer) return runTool(tabId, msg);
      return;
    case 'screenshot':
      if (fromViewer) {
        const where = await toPage(tabId, { type: 'command', command: 'where', pane: msg.pane });
        return { where, image: await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' }) };
      }
      return;
    case 'command': // from the viewer (any) or the previewed site (keyboard only)
      if (['close', 'next', 'prev', 'list'].includes(msg.command) || (fromViewer && msg.command === 'pin')) {
        return toPage(tabId, { type: 'command', command: msg.command, pane: msg.pane });
      }
      return;
    case 'go': // the previewed site is leaving for another site
      if (isWeb(sender.url) && isWeb(msg.url)) {
        await toViewer({ type: 'go', tabId, pane: msg.pane, frameId: sender.frameId, url: msg.url });
      }
      return;
    case 'frame': { // the previewed site loaded a document
      const state = await getState(tabId);
      if (!state || !isWeb(sender.url)) return;
      const host = new URL(sender.url).hostname;
      if (!state.hosts.includes(host)) {
        state.hosts.push(host);
        await setRule(tabId, state.hosts);
        await chrome.storage.session.set({ [key(tabId)]: state });
      }
      await toViewer({ type: 'loaded', tabId, pane: msg.pane, frameId: sender.frameId, url: sender.url });
      const s = await peekSettings();
      return { next: s.nextKey, prev: s.prevKey, list: s.listKey };
    }
  }
}

// Handle messages one at a time so state updates never overlap.
let queue = Promise.resolve();
const enqueue = (job, done = () => {}) => {
  queue = queue.then(job).then(done, (err) => {
    console.error('PeekPane:', err);
    done();
  });
};
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  enqueue(() => handle(msg, sender), reply);
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => enqueue(() => endPreview(tabId)));

// ---------- Advanced mode ----------
// advanced.js and the right-click item exist only while they are wanted.
const ADVANCED = { id: 'advanced', js: ['links.js', 'advanced.js', 'layouts.js', 'page-list.js'], matches: ['<all_urls>'], runAt: 'document_idle' };

async function runInOpenPages(files) {
  for (const tab of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'], discarded: false })) {
    // Some pages can't be scripted; skip those.
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files }).catch(() => {});
  }
}

async function syncAdvanced() {
  const s = await peekSettings();
  const wanted = s.ui === 'advanced';
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: ['advanced'] });
  if (wanted && !registered) {
    await chrome.scripting.registerContentScripts([ADVANCED]);
    await runInOpenPages(ADVANCED.js);
  }
  // The list of files can change between versions.
  if (wanted && registered && String(registered.js) !== String(ADVANCED.js)) await chrome.scripting.updateContentScripts([ADVANCED]);
  if (!wanted && registered) await chrome.scripting.unregisterContentScripts({ ids: ['advanced'] });

  await chrome.contextMenus.removeAll();
  // Offer the menu item only where PeekPane is turned on.
  const on = (map) => Object.keys(map).filter((name) => map[name]);
  const where = s.everywhere ? ['http://*/*', 'https://*/*']
    : [...on(s.sites).map((host) => `*://${host}/*`), ...on(s.pages).map((page) => `*://${page}*`)];
  if (s.contextMenu && where.length) {
    chrome.contextMenus.create({ id: 'preview', documentUrlPatterns: where, title: 'Preview link with PeekPane', contexts: ['link'],
      targetUrlPatterns: ['http://*/*', 'https://*/*'] }, () => void chrome.runtime.lastError);
    chrome.contextMenus.create({ id: 'image', documentUrlPatterns: where, title: 'Preview image with PeekPane',
      contexts: ['image'], targetUrlPatterns: ['http://*/*', 'https://*/*'] }, () => void chrome.runtime.lastError);
    chrome.contextMenus.create({ id: 'search', documentUrlPatterns: where, title: 'Search "%s" with PeekPane',
      contexts: ['selection'] }, () => void chrome.runtime.lastError);
  }
}

let syncing = Promise.resolve();
const queueSync = () => {
  syncing = syncing.then(syncAdvanced).catch((err) => console.error('PeekPane:', err));
};
// After an install, reload or update, pages that are already open still have the
// old code or none. Start the current version there so no refresh is needed.
chrome.runtime.onInstalled.addListener(async () => {
  queueSync();
  const { ui } = await peekSettings();
  await runInOpenPages(['defaults.js', 'content.js', ...(ui === 'advanced' ? ADVANCED.js : [])]);
});
chrome.runtime.onStartup.addListener(queueSync);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ['ui', 'contextMenu', 'everywhere', 'sites', 'pages'].some((k) => changes[k])) queueSync();
});

async function onMenu(info, tab) {
  const kind = info.menuItemId === 'preview' ? undefined : info.menuItemId;
  const url = kind === 'image' ? info.srcUrl : kind === 'search'
    ? peekSearchUrl((await peekSettings()).searchEngine, info.selectionText) : info.linkUrl;
  if (!isWeb(url)) return;
  const shown = tab?.id >= 0 && await toPage(tab.id, { type: 'menu', url, kind });
  if (!shown) await openWindow(url); // pages extensions can't run on
}
chrome.contextMenus.onClicked.addListener(onMenu);
