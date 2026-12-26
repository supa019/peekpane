// Binds every element with data-key to that saved setting. Used by the popup
// and the settings page; both stay in step through storage.onChanged.
const $ = (id) => document.getElementById(id);
const save = (key, value) => chrome.storage.local.set({ [key]: value });
const keyLabel = (combo) => combo.replace('Arrow', '').replaceAll('+', ' + ');

// Chrome 155+ only.
for (const el of document.querySelectorAll('option[value="split"]')) if (!chrome.tabs.createSplit) el.remove();

const controls = [...document.querySelectorAll('[data-key]')];

function show(settings) {
  if (settings.ui !== 'advanced') settings.ui = 'basic';
  document.documentElement.dataset.theme = settings.ui === 'basic' ? PEEK_BASIC.theme : settings.theme;
  for (const el of controls) {
    const value = settings[el.dataset.key];
    if (el.type === 'radio') el.checked = el.value === value;
    else if (el.type === 'checkbox') el.checked = value;
    else if (el.tagName === 'BUTTON') el.textContent = keyLabel(value);
    else el.value = value;
    // Split view is an Advanced choice; otherwise the panel is used instead.
    const split = el.querySelector?.('option[value="split"]');
    if (split) split.hidden = settings.ui === 'basic';
    if (el.dataset.key === 'mode' && value === 'split' && (!split || split.hidden)) el.value = 'panel';
  }
  for (const el of document.querySelectorAll('[data-ui]')) el.hidden = el.dataset.ui !== settings.ui;
  for (const el of document.querySelectorAll('[data-show]')) {
    el.textContent = keyLabel(settings.ui === 'basic' ? PEEK_BASIC[el.dataset.show] : settings[el.dataset.show]);
  }
  if ($('delayValue')) $('delayValue').textContent = `${settings.hoverDelay / 1000} s`;
  globalThis.onSettingsShown?.(settings);
}

for (const el of controls) {
  if (el.tagName === 'BUTTON') continue; // shortcuts: see options.js
  el.addEventListener('change', () => save(el.dataset.key,
    el.type === 'checkbox' ? el.checked : el.type === 'range' || typeof PEEK_DEFAULTS[el.dataset.key] === 'number' ? Number(el.value) : el.value));
}

const refresh = async () => show(await chrome.storage.local.get(PEEK_DEFAULTS));
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && peekIsSetting(changes)) refresh(); });
refresh();
