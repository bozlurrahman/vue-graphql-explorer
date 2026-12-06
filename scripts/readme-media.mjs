// Records the README media from the Vue 3 playground and the demo server: `npm run media`.
// Needs Google Chrome (or Chromium) and ffmpeg on PATH; CHROME=/path/to/chrome picks another browser.
// Writes docs/media/explorer.gif and four PNG screenshots. Uses the Chrome DevTools protocol over `ws`,
// so no browser automation package is needed. Only demo data is shown: no project URLs, no real headers.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'media');
const app = join(root, 'playground', 'vue3');
const SERVER_PORT = 4000;
const APP_PORT = 5199;
const CDP_PORT = 9333;
const WIDTH = 1280;
const HEIGHT = 800;
const FPS = 12;

const work = mkdtempSync(join(tmpdir(), 'readme-media-'));
const children = [];
let current = null; // page being recorded, for the failure screenshot
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function stop() {
  const running = children.filter(child => child.exitCode === null && child.signalCode === null);
  children.length = 0;
  await Promise.all(running.map(child => new Promise(resolve => child.once('exit', resolve).kill())));
  // Chrome's helper processes can still write to the profile for a moment after the browser exits.
  await sleep(500);
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    console.warn(`Could not remove ${work}`);
  }
}
process.on('SIGINT', () => stop().then(() => process.exit(130)));

function requireTool(cmd) {
  if (spawnSync(cmd, ['-version'], { stdio: 'ignore' }).error) throw new Error(`${cmd} not found on PATH.`);
}

async function waitForHttp(url, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function start(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { stdio: 'ignore', ...opts });
  children.push(child);
  return child;
}

// --- Chrome DevTools protocol -------------------------------------------------------------------------------

