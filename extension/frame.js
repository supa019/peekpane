// Runs in every frame, but does nothing unless the frame is the site shown
// directly inside PeekPane's viewer.
(() => {
  const own = chrome.runtime.getURL('').replace(/\/$/, '');
  if (window === top || location.ancestorOrigins?.[0] !== own) return;

  let keys = { next: 'Alt+ArrowDown', prev: 'Alt+ArrowUp', list: 'off' };
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => {});
  // Ask the viewer which preview this is, then report in.
  let pane;
  addEventListener('message', async (e) => {
    if (e.source !== parent || e.origin !== own || !e.data?.peekPane || pane) return;
    pane = e.data.peekPane;
    keys = await send({ type: 'frame', pane }) ?? keys;
  });
  parent.postMessage('peekpane:hello', own);

  // When the site moves on to another site, the viewer loads that address, so
  // only PeekPane itself ever gets past a different site's framing rules.
  globalThis.navigation?.addEventListener('navigate', (e) => {
    const to = new URL(e.destination.url);
    if (!pane || !e.cancelable || e.navigationType === 'traverse' || e.formData || e.downloadRequest !== null
      || !/^https?:$/.test(to.protocol) || to.hostname === location.hostname) return;
    e.preventDefault();
    send({ type: 'go', pane, url: to.href });
  });

  // Same as peekCombo in defaults.js, which is not loaded into every frame.
  const combo = (e) => (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '')
    + (e.shiftKey ? 'Shift+' : '') + (e.metaKey ? 'Meta+' : '') + e.code.replace(/^(Key|Digit)/, '');

  addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.defaultPrevented) return;
    const pressed = combo(e);
    const command = e.key === 'Escape' ? 'close'
      : pressed === keys.next ? 'next' : pressed === keys.prev ? 'prev' : pressed === keys.list ? 'list' : null;
    if (!command) return;
    e.preventDefault();
    send({ type: 'command', command, pane });
  });
})();
