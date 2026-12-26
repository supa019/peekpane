import http from 'node:http';
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';

// list.localhost lists links; one/two refuse framing.
const server = http.createServer((req, res) => {
  const host = req.headers.host.split(':')[0], port = server.address().port;
  res.setHeader('content-type', 'text/html');
  if (host === 'list.localhost') {
    res.setHeader('content-security-policy', "default-src 'none'"); // strict, like GitHub
    return res.end(`<body><main>${['one', 'two'].map((h) => `<p><a id="${h}" href="http://${h}.localhost:${port}/">${h}</a></p>`).join('')}</main>`);
  }
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('content-security-policy', "frame-ancestors 'none'");
  res.end(`<title>${host}${req.url}</title><a id="in" href="/inner">inner</a>
    <button id="b" onclick="this.textContent='worked'">press</button>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const b = await launch();
const ok = (name) => console.log('ok  ', name);
const frame = (h, p = '/', ms) => b.find((t) => t.type === 'iframe' && t.url === `http://${h}.localhost:${port}${p}`, ms);

try {
  const page = await b.find((t) => t.type === 'page');
  await page.send('Page.navigate', { url: `http://list.localhost:${port}/` });
  await sleep(1500);
  const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
  const rules = () => worker.eval('chrome.declarativeNetRequest.getSessionRules()');
  const box = (id) => page.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+4,y:r.y+r.height/2,right:r.right}})()`);
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const click = async (x, y, modifiers = 0) => {
    for (const t of ['mousePressed', 'mouseReleased']) await mouse(t, x, y, { button: 'left', clickCount: 1, modifiers });
  };
  const key = (k, modifiers = 0) => page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, modifiers });

  await page.eval(`document.getElementById('one').dispatchEvent(new MouseEvent('click',{altKey:true,bubbles:true,cancelable:true})), history.length`);
  await sleep(500);
  assert.equal((await rules()).length, 0);
  ok('a page cannot open previews with fake clicks');
  await page.send('Page.navigate', { url: `http://list.localhost:${port}/` });
  await sleep(1000);

  const one = await box('one');
  await mouse('mouseMoved', one.x, one.y);
  await sleep(400);
  await click(one.right + 14, one.y);
  let site = await frame('one');
  assert(site, 'frame should load');
  ok('hover icon opens a site that forbids framing, on a page with a strict CSP');

  await sleep(500);
  assert.equal(await site.eval(`document.getElementById('b').click(), document.getElementById('b').textContent`), 'worked');
  ok('site scripts run');

  await site.eval(`document.getElementById('in').click()`);
  site = await frame('one', '/inner');
  assert(site);
  await sleep(500);
  assert.equal(await site.eval('document.title'), 'one.localhost/inner');
  ok('navigation inside the preview works');

  const viewer = await b.find((t) => t.url.includes('/viewer.html'));
  assert.equal(await viewer.eval(`document.getElementById('notice').hidden`), true);
  assert.match(await viewer.eval(`document.getElementById('url').textContent`), /inner$/);
  ok('address follows the site');

  const before = await page.eval('history.length');
  await key('ArrowDown', 1);
  assert(await frame('two'));
  assert(!(await b.targets()).some((t) => t.url.includes('one.localhost')));
  assert.equal(await page.eval('history.length') <= before, true);
  ok('Alt+Down shows the next link and unloads the previous site');

  await sleep(500);
  await key('Escape');
  await sleep(500);
  assert.equal((await rules()).length, 0);
  assert(!(await b.targets()).some((t) => t.type === 'iframe'));
  ok('Esc removes the panel, the site and the header rule');

  await worker.eval(`chrome.storage.local.set({mode:'window'})`);
  for (const h of ['one', 'two']) {
    const r = await box(h);
    await click(r.x, r.y, 1);
    assert(await b.find((t) => t.type === 'page' && t.url === `http://${h}.localhost:${port}/`), `window ${h}`);
  }
  assert.equal((await b.targets()).filter((t) => t.type === 'page' && /(one|two)\.localhost/.test(t.url)).length, 1);
  ok('window mode reuses a single window');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await b.close();
  server.close();
}
