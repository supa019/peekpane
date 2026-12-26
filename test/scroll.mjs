// Scrolling over the panel must never move the page behind it.
// Pass a URL to try a real site: node test/scroll.mjs https://example.com
import http from 'node:http';
import assert from 'node:assert/strict';
import { launch, sleep } from './browser.mjs';

const real = process.argv[2];
const bodies = {
  short: '<h1>nothing to scroll</h1>',
  tall: '<div style="height:3000px">tall</div>',
  inner: '<style>body{margin:0;overflow:hidden}</style><div id="box" style="height:100vh;overflow:auto"><div style="height:3000px">inner</div></div>',
  // Scrolls itself from wheel events, like smooth-scroll libraries do.
  custom: '<style>body{overflow:hidden}</style><script>window.moved=0;addEventListener("wheel",e=>{e.preventDefault();moved+=e.deltaY},{passive:false})</script>custom',
  nested: '<iframe src="/child" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'
};
const server = http.createServer((req, res) => {
  const name = req.headers.host.split('.')[0], port = server.address().port;
  res.setHeader('content-type', 'text/html');
  if (name !== 'list') return res.end(`<!DOCTYPE html>${req.url === '/child' ? 'child' : bodies[name]}`);
  const links = Object.keys(bodies).map((n) => [n, `http://${n}.localhost:${port}/`]);
  if (real) links.push(['real', real]);
  res.end(`<!DOCTYPE html><main style="height:9000px;padding-top:1500px">${links.map(([n, u]) => `<p><a id="${n}" href="${u}">${n}</a></p>`).join('')}</main>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const b = await launch();
try {
  const page = await b.find((t) => t.type === 'page');
  await page.send('Page.navigate', { url: `http://list.localhost:${server.address().port}/` });
  await sleep(1200);
  await page.eval('scrollTo(0, 1300)');
  await sleep(300);
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const wheel = async (deltaY, y = 400) => {
    await mouse('mouseWheel', 1100, y, { deltaX: 0, deltaY });
    await sleep(900); // let smooth scrolling and wheel latching finish
  };
  const check = async (name, what) => {
    const y = await page.eval('scrollY');
    const good = y === 1300;
    console.log(good ? 'ok  ' : 'FAIL', `${name}: ${what}${good ? '' : ` (page moved to ${y})`}`);
    if (!good) process.exitCode = 1;
    await page.eval('scrollTo({top:1300,behavior:"instant"})');
  };
  for (const name of real ? ['real'] : Object.keys(bodies)) {
    const p = await page.eval(`(()=>{const r=document.getElementById('${name}').getBoundingClientRect();return {x:r.x+4,y:r.y+r.height/2}})()`);
    for (const t of ['mousePressed', 'mouseReleased']) await mouse(t, p.x, p.y, { button: 'left', clickCount: 1, modifiers: 1 });
    const host = real ? new URL(real).host : `${name}.localhost`;
    const findSite = () => b.find((t) => t.type === 'iframe' && t.url.includes(host) && !t.url.endsWith('/child'));
    assert(await findSite(), `${name} loads`);
    await sleep(real ? 6000 : 700);
    const site = await findSite();
    if (real) console.log(await site.eval(`JSON.stringify({content:document.documentElement.scrollHeight,view:innerHeight})`));
    await wheel(300);
    await check(name, 'scroll down');
    if (name === 'tall') assert(await site.eval('scrollY') > 0, 'the site itself scrolls');
    if (name === 'inner') assert(await site.eval('box.scrollTop') > 0, 'the inner area scrolls');
    if (name === 'custom') assert(await site.eval('moved') > 0, 'custom scrolling works');
    await wheel(6000);
    await wheel(600);
    await check(name, 'scroll past the end');
    await wheel(-9000);
    await wheel(-600);
    await check(name, 'scroll past the top');
  }
  await wheel(400, 20);
  await check('toolbar', 'scroll');
} catch (e) {
  console.error('FAIL', e);
  process.exitCode = 1;
} finally {
  await b.close();
  server.close();
}
