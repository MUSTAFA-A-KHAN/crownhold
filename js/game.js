// Rules, input, HUD and the main loop.
const Game = (() => {
  const { scene, camera } = World, $ = id => document.getElementById(id);
  const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('crownhold.' + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('crownhold.' + k, JSON.stringify(v)); } catch {} },
  };

  // ---- state -------------------------------------------------------------------
  const fresh = () => ({ day: 1, coins: CFG.startCoins, towers: [0, 0, 0, 0], bow: 0, castleUp: false, up: [], upNext: 0 });
  let S = fresh(), dayStart = JSON.stringify(S);
  let mode = 'title', paused = false, time = 0, freeze = 0, hp = CFG.castleHp, kills = 0, dayTime = 0, taught = false;
  let enemies = [], coins = [], pads = [], timers = [], queue = [], spawnT = 0, gapT = 0, total = 1, slain = 0, nightT = 0;
  const later = (t, fn) => timers.push({ t, fn });

  // ---- hero --------------------------------------------------------------------
  const heroM = Models.hero(); scene.add(heroM);
  const hero = { x: 0, y: 0, z: 0, face: Math.PI, aim: null, cool: 0, walk: 0, speed: 0, recoil: 0 };
  function placeHero() { [hero.x, hero.z] = CFG.hero.start; hero.face = 0; }

  // ---- buildings ---------------------------------------------------------------
  const built = { towers: [null, null, null, null], castle: null, houses: [], gate: null }, pops = [];
  // Squash-and-stretch entrance
  function pop(o, size = 1) { pops.push({ o, t: 0, size }); o.scale.setScalar(0.01); }
  function setTower(i, lvl, animate) {
    const old = built.towers[i], [x, z] = CFG.towers[i].pos;
    if (old) scene.remove(old.obj);
    if (!lvl) { built.towers[i] = null; return; }
    const obj = Models.tower(lvl); obj.position.set(x, 0, z); scene.add(obj);
    built.towers[i] = { obj, x, z, lvl, cool: 0.3, face: old ? old.face : 0, recoil: 0, i };
    if (animate) { pop(obj); Fx.rubble(x, z, 1.1, 16); Sound.build(); World.shake(0.3); }
  }
  function setCastle(up, animate) {
    if (built.castle) scene.remove(built.castle);
    built.castle = up ? Models.stoneCastle() : Models.woodCastle(); scene.add(built.castle);
    if (animate) { pop(built.castle, built.castle.scale.x); Fx.rubble(0, 0, 3.6, 46); Sound.build(); World.shake(0.6); }
  }
  const HOUSES = [[-5.6, -3.4], [-2.9, -6.5], [3.6, -6.1], [6.7, -2.6], [6.4, 1.6]];
  function setHouses(on, animate) {
    built.houses.forEach(h => scene.remove(h)); built.houses = [];
    if (on) HOUSES.forEach(([x, z], i) => {
      const add = () => { const h = Models.house(i); h.position.set(x, 0, z); scene.add(h); built.houses.push(h); syncColliders(); if (animate) { pop(h); Fx.rubble(x, z, 1.1, 10); Sound.build(); } };
      animate ? later(0.25 + i * 0.14, add) : add();
    });
  }
  let gateS = 0;
  for (let s = 0, o = {}; s < World.len; s += 0.2) if (World.at(s, 0, o).x < 12.4) { gateS = s; break; }
  function setGate(on, animate) {
    if (built.gate) scene.remove(built.gate); built.gate = null;
    if (!on) return;
    const o = World.at(gateS, 0, {}), g = Models.gate(CFG.roadHalf + 0.15);
    g.position.set(o.x, 0, o.z); g.rotation.y = Math.atan2(o.tx, o.tz); scene.add(g);
    built.gate = g; g.userData.grate.position.y = animate ? 0 : -3.2; g.userData.want = animate ? 0 : -3.2;
    if (animate) { pop(g); Fx.rubble(o.x, o.z, 3, 30); Sound.build(); World.shake(0.5); }
  }
  function syncColliders() {
    const c = World.colliders; c.length = 0;
    c.push({ x: 0, z: 0, r: S.castleUp ? 3.7 : 3.5 }, { x: -4.7, z: 1.5, r: 0.4 });
    for (const t of built.towers) if (t) c.push({ x: t.x, z: t.z, r: 0.95 });
    for (const h of built.houses) c.push({ x: h.position.x, z: h.position.z, r: 1.25 });
    if (built.gate) for (const s of [1, -1]) { const o = World.at(gateS, s * (CFG.roadHalf + 1.05), {}); c.push({ x: o.x, z: o.z, r: 1.3 }); }
  }

  // ---- build pads ---------------------------------------------------------------
  function coinIcon(g, x, y, r) {
    g.fillStyle = '#7d4a08'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = '#f8b925'; g.beginPath(); g.arc(x, y, r * 0.84, 0, 7); g.fill();
    g.fillStyle = '#a8650c'; const w = r * 0.5;
    g.beginPath(); [[-w, w * 0.8], [w, w * 0.8], [w * 1.15, -w * 0.8], [w * 0.5, -w * 0.05], [0, -w], [-w * 0.5, -w * 0.05], [-w * 1.15, -w * 0.8]].forEach(([a, b]) => g.lineTo(x + a, y + b)); g.fill();
  }
  const PAD = 3;
  function addPad(def, animate) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(PAD, PAD), new THREE.MeshLambertMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
    m.rotation.set(-Math.PI / 2, 0, -0.62); m.position.set(def.pos[0], 0.06, def.pos[1]); m.receiveShadow = true; scene.add(m);
    const p = { ...def, paid: def.paid || 0, mesh: m, tex, g: c.getContext('2d'), hold: 0, acc: 0, shown: -1 };
    pads.push(p); drawPad(p);
    if (animate) { pop(m); Sound.pay(); }
    return p;
  }
  function drawPad(p) {
    if (p.shown === p.paid) return; p.shown = p.paid;
    const g = p.g, left = p.cost - p.paid, k = p.paid / p.cost;
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(122,72,24,.82)'; g.fillRect(16, 16, 224, 224);
    g.fillStyle = '#1650d8'; g.fillRect(16, 240 - 224 * k, 224, 224 * k);
    g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(128, 128); g.rotate(i * Math.PI / 2);
      g.beginPath(); g.moveTo(-112, -74); g.lineTo(-112, -112); g.lineTo(-74, -112); g.moveTo(-34, -112); g.lineTo(34, -112); g.stroke(); g.restore();
    }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${left > 99 ? 104 : 124}px "Lilita One", Impact, sans-serif`;
    const up = p.kind === 'up';
    g.fillText(left, 128, up ? 96 : 112);
    if (up) { // what it buys: a bow for the king, chevrons for a ballista
      g.save(); g.translate(82, 186); g.lineWidth = 10; g.strokeStyle = '#ffd45a';
      g.beginPath();
      if (p.target === 'bow') { g.arc(-22, 0, 36, -1.1, 1.1); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-30, 0); g.lineTo(38, 0); g.moveTo(24, -13); g.lineTo(38, 0); g.lineTo(24, 13); }
      else { g.moveTo(-26, 2); g.lineTo(0, -24); g.lineTo(26, 2); g.moveTo(-26, 30); g.lineTo(0, 4); g.lineTo(26, 30); }
      g.stroke(); g.restore();
    }
    coinIcon(g, up ? 172 : 128, up ? 188 : 198, 25);
    p.tex.needsUpdate = true;
  }
  function onPad(p) {
    const dx = hero.x - p.pos[0], dz = hero.z - p.pos[1], a = 0.62, u = dx * Math.cos(a) + dz * Math.sin(a), v = -dx * Math.sin(a) + dz * Math.cos(a);
    return Math.max(Math.abs(u), Math.abs(v)) < PAD / 2;
  }
  const upTarget = n => CFG.upgradeOrder[n % CFG.upgradeOrder.length];
  function upDef(u) {
    const t = upTarget(u.n);
    return { kind: 'up', target: t, up: u, paid: u.paid, cost: CFG.upgradeCost(u.n), pos: t === 'bow' ? CFG.bowPad.pos : CFG.towers[t].upPad };
  }
  function nextPads(animate) {
    if (!S.castleUp) {
      if (pads.length) return;
      const i = S.towers.indexOf(0);
      addPad(i >= 0 ? { kind: 'tower', target: i, cost: CFG.towers[i].cost, pos: CFG.towers[i].pos } : { kind: 'castle', cost: CFG.castlePad.cost, pos: CFG.castlePad.pos }, animate);
      return;
    }
    if (S.day < 2) return;
    while (S.up.length < 2) {
      let n = S.upNext;
      while (S.up.some(u => upTarget(u.n) === upTarget(n)) || S.done?.includes(n)) n++;
      (S.done ||= []).push(n);
      while (S.done.includes(S.upNext)) { S.done.splice(S.done.indexOf(S.upNext), 1); S.upNext++; }
      S.up.push({ n, paid: 0 });
    }
    for (const u of S.up) if (!pads.some(p => p.up === u)) addPad(upDef(u), animate);
  }
  function complete(p) {
    pads.splice(pads.indexOf(p), 1); scene.remove(p.mesh); p.tex.dispose();
    if (p.kind === 'tower') { S.towers[p.target] = 1; setTower(p.target, 1, true); }
    else if (p.kind === 'castle') raiseTown();
    else {
      S.up.splice(S.up.indexOf(p.up), 1);
      if (p.target === 'bow') {
        S.bow++; Sound.build(); Fx.rubble(hero.x, hero.z, 0.8, 18); toast(`${CFG.bow(S.bow).shots} arrows per shot, ${CFG.bow(S.bow).dmg} damage`);
      } else { S.towers[p.target]++; setTower(p.target, S.towers[p.target], true); toast(`Ballista level ${S.towers[p.target]}`); }
    }
    syncColliders();
    later(0.7, () => nextPads(true));
  }
  // The castle upgrade: everything turns to stone, one building after another
  function raiseTown() {
    S.castleUp = true; hp = CFG.castleHp; setCastle(true, true); setHouses(true, true);
    [1, 0, 2, 3].forEach((i, k) => later(0.5 + k * 0.22, () => { S.towers[i] = Math.max(2, S.towers[i]); setTower(i, S.towers[i], true); syncColliders(); }));
    later(1.7, () => { setGate(true, true); syncColliders(); if (enemies.length || queue.length) built.gate.userData.want = -3.2; });
  }

  // ---- enemies --------------------------------------------------------------------
  const LANES = [-0.48, 0.48, -1.42, 1.42];
  const soldierM = Fx.pool(Models.soldierGeo, Models.mat.clone(), CFG.maxAlive + 60, true); soldierM.receiveShadow = true;
  soldierM.setColorAt(0, new THREE.Color(1, 1, 1));
  let laneFlip = 0;
  function spawn(kind) {
    const big = kind !== 's', T = CFG[{ s: 'soldier', g: 'giant', w: 'warlord', b: 'breaker' }[kind]], h = T.hp(S.day);
    const e = { kind, T, s: 0, lane: big ? 0 : laneFlip++ % 2, lat: 0, hp: h, max: h, incoming: 0, x: 99, z: 0, aimY: big ? T.r * 1.1 : 0.8, face: 0, phase: Math.random() * 6, slow: 0, flash: 0, dead: false };
    e.lat = big ? 0 : LANES[e.lane] + (Math.random() - 0.5) * 0.14; e.wob = e.lat - (big ? 0 : LANES[e.lane]);
    if (big) {
      e.obj = Models.giant(kind); scene.add(e.obj);
      e.label = document.createElement('b'); e.label.className = kind === 'w' ? 'hp boss' : 'hp'; e.label.textContent = h; $('labels').append(e.label);
      if (kind === 'b') toast('Gate breaker! Arrows won\'t slow him');
    }
    enemies.push(e); return e;
  }
  function planWaves() {
    queue = CFG.waves(S.day).map(w => w.slice()); spawnT = gapT = 0; slain = 0;
    total = queue.reduce((n, [k, v]) => n + ('sgwb'.includes(k) ? v : 0), 0);
  }
  function runSpawner(dt) {
    if (!queue.length) return;
    const step = queue[0], [k] = step;
    if (k === 'clear') { if (enemies.length <= step[1]) queue.shift(); return; }
    if (k === 'gap') { if ((gapT += dt) >= step[1]) { gapT = 0; queue.shift(); if (queue.length) Sound.horn(); } return; }
    if (enemies.length >= CFG.maxAlive) return;
    spawnT -= dt;
    while (spawnT <= 0 && step[1] > 0) {
      if (k === 's') { spawn('s'); step[1]--; if (step[1] > 0) { spawn('s'); step[1]--; } spawnT += CFG.soldier.gap * 1.08 / CFG.soldier.speed; }
      else { spawn(k); step[1]--; spawnT += (k === 'g' ? CFG.giant.r * 1.6 : 4) / CFG.giant.speed; }
    }
    if (step[1] <= 0) queue.shift();
  }
  const limit = [0, 0, 0, 0];
  // Front to back: nobody may walk through the one ahead, so a slowed giant makes
  // the horde bunch up behind it and spill from two files into four.
  function moveEnemies(dt) {
    enemies.sort((a, b) => b.s - a.s); limit.fill(1e9);
    for (const e of enemies) {
      const big = e.kind !== 's', v = e.T.speed * (e.s < World.fastS ? CFG.fastMul : 1) * (e.slow > 0 ? e.T.slow : 1), want = e.s + v * dt, was = e.s;
      e.slow -= dt; e.flash = Math.max(0, e.flash - dt * 7);
      if (big) {
        e.s = Math.max(e.s, Math.min(want, Math.min(...limit) - e.T.r * 0.55));
        limit.fill(e.s - e.T.r * 0.95);
      } else {
        if (want > limit[e.lane]) { let b = 0; for (let i = 1; i < 4; i++) if (limit[i] > limit[b] + 0.01) b = i; if (limit[b] > limit[e.lane] + 0.5) e.lane = b; }
        e.s = Math.max(e.s, Math.min(want, limit[e.lane]));
        limit[e.lane] = e.s - e.T.gap;
        e.lat += (LANES[e.lane] + e.wob - e.lat) * Math.min(1, dt * 4);
      }
      World.at(e.s, e.lat, e); e.face = Math.atan2(e.tx, e.tz);
      e.phase += dt * (4 + (e.s - was) / dt * 3.4);
      if (e.s >= World.len - 0.5) reachCastle(e);
    }
    if (enemies.some(e => e.dead)) enemies = enemies.filter(e => !e.dead);
  }
  function drop(e) { e.dead = true; slain++; if (e.obj) { scene.remove(e.obj); e.obj.traverse(o => o.geometry?.dispose()); e.obj.userData.mat.dispose(); e.label.remove(); } }
  function reachCastle(e) {
    if (e.dead) return; drop(e);
    hp = Math.max(0, hp - e.T.hit); World.shake(e.kind === 's' ? 0.25 : 0.7); Sound.hurt();
    Fx.burst(e.x, 1, e.z, 8, [0x8a5a48, 0xffffff, PAL.red], 4, 0.2);
    $('castle').classList.remove('hit'); void $('castle').offsetWidth; $('castle').classList.add('hit');
    if (hp <= 0 && mode === 'play') lose();
  }
  function damage(e, n) {
    if (e.dead) return;
    e.hp -= n; e.flash = 1;
    if (e.kind !== 's') { e.slow = 0.35; e.label.textContent = Math.max(0, Math.ceil(e.hp)); Sound.clang(); }
    if (e.hp > 0) return;
    drop(e); kills++;
    if (e.kind === 's') {
      Fx.burst(e.x, 0.8, e.z, 5, [0xffffff, 0xffffff, 0xffb9b4], 3.6, 0.21, 0.45); Sound.pop();
      dropCoins(e.x, e.z, e.T.coins, 0.6);
    } else {
      Fx.burst(e.x, 1.6, e.z, 34, [0xffffff, 0xffd9d2, PAL.red, 0xffffff], 7, 0.34, 0.8); Fx.star(e.x, 2, e.z, 6);
      dropCoins(e.x, e.z, e.T.coins, 2); Sound.giant(); World.shake(0.5); freeze = 0.055;
      const left = Math.round(World.len - e.s); if (left <= 12) toast(`Stopped ${left} ${left === 1 ? 'step' : 'steps'} from the gate!`);
    }
  }

  // ---- coins ------------------------------------------------------------------------
  const MAXC = 640, coinM = Fx.pool(Models.coinGeo, Models.mat, MAXC, true);
  function dropCoins(x, z, n, spread) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = Fx.rand(0.3, 1) * spread * 1.6;
      coins.push({ st: 'air', x, y: 0.9, z, vx: Math.cos(a) * v, vy: Fx.rand(4.5, 6.5), vz: Math.sin(a) * v, r: Math.random() * 6, tilt: 1.57, t: 0 });
    }
    if (coins.length > MAXC - 40) coins.filter(c => c.st === 'rest').slice(0, 60).forEach(c => { c.st = 'home'; c.t = 0; });
  }
  function moveCoins(dt) {
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i]; c.t += dt;
      if (c.st === 'air') {
        c.vy -= 17 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.r += dt * 7;
        if (c.y < 0.3 && c.vy < 0) { if (c.vy < -3) { c.y = 0.3; c.vy *= -0.36; c.vx *= 0.4; c.vz *= 0.4; } else { c.st = 'rest'; c.y = 0.3; } }
      } else if (c.st === 'rest') {
        c.r += dt * 1.6;
      } else if (c.st === 'home') {
        const dx = hero.x - c.x, dy = 1.1 - c.y, dz = hero.z - c.z, d = Math.hypot(dx, dy, dz), step = (7 + c.t * 38) * dt; c.r += dt * 14;
        if (d <= step + 0.25) { coins.splice(i, 1); S.coins++; Sound.coin(); bump(); continue; }
        c.x += dx / d * step; c.y += dy / d * step + Math.max(0, 0.18 - c.t) * dt * 30; c.z += dz / d * step; continue;
      } else { // paying: a high arc from the king to the pad
        const k = Math.min(1, c.t / 0.42); c.r += dt * 16;
        c.x = World.lerp(c.x0, c.x1, k); c.z = World.lerp(c.z0, c.z1, k); c.y = 1.4 * (1 - k) + Math.sin(k * Math.PI) * 2.6;
        if (k >= 1) coins.splice(i, 1);
        continue;
      }
      const m = CFG.hero.magnet; if (c.t > 0.25 && (c.x - hero.x) ** 2 + (c.z - hero.z) ** 2 < m * m) { c.st = 'home'; c.t = 0; }
    }
  }
  function payPads(dt) {
    for (const p of pads.slice()) {
      if (!onPad(p)) { p.hold = 0; continue; }
      if ((p.hold += dt) < 0.18) continue;
      const each = Math.max(0.012, Math.min(0.09, 1.4 / p.cost)); p.acc += dt;
      while (p.acc >= each && S.coins > 0 && p.paid < p.cost) {
        p.acc -= each; S.coins--; p.paid++; if (p.up) p.up.paid = p.paid;
        Sound.pay();
        coins.push({ st: 'pay', x: hero.x, y: 1.4, z: hero.z, x0: hero.x, z0: hero.z, x1: p.pos[0] + Fx.rand(-0.6, 0.6), z1: p.pos[1] + Fx.rand(-0.6, 0.6), r: 0, t: 0 });
      }
      if (S.coins <= 0) p.acc = 0;
      drawPad(p);
      if (p.paid >= p.cost) complete(p);
    }
  }

  // ---- shooting ----------------------------------------------------------------------
  // Skips anyone who already has enough arrows in the air to kill them
  const open = e => !e.dead && e.hp > e.incoming && e.x < 27;
  function fire(from, y, e, dmg, splash, size) {
    e.incoming += dmg;
    Fx.shoot({ x: from.x, y, z: from.z, dx: e.x - from.x, dy: 0, dz: e.z - from.z, tx: e.x, ty: e.aimY, tz: e.z, target: e, dmg, splash, size, flown: 0 });
  }
  function onHit(a) {
    const e = a.target; e.incoming -= a.dmg;
    Fx.star(a.tx, a.ty, a.tz, e.kind === 's' ? 1.5 : 2.3);
    if (!e.dead) damage(e, a.dmg);
    if (a.splash) { let n = a.splash; for (const o of enemies) { if (!n) break; if (o !== e && !o.dead && o.kind === 's' && (o.x - a.tx) ** 2 + (o.z - a.tz) ** 2 < 2.9) { damage(o, a.dmg); n--; } } }
  }
  const turn = (a, b, k) => { let d = (b - a) % 6.28318; if (d > 3.14159) d -= 6.28318; if (d < -3.14159) d += 6.28318; return a + d * Math.min(1, k); };
  function heroFire(dt) {
    hero.cool -= dt; hero.recoil = Math.max(0, hero.recoil - dt * 6);
    const w = CFG.bow(S.bow), R = CFG.hero.range ** 2, near = [];
    for (const e of enemies) { const d = (e.x - hero.x) ** 2 + (e.z - hero.z) ** 2; if (d < R && open(e)) near.push([d, e]); }
    near.sort((a, b) => a[0] - b[0]); hero.aim = near.length ? near[0][1] : null;
    if (!near.length || hero.cool > 0) return;
    hero.cool = CFG.hero.interval; hero.recoil = 1; Sound.bow();
    for (let i = 0; i < w.shots; i++) { const e = near[i % near.length][1]; if (i < near.length || e.hp > e.incoming) fire(hero, 1.05, e, w.dmg, 0, 1); }
  }
  function towersFire(dt) {
    for (const t of built.towers) if (t) {
      const w = CFG.tower(t.lvl); t.cool -= dt; t.recoil = Math.max(0, t.recoil - dt * 3.4);
      let e = null; for (const o of enemies) if (open(o) && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < w.range ** 2) { e = o; break; }  // enemies are sorted front first
      if (e) {
        t.face = turn(t.face, Math.atan2(e.x - t.x, e.z - t.z), dt * 14);
        if (t.cool <= 0) { t.cool = w.interval; t.recoil = 1; fire(t, 2.95, e, w.dmg, w.splash, 1.25); Sound.bolt(); }
      }
      t.obj.userData.head.rotation.y = t.face; t.obj.userData.head.position.z = 0; t.obj.userData.bolt.visible = t.recoil < 0.35; t.obj.userData.bolt.position.z = -Math.max(0, t.recoil) * 0.5;
    }
  }

  // ---- input ----------------------------------------------------------------------------
  const keys = new Set(), stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 }, R = 56;
  canvas.addEventListener('pointerdown', ev => {
    Sound.init(); if (stick.id !== null) return;
    stick.id = ev.pointerId; stick.x0 = ev.clientX; stick.y0 = ev.clientY; stick.x = stick.y = 0;
    try { canvas.setPointerCapture(ev.pointerId); } catch {}
    const j = $('stick'); j.style.transform = `translate(${ev.clientX}px,${ev.clientY}px)`; j.hidden = mode !== 'play'; j.firstElementChild.style.transform = '';
  });
  canvas.addEventListener('pointermove', ev => {
    if (ev.pointerId !== stick.id) return;
    let dx = ev.clientX - stick.x0, dy = ev.clientY - stick.y0; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    stick.x = dx / R; stick.y = dy / R; $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
  });
  const lift = ev => { if (ev.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').hidden = true; } };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, lift);
  canvas.addEventListener('contextmenu', ev => ev.preventDefault());
  addEventListener('keydown', ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^(Arrow|Key[WASD]$)/.test(ev.code)) { keys.add(ev.code); Sound.init(); ev.preventDefault(); }
    if ((ev.code === 'Escape' || ev.code === 'KeyP') && !ev.repeat && mode === 'play') pause(!paused);
    if (ev.code === 'KeyM' && !ev.repeat) mute();
  });
  addEventListener('keyup', ev => keys.delete(ev.code));
  addEventListener('blur', () => { keys.clear(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(true); });

  function moveHero(dt) {
    const k = (a, b) => +(keys.has(a) || keys.has(b));
    let dx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x, dz = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') + stick.y, m = Math.hypot(dx, dz);
    if (m < 0.12 || mode !== 'play') dx = dz = m = 0;
    const pace = Math.min(1, m); if (m) { dx /= m; dz /= m; }
    hero.speed = pace; hero.x += dx * pace * CFG.hero.speed * dt; hero.z += dz * pace * CFG.hero.speed * dt;
    // the horde shoulders him aside rather than hurting him
    for (const e of enemies) { const r = e.kind === 's' ? 0.75 : e.T.r + 0.35, x = hero.x - e.x, z = hero.z - e.z, d = Math.hypot(x, z); if (d < r && d > 0.001) { const q = Math.min(r - d, dt * 9); hero.x += x / d * q; hero.z += z / d * q; } }
    World.constrain(hero);
    if (hero.aim && !hero.aim.dead) hero.face = turn(hero.face, Math.atan2(hero.aim.x - hero.x, hero.aim.z - hero.z), dt * 16);
    else if (m) hero.face = turn(hero.face, Math.atan2(dx, dz), dt * 12);
    if (m && !taught) { hero.moved = (hero.moved || 0) + dt; if (hero.moved > 0.5) { taught = true; $('hint').classList.add('gone'); } }
  }

  // ---- flow ---------------------------------------------------------------------------------
  function panel(name) { for (const el of document.querySelectorAll('.panel')) el.hidden = el.id !== name; $('hud').classList.toggle('off', name === 'title' || name === 'night'); }
  let toastT = 0;
  function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); toastT = 2.4; }
  function clearField() {
    enemies.forEach(e => { if (e.obj) { scene.remove(e.obj); e.label.remove(); } }); enemies = []; coins = []; timers = []; pops.length = 0; Fx.clear();
    pads.forEach(p => scene.remove(p.mesh)); pads = [];
  }
  function load(state) {
    S = state; clearField(); hp = CFG.castleHp;
    setCastle(S.castleUp); setHouses(S.castleUp); setGate(S.castleUp); S.towers.forEach((l, i) => setTower(i, l)); syncColliders(); placeHero();
  }
  function beginDay() {
    dayStart = JSON.stringify(S); store.set('save', S);
    mode = 'play'; paused = false; nightT = 0; hp = CFG.castleHp; kills = 0; dayTime = 0; freeze = 0; panel(null); World.zoomTo(1);
    if (built.gate) built.gate.userData.want = -3.2;
    planWaves(); nextPads(S.day > 1);
    if (S.day === 1 && !S.castleUp) { // open like the clip: the column is already rounding the bend
      const front = World.len - 21, rows = 17;
      for (let r = 0; r < rows; r++) for (let j = 0; j < 2; j++) { const e = spawn('s'); e.s = front - r * CFG.soldier.gap * 1.08; World.at(e.s, e.lat, e); e.face = Math.atan2(e.tx, e.tz); }
      queue[0][1] -= rows * 2; spawnT = 0.2;
    } else Sound.horn();
    $('hint').classList.toggle('gone', taught);
    if (S.day > 1) toast(`Day ${S.day}`);
  }
  function checkEnd() {
    if (queue.length || enemies.length || !S.castleUp || timers.length) return;
    mode = 'dusk'; coins.forEach(c => { if (c.st === 'rest' || c.st === 'air') { c.st = 'home'; c.t = 0; } });
    later(0.7, () => { built.gate.userData.want = 0; World.zoomTo(1.12); nightT = 1; Sound.win(); });
    later(3.9, () => {
      const best = Math.max(store.get('best') || 0, S.day); store.set('best', best);
      $('nightTitle').textContent = `Day ${S.day} held`; $('nKills').textContent = kills; $('nCoins').textContent = S.coins;
      $('nWall').textContent = Math.round(hp / CFG.castleHp * 100) + '%'; $('nNext').textContent = `Start day ${S.day + 1}`;
      $('nNote').textContent = S.day === 1 ? 'The town is stone now. Tomorrow you can upgrade your bow and every ballista.' : S.day === 2 ? 'Scouts report a warlord on the road tomorrow.' : `Best run so far: day ${best}.`;
      if (rival && S.day === rival) $('nNote').textContent = `Level with your friend at ${days(rival)}. One more to beat them.`;
      if (rival && S.day === rival + 1) $('nNote').textContent = `You beat your friend's ${days(rival)}! Send the challenge back.`;
      setShare(S.day, `I held my castle for ${days(S.day)} in Crownhold. Can you beat that?`);
      S.day++; dayStart = JSON.stringify(S); store.set('save', S); mode = 'night'; panel('night');
    });
  }
  function lose() {
    mode = 'lost'; World.shake(1); Sound.lose(); Fx.rubble(0, 1, 3.4, 60); if (built.castle) built.castle.rotation.z = 0.09;
    const got = kills, all = total, day = S.day, tries = store.get('tries') || {}, old = Math.min(tries[day] || 0, all);  // kills, not raiders who got in
    if (got > old) { tries[day] = got; store.set('tries', tries); }
    later(1.3, () => {
      $('lostNote').textContent = got < all * 0.5 ? 'Coins only help once they are spent. Get the first ballistas up early.' : 'So close. Stay near the front of the column so your arrows never stop.';
      $('lostBar').style.width = got / all * 100 + '%'; $('lostPct').textContent = `${got} of ${all} raiders stopped`;
      $('lostMark').hidden = !old; $('lostMark').style.left = old / all * 100 + '%';
      $('lostBest').textContent = !old ? '' : got > old ? `New best! ${got - old} more than before` : got === old ? 'Level with your best' : old - got <= all * 0.12 ? `Your best: ${old}. Only ${old - got} short!` : `Your best: ${old}`;
      setShare(day - 1, day === 1 ? `Raiders took my castle after I stopped ${got} of them in Crownhold. Can you hold the first day?` : `I held my castle for ${days(day - 1)} in Crownhold. Can you beat that?`);
      panel('lost');
    });
  }
  // ---- challenge a friend: the link carries the days to beat, e.g. ?beat=6 ----
  const days = n => `${n} ${n === 1 ? 'day' : 'days'}`;
  const asked = /[?&]beat=(\d{1,3})(?:&|$)/.exec(location.search), rival = asked ? +asked[1] : 0;
  let share = null;
  function setShare(held, text) {
    share = { text, url: CFG.url + (held > 0 ? `?beat=${held}` : '') };
    for (const b of document.querySelectorAll('.share')) b.textContent = 'Challenge a friend';
  }
  async function challenge(b) {
    const s = share; if (!s) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'Crownhold', ...s }); return; } catch (err) { if (err.name === 'AbortError') return; }  // closed the sheet
    }
    try { await navigator.clipboard.writeText(`${s.text} ${s.url}`); b.textContent = 'Copied. Paste it to a friend'; }
    catch { b.textContent = s.url.replace('https://', ''); }  // no clipboard either: show the address
  }
  for (const b of document.querySelectorAll('.share')) b.addEventListener('click', () => challenge(b));

  function pause(v) { if (mode !== 'play') return; paused = v; panel(v ? 'pause' : null); keys.clear(); }
  function mute() { const m = Sound.toggle(); $('mute').setAttribute('aria-pressed', m); $('mute').classList.toggle('muted', m); }

  const click = (id, fn) => $(id).addEventListener('click', () => { Sound.init(); fn(); });
  click('play', () => { const s = store.get('save'); if (s && s.day > 1) load(s); beginDay(); });
  click('restart', () => { load(fresh()); World.setNight(0); beginDay(); });
  click('nNext', () => { World.zoomTo(1); beginDay(); });
  click('retry', () => { load(JSON.parse(dayStart)); beginDay(); });
  click('pauseBtn', () => pause(true)); click('resume', () => pause(false)); click('mute', mute);
  click('pRetry', () => { load(JSON.parse(dayStart)); beginDay(); });
  click('fresh', () => { load(fresh()); World.setNight(0); beginDay(); });
  $('mute').classList.toggle('muted', Sound.muted); $('mute').setAttribute('aria-pressed', Sound.muted);

  // ---- simulation ------------------------------------------------------------------------------
  function step(dt) {
    time += dt;
    for (const t of timers.slice()) if ((t.t -= dt) <= 0) { timers.splice(timers.indexOf(t), 1); t.fn(); }
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i], k = Math.min(1, (p.t += dt) / 0.5), e = 1 + Math.pow(2, -9 * k) * Math.sin((k * 9 - 0.75) * 2.094) , q = k >= 1 ? 1 : e;
      p.o.scale.set(p.size * (2 - q) * Math.min(1, k * 6), p.size * q * Math.min(1, k * 6), p.size * (2 - q) * Math.min(1, k * 6)); if (k >= 1) { p.o.scale.setScalar(p.size); pops.splice(i, 1); }
    }
    if (mode === 'play') { dayTime += dt; runSpawner(dt); }
    if (mode === 'play' || mode === 'lost') moveEnemies(dt);
    moveHero(dt);
    if (mode === 'play') { heroFire(dt); payPads(dt); }
    if (mode === 'play' || mode === 'lost') towersFire(dt);
    Fx.update(dt, onHit); moveCoins(dt);
    if (mode === 'play') checkEnd();
    if (built.gate) { const g = built.gate.userData; g.grate.position.y += (g.want - g.grate.position.y) * Math.min(1, dt * 5); }
    if (Math.abs(World.night - nightT) > 0.001) World.setNight(World.night + Math.sign(nightT - World.night) * Math.min(Math.abs(nightT - World.night), dt / (nightT ? 3 : 1.4)));
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
  }

  // ---- drawing -----------------------------------------------------------------------------------
  const d = new THREE.Object3D(), col = new THREE.Color(), v = new THREE.Vector3();
  let W = 1, H = 1, bumpT = 0;
  const bump = () => { bumpT = 1; };
  function drawAll(dt) {
    let n = 0;
    for (const e of enemies) {
      const w = Math.sin(e.phase);
      if (e.kind === 's') {
        d.position.set(e.x, Math.abs(w) * 0.13, e.z); d.rotation.set(0.1, e.face, w * 0.13, 'YXZ'); d.scale.setScalar(1.12 + e.flash * 0.1); d.updateMatrix();
        soldierM.setMatrixAt(n, d.matrix); soldierM.setColorAt(n++, col.setScalar(1 + e.flash * 2.5));
      } else {
        const u = e.obj.userData, p = Math.sin(e.phase * 0.5);
        e.obj.position.set(e.x, 0, e.z); e.obj.rotation.y = e.face; u.mat.emissiveIntensity = e.flash * 0.34;
        u.body.position.y = Math.abs(p) * 0.12; u.body.rotation.z = p * 0.07; u.body.rotation.x = 0.1 - e.flash * 0.14;
        u.armL.rotation.x = p * 0.5; u.armR.rotation.x = -0.25 - p * 0.35; u.legL.position.z = p * 0.32; u.legR.position.z = -p * 0.32;
        v.set(e.x, e.kind === 'w' ? 5.6 : 3.7, e.z).project(camera);
        const on = v.x > -1.15 && v.x < 1.15 && v.y > -1.1 && v.y < 1.1; e.label.style.display = on ? '' : 'none';
        if (on) e.label.style.transform = `translate(${((v.x + 1) / 2 * W).toFixed(1)}px,${((1 - v.y) / 2 * H).toFixed(1)}px) translate(-50%,-50%) scale(${1 + e.flash * 0.18})`;
      }
    }
    Fx.flush(soldierM, n);
    n = 0;
    for (const c of coins) { if (n >= MAXC) break; d.position.set(c.x, c.y, c.z); d.rotation.set(1.15, c.r, 0, 'YXZ'); d.scale.setScalar(1.12); d.updateMatrix(); coinM.setMatrixAt(n++, d.matrix); }
    Fx.flush(coinM, n);

    // the king
    const u = heroM.userData, run = hero.speed; hero.walk += dt * (run ? 13 : 0); const w = Math.sin(hero.walk) * run;
    hero.y += (World.heightAt(hero.x, hero.z) - hero.y) * Math.min(1, dt * 14); heroM.position.set(hero.x, hero.y, hero.z); heroM.rotation.y = hero.face;
    u.legL.rotation.x = w * 0.9; u.legR.rotation.x = -w * 0.9;
    u.body.position.y = Math.abs(Math.cos(hero.walk)) * 0.09 * run + Math.sin(time * 2.6) * 0.015; u.body.rotation.x = run * 0.1 - hero.recoil * 0.12; u.body.rotation.z = w * 0.05;
    u.bow.position.z = 0.36 - hero.recoil * 0.12;
    wave(u.cape, (x, y, b) => { const k = -y / 1.15; return [x * (1 + k * 0.35), y + k * k * (0.12 + run * 0.4), b - k * (0.16 + run * 0.62) - Math.sin(time * (5 + run * 6) - k * 4 + x * 2) * 0.09 * k]; });
    if (built.castle) wave(built.castle.userData.flag, (x, y) => { const k = x / 2.4; return [x, y - k * 0.12 + Math.sin(time * 5 - x * 2.6) * 0.09 * k, Math.sin(time * 5.6 - x * 3) * 0.3 * k]; });
    Fx.draw();
    if (mode === 'title') World.follow(-1 + Math.sin(time * 0.25) * 1.5, 8.5, dt); else if (mode === 'dusk' || mode === 'night') World.follow(1, 5.5, dt); else World.follow(hero.x + 2, hero.z, dt);
    hud(dt);
    renderer.render(scene, camera);
  }
  function wave(m, f) {
    const a = m.geometry.attributes.position, b = m.userData.base;
    for (let i = 0; i < a.count; i++) { const [x, y, z] = f(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]); a.setXYZ(i, x, y, z); }
    a.needsUpdate = true; m.geometry.computeVertexNormals();
  }
  const shown = {};
  function put(id, key, val, apply) { if (shown[id + key] !== val) { shown[id + key] = val; apply($(id), val); } }
  function hud(dt) {
    put('coinN', 't', S.coins, (e, x) => { e.textContent = x; }); put('dayN', 't', S.day, (e, x) => { e.textContent = 'Day ' + x; });
    put('castleBar', 'w', Math.round(hp / CFG.castleHp * 100), (e, x) => { e.style.width = x + '%'; e.classList.toggle('low', x <= 35); });
    const danger = mode === 'play' && !paused && enemies.length > 0 && enemies[0].s > World.len - 10;  // sorted front first
    put('castle', 'd', danger, (e, x) => e.classList.toggle('danger', x)); if (danger) Sound.heart();
    put('waveBar', 'w', Math.round(slain / total * 100), (e, x) => { e.style.width = x + '%'; });
    if (bumpT > 0) { bumpT = Math.max(0, bumpT - dt * 7); $('coinPill').style.transform = `scale(${1 + bumpT * 0.07})`; }
  }
  let ratio = Math.min(devicePixelRatio || 1, 1.75);
  function resize() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); World.resize(W, H); }
  addEventListener('resize', resize);

  function advance(dt) { if (paused) return; if (freeze > 0) { freeze -= dt; return; } const n = Math.max(1, Math.ceil(dt / 0.0334)); for (let i = 0; i < n; i++) step(dt / n); }
  // On slow devices trade sharpness for pace. If a step down does not speed things
  // up (a 30 Hz screen, a throttled tab), put it back and leave it alone.
  const Q = { on: ratio > 1, sum: 0, n: 0, before: 0, from: 0 };
  function tuneQuality(raw) {
    if (!Q.on || raw > 0.25) return;
    Q.sum += raw;
    if (++Q.n < 75) return;
    const avg = Q.sum / Q.n; Q.sum = Q.n = 0;
    if (Q.before && avg > Q.before * 0.88) { ratio = Q.from; Q.on = false; resize(); return; }
    Q.before = 0;
    if (avg > 0.023) {
      if (ratio <= 1) { Q.on = false; return; }
      Q.before = avg; Q.from = ratio; ratio = Math.max(1, ratio - 0.35); resize();
    }
  }
  let last = 0;
  function frame(t) {
    const raw = (t - last) / 1000, dt = Math.min(0.1, raw || 0.016); last = t;
    advance(dt); drawAll(paused ? 0 : dt);
    tuneQuality(raw);
    requestAnimationFrame(frame);
  }

  resize(); load(fresh());
  const saved = store.get('save'), best = store.get('best');
  if (saved && saved.day > 1) { $('play').textContent = `Continue day ${saved.day}`; $('restart').hidden = false; }
  if (best) $('best').textContent = `Longest reign: ${best} ${best === 1 ? 'day' : 'days'}`;
  if (rival) $('pitch').textContent = `Your friend held the castle for ${days(rival)}. Can you hold it longer?`;
  panel('title');
  document.fonts?.load('40px "Lilita One"').then(() => pads.forEach(p => { p.shown = -1; drawPad(p); })).catch(() => {});
  // Draw one of everything now, by day and by night, so no shader compiles mid-fight
  function warmUp() {
    const g = Models.giant(), t = Models.stoneCastle(), pools = scene.children.filter(o => o.isInstancedMesh);
    g.position.set(0, 0, 9); t.position.set(5, 0, 9); scene.add(g, t); World.follow(0, 9, 0, true);
    for (const n of [0.5, 0]) { World.setNight(n); pools.forEach(p => { p.count = 1; }); renderer.render(scene, camera); }
    pools.forEach(p => { p.count = 0; }); scene.remove(g, t);
  }
  warmUp();
  requestAnimationFrame(frame);

  // For the automated playtest in tests/
  return { advance, drawAll, stick, hero, renderer, get S() { return S; }, get mode() { return mode; }, get enemies() { return enemies; }, get coins() { return coins; }, get pads() { return pads; }, get hp() { return hp; }, get dayTime() { return dayTime; }, get queue() { return queue; }, onPad };
})();
