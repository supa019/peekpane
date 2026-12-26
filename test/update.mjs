// Reloading or updating the extension while pages are open.
import http from 'node:http';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './browser.mjs';

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(`<!DOCTYPE html><body style="margin:20px"><a id="a" href="http://site.localhost:${server.address().port}/">a link here</a>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const b = await launch();
const ok = (name) => console.log('ok  ', name);
try {
  const page = await b.find((t) => t.type === 'page' && t.url === 'about:blank');
  await page.send('Page.navigate', { url: `http://list.localhost:${server.address().port}/` });
  await sleep(1200);
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const ui = () => page.eval(`document.querySelectorAll('peek-pane').length`);
  const hover = async () => { await mouse('mouseMoved', 500, 400); await mouse('mouseMoved', 30, 28); await sleep(500); };
  const viewer = (ms) => b.find((t) => t.url.includes('/viewer.html'), ms);
  const altClick = async () => {
    for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, 30, 28, { button: 'left', clickCount: 1, modifiers: 1 });
  };
  const worker = async () => {
    const w = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
    for (let i = 0; i < 100 && !await w.eval('Boolean(globalThis.chrome?.storage)'); i++) await sleep(50);
    return w;
  };
  const reload = async () => {
    await b.cdp('Extensions.loadUnpacked', { path: fileURLToPath(new URL('../extension', import.meta.url)) });
    await sleep(1500);
  };
  await hover();
  assert.equal(await ui(), 1);

  await (await worker()).eval(`chrome.storage.local.set({ ui: 'advanced', longPress: true, markViewed: false })`);
  await reload();
  let shown = null; // the new version takes a moment to reach open pages
  for (let i = 0; i < 6 && !shown; i++) { await altClick(); shown = await viewer(1000); }
  assert(shown);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await sleep(300);
  assert.equal(await ui(), 1);
  ok('an open page works after a reload, without a refresh');

  await mouse('mouseMoved', 30, 28);
  await mouse('mousePressed', 30, 28, { button: 'left', buttons: 1, clickCount: 1 });
  await sleep(700);
  await mouse('mouseReleased', 30, 28, { button: 'left', clickCount: 1 });
  assert(await viewer(4000));
  ok('Advanced features do too');

  await reload();
  assert.equal(await viewer(300), null);
  ok('a preview left open by the old version is removed');

  await (await worker()).eval(`chrome.storage.local.set({ everywhere: false })`);
  await reload();
  await page.eval(`document.querySelectorAll('peek-pane').forEach((x) => x.remove())`);
  await hover();
  await altClick();
  assert.equal(await viewer(800), null);
  assert.equal(await ui(), 0);
  ok('when off, no old version keeps showing the icon');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await b.close();
  server.close();
}
