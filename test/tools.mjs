import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openList, check } from './helpers.mjs';
import { sleep } from './browser.mjs';

const para = `<p>${'Plain words that make up a readable paragraph. '.repeat(6)}</p>`;
const t = await openList({
  article: `<nav>MENU</nav><article><h1>Story</h1>${para.repeat(12)}<script>window.x=1</script><a href="javascript:alert(1)" onclick="alert(1)">bad</a></article><aside>ADVERT</aside>`,
  tall: `<div style="height:4000px;background:linear-gradient(red,blue)">tall</div>`,
  longer: `<div style="height:9000px">longer</div>`,
  video: `<div style="transform:scale(.5);overflow:hidden"><video width="640" height="360"></video></div>`,
  pic: '',
  plain: `<h1>short</h1><a id="next" href="http://other.localhost:PORT/">other site</a>`,
  other: 'other'
});
const downloads = mkdtempSync(path.join(tmpdir(), 'peekpane-dl-'));
await check(async (ok) => {
  const v = async (id) => { const x = await t.viewer(id); await t.until(() => x.eval(`!document.getElementById('more').hidden && frameId !== undefined || Boolean(document.querySelector('#holder img'))`), 'viewer ready'); return x; };
  const tool = (x, name) => x.eval(`document.querySelector('[data-tool="${name}"]').click()`);
  const on = (x, name) => x.eval(`document.querySelector('[data-tool="${name}"]').getAttribute('aria-pressed')`);

  await t.altClick('article');
  let site = await t.site('article');
  let x = await v('p1');
  await tool(x, 'reader');
  await t.until(async () => await on(x, 'reader') === 'true');
  assert.equal(await site.eval(`document.querySelectorAll('peek-reader').length`), 1);
  const tree = JSON.stringify(await site.send('DOM.getDocument', { depth: -1, pierce: true }));
  const reader = tree.slice(tree.indexOf('PEEK-READER'));
  assert(reader.includes('readable paragraph') && !/ADVERT|MENU|onclick|javascript:|window\.x/.test(reader));
  await tool(x, 'reader');
  await t.until(async () => await on(x, 'reader') === 'false');
  assert.equal(await site.eval(`document.querySelectorAll('peek-reader').length`), 0);
  ok('reader keeps the article, drops clutter and scripts, and turns off again');

  await x.eval(`navigator.clipboard.writeText = async (text) => { window.copied = text; }`);
  await tool(x, 'copy');
  await sleep(100);
  assert.match(await x.eval('window.copied'), /^http:\/\/article\.localhost:\d+\/\?keep=1$/);
  ok('copy link');

  await t.altClick('tall');
  site = await t.site('tall');
  await t.until(async () => (await v('p1')).eval(`frameId !== undefined && url.includes('tall')`));
  await t.b.cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await tool(x, 'screenshot');
  const file = await t.until(() => readdirSync(downloads).find((f) => f.endsWith('.png')), 'screenshot file');
  await sleep(200);
  const png = readFileSync(path.join(downloads, file));
  const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const stage = await x.eval(`[document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight]`);
  assert(Math.abs(size[0] - stage[0]) <= 2 && Math.abs(size[1] - stage[1]) <= 2, JSON.stringify([size, stage]));
  if (process.argv[2]) (await import('node:fs')).copyFileSync(path.join(downloads, file), process.argv[2]);
  ok(`screenshot of just the site (${file})`);

  await x.eval(`document.getElementById('pin').click()`);
  await t.until(() => x.eval(`document.getElementById('pin').getAttribute('aria-pressed') === 'true'`));
  await t.altClick('longer');
  const second = await t.site('longer');
  const y = await v('p2');
  await tool(x, 'sync');
  await t.until(async () => await on(y, 'sync') === 'true');
  await sleep(400);
  await site.eval(`scrollTo({ top: (document.scrollingElement.scrollHeight - innerHeight) / 2, behavior: 'instant' })`);
  const half = `scrollY / (document.scrollingElement.scrollHeight - innerHeight)`;
  await t.until(async () => Math.abs(await second.eval(half) - 0.5) < 0.02, 'second follows');
  await second.eval(`scrollTo({ top: 0, behavior: 'instant' })`);
  await t.until(async () => await site.eval('scrollY') === 0, 'first follows back');
  await y.eval(`document.getElementById('close').click()`);
  ok('sync scrolling works both ways');

  await x.eval(`document.getElementById('close').click()`);
  await sleep(300);
  await t.altClick('video');
  site = await t.site('video');
  x = await v('p3');
  await tool(x, 'video');
  await t.until(async () => await on(x, 'video') === 'true');
  assert.deepEqual(await site.eval(`(()=>{const r=document.querySelector('video').getBoundingClientRect();return [r.x,r.y,r.width===innerWidth||r.width===document.documentElement.clientWidth,r.height===innerHeight]})()`), [0, 0, true, true]);
  await tool(x, 'video');
  await t.until(async () => await on(x, 'video') === 'false');
  assert.equal(await site.eval(`document.querySelector('video').getBoundingClientRect().width`), 320);
  ok('video focus fills the preview and restores the page');

  await t.altClick('pic');
  await t.until(() => x.eval(`document.querySelector('#holder img')?.naturalWidth === 1 && !document.body.classList.contains('loading')`));
  await x.eval(`document.querySelector('#holder img').dispatchEvent(new WheelEvent('wheel', { deltaY: -400, clientX: 300, clientY: 300 }))`);
  assert.match(await x.eval(`document.querySelector('#holder img').style.transform`), /scale\(2\.7/);
  assert.equal(await x.eval(`document.getElementById('notice').hidden`), true);
  ok('image viewer zooms');

  await t.altClick('plain');
  site = await t.site('plain');
  await t.until(() => x.eval(`url.includes('plain') && frameId !== undefined`));
  await site.eval(`history.pushState({}, '', '/inside')`);
  const before = await t.page.eval('location.href');
  await x.eval(`document.getElementById('back').click()`);
  await t.until(() => site.eval(`location.pathname === '/'`), 'back within a site');
  await site.eval(`document.getElementById('next').click()`);
  await t.site('other');
  await t.until(() => x.eval(`url.includes('other')`));
  await x.eval(`document.getElementById('back').click()`);
  await t.site('plain');
  await t.until(() => x.eval(`url.includes('plain')`));
  await x.eval(`document.getElementById('back').click()`);
  await sleep(500);
  assert.equal(await t.page.eval('location.href'), before);
  await x.eval(`document.getElementById('forward').click()`);
  await t.site('other');
  ok('back and forward, across sites, without moving your own page');
});
await t.close();
rmSync(downloads, { recursive: true, force: true });
