// Every sound is synthesised, so there are no audio files to load.
const Sound = (() => {
  let ctx, out, noiseBuf, muted = false;
  const last = {};
  try { muted = localStorage.getItem('crownhold.muted') === '1'; } catch {}

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.5;
      const comp = ctx.createDynamicsCompressor();
      out.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  const ready = (key, gap) => {
    if (!ctx || muted || ctx.state !== 'running') return false;
    if (ctx.currentTime - (last[key] ?? -9) < gap) return false;
    last[key] = ctx.currentTime;
    return true;
  };
  const vary = () => 0.9 + Math.random() * 0.2;
  function tone(type, f0, f1, dur, vol, delay = 0) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(freq, q, dur, vol, delay = 0, type = 'bandpass') {
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5, dur + 0.02);
  }
  let streak = 0, streakAt = 0;
  return {
    init,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('crownhold.muted', muted ? '1' : '0'); } catch {}
      if (out) out.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    bow() { if (ready('bow', 0.05)) { const v = vary(); tone('triangle', 620 * v, 180, 0.09, 0.12); noise(2600, 1, 0.06, 0.06); } },
    bolt() { if (ready('bolt', 0.05)) { tone('square', 170 * vary(), 60, 0.1, 0.07); noise(1100, 1.2, 0.1, 0.12); } },
    pop() { if (ready('pop', 0.035)) { tone('sine', 380 * vary(), 90, 0.11, 0.2); noise(1700, 0.8, 0.07, 0.1); } },
    clang() { if (ready('clang', 0.06)) { const v = vary(); tone('square', 900 * v, 700, 0.06, 0.035); noise(3200, 3, 0.07, 0.1); } },
    giant() { if (ready('giant', 0.1)) { tone('sawtooth', 150, 34, 0.6, 0.3); noise(300, 0.7, 0.5, 0.5, 0, 'lowpass'); } },
    coin() {
      if (!ready('coin', 0.03)) return;
      const t = ctx.currentTime;
      streak = t - streakAt < 0.5 ? Math.min(streak + 1, 14) : 0; streakAt = t;
      const f = 880 * Math.pow(2, streak / 12);
      tone('sine', f, f, 0.07, 0.1); tone('sine', f * 1.5, f * 1.5, 0.14, 0.09, 0.05);
    },
    pay() { if (ready('pay', 0.045)) tone('triangle', 520 * vary(), 760, 0.07, 0.12); },
    build() {
      if (!ready('build', 0.08)) return;
      noise(220, 0.7, 0.3, 0.7, 0, 'lowpass'); tone('sine', 120, 45, 0.25, 0.5);
      [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.22, 0.13, 0.08 + i * 0.07));
    },
    horn() { if (ready('horn', 1)) { tone('sawtooth', 146, 147, 0.55, 0.1); tone('sawtooth', 220, 221, 0.9, 0.1, 0.4); tone('sawtooth', 110, 110, 0.9, 0.1, 0.4); } },
    hurt() { if (ready('hurt', 0.12)) { tone('square', 190, 60, 0.22, 0.2); noise(400, 0.7, 0.2, 0.5, 0, 'lowpass'); } },
    heart() { if (ready('heart', 0.5)) { tone('sine', 72, 40, 0.13, 0.5); tone('sine', 62, 36, 0.16, 0.4, 0.17); } },
    win() { if (ready('win', 1)) [392, 523, 659, 784, 1047].forEach((f, i) => { tone('triangle', f, f, 0.5, 0.17, i * 0.13); tone('sine', f / 2, f / 2, 0.5, 0.12, i * 0.13); }); },
    lose() { if (ready('lose', 1)) [330, 294, 247, 165].forEach((f, i) => tone('sawtooth', f, f * 0.97, 0.45, 0.12, i * 0.22)); },
  };
})();
