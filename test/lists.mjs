// Link list, stars, notes, viewed marks, checks, export, auto-advance, preload.
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openList, check } from './helpers.mjs';
import { sleep } from './browser.mjs';

const t = await openList({ alpha: 'alpha', beta: 'beta', gamma: 'gamma', gone: 'GONE', delta: 'delta' }, { autoSeconds: 1 });
const downloads = mkdtempSync(path.join(tmpdir(), 'peekpane-dl-'));
const key = async (code, modifiers = 0, on = t.page, extra = {}) => {
  const press = (type) => on.send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase(), modifiers, ...extra });
  await press('rawKeyDown');
  await press('keyUp').catch((e) => { if (on === t.page) throw e; }); // the key may have closed what it was pressed in
};
const list = () => t.until(async () => {
  const l = await t.b.find((x) => x.url.endsWith('/list.html') && x.type === 'iframe', 200);
  return await l.eval('!document.body.hidden') && l;
}, 'list open');
const closed = () => t.until(async () => !(await t.b.targets()).some((x) => x.url.endsWith('/list.html') && x.type === 'iframe'), 'list closed');
const rows = (l) => l.eval(`[...document.querySelectorAll('li b')].map((b) => b.textContent).join()`);
const choose = (l, id, value) => l.eval(`(()=>{const el=document.getElementById('${id}');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('${id === 'query' ? 'input' : 'change'}',{bubbles:true}))})()`);
const store = () => t.worker.eval(`chrome.storage.local.get(null).then((s)=>Object.fromEntries(Object.entries(s).filter(([k])=>k.startsWith('link:')).map(([k,v])=>[v.title,v])))`);
const showing = (x, name) => t.until(() => x.eval(`url.includes('${name}') && loaded`), `showing ${name}`);
const marks = async () => JSON.stringify(await t.page.send('DOM.getDocument', { depth: -1, pierce: true })).match(/"nodeValue":"[★✓]"/g)?.map((m) => m.at(-2)).join('') ?? '';

