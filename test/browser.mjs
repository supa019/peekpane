// Minimal DevTools driver: starts a throwaway browser profile with the
// extension loaded. No dependencies. Set BROWSER to use another Chromium.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXT = fileURLToPath(new URL('../extension', import.meta.url));
const BROWSER = process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ everywhere = true, extension = true, args = [] } = {}) {
  const profile = mkdtempSync(path.join(tmpdir(), 'peekpane-'));
  const proc = spawn(BROWSER, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    `--user-data-dir=${profile}`, '--no-first-run',
    // Edge signs new profiles in to the Windows account; keep tests out of its sync.
    '--disable-sync', '--window-size=1500,850', ...args, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0, buf = '';
  const waiting = new Map();
  proc.stdio[4].setEncoding('utf8').on('data', (d) => {
    buf += d;
    const parts = buf.split('\0');
    buf = parts.pop();
    for (const p of parts) {
      const m = JSON.parse(p), w = waiting.get(m.id);
      if (!w) continue;
      waiting.delete(m.id);
      m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result);
    }
  });
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    setTimeout(() => waiting.delete(id) && reject(new Error(`timeout: ${method}`)), 30000).unref();
    proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
  const extId = extension && (await cdp('Extensions.loadUnpacked', { path: EXT })).id;
  const targets = async () => (await cdp('Target.getTargets', { filter: [{}] })).targetInfos;
  const sessions = new Map();
  async function attach(targetId) {
    if (!sessions.has(targetId)) {
      sessions.set(targetId, (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId);
    }
    const s = sessions.get(targetId);
    return {
      send: (m, p) => cdp(m, p, s),
      eval: async (expression) => {
        const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
        return r.result.value;
      }
    };
  }
  async function find(test, ms = 15000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) {
      const t = (await targets()).find(test);
      if (t) return attach(t.targetId);
    }
    return null;
  }
  async function close() {
    const gone = new Promise((r) => proc.once('exit', r));
    cdp('Browser.close').catch(() => {}); // it may exit without answering
    await Promise.race([gone, sleep(5000)]);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
  }
  if (extension && everywhere) {
    const worker = await find((t) => t.type === 'service_worker' && t.url.includes(extId));
    // The worker is listed slightly before its APIs exist.
    for (let i = 0; i < 100 && !await worker.eval('Boolean(globalThis.chrome?.storage)'); i++) await sleep(50);
    await worker.eval('chrome.storage.local.set({ everywhere: true })');
  }
  return { cdp, targets, find, attach, extId, close };
}
