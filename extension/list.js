// The link list: links on the page and saved links, with search, filters,
// link checking and export. Shown over a page by page-list.js, or in a tab.
const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => {});
const framed = window !== top;
const BATCH = 200;          // rows added at a time
const CHECKS_AT_ONCE = 6, CHECK_TIMEOUT_MS = 12000;

let settings;
let page = [];              // { key, url, title, i } for each link on the page
let records = {};           // 'link:…': remembered link
let checked = {};           // 'link:…': { bad: 'reason' | '' }, kept until the browser closes
let pageIsLocal = false;
let tab = 'saved', shown = [], drawn = 0;
let searchFirst = false;    // opened with text selected: Enter searches for it

const isSaved = (link) => link.star || link.note;
const saved = () => Object.entries(records).filter(([, link]) => isSaved(link))
  .sort(([, a], [, b]) => b.at - a.at).map(([key, link]) => ({ key, url: link.url, title: link.title }));
const host = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

const FILTERS = {
  all: () => true,
  new: ({ key }) => !records[key]?.seen,
  seen: ({ key }) => records[key]?.seen,
  star: ({ key }) => records[key]?.star,
  note: ({ key }) => records[key]?.note,
  broken: ({ key }) => checked[key]?.bad
};

// ---------- rows ----------
function make(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

function row(item, index) {
  const { key, url, title } = item;
  const record = records[key] ?? {};
  // A real link in a tab, so middle-click and "copy address" work.
  const open = framed ? make('button', { type: 'button' }) : make('a', { href: url, rel: 'noopener noreferrer' });
  open.className = 'open';
  open.title = url;
  open.append(make('b', { textContent: title }), make('small', { textContent: host(url) }));
  open.addEventListener('click', (e) => {
    if (!framed && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
    e.preventDefault();
    openItem(index);
  });
  const bits = [open];
  if (checked[key]?.bad) bits.push(make('span', { className: 'tag bad', textContent: checked[key].bad }));
  if (record.seen) bits.push(make('span', { className: 'tag', textContent: '✓ Viewed', title: new Date(record.seen).toLocaleString() }));
  const change = (what) => send({ type: 'link', url, title, change: what });

  const star = make('button', { className: 'icon', textContent: record.star ? '★' : '☆', title: record.star ? 'Remove the star' : 'Star' });
  star.setAttribute('aria-label', `Star ${title}`);
  star.setAttribute('aria-pressed', String(Boolean(record.star)));
  star.addEventListener('click', () => change({ star: !record.star }));

  const li = make('li');
  const pencil = make('button', { className: 'icon', textContent: '✎', title: record.note ? 'Edit note' : 'Add a note' });
  pencil.setAttribute('aria-label', `Note for ${title}`);
  const editNote = () => {
    let box = li.querySelector('.note');
    if (!box) {
      box = make('textarea', { className: 'note', rows: 1, maxLength: 1000, placeholder: 'Add a note', value: record.note ?? '' });
      box.setAttribute('aria-label', `Note for ${title}`);
      box.addEventListener('change', () => change({ note: box.value.trim() }));
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); box.blur(); } });
      li.append(box);
    }
    return box;
  };
  pencil.addEventListener('click', () => editNote().focus());
  li.append(make('div', { className: 'item' }, ...bits, star, pencil));
  if (record.note) editNote();
  li.dataset.key = key;
  return li;
}

function drawMore() {
  $('list').append(...shown.slice(drawn, drawn + BATCH).map((item, n) => row(item, drawn + n)));
  drawn = Math.min(shown.length, drawn + BATCH);
}

