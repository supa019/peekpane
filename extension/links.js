// Shared by the list tools (Advanced mode) and the service worker.
// Each remembered link is one storage.local entry, 'link:<address>':
// { url, title, from, at, star, note, seen }. Only the worker writes them.
(() => {
  const TRACKING = /^(utm_.+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igshid|mc_[ce]id|_hs(enc|mi)|mkt_tok|vero_id)$/i;
  const ENGINES = {
    google: 'https://www.google.com/search?q=',
    bing: 'https://www.bing.com/search?q=',
    duckduckgo: 'https://duckduckgo.com/?q='
  };

  globalThis.peekClean = (raw) => {
    const url = new URL(raw);
    const extra = [...url.searchParams.keys()].filter((name) => TRACKING.test(name));
    if (!extra.length) return raw; // leave other addresses exactly as written
    for (const name of extra) url.searchParams.delete(name);
    return url.href;
  };

  // The same link written slightly differently gets the same key.
  globalThis.peekLinkKey = (raw) => {
    const url = new URL(peekClean(raw));
    const hash = /^#[!/]/.test(url.hash) ? url.hash : ''; // some apps keep the page in the hash
    return `link:${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/+$/, '')}${url.search}${hash}`;
  };

  globalThis.peekSearchUrl = (engine, text) => (ENGINES[engine] ?? ENGINES.duckduckgo) + encodeURIComponent(text);
})();
