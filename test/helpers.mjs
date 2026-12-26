// A page of links in Advanced mode, with shortcuts for driving it.
import http from 'node:http';
import { launch, sleep } from './browser.mjs';

export async function openList(sites, settings = {}) {
  const server = http.createServer((req, res) => {
    const name = req.headers.host.split('.')[0];
    const p = server.address().port;
    if (req.url.startsWith('/pic.png')) {
      res.setHeader('content-type', 'image/png');
      return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (sites[name] === 'GONE') res.statusCode = 404;
    if (name !== 'list') return res.end(`<!DOCTYPE html><title>${name}</title>${sites[name]?.replaceAll('PORT', p) ?? ''}`);
    res.end(`<!DOCTYPE html><body style="margin:20px"><main>${Object.keys(sites).map((n) => `<p><a id="${n}" href="http://${n}.localhost:${p}/${n === 'pic' ? 'pic.png' : '?utm_source=x&keep=1&fbclid=2'}">${n}</a></p>`).join('')}</main>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await launch();
  const until = async (test, what) => {
    for (let i = 0; i < 80; i++) {
      const value = await Promise.resolve().then(test).catch(() => null);
      if (value) return value;
      await sleep(100);
    }
    throw new Error(`never happened: ${what ?? test}`);
  };
  const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
  const set = async (s) => { await worker.eval(`chrome.storage.local.set(${JSON.stringify(s)})`); await sleep(350); };
  await set({ ui: 'advanced', ...settings });
  const page = await b.find((t) => t.type === 'page' && t.url === 'about:blank');
  await page.send('Page.navigate', { url: `http://list.localhost:${server.address().port}/` });
  await sleep(1000);
  const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const altClick = async (id) => {
    const p = await page.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+4,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, p.x, p.y, { button: 'left', clickCount: 1, modifiers: 1 });
  };
  const drag = async (x, y, dx, dy) => {
    await mouse('mouseMoved', x, y);
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
    await mouse('mouseMoved', x + dx, y + dy, { button: 'left', buttons: 1 });
    await mouse('mouseReleased', x + dx, y + dy, { button: 'left', clickCount: 1 });
    await sleep(400);
  };
  const tab = `(await chrome.tabs.query({url:'http://list.localhost/*'}))[0]`;
  const viewer = (id) => until(() => b.find((t) => t.url.endsWith(`viewer.html#${id}`), 200), `viewer ${id}`);
  const site = (name) => until(() => b.find((t) => t.type === 'iframe' && t.url.includes(`${name}.localhost`), 200), `site ${name}`);
  const viewers = async () => (await b.targets()).filter((t) => t.url.includes('/viewer.html')).length;
  const where = async (id) => {
    const at = await worker.eval(`(async()=>toPage(${tab}.id,{type:'command',command:'where',pane:'${id}'}))()`);
    const size = await (await viewer(id)).eval('({w:innerWidth,h:innerHeight})');
    return { ...at, ...size };
  };
  return { b, page, worker, set, mouse, altClick, drag, tab, viewer, site, viewers, where, until, port: server.address().port,
    async close() { await b.close(); server.close(); } };
}

export async function check(run) {
  try { await run((name) => console.log('ok  ', name)); }
  catch (e) { console.error('FAIL', e); process.exitCode = 1; }
}
