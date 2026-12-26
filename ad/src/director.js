// Runs inside the game page. Defines every shot of the commercial: how to set the
// game up, what the king does, and where the camera is. Times are in seconds on the
// final edit's clock; everything on screen is the real game being simulated.
const Ad = (() => {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = k => { k = clamp(k); return k * k * (3 - 2 * k); }, out3 = k => 1 - Math.pow(1 - clamp(k), 3);
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), tall = innerHeight > innerWidth;
  const G = Game, H = G.hero, road = (s, lat = 0) => World.at(s, lat, {});
  let sunL; World.scene.traverse(o => { if (o.isDirectionalLight) sunL = o; });

  // ---- set dressing for the film only: a painted sky, a fill light, a tidier cliff ----
  function sky(night) {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 560);
    (night ? [[0, '#0d0b2b'], [0.55, '#2a1c55'], [0.85, '#6b3466'], [1, '#c0593f']] : [[0, '#2f8fd8'], [0.5, '#74c3ee'], [0.82, '#cfe6e4'], [1, '#ffe0ae']]).forEach(([k, v]) => q.addColorStop(k, v));
    g.fillStyle = q; g.fillRect(0, 0, 2048, 1024);
    let r = 11; const rn = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    if (night) for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(255,244,220,${0.25 + rn() * 0.75})`; const z = rn() < 0.1 ? 2.6 : 1.3; g.beginPath(); g.arc(rn() * 2048, rn() * 440, z, 0, 7); g.fill(); }
    for (let i = 0; i < 22; i++) {   // flat-bottomed cartoon clouds
      const x = i / 22 * 2048 + rn() * 60, y = 330 + rn() * 130, w = 50 + rn() * 80;
      for (const [col, dy] of night ? [['#4a2a5c', 0], ['#6d3b68', -5]] : [['#e9d9c6', 0], ['#ffffff', -7]]) { g.fillStyle = col; for (const [a, b, e] of [[-0.6, 0, 0.28], [-0.2, -0.16, 0.4], [0.28, -0.08, 0.34], [0.68, 0.02, 0.22]]) { g.save(); g.beginPath(); g.rect(0, 0, 2048, y + 8 + dy); g.clip(); g.beginPath(); g.arc(x + a * w, y + b * w + dy, e * w, 0, 7); g.fill(); g.restore(); } }
    }
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    const m = new THREE.Mesh(new THREE.SphereGeometry(night ? 238 : 240, 48, 24), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, transparent: night, opacity: 1, depthWrite: false, fog: false }));
    m.renderOrder = night ? -9 : -10; m.rotation.y = 1.1; m.position.y = -12; World.scene.add(m); return m;
  }
  const dayS = sky(false), nightS = sky(true);
  const fill = new THREE.DirectionalLight(0xfff0dc, 0.42); World.scene.add(fill, fill.target);
  let floor; World.scene.traverse(o => { if (o.isMesh && o.position.y === -14) floor = o; });
  const FLOOR = [new THREE.Color(0xeec49a), new THREE.Color(0x54304f)];
  { // pull the right-hand cliff's overhanging ledges back inside its own outline
    const R = [[12.2, -8], [12.8, -3], [10.8, 1], [9, 4.8], [10.2, 6.9], [15, 3.9], [22, -1], [32, -8], [46, -18.5], [60, -28]];
    World.scene.traverse(o => {
      const a = o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position; if (!a || a.count < 6000 || !o.geometry.attributes.color) return;
      for (let i = 0; i < a.count; i++) {
        const y = a.getY(i), x = a.getX(i), z = a.getZ(i); if (y < 1.95 || y > 5.3 || z > 14 || !((x > 3 && z > -8) || (x > 8.5 && z > -12))) continue;
        let bd = 1e9, bx, bz, nx, nz;
        for (let j = 0; j < R.length - 1; j++) { const [ax, az] = R[j], dx = R[j + 1][0] - ax, dz = R[j + 1][1] - az, L = Math.hypot(dx, dz), k = clamp(((x - ax) * dx + (z - az) * dz) / (L * L)), px = ax + dx * k, pz = az + dz * k, d = Math.hypot(x - px, z - pz); if (d < bd) { bd = d; bx = px; bz = pz; nx = dz / L; nz = -dx / L; } }
        const inside = (x - bx) * nx + (z - bz) * nz, need = y > 3.6 ? 2.2 : 0.35;
        if (inside < need) a.setXYZ(i, bx + nx * need, y, bz + nz * need);
      }
      a.needsUpdate = true; o.geometry.computeVertexNormals();
    });
  }

  // ---- helpers for staging -------------------------------------------------------
  const run = (sec, each) => { for (let t = 0; t < sec; t += 1 / 60) { each && each(t); G.advance(1 / 60); } };
  const king = (x, z, face) => { H.x = x; H.z = z; if (face !== undefined) H.face = face; };
  const script = (...steps) => G.queue.splice(0, G.queue.length, ...steps);
  const idle = () => script(['gap', 999]);
  const sOf = x => { for (let s = 0; s < World.len; s += 0.1) if (road(s).x < x) return s; return 0; };
  // Fill the road with a marching column whose head is at distance `front`
  function horde(n, front, { giants = 0, warlord = 0, wide = true } = {}) {
    G.enemies.slice().forEach(e => { e.s = 0; });
    const kx = H.x, kz = H.z; king(-12, 24);
    script(...(warlord ? [['w', 1]] : []), ...(giants ? [['g', giants]] : []), ['s', n], ['gap', 999]);
    let guard = 0; const want = () => G.enemies.length >= n + giants + warlord;
    while (!want() && guard++ < 6000) { G.enemies.forEach((e, i) => { e.s = Math.min(e.s, 8); }); G.advance(1 / 30); }
    const big = G.enemies.filter(e => e.kind !== 's'), small = G.enemies.filter(e => e.kind === 's');
    big.sort((a, b) => (b.kind === 'w') - (a.kind === 'w'));
    let s = front;
    for (const e of big) { e.s = s; s -= e.kind === 'w' ? 4.6 : 2.7; }
    const k = wide ? 4 : 2, lanes = [-0.48, 0.48, -1.42, 1.42];
    small.forEach((e, i) => { e.lane = i % k; e.lat = lanes[e.lane] + e.wob; e.s = s - Math.floor(i / k) * 1.13 - (i % 2) * 0.16; });
    G.enemies.forEach(e => World.at(e.s, e.lat, e));
    G.enemies.sort((a, b) => b.s - a.s); king(kx, kz);
  }
  function goldRoad(s0, s1, n) {
    for (let i = 0; i < n; i++) { const o = road(s0 + (s1 - s0) * (i + Math.random()) / n, (Math.random() - 0.5) * 2.9); G.coins.push({ st: 'rest', x: o.x, y: 0.3, z: o.z, vx: 0, vy: 0, vz: 0, r: Math.random() * 6, tilt: 1.57, t: 1 }); }
  }
  const walk = (dx, dz) => { G.stick.x = dx; G.stick.y = dz; };

  const DAY = (day, towers, bow, castleUp, coins) => ({ day, towers, bow, castleUp, coins, up: [], upNext: 0 });
  const wideP = innerWidth / innerHeight > 1.5;
  const w = (a, b) => tall ? b : a;           // wide value, tall value

  // ---- the shots -------------------------------------------------------------------
  const SHOTS = [
    { id: 'king', a: 0, b: 2, title: true, sun: 14,
      setup() { king(-4.6, 9, 0.25); },
      cam: k => ({ p: mix(w([-1.6, 1.0, 14.6], [-3.4, 1.0, 16.4]), w([-3.1, 1.35, 13.2], [-4.2, 1.35, 14.4]), smooth(k)), l: mix([-3.9, 1.7, 8.5], w([-4.2, 1.75, 9], [-4.6, 2.0, 9]), smooth(k)), f: 34 }) },

    { id: 'road', a: 2, b: 4, title: true, sun: 30,
      setup() { king(-3, 5.2, 0.4); },
      cam: k => ({ p: mix(w([11, 2.2, 20.6], [6.4, 2.6, 25.6]), w([3.4, 2.7, 23.4], [2.0, 3.6, 26.4]), smooth(k)), l: mix(w([-1.4, 1.2, 9], [-2.6, 1.6, 9]), [-2.8, 1.4, 8], smooth(k)), f: w(44, 54) }) },

    { id: 'raiders', a: 4, b: 7, sun: 26,
      setup() { king(-12, 24); horde(190, sOf(7.2)); },
      frame() { king(-12, 24); },
      cam: k => { const e = 0.55 * out3(k * 1.2) + 0.45 * k; return { p: mix(w([2.6, 0.9, 18.6], [2.4, 0.9, 18.8]), w([-1.6, 10.6, 25.6], [-2.4, 13.5, 28]), e), l: mix([10, 1.0, 12.9], w([9.6, 0, 11.6], [8.8, 0.2, 12.4]), e), f: w(46, 58) }; } },

    { id: 'shoot', a: 7, b: 8, save: DAY(2, [1, 1, 1, 1], 3, false, 4), sun: 20,
      setup() { king(0.2, 17.4, 1.2); horde(150, sOf(8.4)); run(0.5); },
      cam: k => ({ p: mix(w([-3.9, 3.5, 20.6], [-4.6, 4.8, 22]), w([-3.3, 3.0, 20.0], [-4.0, 4.2, 21.2]), k), l: [5.2, 0.9, 14.6], f: w(44, 56) }) },

    { id: 'gold', a: 8, b: 10, save: DAY(2, [1, 1, 1, 1], 3, false, 12), sun: 20, hud: true,
      setup() { idle(); king(9.6, 13.2, -1.2); goldRoad(sOf(9), sOf(-3.8), 120); },
      frame(t) { const s = sOf(H.x) + 1.4, q = road(s), dx = q.x - H.x, dz = q.z - H.z, d = Math.hypot(dx, dz); walk(dx / d * 0.98, dz / d * 0.98); },
      cam: (k, t) => ({ p: [H.x - w(6.2, 5.4), w(3.1, 4.4), H.z + w(5.6, 7.2)], l: [H.x - 0.9, 0.9, H.z + 0.2], f: w(42, 52) }) },

    { id: 'pay', a: 10, b: 12, sun: 18, hud: true,
      setup() { horde(120, sOf(6)); G.S.coins = 26; king(-2.4, 11.4, 1); run(0.1); },
      frame(t) { const on = t > 0.42; if (!on) walk(0, 0); else { const p = G.pads[0]; if (p && p.kind === 'tower' && p.target === 0) { const dx = 0.1 - H.x, dz = 10.6 - H.z, d = Math.hypot(dx, dz); d > 0.25 ? walk(dx / d * 0.8, dz / d * 0.8) : walk(0, 0); } else walk(H.x > -1.8 ? -0.6 : 0, 0.1); } },
      cam: k => ({ p: mix(w([-5.4, 3.0, 16.4], [-4.6, 4.2, 19]), w([-3.2, 2.5, 17.2], [-2.6, 3.6, 19.6]), smooth(k)), l: mix([0.0, 1.0, 10.2], [0.5, 1.9, 10], smooth(k)), f: w(38, 46) }) },

    { id: 'volley', a: 12, b: 13, save: DAY(2, [2, 2, 2, 2], 2, false, 30), sun: 30, hud: true,
      setup() { king(1.4, 15.6, 1); horde(170, sOf(3.6)); run(0.35); },
      cam: k => ({ p: mix(w([-8, 13, 27], [-5, 19, 33]), w([-5.5, 11.5, 26], [-3.4, 17, 31.5]), k), l: [2.6, 0, 13.6], f: w(44, 50) }) },

    { id: 'giant', a: 13, b: 14.5, sun: 18, star: 0.5,
      setup() { king(-7.2, 15.2, 1.2); horde(70, sOf(1.4), { giants: 1 }); run(0.7); },
      cam: k => ({ p: mix(w([-6.2, 0.7, 22.6], [-6.0, 0.8, 23.6]), w([-5.3, 0.8, 21.9], [-5.4, 0.9, 22.8]), k), l: (e => e ? [e.x - 0.2, w(1.95, 2.0), e.z] : [0, 1.9, 18])(G.enemies.find(e => e.kind === 'g')), f: w(40, 52) }) },

    { id: 'giants', a: 14.5, b: 16, save: DAY(2, [1, 1, 1, 1], 1, false, 30), sun: 28, star: 0.7,
      setup() { king(-1.8, 15.6, 1.2); horde(130, sOf(4.6), { giants: 5 }); run(0.3); },
      cam: k => ({ p: mix(w([-3.2, 4.4, 24], [-3.4, 7, 27]), w([-1.6, 6.4, 24.8], [-1.8, 9.5, 28]), smooth(k)), l: mix([6, 1.0, 14.6], [8.4, 0.8, 12.6], smooth(k)), f: w(42, 52) }) },

    { id: 'fortress', a: 16, b: 20.5, save: DAY(2, [1, 1, 1, 1], 1, false, 118), sun: 30, hud: true,
      setup() { idle(); king(-5.4, 9.4, 2.8); run(0.7); },
      frame(t) { const dx = -2.8 - H.x, dz = 5.6 - H.z, d = Math.hypot(dx, dz); t > 0.44 && t < 2.62 && d > 0.3 ? walk(dx / d, dz / d) : walk(0, 0); if (t > 2.82 && G.queue.length === 0) idle(); },
      cam(k, t) {
        const a = smooth(t / 2.4), b = smooth((t - 2.5) / 1.9);
        const p = mix(mix(w([-8.4, 2.6, 14.6], [-7.6, 3.6, 19]), w([-7.2, 2.9, 13.6], [-6.4, 4.0, 18]), a), w([-6.5, 15.5, 25], [-1.5, 23, 34]), b);
        return { p, l: mix(mix([-0.8, 2.4, 1.5], [-0.8, 2.6, 1.2], a), w([1.6, 0.4, 6.6], [1.6, 0, 7.4]), b), f: w(42, 50) };
      } },

    { id: 'warlord', a: 20.5, b: 21.5, save: DAY(3, [4, 4, 4, 4], 4, true, 50), sun: 24, star: 0.6, only: 'w',
      setup() { king(-2.6, 16.6, 1.2); horde(60, sOf(3.4), { warlord: 1, giants: 2 }); run(0.3); },
      cam: k => ({ p: mix(w([-4.6, 0.9, 23.6], [-4.0, 1.0, 25.4]), w([-3.8, 1.2, 22.8], [-3.4, 1.3, 24.4]), k), l: (e => [e.x, w(3.0, 3.2), e.z])(G.enemies.find(e => e.kind === 'w') || H), f: w(46, 54) }) },

    { id: 'havoc', a: 21.5, b: 22.5, save: DAY(3, [5, 5, 5, 5], 4, true, 50), sun: 30,
      setup() { king(0.4, 15.4, 1.2); horde(230, sOf(0.6)); G.enemies.forEach(e => { e.hp = 2; }); run(0.25); },
      cam: k => ({ p: mix(w([-6, 9, 25.5], [-5, 14, 30]), w([-2.6, 7, 24], [-2, 12, 28.6]), k), l: mix([3.4, 0, 14.6], [6.4, 0, 12.8], k), f: w(46, 54) }) },

    { id: 'nightfall', a: 22.5, b: 25.5, save: DAY(3, [3, 3, 3, 3], 2, true, 50), sun: 28, speed: 1.25,
      setup() { idle(); king(1.6, 16.7, 1.25); script(); run(0.25); },
      frame() { G.hero.face += (0.95 - G.hero.face) * 0.05; },
      cam: k => ({ p: mix(w([-3.6, 2.5, 20.6], [-3.2, 3.4, 22.6]), w([-2.4, 3.1, 20.1], [-2.2, 4.2, 22]), smooth(k)), l: mix([6.2, 1.9, 13.2], [6.6, 2.4, 12.8], smooth(k)), f: w(44, 56) }) },

    { id: 'finale', a: 25.5, b: 31.5, save: DAY(3, [0, 0, 0, 0], 2, true, 50), sun: 28, noPads: true,
      setup() { idle(); script(); run(4.6); king(w(-2.7, -1.5), w(8.2, 6.6), -0.1); },
      frame() { H.face = w(-0.2, 0); },
      cam: k => ({ p: mix(w([-4.9, 1.6, 15.4], [-1.4, 3.4, 21]), w([-5.4, 2.6, 18.4], [-1.4, 5.0, 25.5]), out3(k * 0.8)), l: mix(w([-5.4, 2.7, 1], [-0.9, 6.0, 1]), w([-5.2, 2.9, 1], [-0.9, 6.9, 0]), out3(k * 0.8)), f: w(40, 46) }) },

    { id: 'poster', a: 100, b: 101, save: DAY(3, [2, 2, 2, 2], 2, false, 4), sun: 22, star: 0.01, noPads: true, poster: true,
      setup() { king(-0.6, 18.3, 0); horde(230, sOf(7.6)); run(0.3); king(-0.6, 18.3, 0); G.enemies.forEach(e => { if (e.label) e.label.style.visibility = 'hidden'; }); },
      frame() { king(-0.6, 18.3, 0); H.face = Math.atan2(-4.3, 4.6); },
      cam: () => wideP ? { p: [-4.4, 2.6, 23.2], l: [0.2, 2.0, 15.4], f: 41 } : tall ? { p: [-4.0, 3.4, 23.6], l: innerHeight / innerWidth > 1.5 ? [3.0, 3.1, 15.6] : [2.0, 3.0, 15.2], f: innerHeight / innerWidth > 1.5 ? 56 : 50 } : { p: [-4.6, 3.0, 23.6], l: [1.0, 3.0, 15.2], f: 44 } },
  ];

  // ---- on-screen words -----------------------------------------------------------------
  const css = document.createElement('style');
  css.textContent = `
    .panel,#hint,#toast,#stick,#hud .left,#hud::before{display:none!important}
    #hud{opacity:1!important;visibility:visible!important;transition:none!important;padding:${tall ? '9vh 5vw' : '4.2vh 2.6vw'}!important}
    #hud.no{display:none!important}
    #coinPill{zoom:${tall ? 1.9 : 1.75}}
    .hp{font-size:${tall ? 74 : 62}px!important;color:#fff!important;-webkit-text-stroke:0!important;text-shadow:${[[4,0],[-4,0],[0,4],[0,-4],[3,3],[-3,3],[3,-3],[-3,-3],[0,8]].map(([x, y]) => `${x}px ${y}px 0 #8d1420`).join(',')}!important}.hp.boss{font-size:${tall ? 118 : 104}px!important;margin-top:${tall ? -120 : -92}px}
    #cap{position:fixed;left:0;right:0;${tall ? 'top:59%' : 'bottom:7.5%'};display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;gap:0 .26em;padding:0 5%;font-size:${tall ? 104 : 92}px;line-height:1.04;text-align:center;z-index:5}
    #cap span{display:inline-block;color:#fff;-webkit-text-stroke:${tall ? 15 : 13}px #101a3d;paint-order:stroke fill;filter:drop-shadow(0 7px 0 #101a3d);transform-origin:50% 80%}
    #cap .g{color:#ffc52e}#cap .r{color:#ffc52e}
    #flash,#fade{position:fixed;inset:0;z-index:8;pointer-events:none}#flash{background:#fff}#fade{background:#0a0610;z-index:9}
    #vig{position:fixed;inset:0;z-index:4;pointer-events:none;background:radial-gradient(120% 105% at 50% 46%,#0000 58%,#12060a8c 100%)}
    #end{position:fixed;inset:0;z-index:6;text-align:center}
    #end>*{position:absolute;left:${tall ? 50 : 28.5}%;transform-origin:50% 50%;white-space:nowrap}
    #end svg{width:${tall ? 270 : 250}px;top:${tall ? '14%' : '12%'}}
    #end h1{font-size:${tall ? 206 : 190}px;letter-spacing:0;top:${tall ? '21.5%' : '27%'};color:#fff;text-shadow:0 14px 0 #0c3390,0 22px 44px #000a}
    #end .ask{font-size:${tall ? 74 : 66}px;top:${tall ? '33%' : '47.5%'};color:#ffe3b0;text-shadow:0 5px 0 #1b0d18,0 0 26px #000b}
    #end .cta{top:${tall ? '39.5%' : '60%'};font-size:${tall ? 92 : 80}px;line-height:1;color:#4b2600;background:#f6b21f;border-radius:36px;padding:${tall ? '34px 82px 40px' : '27px 74px 33px'};box-shadow:inset 0 8px 0 #ffd768,0 13px 0 #a9670a,0 26px 60px #0008}
    #end .url{top:${tall ? '48.8%' : '78%'};font-size:${tall ? 48 : 42}px;color:#fff;text-shadow:0 4px 0 #1b0d18,0 0 22px #000}`;
  css.textContent += `
    #post{position:fixed;inset:0;z-index:7;text-align:center;font-size:${wideP ? innerWidth * 0.0095 : Math.min(innerWidth, innerHeight) * 0.0128}px}
    #post>div{position:absolute;${wideP ? 'left:5%;top:50%;transform:translateY(-50%)' : `left:0;right:0;top:${innerHeight / innerWidth > 1.5 ? 15.5 : 5}%`}}
    #post svg{width:14em;display:block;margin:0 auto -.6em}#post h1{-webkit-text-stroke:.09em #101a3d;paint-order:stroke fill;font-size:${wideP ? 9.6 : tall ? 15.5 : 13}em;line-height:1.1;margin:0;letter-spacing:0;color:#fff;filter:drop-shadow(0 .07em 0 #0c3390)}
    #post p{margin:.15em 0 0;font-size:${wideP ? 3.7 : 5.4}em;color:#fff;-webkit-text-stroke:.17em #101a3d;paint-order:stroke fill}
    #post b{display:inline-block;font-weight:400;font-size:${wideP ? 4 : 5}em;line-height:1;margin-top:.7em;color:#4b2600;background:#f6b21f;border-radius:.4em;padding:.4em .9em .46em;box-shadow:inset 0 .09em 0 #ffd768,0 .14em 0 #a9670a}`;
  document.head.append(css);
  const add = (id, html = '') => { const e = document.createElement('div'); e.id = id; e.innerHTML = html; document.body.append(e); return e; };
  add('vig'); const cap = add('cap'), flash = add('flash'), fade = add('fade');
  const end = add('end', `${document.querySelector('.crown').outerHTML}<h1>Crownhold</h1><div class="ask">Can you keep the crown?</div><div class="cta">Play free</div><div class="url">mustafa-a-khan.github.io/crownhold</div>`);
  const post = add('post', `<div>${document.querySelector('.crown').outerHTML}<h1>Crownhold</h1><p>Can you keep the crown?</p>${wideP || (tall && innerHeight / innerWidth < 1.5) ? '<b>Play free</b>' : ''}</div>`);
  const HOT = { king: 'g', gold: 'g', firepower: 'g', bigger: 'g', stone: 'g', fortress: 'g', angry: 'r', raiders: 'r', giants: 'r' };
  let captions = [], shown = null;
  const back = k => { k = clamp(k); const c = 2.2; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  function words(T) {
    const c = captions.find(c => T >= c.t - 0.01 && T < c.out) || null;
    if (c !== shown) {
      shown = c; cap.textContent = '';
      if (c) for (const [txt] of c.words) { const s = document.createElement('span'); s.textContent = txt; const k = txt.toLowerCase().replace(/[^a-z]/g, ''); if (HOT[k]) s.className = HOT[k]; cap.append(s); }
    }
    if (c) c.words.forEach(([, at], i) => { const k = (T - c.t - at) / 0.17, e = cap.children[i]; e.style.opacity = k > 0 ? 1 : 0; e.style.transform = k > 0 ? `scale(${(0.45 + 0.55 * back(k)).toFixed(3)}) rotate(${((1 - clamp(k)) * -5).toFixed(2)}deg)` : ''; });
  }
  function card(T) {
    post.style.display = shot.poster ? '' : 'none'; end.style.display = T >= 25.5 && !shot.poster ? '' : 'none'; if (T < 25.5 || shot.poster) return;
    const [svg, h1, ask, cta, url] = end.children, put = (e, t0, from, dy = 0) => { const k = (T - t0) / 0.28; e.style.opacity = clamp(k * 3); e.style.transform = `translate(-50%,${((1 - out3(k)) * dy).toFixed(1)}px) scale(${(from + (1 - from) * back(k)).toFixed(4)})`; };
    put(h1, 26, 2.1); put(svg, 26.12, 0.3, -260); put(ask, Ad.marks.ask, 0.7, 30); put(cta, Ad.marks.cta, 0.4, 60); put(url, Ad.marks.cta + 0.35, 0.9, 24);
    if (T > Ad.marks.cta + 0.4) { const p = Math.max(0, Math.sin((T - Ad.marks.cta) * Math.PI * 2)); cta.style.transform = `translate(-50%,0) scale(${1 + 0.045 * p * p})`; }
  }
  const HITS = [[4, 0.8], [7, 0.45], [8, 0.35], [10, 0.35], [12, 0.45], [13, 0.4], [14.5, 0.3], [16, 0.35], [18.5, 0.95], [20.5, 0.55], [21.5, 0.55], [22.5, 0.3], [26, 0.75]];

  // ---- frame by frame ----------------------------------------------------------------------
  let shot, sounds = [], now = 0; const cam = World.camera, R = Game.renderer, draw = R.render.bind(R);
  for (const k of ['bow', 'bolt', 'pop', 'clang', 'giant', 'coin', 'pay', 'build', 'horn', 'hurt', 'win', 'lose']) Sound[k] = () => { if (now >= 0) sounds.push([+now.toFixed(3), k]); };
  R.render = (sc, c) => {
    if (shot) {
      const k = clamp(shot.k), v = shot.cam(k, shot.t); c.near = 0.4; c.far = 320; c.fov = v.f; c.updateProjectionMatrix();
      // a touch of handheld drift, plus a kick on the big moments
      const T = shot.a + shot.t; let q = 0; for (const [h, a] of HITS) if (T >= h && T < h + 0.5) q = Math.max(q, a * Math.pow(1 - (T - h) / 0.5, 2));
      const jx = Math.sin(T * 1.7) * 0.03 + Math.sin(T * 67) * q * 0.13, jy = Math.sin(T * 2.3 + 1) * 0.025 + Math.sin(T * 79 + 2) * q * 0.13;
      c.position.set(v.p[0] + jx, v.p[1] + jy, v.p[2]); c.lookAt(v.l[0] + jx * 0.6, v.l[1] + jy * 0.6, v.l[2]); c.updateMatrixWorld();
      const N = World.night; dayS.position.set(c.position.x, -12, c.position.z); nightS.position.copy(dayS.position); nightS.material.opacity = N; nightS.visible = N > 0;
      dayS.material.color.setHex(0xffffff).lerp(new THREE.Color(0xff9a5a), Math.sin(Math.min(1, N) * Math.PI) * 0.6);
      floor.material.color.copy(FLOOR[0]).lerp(FLOOR[1], N);
      fill.position.set(c.position.x, 9, c.position.z); fill.target.position.set(v.l[0], 1, v.l[2]); fill.intensity = 0.42 + N * (shot.id === 'finale' ? 0.12 : -0.12); fill.color.setHex(N > 0.5 ? 0xffb98a : 0xfff0dc);
      for (const e of G.enemies) if (e.obj) e.obj.userData.mat.emissiveIntensity *= 0.3;
      if (shot.only) for (const e of G.enemies) if (e.label && e.kind !== shot.only) e.label.style.display = 'none';
      if (shot.noPads) for (const p of G.pads) p.mesh.visible = false;
      if (shot.star) for (const m of World.scene.children) if (m.isInstancedMesh && m.renderOrder === 5) for (let i = 0; i < m.count * 16; i++) if (i % 16 < 12 && i % 4 < 3) m.instanceMatrix.array[i] *= shot.star;
      const half = shot.sun || 30, sc2 = sunL.shadow.camera; if (sc2.right !== half) { sc2.left = sc2.bottom = -half; sc2.right = sc2.top = half; sc2.updateProjectionMatrix(); }
      const f = sunL.target.position, cx = v.l[0], cz = v.l[2], d = sunL.position.clone().sub(f); f.set(cx, 0, cz); sunL.position.copy(f).add(d);
    }
    draw(sc, c);
  };
  return {
    marks: { ask: 27.1, cta: 28.6 }, SHOTS,
    begin(id, caps, marks) {
      captions = caps; Object.assign(Ad.marks, marks); shot = null; now = -1;
      const s = SHOTS.find(s => s.id === id); sunL.shadow.mapSize.set(4096, 4096); sunL.shadow.map?.dispose(); sunL.shadow.map = null; sunL.shadow.radius = 1.6;
      if (!s.title) document.getElementById('play').click();
      document.getElementById('hud').classList.toggle('no', !s.hud);
      R.setPixelRatio(1); R.setSize(innerWidth, innerHeight, false); World.resize(innerWidth, innerHeight);
      s.setup(); walk(0, 0); shot = s; s.t = 0; s.k = 0; sounds = []; Ad.seek(0, 0);
      return s.b - s.a;
    },
    seek(t, dt) {
      const s = shot; s.t = t; s.k = t / (s.b - s.a); now = s.a + t;
      if (dt) { s.frame && s.frame(t); G.advance(dt * (s.speed || 1)); }
      G.drawAll(dt * (s.speed || 1)); if (!dt) G.drawAll(0);
      const T = s.a + t; words(T); card(T);
      let fl = 0; for (const [h, a] of HITS) if (T >= h - 0.001 && T < h + 0.2) fl = Math.max(fl, a * Math.pow(1 - (T - h) / 0.2, 2) * 0.8);
      flash.style.opacity = fl.toFixed(3); fade.style.opacity = Math.max(clamp(1 - T / 0.35), shot.poster ? 0 : clamp((T - 30.9) / 0.55)).toFixed(3);
    },
    sounds: () => sounds,
  };
})();