class Page {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.on('message', data => {
      const msg = JSON.parse(data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  async eval(fn, ...args) {
    const expression = `(${fn})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  // Centre of the smallest visible element under `scope` whose own text is `text` (or of `scope` itself).
  async locate(scope, text, timeout = 5000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const box = await this.eval(
        (scope, text) => {
          const visible = el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
          };
          const scopes = [...document.querySelectorAll(scope)].filter(visible);
          let el = null;
          if (text === null) el = scopes[0];
          else {
            for (const s of scopes) {
              const hits = [...s.querySelectorAll('*')].filter(
                e => visible(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim() === text),
              );
              if (hits.length) {
                el = hits[0];
                break;
              }
            }
          }
          if (!el) return null;
          el.scrollIntoView({ block: 'nearest' });
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        },
        scope,
        text,
      );
      if (box) return box;
      await sleep(100);
    }
    throw new Error(`Not found: ${scope} ${text ?? ''}`);
  }

  // Moves the fake cursor to (x, y) in small steps, so the GIF shows where the click goes.
  async moveTo(x, y) {
    const from = this.cursor ?? { x: WIDTH / 2, y: HEIGHT / 2 };
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const cx = from.x + ((x - from.x) * i) / steps;
      const cy = from.y + ((y - from.y) * i) / steps;
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
      await this.eval(
        (x, y) => {
          const c = document.getElementById('__cursor');
          c.style.transform = `translate(${x}px, ${y}px)`;
        },
        cx,
        cy,
      );
      await sleep(25);
    }
    this.cursor = { x, y };
  }

  async click(scope, text = null) {
    const { x, y } = await this.locate(scope, text);
    await this.moveTo(x, y);
    await this.eval(() => document.getElementById('__cursor').classList.add('down'));
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(120);
    await this.eval(() => document.getElementById('__cursor').classList.remove('down'));
    await sleep(350);
  }

  // Types like a person: one character at a time.
  async type(text, delay = 70) {
    for (const ch of text) {
      await this.send('Input.insertText', { text: ch });
      await sleep(delay);
    }
  }

  async key(key, code, keyCode, modifiers = 0) {
    const base = { key, code, windowsVirtualKeyCode: keyCode, modifiers };
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(150);
  }

  async shot(name) {
    await this.eval(() => (document.getElementById('__cursor').style.display = 'none'));
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, name), Buffer.from(data, 'base64'));
    await this.eval(() => (document.getElementById('__cursor').style.display = ''));
    console.log(`  docs/media/${name}`);
  }
}

const CURSOR = `
  const c = document.createElement('div');
  c.id = '__cursor';
  c.style.cssText = 'position:fixed;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;' +
    'background:rgba(225,0,152,.35);border:2px solid #e10098;z-index:2147483647;pointer-events:none;' +
    'transform:translate(${WIDTH / 2}px,${HEIGHT / 2}px);transition:background .1s';
  const s = document.createElement('style');
  s.textContent = '#__cursor.down{background:rgba(225,0,152,.8)}';
  document.head.append(s);
  document.body.append(c);
`;

// A fresh page with empty storage, so every run starts from the same state.
async function openPage(browserWs) {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((resolve, reject) => ws.once('open', resolve).once('error', reject));
  const page = new Page(ws);
  page.browserWs = browserWs;
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  return page;
}

async function load(page) {
  const loaded = new Promise(resolve => page.on('Page.loadEventFired', resolve));
  await page.send('Page.navigate', { url: `http://localhost:${APP_PORT}/` });
  await loaded;
  await page.eval(() => localStorage.clear());
  const reloaded = new Promise(resolve => page.on('Page.loadEventFired', resolve));
  await page.send('Page.reload', { ignoreCache: true });
  await reloaded;
  await page.send('Runtime.evaluate', { expression: CURSOR });
  await page.locate('.graphiql-query-editor', null, 15000);
  // The schema loads after the first paint; the explorer button works once it is there.
  await sleep(1200);
  page.cursor = null;
}

// Replaces the query editor content.
async function setQuery(page, text) {
  await page.click('.graphiql-query-editor .se-textarea');
  await page.key('a', 'KeyA', 65, 2);
  await page.send('Input.insertText', { text });
  await sleep(300);
}

// --- Scenes ---------------------------------------------------------------------------------------------------

async function recordHero(page) {
  const frames = join(work, 'frames');
  mkdirSync(frames);
  let n = 0;
  let last = null;
  page.on('Page.screencastFrame', ({ data, sessionId }) => {
    last = data;
    page.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  // Sample the latest frame at a fixed rate, so the GIF keeps real time even when Chrome sends no new frame.
  const timer = setInterval(() => {
    if (last) writeFileSync(join(frames, `${String(n++).padStart(5, '0')}.jpg`), Buffer.from(last, 'base64'));
  }, 1000 / FPS);
  await page.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: WIDTH, maxHeight: HEIGHT });

  await sleep(800);
  await setQuery(page, '');
  await page.click('[aria-label="Explorer"]');
  await page.click('.graphiql-explorer-root', 'books');
  await page.click('.graphiql-explorer-root', 'author');
  await page.click('.graphiql-explorer-root', 'title');
  await page.click('.graphiql-explorer-root', 'year');
  await page.click('.graphiql-explorer-root', 'search:');
  await page.click('.graphiql-explorer-search input');
  await page.type('martin');
  await sleep(400);
  await page.click('.execute-btn');
  await sleep(1500);
  await page.click('[aria-label="Documentation"]');
  await page.click('.documentation', 'Query');
  await sleep(500);
  await page.click('.documentation', 'books');
  await sleep(700);
  await page.click('.documentation', 'Book');
  await sleep(2000);

  clearInterval(timer);
  await page.send('Page.stopScreencast');

  const palette = join(work, 'palette.png');
  const input = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%05d.jpg')];
  const run = args => {
    const r = spawnSync('ffmpeg', args, { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('ffmpeg failed');
  };
  run([...input, '-vf', 'scale=960:-1:flags=lanczos,palettegen=stats_mode=diff', palette]);
  run([
    ...input,
    '-i',
    palette,
    '-lavfi',
    'scale=960:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    join(out, 'explorer.gif'),
  ]);
  console.log(`  docs/media/explorer.gif (${n} frames)`);
}

async function shotEditor(page) {
  // A typo for the linter, and the completion list in the empty line under it.
  await setQuery(page, 'query Books {\n  books(sort: YEAR) {\n    title\n    autor\n    \n  }\n}\n');
  await page.key('ArrowUp', 'ArrowUp', 38);
  await page.key('ArrowUp', 'ArrowUp', 38);
  await page.key('ArrowUp', 'ArrowUp', 38);
  await page.key('End', 'End', 35);
  await page.key(' ', 'Space', 32, 2);
  await sleep(900);
  await page.shot('editor.png');
  await page.key('Escape', 'Escape', 27);
}

async function shotExplorer(page) {
  await setQuery(page, '');
  await page.click('[aria-label="Explorer"]');
  await page.click('.graphiql-explorer-root', 'books');
  await page.click('.graphiql-explorer-root', 'sort:');
  await page.click('.graphiql-explorer-root', 'first:');
  await page.click('.graphiql-explorer-root', 'title');
  await page.click('.graphiql-explorer-root', 'year');
  await page.click('.graphiql-explorer-root', 'tags');
  await page.click('.graphiql-explorer-sort select');
  await page.key('ArrowDown', 'ArrowDown', 40);
  await page.key('Enter', 'Enter', 13);
  await page.click('.execute-btn');
  await sleep(1200);
  await page.shot('explorer.png');
}

async function shotDocs(page) {
  await page.click('[aria-label="Documentation"]');
  await page.click('.graphiql-doc-explorer-search-input input');
  await page.type('book', 40);
  await sleep(600);
  await page.shot('docs.png');
}

async function shotSubscription(page) {
  await setQuery(page, 'subscription Countdown {\n  countdown(from: 5)\n}\n');
  await page.click('.execute-btn');
  await sleep(4300);
  await page.shot('subscription.png');
}

// --- Main -----------------------------------------------------------------------------------------------------

const chrome =
  process.env.CHROME ??
  ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find(
    c => !spawnSync(c, ['--version'], { stdio: 'ignore' }).error,
  );

try {
  if (!chrome) throw new Error('Chrome not found. Set CHROME=/path/to/chrome.');
  requireTool('ffmpeg');
  if (!existsSync(join(root, 'dist', 'vue3', 'index.js'))) throw new Error('Run `npm run build` first.');
  if (!existsSync(join(app, 'node_modules'))) throw new Error('Run `npm install` in playground/vue3 first.');
  mkdirSync(out, { recursive: true });

  start(process.execPath, [join(root, 'playground', 'server', 'index.mjs')], {
    env: { ...process.env, PORT: String(SERVER_PORT) },
  });
  start(
    process.execPath,
    [join(app, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(APP_PORT), '--strictPort'],
    {
      cwd: app,
    },
  );
  start(chrome, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${join(work, 'chrome')}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--font-render-hinting=none',
    'about:blank',
  ]);
  await waitForHttp(`http://localhost:${SERVER_PORT}/graphql?query=%7B__typename%7D`);
  await waitForHttp(`http://localhost:${APP_PORT}/`);
  const version = await (await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`)).json();

  console.log('Recording docs/media:');
  for (const scene of [recordHero, shotEditor, shotExplorer, shotDocs, shotSubscription]) {
    const page = await openPage(version.webSocketDebuggerUrl);
    current = page;
    await load(page);
    await scene(page);
    page.ws.close();
    current = null;
  }
  await stop();
} catch (error) {
  console.error(error.message);
  if (current) {
    // Shows the page state at the failure, to fix a selector after a UI change.
    const shot = await current.send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
    if (shot) {
      writeFileSync(join(tmpdir(), 'readme-media-failure.png'), Buffer.from(shot.data, 'base64'));
      console.error(`Page at the failure: ${join(tmpdir(), 'readme-media-failure.png')}`);
    }
  }
  await stop();
  process.exit(1);
}
