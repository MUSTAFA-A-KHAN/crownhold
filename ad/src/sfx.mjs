// Replays the sound events logged while filming through the game's own js/audio.js, offline.
// node sfx.mjs <film dir> <wide|tall> <out.wav>
import { spawn } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), [dir, fmt, out] = process.argv.slice(2);
const edit = JSON.parse(fs.readFileSync(path.join(here, 'edit.json'), 'utf8'));
const ev = edit.shots.flatMap(s => JSON.parse(fs.readFileSync(path.join(dir, `${fmt}-${s}.json`), 'utf8'))).sort((a, b) => a[0] - b[0]);
const page = `<script>let s=7;Math.random=()=>{s=(s*16807)%2147483647;return s/2147483647};let T=0;const O=new OfflineAudioContext(1,${Math.ceil((edit.length + 1) * 48000)},48000);
window.AudioContext=function(){return new Proxy(O,{get(t,k){if(k==='currentTime')return T;if(k==='state')return'running';if(k==='resume')return async()=>{};const v=t[k];return typeof v==='function'?v.bind(t):v}})}</script>
<script>${fs.readFileSync(path.join(here, '../../js/audio.js'), 'utf8')}</script>
<script>Sound.init();for(const [t,k] of ${JSON.stringify(ev)}){T=t;Sound[k]()}O.startRendering().then(b=>fetch('/done',{method:'POST',body:b.getChannelData(0)}))</script>`;
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'crownhold-sfx-')); let chrome;
const pcm = await new Promise((ok, no) => {
  const srv = http.createServer((q, r) => { if (q.method === 'POST') { const b = []; q.on('data', d => b.push(d)).on('end', () => { r.end(); srv.close(); ok(Buffer.concat(b)); }); } else r.writeHead(200, { 'content-type': 'text/html' }).end(q.url === '/' ? page : ''); });
  srv.listen(0, '127.0.0.1', () => { chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio', `http://127.0.0.1:${srv.address().port}/`], { stdio: 'ignore' }); });
  setTimeout(() => no(new Error('sound render timed out')), 45000);
}).finally(() => chrome?.kill());
const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
fs.writeFileSync(out, Buffer.concat([h, pcm]));
const n = {}; for (const [, k] of ev) n[k] = (n[k] || 0) + 1; console.log(fmt, 'sound events', JSON.stringify(n));
await new Promise(r => setTimeout(r, 700)); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
process.exit(0);