function render() {
  const words = $('query').value.toLowerCase().split(/\s+/).filter(Boolean);
  const source = tab === 'page' ? page : saved();
  $('pageCount').textContent = page.length || '';
  $('savedCount').textContent = saved().length || '';
  shown = source.filter((item) => {
    if (!FILTERS[$('filter').value](item)) return false;
    const text = `${item.title} ${item.url} ${records[item.key]?.note ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  $('list').replaceChildren();
  drawn = 0;
  drawMore();
  drawExtra();
  if (!checking) count();
  $('empty').hidden = Boolean(shown.length || $('extra').childElementCount);
  $('empty').textContent = source.length ? 'No links match.'
    : tab === 'saved' ? 'Nothing saved yet. Star a link or add a note to keep it here.'
      : `No links found here.${settings.scope === 'external' ? ' Only links to other sites are listed; you can include all links in the settings.' : ''}`;
  for (const id of ['check', 'csv', 'markdown']) $(id).disabled = !shown.length && !(id === 'check' && checking);
  mainChoice()?.classList.add('first');
}

const count = () => { $('status').textContent = shown.length === 1 ? '1 link' : `${shown.length} links`; };

// Typed text can also be an address to open or something to search for.
function drawExtra() {
  const text = $('query').value.trim();
  const buttons = [];
  if (text && framed) {
    const address = /^https?:\/\/\S+$/i.test(text) ? text
      : /^([\w-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(text) ? `https://${text}` : null;
    if (address && URL.canParse(address)) buttons.push([`Open ${text}`, { url: address, title: '' }]);
    const engine = { google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo' }[settings.searchEngine];
    buttons.push([`Search ${engine} for “${text}”`, { url: peekSearchUrl(settings.searchEngine, text), title: text, kind: 'search' }]);
  }
  $('extra').replaceChildren(...buttons.map(([label, item]) => {
    const button = make('button', { type: 'button', textContent: label });
    button.addEventListener('click', () => send({ type: 'list', action: 'open', items: [item], at: 0, filter: $('filter').value }));
    return button;
  }));
}

// What Enter does from the search box.
const mainChoice = () => (searchFirst || !shown.length ? $('extra').firstElementChild : $('list').firstElementChild);

function openItem(index) {
  if (!framed) return send({ type: 'window', url: shown[index].url, title: shown[index].title });
  // Next and Previous then step through exactly what is listed.
  send({ type: 'list', action: 'open', at: index, filter: $('filter').value,
    items: shown.map(({ url, title, i }) => ({ url, title, i })) });
}

// ---------- check links ----------
let checking = null; // AbortController while running

// A public page must not be able to use the check to reach your home or office network.
const isLocal = (name) => /^(127|10|0|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))(\.\d+)+$/.test(name)
  || /\.(localhost|local|internal|lan|home\.arpa)$/.test(name) || !name.includes('.');

async function probe(url, stop) {
  let bad = 'No answer';
  // Some servers refuse HEAD, so a bad answer is confirmed with a normal request.
  for (const method of ['HEAD', 'GET']) {
    const limit = new AbortController();
    const signal = AbortSignal.any([stop, limit.signal]);
    const timer = setTimeout(() => limit.abort(), CHECK_TIMEOUT_MS);
    try {
      const { status } = await fetch(url, { method, signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      // Refusing robots or asking for a sign-in still means the site is there.
      if (status < 400 || [401, 403, 405, 407, 429, 999].includes(status)) return '';
      bad = status === 404 || status === 410 ? 'Not found' : `Error ${status}`;
    } catch { bad = 'No answer'; } finally {
      clearTimeout(timer);
      limit.abort(); // don't download the page itself
    }
    if (stop.aborted) return null;
  }
  return bad;
}

async function checkLinks() {
  if (checking) return checking.abort();
  checking = new AbortController();
  const { signal } = checking;
  const todo = shown.filter(({ url }) => pageIsLocal || !isLocal(new URL(url).hostname));
  const total = todo.length;
  let done = 0, broken = 0;
  $('check').textContent = 'Stop checking';
  const progress = () => { $('status').textContent = `Checked ${done} of ${total}, ${broken} not working`; };
  progress();
  await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, async () => {
    for (let item; !signal.aborted && (item = todo.shift());) {
      const bad = await probe(item.url, signal);
      if (bad === null) return;
      checked[item.key] = { bad };
      done++;
      if (bad) broken++;
      progress();
    }
  }));
  checking = null;
  $('check').textContent = 'Check links';
  await chrome.storage.session.set({ checked });
  render();
  progress();
}

// ---------- export ----------
function download(name, type, text) {
  const link = make('a', { download: name, href: URL.createObjectURL(new Blob([text], { type })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
const day = (time) => (time ? new Date(time).toLocaleDateString('sv') : ''); // 2026-12-25

function exportCsv() {
  // A leading = + - or @ would run as a formula in a spreadsheet.
  const cell = (value) => `"${String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const lines = [['Name', 'Address', 'Starred', 'Note', 'Viewed', 'Link check', 'Found on'],
    ...shown.map(({ key, url, title }) => {
      const link = records[key] ?? {};
      return [title, url, link.star ? 'Yes' : '', link.note, day(link.seen), checked[key] ? checked[key].bad || 'Works' : '', link.from];
    })];
  download('peekpane-links.csv', 'text/csv', `\ufeff${lines.map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`);
}

function exportMarkdown() {
  const plain = (text) => text.replace(/\s+/g, ' ').replace(/[\\[\]*_`<>]/g, '\\$&');
  const lines = shown.map(({ key, url, title }) => {
    const link = records[key] ?? {};
    const address = url.replace(/[()<>\s]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
    return `- ${link.star ? '⭐ ' : ''}[${plain(title)}](${address})${link.note ? `: ${plain(link.note)}` : ''}`;
  });
  download('peekpane-links.md', 'text/markdown', `# Links\n\n${lines.join('\n')}\n`);
}

// ---------- events ----------
$('query').addEventListener('input', () => { searchFirst = false; render(); });
$('filter').addEventListener('change', render);
$('tabs').addEventListener('change', (e) => { tab = e.target.value; render(); });
$('check').addEventListener('click', checkLinks);
$('csv').addEventListener('click', exportCsv);
$('markdown').addEventListener('click', exportMarkdown);
$('close').addEventListener('click', () => send({ type: 'list', action: 'close' }));
$('scroller').addEventListener('scroll', () => {
  const { scrollTop, clientHeight, scrollHeight } = $('scroller');
  if (drawn < shown.length && scrollTop + clientHeight > scrollHeight - 600) drawMore();
}, { passive: true });

addEventListener('keydown', (e) => {
  if (framed && ['close', 'list'].includes(peekCommand(e, settings))) {
    e.preventDefault();
    return send({ type: 'list', action: 'close' });
  }
  if (e.key === 'Enter' && e.target === $('query')) {
    const choice = mainChoice();
    (choice?.querySelector('.open') ?? choice)?.click();
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(e.key) || /TEXTAREA|SELECT/.test(e.target.tagName) || e.target.type === 'radio') return;
  const stops = [$('query'), ...document.querySelectorAll('#extra button, .open')];
  const at = stops.indexOf(e.target.closest('li')?.querySelector('.open') ?? e.target);
  if (at < 0) return;
  e.preventDefault();
  stops[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
});
addEventListener('focus', (e) => { if (e.target === window && document.activeElement === document.body) $('query').focus(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const changed = Object.keys(changes).filter((key) => key.startsWith('link:'));
  if (!changed.length) return;
  const before = saved().length;
  for (const key of changed) {
    if (changes[key].newValue) records[key] = changes[key].newValue;
    else delete records[key];
  }
  $('savedCount').textContent = saved().length || '';
  if (!framed && saved().length > before) return render(); // starred somewhere else
  // Redraw only the changed rows, so nothing moves while you work. A row that
  // no longer fits the filter stays until the list is next searched or filtered.
  for (const li of [...$('list').children]) {
    if (!changed.includes(li.dataset.key)) continue;
    const label = li.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    const index = [...$('list').children].indexOf(li);
    const fresh = row(shown[index], index);
    fresh.classList.toggle('first', li.classList.contains('first'));
    li.replaceWith(fresh);
    if (label) [...fresh.querySelectorAll('[aria-label]')].find((el) => el.getAttribute('aria-label') === label)?.focus();
  }
});

(async () => {
  settings = await peekSettings();
  document.documentElement.dataset.theme = settings.theme;
  let data = {};
  if (framed) {
    data = await send({ type: 'list', action: 'data' });
    if (!data) return; // some page embedded this itself: show nothing
  }
  const everything = await chrome.storage.local.get(null);
  records = Object.fromEntries(Object.entries(everything).filter(([key]) => key.startsWith('link:')));
  checked = (await chrome.storage.session.get('checked')).checked ?? {};
  document.body.classList.toggle('tab', !framed);
  $('title').hidden = framed;
  $('close').hidden = $('tabs').hidden = !framed;
  $('query').placeholder = framed ? 'Find a link, type an address or search the web' : 'Find a saved link';
  if (framed) {
    pageIsLocal = isLocal(data.host);
    page = data.links.map((link, i) => ({ ...link, i, key: peekLinkKey(link.url) }));
    tab = 'page';
    document.querySelector('[name="tab"][value="page"]').checked = true;
    $('filter').value = data.query ? 'all' : data.filter;
    $('query').value = data.query;
    searchFirst = Boolean(data.query);
  }
  render();
  document.body.hidden = false;
  $('query').focus();
  $('query').select();
})();
