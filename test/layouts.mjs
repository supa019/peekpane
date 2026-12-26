import assert from 'node:assert/strict';
import { openList, check } from './helpers.mjs';
import { sleep } from './browser.mjs';

const t = await openList({ one: 'one', two: 'two', three: 'three', four: 'four' });
await check(async (ok) => {
  await t.altClick('one');
  const one = await t.site('one');
  assert.equal(await one.eval('location.search'), '?keep=1');
  ok('tracking tags are removed, other parts of the address stay');

  await t.set({ layout: 'left' });
  assert.equal((await t.where('p1')).left, 0);
  ok('left side');

  await t.set({ layout: 'float' });
  let a = await t.where('p1');
  await t.drag(a.left + 100, a.top - 9, -150, 25);
  let c = await t.where('p1');
  assert(Math.abs(c.left - a.left + 150) < 3 && Math.abs(c.top - a.top - 25) < 3, JSON.stringify([a, c]));
  await t.drag(c.left + c.w - 4, c.top + c.h - 4, -120, -80);
  const d = await t.where('p1');
  assert(Math.abs(c.w - d.w - 120) < 3 && Math.abs(c.h - d.h - 80) < 3, JSON.stringify([c, d]));
  ok('floating window moves and resizes');

  await t.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await sleep(300);
  await t.altClick('one');
  await t.site('one');
  const again = await t.where('p2');
  assert(Math.abs(again.left - d.left) < 3 && Math.abs(again.w - d.w) < 3, JSON.stringify([d, again]));
  ok('and comes back in the same place');

  await t.set({ layout: 'right' });
  const pin = async (id) => (await t.viewer(id)).eval(`document.getElementById('pin').click()`);
  const pinned = async (id) => (await t.viewer(id)).eval(`document.getElementById('pin').getAttribute('aria-pressed')`);
  await t.until(async () => (await t.viewer('p2')).eval(`!document.getElementById('pin').hidden`));
  await pin('p2');
  await t.until(async () => await pinned('p2') === 'true');
  await t.altClick('two');
  await t.site('two');
  await t.site('one');
  const [x, y] = [await t.where('p2'), await t.where('p3')];
  assert(Math.abs(x.left - y.left) >= Math.min(x.w, y.w) - 2, 'side by side');
  await t.until(async () => (await t.viewer('p3')).eval(`!document.getElementById('pin').hidden`));
  await pin('p3');
  await t.until(async () => await pinned('p3') === 'true');
  await t.altClick('three');
  await t.site('three');
  await t.altClick('four');
  await t.site('four');
  assert.equal(await t.viewers(), 3);
  await t.until(async () => (await t.viewer('p4')).eval(`!document.getElementById('pin').hidden`));
  await pin('p4');
  await sleep(400);
  assert.equal(await pinned('p4'), 'false');
  ok('pinned previews stay, new links reuse the third, never more than three');

  for (const id of ['p4', 'p3', 'p2']) {
    await (await t.viewer(id)).eval(`document.getElementById('close').click()`);
    await sleep(300);
  }
  assert.equal(await t.viewers(), 0);
  assert.equal((await t.worker.eval('chrome.declarativeNetRequest.getSessionRules()')).length, 0);
  ok('closing the last one removes the header rule');

  await t.set({ perSite: true });
  await t.altClick('one');
  await t.site('one');
  a = await t.where('p5');
  await t.drag(a.left - 2, 300, -150, 0);
  const sizes = await t.worker.eval(`chrome.storage.local.get(['sizes','width'])`);
  assert(sizes.sizes['list.localhost'].width > 60 && !(sizes.width > 60), JSON.stringify(sizes));
  ok('size remembered for one site only');

  await t.set({ mode: 'window', perSite: false });
  await t.altClick('one');
  const info = `chrome.storage.session.get('previewWindow').then((s) => chrome.windows.get(s.previewWindow.id))`;
  await t.until(() => t.worker.eval(info));
  await t.worker.eval(`chrome.storage.session.get('previewWindow').then((s) => chrome.windows.update(s.previewWindow.id, { left: 60, top: 40, width: 700, height: 500 }))`);
  await t.until(() => t.worker.eval(`chrome.storage.local.get('windowBox').then((s) => s.windowBox?.width === 700)`), 'bounds saved');
  await t.worker.eval(`chrome.storage.session.get('previewWindow').then((s) => chrome.windows.remove(s.previewWindow.id))`);
  await sleep(300);
  await t.altClick('two');
  await t.until(() => t.worker.eval(`${info}.then((w) => w.left === 60 && w.top === 40)`), 'window reopened in place'); // the test browser's --window-size overrides its size
  await t.worker.eval(`chrome.storage.session.get('previewWindow').then((s) => chrome.windows.remove(s.previewWindow.id))`);
  await t.set({ windowBox: { left: 90000, top: 90000, width: 700, height: 500 } });
  await t.altClick('one');
  await t.until(() => t.worker.eval(info), 'opens even if the monitor is gone');
  ok('window position is remembered, and a missing monitor is handled');
  await t.worker.eval(`chrome.storage.session.get('previewWindow').then((s) => chrome.windows.remove(s.previewWindow.id))`);

  if (await t.worker.eval('Boolean(chrome.tabs.createSplit)')) {
    await t.set({ mode: 'split' });
    await t.altClick('one');
    const partner = `(async()=>{const me=${t.tab};if(me.splitViewId===-1)return null;return (await chrome.tabs.query({splitViewId:me.splitViewId})).find((x)=>x.id!==me.id)})()`;
    const first = await t.until(() => t.worker.eval(partner), 'split view');
    await t.altClick('two');
    const second = await t.until(() => t.worker.eval(`${partner}.then((p) => p.url.includes('two.') && p)`), 'second in split view');
    assert.equal(first.id, second.id);
    ok('browser split view, reusing the same half');
  } else console.log('skip browser split view: this browser does not have it');

  await t.set({ mode: 'panel', autoWindow: true });
  await t.page.eval(`document.getElementById('three').href = 'http://dead.localhost:1/'`);
  await t.altClick('three');
  await t.until(() => t.worker.eval(`chrome.storage.session.get('previewWindow').then((s) => chrome.windows.get(s.previewWindow.id))`), 'fallback window');
  await t.until(async () => await t.viewers() === 0, 'panel closed');
  ok('a failing site moves to the window automatically');
});
await t.close();
