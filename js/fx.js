// Pooled, instanced effects: puffs and debris, hit stars and arrows with trails.
const Fx = (() => {
  const { scene, camera } = World, d = new THREE.Object3D(), c = new THREE.Color();
  function pool(geo, mat, n, shadow) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false; m.castShadow = !!shadow; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m); return m;
  }
  const rand = (a, b) => a + Math.random() * (b - a);

  // --- chunks ---
  const MAXP = 520, bits = [], chunk = pool(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), MAXP, true);
  chunk.setColorAt(0, c.set(1, 1, 1));
  function bit(x, y, z, vx, vy, vz, size, life, color, grav = 14) {
    if (bits.length >= MAXP) bits.shift();
    bits.push({ x, y, z, vx, vy, vz, size, life, max: life, color, grav, r: Math.random() * 6, vr: rand(-9, 9) });
  }
  function burst(x, y, z, n, colors, speed, size, life = 0.55, grav = 14) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = speed * rand(0.4, 1);
      bit(x + rand(-0.2, 0.2), y, z + rand(-0.2, 0.2), Math.cos(a) * s, rand(0.4, 1.1) * speed, Math.sin(a) * s, size * rand(0.6, 1.3), life * rand(0.7, 1.2), colors[i % colors.length], grav);
    }
  }
  // Ring of rubble around a building that has just gone up
  function rubble(x, z, r, n) {
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + Math.random() * 0.3;
      bit(x + Math.cos(a) * r, 0.3, z + Math.sin(a) * r, Math.cos(a) * rand(1.5, 4), rand(2, 6), Math.sin(a) * rand(1.5, 4), rand(0.16, 0.42), rand(0.7, 1.3), i % 3 ? 0xffffff : 0xe8d7bb);
    }
  }

  // --- hit stars ---
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const g = sc.getContext('2d'); g.translate(64, 64);
  const spikes = (r0, r1, n, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / n * Math.PI, r = i % 2 ? r0 : r1 * (i % 4 ? 0.72 : 1); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); };
  spikes(17, 62, 9, '#2f7be8'); spikes(12, 48, 8, '#8fd4ff'); spikes(9, 34, 7, '#ffffff');
  const starTex = new THREE.CanvasTexture(sc); starTex.encoding = THREE.sRGBEncoding;
  const stars = [], starM = pool(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: starTex, transparent: true, depthWrite: false, depthTest: false }), 60);
  starM.renderOrder = 5;
  function star(x, y, z, size) { if (stars.length >= 60) stars.shift(); stars.push({ x, y, z, size, t: 0, r: Math.random() * 6 }); }

  // --- arrows ---
  const arrows = [], arrowM = pool(Models.arrowGeo, Models.mat, 120, true);
  const tg = new THREE.BoxGeometry(0.09, 0.05, 1); tg.translate(0, 0, -0.5);
  const trailM = pool(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }), 120);
  function shoot(o) { arrows.push(o); }

  function flush(m, n) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  function update(dt, onHit) {
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i], e = a.target;
      if (!e.dead) { a.tx = e.x; a.ty = e.aimY; a.tz = e.z; }
      const dx = a.tx - a.x, dy = a.ty - a.y, dz = a.tz - a.z, dist = Math.hypot(dx, dy, dz), step = 36 * dt;
      a.dx = dx; a.dy = dy; a.dz = dz;
      if (dist <= step + 0.3) { arrows.splice(i, 1); onHit(a); continue; }
      a.x += dx / dist * step; a.y += dy / dist * step; a.z += dz / dist * step; a.flown += step;
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const p = bits[i]; p.life -= dt;
      if (p.life <= 0) { bits.splice(i, 1); continue; }
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.vr * dt;
      if (p.y < p.size * 0.6) { p.y = p.size * 0.6; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.6; p.vz *= 0.6; p.vr *= 0.5; }
    }
    for (let i = stars.length - 1; i >= 0; i--) if ((stars[i].t += dt) > 0.13) stars.splice(i, 1);
  }
  function draw() {
    let n = 0;
    for (const a of arrows) {
      if (n >= 120) break;
      d.position.set(a.x, a.y, a.z); d.scale.setScalar(a.size); d.lookAt(a.x + a.dx, a.y + a.dy, a.z + a.dz); d.updateMatrix();
      arrowM.setMatrixAt(n, d.matrix);
      d.scale.set(a.size, a.size, Math.min(3.4, a.flown)); d.updateMatrix(); trailM.setMatrixAt(n++, d.matrix);
    }
    flush(arrowM, n); flush(trailM, n);
    n = 0;
    for (const p of bits) {
      const k = Math.min(1, p.life / p.max * 2);
      d.position.set(p.x, p.y, p.z); d.rotation.set(p.r, p.r * 0.7, 0); d.scale.setScalar(p.size * k); d.updateMatrix();
      chunk.setMatrixAt(n, d.matrix); chunk.setColorAt(n++, c.setHex(p.color));
    }
    flush(chunk, n);
    n = 0;
    for (const s of stars) {
      d.position.set(s.x, s.y, s.z); d.quaternion.copy(camera.quaternion); d.rotateZ(s.r);
      d.scale.setScalar(s.size * (0.7 + s.t * 5)); d.updateMatrix(); starM.setMatrixAt(n++, d.matrix);
    }
    flush(starM, n);
  }
  return { pool, burst, rubble, bit, star, shoot, update, draw, rand, flush, clear() { bits.length = stars.length = arrows.length = 0; } };
})();
