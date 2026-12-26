// Advanced ways to open a preview, and proof that Basic mode ignores them.
import http from 'node:http';
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  const p = server.address().port;
  res.end(req.headers.host.startsWith('list.')
    ? `<!DOCTYPE html><body style="margin:20px"><main>${['one', 'two'].map((h) => `<p><a id="${h}" href="http://${h}.localhost:${p}/">${h} link text</a></p>`).join('')}</main>` : '<h1>site</h1>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const home = `http://list.localhost:${server.address().port}/`;
const b = await launch();
const ok = (name) => console.log('ok  ', name);
try {
  const page = await b.find((t) => t.type === 'page' && t.url === 'about:blank');
  await page.send('Page.navigate', { url: home });
  await sleep(1200);
  const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
  const set = async (s) => { await worker.eval(`chrome.storage.local.set(${JSON.stringify(s)})`); await sleep(400); };
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const at = (id) => page.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+8,y:r.y+r.height/2}})()`);
  const press = (p, n = 1, modifiers = 0) => mouse('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: n, modifiers });
  const release = (p, n = 1, modifiers = 0) => mouse('mouseReleased', p.x, p.y, { button: 'left', clickCount: n, modifiers });
  const click = async (p, n, m) => { await press(p, n, m); await release(p, n, m); };
  const key = (type, k, code, modifiers = 0) => page.send('Input.dispatchKeyEvent', { type, key: k, code, modifiers });
  const shown = async (h, ms = 4000) => Boolean(await b.find((t) => t.type === 'iframe' && t.url.includes(`${h}.localhost`), ms));
  const isOpen = async () => (await b.targets()).some((t) => t.url.includes('/viewer.html'));
  const reset = async () => {
    await key('keyDown', 'Escape', 'Escape');
    await mouse('mouseMoved', 600, 500);
    await sleep(300);
    assert.equal(await isOpen(), false, 'closes between checks');
    assert.equal(await page.eval('location.href'), home, 'stays on the page');
  };
  const one = await at('one'), two = await at('two');
  const holdHover = async () => {
    await mouse('mouseMoved', 600, 500);
    await mouse('mouseMoved', one.x, one.y);
    await key('keyDown', 'Shift', 'ShiftLeft', 8);
    await sleep(500);
    await key('keyUp', 'Shift', 'ShiftLeft');
  };
  const longPress = async () => { await press(one); await sleep(700); await release(one); };

  const all = { hoverKey: 'Shift', doubleClick: true, longPress: true, dragLink: true, clickOutside: true };
  await set({ ui: 'basic', trigger: 'alt', ...all });
  assert.equal((await worker.eval('chrome.scripting.getRegisteredContentScripts()')).length, 0);
  assert.equal(await worker.eval(`chrome.contextMenus.update('preview',{}).then(()=>true,()=>false)`), false);
  await holdHover();
  await sleep(300);
  assert.equal(await isOpen(), false);
  ok('Basic mode loads no advanced code or menu and ignores its settings');

  await set({ ui: 'advanced' });
  assert.equal(await worker.eval(`chrome.contextMenus.update('preview',{}).then(()=>true,()=>false)`), true);
  await holdHover();
  assert(await shown('one'));
  ok('key + hover, on a page that was already open');

  await mouse('mouseMoved', 300, 500);
  await click({ x: 300, y: 500 });
  await sleep(300);
  assert.equal(await isOpen(), false);
  ok('click outside closes');

  await mouse('mouseMoved', one.x, one.y);
  await key('keyDown', 'Shift', 'ShiftLeft', 8);
  await key('keyDown', 'A', 'KeyA', 8);
  await sleep(400);
  await key('keyUp', 'Shift', 'ShiftLeft');
  assert.equal(await isOpen(), false);
  ok('typing a key combination over a link does not open it');

  await set({ hoverKey: 'Space' });
  await mouse('mouseMoved', 600, 500);
  await mouse('mouseMoved', one.x, one.y);
  await key('keyDown', ' ', 'Space');
  assert(await shown('one'));
  await reset();
  ok('Space over a link');

  await longPress();
  assert(await shown('one'));
  await reset();
  ok('press and hold, without following the link');

  await click(two, 1); await sleep(60); await click(two, 2);
  assert(await shown('two'));
  await sleep(400);
  await reset();
  ok('double-click, without following the link');

  await page.send('Input.setInterceptDrags', { enabled: true });
  await press(one);
  for (const d of [10, 30, 60]) await mouse('mouseMoved', one.x + d, one.y + d, { button: 'left', buttons: 1 });
  await sleep(300);
  const data = { items: [{ mimeType: 'text/uri-list', data: 'x' }], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await page.send('Input.dispatchDragEvent', { type, x: 300, y: 400, data });
  assert(await shown('one'), 'drag');
  await page.send('Input.setInterceptDrags', { enabled: false });
  await release(one);
  await reset();
  ok('drag and drop');

  const tab = `(await chrome.tabs.query({url:'http://list.localhost/*'}))[0]`;
  const menu = (url) => worker.eval(`(async()=>onMenu({linkUrl:${JSON.stringify(url)}}, ${tab}))()`);
  await mouse('mousePressed', two.x, two.y, { button: 'right', clickCount: 1 });
  await mouse('mouseReleased', two.x, two.y, { button: 'right', clickCount: 1 });
  await menu(home.replace('list', 'two'));
  assert(await shown('two'));
  const viewer = await b.find((t) => t.url.includes('/viewer.html'));
  await sleep(300);
  assert.equal(await viewer.eval(`document.getElementById('count').textContent`), '2 / 2');
  await reset();
  ok('right-click menu keeps its place in the list');

  await set({ clickKey: 'ctrl', prevKey: 'Ctrl+J' });
  await click(two, 1, 1);
  await sleep(400);
  assert.equal(await isOpen(), false);
  await click(two, 1, 2);
  assert(await shown('two'));
  await sleep(400);
  await key('keyDown', 'j', 'KeyJ', 2);
  assert(await shown('one'));
  await reset();
  ok('custom click key and custom shortcut');

  await click(one, 1);
  await sleep(1200);
  assert.match(await page.eval('location.href'), /one\.localhost/);
  ok('a single click still follows the link with double-click on');

  await page.send('Page.navigate', { url: home });
  await sleep(1000);
  await set({ clickKey: 'alt', hoverKey: 'Shift' });
  await holdHover();
  assert(await shown('one'));
  await reset();
  ok('advanced code loads on new pages');

  await set({ ui: 'basic' });
  await holdHover();
  await sleep(300);
  assert.equal(await isOpen(), false);
  assert.equal((await worker.eval('chrome.scripting.getRegisteredContentScripts()')).length, 0);
  ok('switching back to Basic turns everything off');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await b.close();
  server.close();
}
