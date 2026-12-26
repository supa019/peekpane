// Shared by the content script, viewer, settings pages and service worker.
globalThis.PEEK_DEFAULTS = {
  ui: 'basic',        // basic | advanced
  trigger: 'icon',     // icon | hover | alt (click with the key always works)
  scope: 'external',   // external | all
  mode: 'panel',       // panel | window | split (advanced)
  view: 'desktop',     // desktop | fit | mobile
  width: 55,           // panel width, % of the page
  // Where PeekPane is on. The most specific choice wins: page, site, everywhere.
  everywhere: false,
  sites: {},           // 'host': true | false
  pages: {},           // 'host/path': true | false
  // Advanced only. Values are kept, but ignored, while in Basic mode.
  hoverKey: 'off',     // off | Alt | Control | Shift | Meta | Space
  doubleClick: false,
  longPress: false,
  dragLink: false,
  contextMenu: true,
  clickOutside: false,
  hoverDelay: 500,     // ms
  clickKey: 'alt',     // alt | ctrl | shift | meta
  nextKey: 'Alt+ArrowDown',
  prevKey: 'Alt+ArrowUp',
  layout: 'right',     // right | left | float
  backdrop: 'none',    // none | dim | blur
  theme: 'auto',       // auto | light | dark
  autoWindow: false,   // use the window when a site fails in the panel
  stripTracking: true,
  rememberWindow: true,
  perSite: false,      // remember panel size separately for each site
  windowBox: null,     // { left, top, width, height }
  floatBox: null,      // { x, y, w, h } as fractions of the page
  markViewed: true,    // remember and mark links you previewed
  autoSeconds: 10,     // auto-advance pace
  preload: false,      // load the next link early
  searchEngine: 'duckduckgo', // google | bing | duckduckgo
  listKey: 'Alt+K',    // link list and quick launcher
  sizes: {}            // 'host': { width, floatBox }
};

// What each advanced setting means in Basic mode.
globalThis.PEEK_BASIC = {
  hoverKey: 'off', doubleClick: false, longPress: false, dragLink: false,
  contextMenu: false, clickOutside: false, hoverDelay: 500, clickKey: 'alt',
  nextKey: 'Alt+ArrowDown', prevKey: 'Alt+ArrowUp', layout: 'right', backdrop: 'none',
  theme: 'auto', autoWindow: false, stripTracking: false, rememberWindow: false, perSite: false,
  markViewed: false, preload: false, listKey: 'off'
};

// A page is its address without the query, hash or trailing slash.
globalThis.peekPageKey = ({ hostname, pathname }) => hostname + (pathname.replace(/\/+$/, '') || '/');
globalThis.peekEnabled = (s, url) => s.pages[peekPageKey(url)] ?? s.sites[url.hostname] ?? s.everywhere;

// Saved settings -> the settings that apply right now.
globalThis.peekSettings = async () => {
  const saved = await chrome.storage.local.get(PEEK_DEFAULTS);
  if (saved.ui === 'advanced') return saved;
  return { ...saved, ...PEEK_BASIC, mode: saved.mode === 'split' ? 'panel' : saved.mode };
};

// Saved links share storage.local; ignore their changes when only settings matter.
globalThis.peekIsSetting = (changes) => Object.keys(changes).some((key) => key in PEEK_DEFAULTS);

// "Alt+ArrowDown" for a key event. Same format as nextKey / prevKey.
globalThis.peekCombo = (e) => (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '')
  + (e.shiftKey ? 'Shift+' : '') + (e.metaKey ? 'Meta+' : '') + e.code.replace(/^(Key|Digit)/, '');

globalThis.peekCommand = (e, s) => {
  if (e.key === 'Escape') return 'close';
  const combo = peekCombo(e);
  return combo === s.nextKey ? 'next' : combo === s.prevKey ? 'prev' : combo === s.listKey ? 'list' : null;
};
