// What a previewed site must not be able to do, and what still has to work.
import http from 'node:http';
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';

const server = http.createServer((req, res) => {
  const name = req.headers.host.split('.')[0], port = server.address().port;
  const at = (host, path = '/') => `http://${host}.localhost:${port}${path}`;
  res.setHeader('content-type', 'text/html');
  if (name === 'list') return res.end(`<main><p><a id="shop" href="${at('shop')}">shop</a></p><p><a id="shop2" href="${at('shop', '/2')}">shop2</a></p></main>`);
  if (name === 'bank') res.setHeader('x-frame-options', 'DENY');
  if (req.url === '/away') { res.statusCode = 302; res.setHeader('location', at('bank', '/moved')); return res.end(); }
  if (name === 'bank') return res.end(`<title>bank</title><script>parent.postMessage('bank shown', '*')</script>`);
  res.end(`<title>shop</title><script>addEventListener('message', (e) => { if (e.data === 'bank shown') window.stolen = true; })</script>
    <iframe id="trap" src="${at('bank')}"></iframe><iframe src="${at('open')}"></iframe>
    <a id="link" href="${at('bank', '/link')}">bank</a><a id="away" href="/away">away</a>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const b = await launch();
const ok = (name) => console.log('ok  ', name);
const until = async (test, what) => {
  for (let i = 0; i < 80; i++) { if (await Promise.resolve().then(test).catch(() => null)) return; await sleep(100); }
  throw new Error(`never happened: ${what}`);
};
try {
  const page = await b.find((t) => t.type === 'page');
  await page.send('Page.navigate', { url: `http://list.localhost:${port}/` });
  await sleep(1000);
  const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
  const rules = () => worker.eval('chrome.declarativeNetRequest.getSessionRules()');
  const open = async (id) => {
    const p = await page.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+4,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1, modifiers: 1 });
  };
  const shop = () => b.find((t) => t.type === 'iframe' && t.url.includes('shop.localhost'));
  await open('shop');
  const viewer = await b.find((t) => t.url.includes('/viewer.html'));
  await until(() => viewer.eval(`loaded && url.includes('shop')`), 'shop shown');
  await sleep(500);
  const reload = `(()=>{const t=document.getElementById('trap');t.src=t.src.replace(/\\?.*/, '')+'?again'})()`;
  await (await shop()).eval(reload); // now that the shop's own rule is in place
  await sleep(1200);
  assert.equal(await (await shop()).eval('Boolean(window.stolen)'), false);
  ok('a previewed site cannot embed another site that forbids it');

  await (await shop()).eval(`document.getElementById('link').click()`);
  await until(() => viewer.eval(`loaded && url.endsWith('/link')`), 'bank shown by its link');
  assert.equal(await viewer.eval(`document.getElementById('notice').hidden`), true);
  ok('following a link to that site still works');

  await open('shop2');
  await until(() => viewer.eval(`loaded && url.endsWith('/2')`), 'shop again');
  await sleep(300);
  await (await shop()).eval(`setTimeout(() => { location = document.getElementById('link').href; })`);
  await until(() => viewer.eval(`loaded && url.endsWith('/link')`), 'bank shown by script');
  ok('so does moving there by script');

  await open('shop');
  await until(() => viewer.eval(`loaded && url.includes('shop')`), 'shop once more');
  await sleep(1500);
  await (await shop()).eval(`document.getElementById('away').click()`);
  await until(() => viewer.eval(`!document.getElementById('notice').hidden`), 'notice');
  ok('a refused redirect shows the notice instead of a blank panel');

  assert.equal((await rules()).length, 2);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await until(async () => (await rules()).length === 0, 'rules removed');
  ok('closing removes every header rule');

  const { targetId } = await b.cdp('Target.createTarget', { url: `chrome-extension://${b.extId}/list.html` });
  const list = await b.attach(targetId);
  await until(() => list.eval(`typeof isLocal === 'function'`), 'list page');
  assert.deepEqual(await list.eval(`['192.168.1.1','10.0.0.2','172.20.0.1','router','nas.local','[::1]','127.0.0.1','example.com','10.example.com'].map((h) => isLocal(h))`),
    [true, true, true, true, true, true, true, false, false]);
  ok('link checking leaves local network addresses alone');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
}
await b.close();
server.close();
