// Films the shots in director.js with headless Chrome, one simulated frame at a time.
// node film.mjs <out dir> <wide|tall> <shot,shot|all> [--stills t1,t2]  (t = seconds into the shot)
// posters: node film.mjs <out dir> <tall|post|og|itch> poster --stills 0.5
import { spawn } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const [outDir, fmt, which, flag, arg] = process.argv.slice(2), FPS = 60, [W, H] = { wide: [1920, 1080], tall: [1080, 1920], og: [1200, 630], post: [1080, 1350], itch: [1260, 1000] }[fmt];
const edit = JSON.parse(fs.readFileSync(path.join(here, 'edit.json'), 'utf8')), stills = flag === '--stills' ? arg.split(',').map(Number) : null;
fs.mkdirSync(outDir, { recursive: true });
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/`, prof = fs.mkdtempSync(path.join(outDir, 'chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', `--window-size=${W},${H}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((r, j) => { let b = ''; chrome.stderr.on('data', d => { b += d; const m = /ws:\/\/\S+/.exec(b); if (m) r(m[0]); }); setTimeout(() => j(new Error('Chrome did not start')), 15000); });
const ws = new WebSocket(wsUrl); await new Promise(r => { ws.onopen = r; });
let id = 0; const wait = new Map(), on = {};
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const [ok, no] = wait.get(d.id); wait.delete(d.id); d.error ? no(new Error(d.error.message)) : ok(d.result); } else on[d.method]?.(d.params); };
let sid; const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId: sid })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); sid = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
const js = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const director = fs.readFileSync(path.join(here, 'director.js'), 'utf8').replace('const Ad =', 'window.Ad =');
const ids = which === 'all' ? edit.shots : which.split(',');
let inject;
try {
  for (const s of ids) {
    const save = await (async () => { const m = new RegExp(`id: '${s}'[^\\n]*?save: DAY\\(([^)]*)\\)`).exec(director); if (!m) return null; const [day, towers, bow, castleUp, coins] = JSON.parse(`[${m[1]}]`); return { day, towers, bow, castleUp, coins, up: [], upNext: 0 }; })();
    if (inject) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: inject });
    // own clock, seeded dice, and a chosen save game, so every take is identical
    inject = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `{let s=${s.length * 7919 + s.charCodeAt(0)};Math.random=()=>{s=(s*16807)%2147483647;return s/2147483647};window.requestAnimationFrame=()=>0;try{localStorage.clear();${save ? `localStorage.setItem('crownhold.save',${JSON.stringify(JSON.stringify(save))})` : ''}}catch{}}` })).identifier;
    const loaded = new Promise(r => { on['Page.loadEventFired'] = r; }); await send('Page.navigate', { url }); await loaded;
    await js(`document.fonts.load('80px "Lilita One"').then(()=>1)`); await js(director + ';1');
    const dur = await js(`Ad.begin(${JSON.stringify(s)},${JSON.stringify(edit.captions)},${JSON.stringify(edit.marks)})`), n = Math.round(dur * FPS), t0 = Date.now();
    const shoot = async q => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: q, optimizeForSpeed: true })).data, 'base64');
    if (stills) {
      let i = 0; for (const t of stills) { while (i < Math.min(n - 1, Math.round(t * FPS))) { i++; await js(`Ad.seek(${i / FPS},${1 / FPS})`); } fs.writeFileSync(path.join(outDir, `${fmt}-${s}-${t}.jpg`), await shoot(92)); }
      continue;
    }
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '13', '-pix_fmt', 'yuv420p', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', path.join(outDir, `${fmt}-${s}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((r, j) => ff.on('close', c => c ? j(new Error('ffmpeg ' + c)) : r()));
    for (let i = 0; i < n; i++) { if (i) await js(`Ad.seek(${i / FPS},${1 / FPS})`); if (!ff.stdin.write(await shoot(95))) await new Promise(r => ff.stdin.once('drain', r)); }
    ff.stdin.end(); await done;
    fs.writeFileSync(path.join(outDir, `${fmt}-${s}.json`), JSON.stringify(await js('Ad.sounds()')));
    console.log(`${fmt} ${s}: ${n} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
} finally { try { sid = undefined; await Promise.race([send('Browser.close'), new Promise(r => setTimeout(r, 2000))]); } catch {} chrome.kill(); srv.close(); await new Promise(r => setTimeout(r, 700)); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} }
process.exit(0);
