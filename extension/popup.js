$('saved').addEventListener('click', () => { chrome.tabs.create({ url: 'list.html' }); window.close(); });
$('more').addEventListener('click', () => { chrome.runtime.openOptionsPage(); window.close(); });

(async () => {
  // ?for= lets the tests open the popup as an ordinary page.
  const asked = new URLSearchParams(location.search).get('for');
  const [tab] = asked ? [{ url: asked }] : await chrome.tabs.query({ active: true, currentWindow: true });
  if (!/^https?:/.test(tab?.url || '')) { $('siteRow').hidden = true; return; }
  const url = new URL(tab.url);
  const page = peekPageKey(url);
  $('hostname').textContent = url.hostname;
  $('pageName').textContent = $('pageName').title = page;

  const read = () => chrome.storage.local.get(PEEK_DEFAULTS);
  const showState = async () => {
    const s = await read();
    $('site').checked = s.sites[url.hostname] ?? s.everywhere;
    $('page').checked = peekEnabled(s, url);
    $('status').textContent = $('page').checked ? 'On' : 'Off on this page';
    $('status').classList.toggle('on', $('page').checked);
  };
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && peekIsSetting(changes)) showState(); });
  await showState();

  // Save a choice only where it differs from what would apply anyway.
  const choose = (map, name, on, inherited) => {
    if (on === inherited) delete map[name];
    else map[name] = on;
  };

  // Read the switch before waiting: a refresh in between could reset it.
  $('site').addEventListener('change', async () => {
    const on = $('site').checked;
    const { everywhere, sites, pages } = await read();
    choose(sites, url.hostname, on, everywhere);
    // The switch here covers the page you are on too; other pages keep theirs.
    delete pages[page];
    chrome.storage.local.set({ sites, pages });
  });

  $('page').addEventListener('change', async () => {
    const on = $('page').checked;
    const { everywhere, sites, pages } = await read();
    choose(pages, page, on, sites[url.hostname] ?? everywhere);
    save('pages', pages);
  });
})();
