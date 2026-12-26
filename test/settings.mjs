import http from 'node:http';
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  res.end(req.headers.host.startsWith('list.')
    ? `<main><p><a id="live" href="http://live.localhost:${server.address().port}/">live</a></p>
       <p><a id="dead" href="http://dead.localhost:1/">dead</a></p></main>` : '<h1>live</h1>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const b = await launch();
const ok = (name) => console.log('ok  ', name);
try {
  const page = await b.find((t) => t.type === 'page');
  await page.send('Page.navigate', { url: `http://list.localhost:${server.address().port}/` });
  await sleep(1500);
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const at = (id) => page.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+4,y:r.y+r.height/2}})()`);
  const altClick = async (id) => {
    const p = await at(id);
    for (const t of ['mousePressed', 'mouseReleased']) await mouse(t, p.x, p.y, { button: 'left', clickCount: 1, modifiers: 1 });
  };
  const isViewer = (t) => t.url.includes('/viewer.html');
  const viewerOpen = async () => (await b.targets()).some(isViewer);

  await altClick('dead');
  const viewer = await b.find(isViewer);
  await sleep(4000);
  assert.equal(await viewer.eval(`document.getElementById('notice').hidden`), false);
  ok('a dead link shows the notice');

  const width = await viewer.eval('innerWidth');
  const pageWidth = await page.eval('innerWidth');
  const edge = await page.eval('document.documentElement.clientWidth') - width;
  await mouse('mouseMoved', edge - 2, 300);
  await mouse('mousePressed', edge - 2, 300, { button: 'left', buttons: 1, clickCount: 1 });
  await mouse('mouseMoved', edge - 200, 300, { button: 'left', buttons: 1 });
  await mouse('mouseReleased', edge - 200, 300, { button: 'left', clickCount: 1 });
  await sleep(600);
  const wider = await viewer.eval('innerWidth');
  assert(wider > width + 120, `${width} -> ${wider} of ${pageWidth}`);
  ok('dragging the edge resizes the panel');

  await viewer.eval(`document.getElementById('close').click()`);
  await sleep(500);
  assert.equal(await viewerOpen(), false);
  ok('close button works');

  // Settings through the real popup page.
  const { targetId } = await b.cdp('Target.createTarget', { url: `chrome-extension://${b.extId}/popup.html` });
  const popup = await b.attach(targetId);
  await sleep(800);
  await popup.eval(`(()=>{const t=document.querySelector('[data-key=trigger]');t.value='hover';t.dispatchEvent(new Event('change'))})()`);
  await sleep(300);
  await b.cdp('Target.closeTarget', { targetId });
  const live = await at('live');
  await mouse('mouseMoved', 5, 400);
  await mouse('mouseMoved', live.x, live.y);
  assert(await b.find((t) => t.type === 'iframe' && t.url.includes('live.localhost')));
  ok('popup setting takes effect: hover opens the preview');

  const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
  await worker.eval(`chrome.storage.local.set({ sites: { 'list.localhost': false } })`);
  await sleep(500);
  assert.equal(await viewerOpen(), false);
  await mouse('mouseMoved', 5, 400);
  await mouse('mouseMoved', live.x, live.y);
  await sleep(1200);
  assert.equal(await viewerOpen(), false);
  ok('disabling a site closes and stops previews there');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await b.close();
  server.close();
}
