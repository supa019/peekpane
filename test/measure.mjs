// Measures what PeekPane costs. Run alone, on an otherwise idle computer:
//   node test/measure.mjs load     time added to loading a page with 2,000 links
//   node test/measure.mjs memory   stepping through ten real sites (needs internet)
//   node test/measure.mjs memory tabs   the same ten sites as tabs
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { launch, sleep } from './browser.mjs';

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

async function load() {
  const links = Array.from({ length: 2000 }, (_, i) => `<li><a href="https://site-${i}.example/">Portfolio ${i}</a> [Developer]</li>`).join('');
  const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end(`<title>list</title><main><ul>${links}</ul></main>`); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const setups = {
    'no extension': null,
    'installed, off': { everywhere: false },
    'Basic, on': { everywhere: true },
    'Advanced, on': { everywhere: true, ui: 'advanced' },
    'Advanced, on, 500 links viewed': { everywhere: true, ui: 'advanced', viewed: 500 }
  };
  let base;
  for (const [name, settings] of Object.entries(setups)) {
    const b = await launch({ extension: Boolean(settings), everywhere: false });
    if (settings) {
      const { viewed = 0, ...rest } = settings;
      for (let i = 0; i < viewed; i++) rest[`link:site-${i}.example`] = { url: `https://site-${i}.example/`, title: 'x', seen: 1 };
      const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
      for (let i = 0; i < 100 && !await worker.eval('Boolean(globalThis.chrome?.storage)'); i++) await sleep(50);
      await worker.eval(`chrome.storage.local.set(${JSON.stringify(rest)})`);
      await sleep(800);
    }
    const page = await b.find((t) => t.type === 'page');
    await page.send('Performance.enable');
    const read = async () => Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const work = [];
    for (let i = 0; i < 12; i++) {
      await page.send('Page.navigate', { url: 'about:blank' });
      await sleep(150);
      const before = await read();
      await page.send('Page.navigate', { url });
      await sleep(900); // includes work PeekPane does after the page has loaded
      const after = await read();
      work.push((after.TaskDuration - before.TaskDuration) * 1000);
    }
    const ms = median(work.slice(2)); // the first loads warm up the caches
    base ??= ms;
    console.log(`${name.padEnd(32)} ${ms.toFixed(0)} ms of page work (+${(ms - base).toFixed(0)})`);
    await b.close();
  }
  server.close();
}

async function memory(way) {
  const b = await launch();
  const used = async () => {
    const ids = (await b.cdp('SystemInfo.getProcessInfo')).processInfo.map((p) => p.id);
    const quiet = { stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 };
    const total = process.platform === 'win32'
      ? execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-c', `(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum; exit 0`], quiet)
      : execFileSync('sh', ['-c', `ps -o rss= -p ${ids.join(',')} | awk '{s+=$1} END {print s*1024}'`], quiet);
    return Number(total) / 1048576;
  };
  const until = async (test) => { for (let i = 0; i < 25; i++) { if (await Promise.resolve().then(test).catch(() => 0)) return; await sleep(150); } };
  const page = await b.find((t) => t.type === 'page');
  await page.send('Page.navigate', { url: 'https://github.com/emmabostian/developer-portfolios' });
  await until(() => page.eval(`document.querySelectorAll('article a').length > 500`));
  await sleep(4000);
  const worker = await b.find((t) => t.type === 'service_worker' && t.url.includes(b.extId));
  const sites = await page.eval(`[...document.querySelectorAll('article li > a')].filter((a) => a.hostname !== location.hostname).slice(0, 10).map((a) => a.href)`);
  const start = await used();
  const report = async (what) => console.log(`${what.padEnd(44)} +${(await used() - start).toFixed(0)} MB`);
  if (way === 'tabs') {
    for (const site of sites) await b.cdp('Target.createTarget', { url: site });
    await sleep(5000);
    await report('10 sites as tabs, just opened');
    await sleep(25000);
    await report('10 sites as tabs, 25 seconds later');
  } else {
    await worker.eval(`(async () => { const [t] = await chrome.tabs.query({ url: 'https://github.com/*' }); await toPage(t.id, { type: 'menu', url: ${JSON.stringify(sites[0])} }); })()`);
    const viewer = await b.find((t) => t.url.includes('/viewer.html'));
    for (const [i, site] of sites.entries()) {
      if (i) await viewer.eval(`show({ url: ${JSON.stringify(site)}, index: 0, total: 1 })`);
      await until(() => viewer.eval('loaded'));
      await sleep(1000);
    }
    // The browser keeps a closed site's process for a few seconds.
    await report('PeekPane, right after stepping through 10');
    await sleep(25000);
    await report('PeekPane on the 10th site, 25 seconds later');
  }
  await b.close();
}

await (process.argv[2] === 'memory' ? memory(process.argv[3]) : load());
