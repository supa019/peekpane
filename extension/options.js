globalThis.onSettingsShown = ({ sites, pages }) => {
  const rule = (name, on, remove) => {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('span');
    label.textContent = name;
    label.style.overflowWrap = 'anywhere';
    const state = document.createElement('small');
    state.textContent = `${on ? 'On' : 'Off'} for ${name.includes('/') ? 'this page' : 'the whole site'}`;
    label.append(state);
    const button = document.createElement('button');
    button.textContent = 'Remove';
    button.setAttribute('aria-label', `Remove the setting for ${name}`);
    button.addEventListener('click', remove);
    row.append(label, button);
    return row;
  };
  const rows = [
    ['sites', sites], ['pages', pages]
  ].flatMap(([key, map]) => Object.entries(map).map(([name, on]) => rule(name, on, () => {
    const { [name]: _, ...rest } = map;
    save(key, rest);
  })));
  if (!rows.length) {
    const empty = document.createElement('small');
    empty.className = 'row';
    empty.textContent = 'No sites or pages chosen yet. Open one and click the PeekPane toolbar icon.';
    rows.push(empty);
  }
  $('sites').replaceChildren(...rows);
};

$('goAdvanced').addEventListener('click', () => save('ui', 'advanced'));

$('reset').addEventListener('click', () => {
  if (confirm('Restore all PeekPane settings to their defaults? Your site and page choices will be cleared too. Saved links are kept.')) {
    chrome.storage.local.set(PEEK_DEFAULTS);
  }
});

// ---------- saved links ----------
$('openSaved').addEventListener('click', () => chrome.tabs.create({ url: 'list.html' }));

const viewedLinks = async () => Object.entries(await chrome.storage.local.get(null))
  .filter(([key, link]) => key.startsWith('link:') && link.seen);
async function countViewed() {
  const { length } = await viewedLinks();
  $('viewedCount').textContent = length === 1 ? '1 link' : `${length} links`;
  $('clearViewed').disabled = !length;
}
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local') countViewed(); });
countViewed();

$('clearViewed').addEventListener('click', async () => {
  if (!confirm('Clear every viewed mark? Stars and notes are kept.')) return;
  const viewed = await viewedLinks();
  const kept = viewed.filter(([, link]) => link.star || link.note);
  await chrome.storage.local.remove(viewed.filter((entry) => !kept.includes(entry)).map(([key]) => key));
  await chrome.storage.local.set(Object.fromEntries(kept.map(([key, link]) => [key, { ...link, seen: undefined }])));
});

// ---------- shortcut recording ----------
let recording = null;

function stopRecording(message = '') {
  recording?.classList.remove('recording');
  recording = null;
  $('keyMessage').textContent = message;
  refresh();
}

for (const button of document.querySelectorAll('.key')) {
  button.addEventListener('click', () => {
    if (recording) return;
    recording = button;
    button.classList.add('recording');
    button.textContent = 'Press keys…';
    $('keyMessage').textContent = 'Esc cancels.';
  });
  button.addEventListener('blur', () => { if (recording === button) stopRecording(); });
}

addEventListener('keydown', async (e) => {
  if (!recording) return;
  e.preventDefault();
  if (e.key === 'Escape') return stopRecording();
  if (['Alt', 'Control', 'Shift', 'Meta'].includes(e.key)) return; // still being held
  if (!e.altKey && !e.ctrlKey && !e.metaKey) {
    $('keyMessage').textContent = 'Include Alt, Ctrl or Cmd, so the shortcut can’t go off while you type.';
    return;
  }
  const key = recording.dataset.key;
  const combo = peekCombo(e);
  const saved = await chrome.storage.local.get(PEEK_DEFAULTS);
  if (['nextKey', 'prevKey', 'listKey'].some((other) => other !== key && saved[other] === combo)) {
    $('keyMessage').textContent = `${keyLabel(combo)} is already used. Try another.`;
    return;
  }
  await save(key, combo);
  stopRecording('Saved.');
}, true);

refresh(); // the first one may have run before this file was ready
