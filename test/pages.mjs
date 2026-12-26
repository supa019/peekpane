// Turning PeekPane on or off for a site and for a single page.
import http from 'node:http';
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(`<!DOCTYPE html><body style="margin:20px"><a id="a" href="http://site.localhost:${server.address().port}/">a link here</a>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://list.localhost:${server.address().port}`;
const b = await launch({ everywhere: false });
const waitFor = async (target, expression) => {
  for (let i = 0; i < 100; i++) {
    if (await target.eval(expression).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`never true: ${expression}`);
};
const ok = (name) => console.log('ok  ', name);
try {
  const page = await b.find((t) => t.type === 'page' && t.url === 'about:blank');
  const { targetId } = await b.cdp('Target.createTarget', { url: `chrome-extension://${b.extId}/popup.html?for=${encodeURIComponent(`${base}/one/?q=1#x`)}`, background: true });
  const popup = await b.attach(targetId);
  await waitFor(popup, `document.getElementById('pageName')?.textContent`);
  const go = async (path) => {
    await page.send('Page.navigate', { url: base + path });
    await waitFor(page, `location.href === ${JSON.stringify(base + path)} && document.readyState === 'complete'`);
    await sleep(500); // content script start
  };
  const flip = async (id) => { await popup.eval(`document.getElementById('${id}').click()`); await sleep(300); };
  const state = () => popup.eval(`[document.getElementById('site').checked, document.getElementById('page').checked]`);
  const until = async (expected) => { // wait for the switches, then compare
    for (let i = 0; i < 30 && String(await state()) !== String(expected); i++) await sleep(100);
    assert.deepEqual(await state(), expected);
    await sleep(500); // let the page receive the same change
  };
  const works = async (modifiers = 1) => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.send('Input.dispatchMouseEvent', { type, x: 30, y: 28, button: 'left', clickCount: 1, modifiers });
    }
    const open = Boolean(await b.find((t) => t.url.includes('/viewer.html'), 2500));
    if (open) {
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await sleep(200);
    }
    return open;
  };
  assert.equal(await popup.eval(`document.getElementById('pageName').textContent`), 'list.localhost/one');

  await until([false, false]);
  await go('/one');
  assert.equal(await works(), false);
  ok('off by default');

  const hasMenu = `chrome.contextMenus.update('preview', {}).then(() => true, () => false)`;
  await popup.eval(`chrome.storage.local.set({ ui: 'advanced' })`);
  await sleep(500);
  assert.equal(await popup.eval(hasMenu), false);
  await flip('page');
  await waitFor(popup, hasMenu);
  await flip('page');
  await until([false, false]);
  ok('the right-click menu exists only once somewhere is on');

  await flip('site');
  await until([true, true]);
  assert.equal(await works(), true);
  ok('turning a site on works at once');

  await flip('page');
  await until([true, false]);
  await go('/one?other=2');
  assert.equal(await works(), false);
  // Same document, new address, like GitHub's own navigation.
  await page.eval(`history.pushState({}, '', '/two')`);
  assert.equal(await works(), true);
  await page.eval(`history.pushState({}, '', '/one')`);
  assert.equal(await works(), false);
  ok('one page off, the rest of the site on, without reloading');

  await flip('page');
  await until([true, true]);
  assert.deepEqual(await popup.eval(`chrome.storage.local.get('pages').then((s) => s.pages)`), {});
  ok('turning the page back on leaves no leftover setting');

  await flip('site');
  await until([false, false]);
  await flip('page');
  await until([false, true]);
  await go('/one');
  assert.equal(await works(), true);
  await go('/two');
  assert.equal(await works(), false);
  ok('site off, one page on');

  const { targetId: optionsId } = await b.cdp('Target.createTarget', { url: `chrome-extension://${b.extId}/options.html`, background: true });
  const options = await b.attach(optionsId);
  await waitFor(options, `document.querySelectorAll('#sites button').length === 1`);
  assert.match(await options.eval(`document.getElementById('sites').innerText`), /list\.localhost\/one[\s\S]*On for this page/);
  for (const left of [0]) {
    await options.eval(`document.querySelector('#sites button').click()`);
    await waitFor(options, `document.querySelectorAll('#sites button').length === ${left}`);
  }
  await until([false, false]);
  await options.eval(`document.querySelector('[data-key=everywhere]').click()`);
  await until([true, true]);
  await go('/two');
  assert.equal(await works(), true);
  ok('the settings page removes choices and can turn on every website');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await b.close();
  server.close();
}