await check(async (ok) => {
  await t.b.cdp('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await key('KeyK', 1);
  let l = await list();
  assert.equal(await rows(l), 'alpha,beta,gamma,gone,delta');
  await choose(l, 'query', 'GAM');
  assert.equal(await rows(l), 'gamma');
  await key('Escape', 0, l, { key: 'Escape' });
  await closed();
  ok('Alt+K lists the links, search narrows them, Esc closes');

  await t.altClick('alpha');
  const x = await t.viewer('p1');
  await showing(x, 'alpha');
  await t.until(async () => (await store()).alpha?.seen);
  await t.until(async () => await marks() === '✓', 'viewed mark');
  assert.equal(await t.page.eval(`document.getElementById('alpha').attributes.length + document.getElementById('alpha').childElementCount`), 3); // id, href, outline
  await x.eval(`document.getElementById('star').click()`);
  await t.until(async () => await marks() === '★', 'star mark');
  await x.eval(`document.querySelector('[data-tool="note"]').click(); document.getElementById('noteText').value='=nice "work"'; document.getElementById('noteBox').requestSubmit()`);
  await t.until(async () => (await store()).alpha.note === '=nice "work"');
  assert.match((await store()).alpha.from, /list\.localhost/);
  ok('star, note and viewed mark, with nothing added to the page\'s own link');

  await x.eval(`document.querySelector('[data-tool="list"]').click()`);
  l = await list();
  await choose(l, 'filter', 'new');
  assert.equal(await rows(l), 'beta,gamma,gone,delta');
  await l.eval(`document.querySelectorAll('.open')[1].click()`);
  await closed();
  await showing(x, 'gamma');
  assert.equal(await x.eval(`document.getElementById('count').textContent`), '2 / 4');
  await x.eval(`document.getElementById('prev').click()`);
  await showing(x, 'beta');
  await key('KeyK', 1);
  l = await list();
  assert.equal(await rows(l), 'gone,delta');
  ok('filter to links not viewed; Next and Previous follow the filtered list');

  await choose(l, 'filter', 'all');
  await l.eval(`document.getElementById('check').click()`);
  await t.until(() => l.eval(`document.getElementById('status').textContent.startsWith('Checked 5 of 5, 1 ')`), 'checked');
  await choose(l, 'filter', 'broken');
  assert.equal(await l.eval(`document.querySelector('li').innerText.replace(/\\s+/g,' ')`).then((s) => /gone.*Not found/.test(s)), true);
  ok('dead-link check finds the missing site only');

  await choose(l, 'filter', 'star');
  await l.eval(`document.getElementById('csv').click()`);
  const csv = path.join(downloads, 'peekpane-links.csv');
  await t.until(() => existsSync(csv), 'csv');
  await sleep(200);
  assert.match(readFileSync(csv, 'utf8'), /\r\n"alpha","http:\/\/alpha[^"]+","Yes","'=nice ""work""","\d{4}-\d\d-\d\d","Works","http:\/\/list/);
  await sleep(500);
  await l.eval(`document.getElementById('markdown').click()`);
  const md = path.join(downloads, 'peekpane-links.md');
  await t.until(() => existsSync(md), 'markdown');
  await sleep(200);
  assert.match(readFileSync(md, 'utf8'), /\n- ⭐ \[alpha\]\(http:\/\/alpha\S+\): =nice "work"\n$/);
  ok('export to CSV and Markdown');

  await l.eval(`document.querySelector('.icon[aria-label^="Star"]').click()`);
  await t.until(() => l.eval(`document.querySelector('.icon[aria-label^="Star"]').getAttribute('aria-pressed') === 'false'`));
  await l.eval(`document.querySelector('.icon[aria-label^="Star"]').click()`);
  await t.until(async () => (await store()).alpha.star);
  await choose(l, 'query', 'delta.localhost:' + t.port);
  await choose(l, 'filter', 'all');
  assert.equal(await l.eval(`document.getElementById('extra').textContent`), `Search DuckDuckGo for “delta.localhost:${t.port}”`.replace(/^/, `Open delta.localhost:${t.port}`));
  await choose(l, 'query', `http://delta.localhost:${t.port}/typed`);
  await l.eval(`document.querySelector('#extra button').click()`);
  await showing(x, 'typed');
  ok('open a typed address');

  await t.page.eval(`getSelection().selectAllChildren(document.getElementById('beta'))`);
  await key('KeyK', 1);
  l = await list();
  assert.equal(await l.eval(`document.getElementById('query').value + '|' + document.querySelector('.first').textContent`), 'beta|Search DuckDuckGo for “beta”');
  await l.eval(`document.getElementById('close').click()`);
  await closed();
  assert.equal(await t.worker.eval(`peekSearchUrl('duckduckgo', 'a&b c')`), 'https://duckduckgo.com/?q=a%26b%20c');
  ok('selected text is ready to search');

  await t.set({ preload: true });
  await t.altClick('alpha');
  await showing(x, 'alpha');
  const early = await t.site('beta');
  await early.eval('window.kept = true');
  assert.equal(await x.eval(`document.querySelectorAll('#holder iframe').length`), 2);
  assert.equal((await store()).beta.seen < (await store()).alpha.seen, true);
  await x.eval(`document.getElementById('next').click()`);
  await showing(x, 'beta');
  assert.equal(await early.eval('window.kept'), true);
  assert.equal(await x.eval(`document.getElementById('notice').hidden && !document.body.classList.contains('loading') && frame.style.visibility === ''`), true);
  ok('next link loads early and is shown without loading again');
  await t.set({ preload: false });

  await x.eval(`document.querySelector('[data-tool="auto"]').click()`);
  await showing(x, 'delta');
  await t.until(() => x.eval(`document.getElementById('auto').hidden`), 'auto stops at the end');
  ok('auto-advance moves through the list and stops at the end');

  await t.page.eval(`{const f=document.createElement('iframe');f.src='chrome-extension://${t.b.extId}/list.html';document.body.append(f)}`);
  await sleep(1000);
  const fake = await t.b.find((q) => q.url.endsWith('/list.html'));
  assert.equal(await fake.eval('document.body.hidden && !document.querySelector("li")'), true);
  await t.page.eval(`document.querySelector('iframe').remove()`);
  ok('a page that embeds the list itself sees nothing');

  const { targetId } = await t.b.cdp('Target.createTarget', { url: `chrome-extension://${t.b.extId}/list.html` });
  const own = await t.b.attach(targetId);
  await t.until(() => own.eval('Boolean(document.querySelector("li"))'), 'saved rows');
  assert.equal(await rows(own), 'alpha');
  const options = await t.b.attach((await t.b.cdp('Target.createTarget', { url: `chrome-extension://${t.b.extId}/options.html` })).targetId);
  await t.until(() => options.eval(`document.getElementById('viewedCount')?.textContent.startsWith('6 ')`), 'viewed count');
  await options.eval(`window.confirm = () => true; document.getElementById('clearViewed').click()`);
  await t.until(async () => Object.keys(await store()).join() === 'alpha' && !(await store()).alpha.seen);
  assert.equal((await store()).alpha.note, '=nice "work"');
  ok('saved links page; clearing viewed marks keeps stars and notes');

  await t.set({ ui: 'basic' });
  await t.until(async () => await marks() === '', 'marks gone');
  await t.page.send('Page.bringToFront');
  await key('KeyK', 1);
  await sleep(500);
  assert.equal((await t.b.targets()).some((q) => q.url.endsWith('/list.html') && q.type === 'iframe'), false);
  ok('Basic mode shows no marks and no list');
});
await t.close();
rmSync(downloads, { recursive: true, force: true });
