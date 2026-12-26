// The canyon: ground, road, cliffs, props, lighting (day and night) and camera.
const World = (() => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.haze);
  const camera = new THREE.PerspectiveCamera(35, 1, 8, 260);
  const V2 = (x, z) => new THREE.Vector2(x, z);
  const lerp = (a, b, k) => a + (b - a) * k;

  // Seeded, so the canyon is the same on every visit
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const jit = a => (rnd() - 0.5) * 2 * a;

  // ---- road ------------------------------------------------------------------
  const curve = new THREE.CatmullRomCurve3(CFG.path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const N = 900, len = curve.getLength(), samples = [];
  curve.arcLengthDivisions = 1200; curve.updateArcLengths();
  for (let i = 0; i <= N; i++) {
    const p = curve.getPointAt(i / N), t = curve.getTangentAt(i / N);
    samples.push({ x: p.x, z: p.z, tx: t.x, tz: t.z });
  }
  // Position on the road: s = distance walked, lat = sideways offset
  function at(s, lat, out) {
    const f = Math.min(Math.max(s / len, 0), 1) * N, i = Math.min(N - 1, f | 0), k = f - i, a = samples[i], b = samples[i + 1];
    out.tx = lerp(a.tx, b.tx, k); out.tz = lerp(a.tz, b.tz, k);
    out.x = lerp(a.x, b.x, k) - out.tz * lat;
    out.z = lerp(a.z, b.z, k) + out.tx * lat;
    return out;
  }
  const fastS = samples.findIndex(p => p.x < CFG.fastX) / N * len;

  // ---- outlines --------------------------------------------------------------
  const RIM = [[-60, 19], [-22, 18], [-15.8, 16], [-13.6, 12], [-13.2, 7], [-14.6, 3], [-13.6, -2], [-14, -7], [-10, -10.5], [-5, -13], [0, -12], [4, -13.5], [8, -11.5], [13, -9]];
  const RIGHT = [[12.2, -8], [12.8, -3], [10.8, 1], [9, 4.8], [10.2, 6.9], [15, 3.9], [22, -1], [32, -8], [46, -18.5], [60, -28]];
  const EDGE = [[-60, 30], [-22, 22], [-16, 21.4], [-12, 23.6], [-7, 26.4], [0, 28], [5, 27.6], [8.5, 25.6], [12.5, 21.8], [18, 16], [28, 9], [40, 1], [60, -13]];
  const RIDGE = [[-1, 14.2], [10.5, 6.6]];

  function subdivide(pts, step, amt) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
      for (let j = 0; j < n; j++) out.push([lerp(ax, bx, j / n) + jit(amt), lerp(az, bz, j / n) + jit(amt)]);
    }
    out.push(pts[pts.length - 1].slice());
    return out;
  }

  // Collects flat-coloured triangles into one mesh
  class Soup {
    constructor() { this.p = []; this.c = []; this.k = new THREE.Color(); }
    tri(a, b, c, col) {
      this.k.setHex(col);
      // wind every face so its normal points up and out; shadow bias depends on it
      if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0) [b, c] = [c, b];
      for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.c.push(this.k.r, this.k.g, this.k.b); }
    }
    quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
    mesh() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
      m.castShadow = m.receiveShadow = true;
      return m;
    }
  }
  const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k).getHex();
  const tone = (hex, k) => new THREE.Color(hex).multiplyScalar(1 + jit(k)).getHex();
  const normals = pts => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  });

  // Terraced cliff rising away from a rim line. `side` picks which way is "into the rock".
  function cliffUp(soup, rim, side, levels) {
    const pts = subdivide(rim, 3, 0.5), nor = normals(pts);
    let prev = pts, y0 = 0;
    levels.forEach(({ h, off }, li) => {
      const foot = prev, y1 = h, bev = 0.45;
      const lip = pts.map((p, i) => { const o = off + jit(0.45); return [p[0] + nor[i][0] * side * o, p[1] + nor[i][1] * side * o]; });
      const back = pts.map((p, i) => [p[0] + nor[i][0] * side * (off + bev), p[1] + nor[i][1] * side * (off + bev)]);
      const next = levels[li + 1], reach = next ? next.off + 0.6 : off + 9;
      const far = pts.map((p, i) => [p[0] + nor[i][0] * side * reach, p[1] + nor[i][1] * side * reach]);
      const hy = pts.map(() => y1 + jit(0.22));
      for (let i = 0; i < pts.length - 1; i++) {
        const j = i + 1, ym = lerp(y0, y1, 0.45);
        const mid = k => [lerp(foot[k][0], lip[k][0], 0.8), ym, lerp(foot[k][1], lip[k][1], 0.8)];
        soup.quad([foot[i][0], y0 - 0.3, foot[i][1]], [foot[j][0], y0 - 0.3, foot[j][1]], mid(j), mid(i), tone(PAL.rockDark, 0.12));
        soup.quad(mid(i), mid(j), [lip[j][0], hy[j] - bev, lip[j][1]], [lip[i][0], hy[i] - bev, lip[i][1]], tone(PAL.rock, 0.12));
        soup.quad([lip[i][0], hy[i] - bev, lip[i][1]], [lip[j][0], hy[j] - bev, lip[j][1]], [back[j][0], hy[j], back[j][1]], [back[i][0], hy[i], back[i][1]], tone(0xf0ac78, 0.05));
        soup.quad([back[i][0], hy[i], back[i][1]], [back[j][0], hy[j], back[j][1]], [far[j][0], y1, far[j][1]], [far[i][0], y1, far[i][1]], tone(li % 2 ? PAL.rockTop2 : PAL.rockTop, 0.06));
      }
      prev = pts.map((p, i) => [p[0] + nor[i][0] * side * (next ? next.off - 0.7 : 0), p[1] + nor[i][1] * side * (next ? next.off - 0.7 : 0)]);
      y0 = y1;
    });
  }
  // A free-standing faceted boulder
  function boulder(soup, x, z, r, h, y = 0) {
    const n = 7, a0 = rnd() * 6, ring = (k, yy) => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * 6.283, q = r * k * (0.85 + rnd() * 0.3); return [x + Math.cos(a) * q, yy + jit(h * 0.05), z + Math.sin(a) * q]; });
    const A = ring(1.05, y - 0.2), B = ring(1, y + h * 0.5), C = ring(0.86, y + h * 0.92), D = ring(0.68, y + h);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      soup.quad(A[i], A[j], B[j], B[i], tone(PAL.rockDark, 0.12)); soup.quad(B[i], B[j], C[j], C[i], tone(PAL.rock, 0.12));
      soup.quad(C[i], C[j], D[j], D[i], tone(0xf0ac78, 0.05)); soup.tri(D[i], D[j], [x, y + h * 1.02, z], tone(PAL.rockTop, 0.05));
    }
  }

  const edgePts = subdivide(EDGE, 3, 0.4), edgeNor = normals(edgePts);

  function groundTexture() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 768;
    const g = c.getContext('2d'), X = x => (x + 45) / 90 * 1024, Z = z => (z + 30) / 65 * 768;
    g.fillStyle = '#cf9d5c'; g.fillRect(0, 0, 1024, 768);
    const blob = (x, z, r, col, a) => { const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * 11.4); q.addColorStop(0, col); q.addColorStop(1, col.slice(0, 7) + '00'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(0, 0, 1024, 768); };
    for (let i = 0; i < 60; i++) blob(-42 + rnd() * 84, -28 + rnd() * 60, 3 + rnd() * 6, ['#dcb173', '#bd8a4c', '#d4a866', '#c49150'][i % 4], 0.4);
    blob(0, 4, 14, '#deb576', 0.4);
    // mossy ground: patches near the cliffs, painted with hard brush edges
    const patch = (pts, col, a) => { g.globalAlpha = a; g.fillStyle = col; g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.closePath(); g.fill(); };
    patch([[-14, 15.6], [-9.6, 14.8], [-7.9, 16.6], [-8.4, 21.8], [-10, 23.6], [-15.5, 21]], '#a9a53f', 0.6);
    patch([[-12.6, 17], [-9.2, 16], [-9, 20.4], [-13, 20.6]], '#94993a', 0.4);
    patch([[-9, -11], [8, -12], [9.5, -8.6], [5.4, -8.2], [2.6, -6.4], [-1.4, -7.8], [-6, -8.4]], '#6f7038', 0.6);
    patch([[-4, -12], [6, -12], [3.4, -8.6], [-1, -9.4]], '#4f5a34', 0.6);
    patch([[-13.6, -8], [-10.4, -7], [-11.6, 0], [-14.6, 2]], '#8f8a3c', 0.35);
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }

  function build() {
    // ground slab
    const poly = [...edgePts.map(p => V2(p[0], p[1])), V2(60, -60), V2(-60, -60)];
    const gg = new THREE.BufferGeometry(), gp = [], uv = [];
    for (const f of THREE.ShapeUtils.triangulateShape(poly, [])) for (const i of f) { const p = poly[i]; gp.push(p.x, 0, p.y); uv.push((p.x + 45) / 90, 1 - (p.y + 30) / 65); }
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    gg.setAttribute('normal', new THREE.Float32BufferAttribute(gp.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    const ground = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ map: groundTexture(), side: THREE.DoubleSide, shadowSide: THREE.FrontSide }));
    // three flips the normal of back faces; make every triangle front-facing from above
    const a = gg.attributes.position;
    for (let i = 0; i < a.count; i += 3) {
      const cr = (a.getX(i + 1) - a.getX(i)) * (a.getZ(i + 2) - a.getZ(i)) - (a.getZ(i + 1) - a.getZ(i)) * (a.getX(i + 2) - a.getX(i));
      if (cr > 0) for (const at of [a, gg.attributes.uv]) { const s = at.itemSize, A = at.array; for (let k = 0; k < s; k++) { const q = (i + 1) * s + k, r = (i + 2) * s + k, t = A[q]; A[q] = A[r]; A[r] = t; } }
    }
    ground.receiveShadow = true; scene.add(ground);

    // road ribbon with a hand-cut edge, plus the packed earth around the castle
    const ribbon = (half, y, col, wob) => {
      const L = [], R = [];
      let sd = seed; seed = 91;
      for (let s = 0; s <= len; s += 0.75) { const o = {}; at(s, -half + jit(wob), o); L.push([o.x, y, o.z]); at(s, half + jit(wob), o); R.push([o.x, y, o.z]); }
      { const e = samples[N]; for (const [A, q] of [[L, -half], [R, half]]) A.push([e.x + e.tx * 2.6 - e.tz * q, y, e.z + e.tz * 2.6 + e.tx * q]); }
      seed = sd;
      const S = new Soup();
      for (let i = 0; i < L.length - 1; i++) S.quad(L[i], R[i], R[i + 1], L[i + 1], col);
      const n = 26, ring = Array.from({ length: n }, (_, i) => { const q = i / n * 6.283, rr = 4.7 + Math.sin(q * 5) * 0.16 + Math.sin(q * 11) * 0.1 + (half - CFG.roadHalf); return [Math.cos(q) * rr * 1.02 + 0.2, y, Math.sin(q) * rr * 0.86]; });
      for (let i = 0; i < n; i++) S.tri([0.2, y, 0], ring[i], ring[(i + 1) % n], col);
      const m = S.mesh(); m.castShadow = false;
      const no = m.geometry.attributes.normal.array; for (let i = 0; i < no.length; i += 3) { no[i] = 0; no[i + 1] = 1; no[i + 2] = 0; }
      m.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -y * 100, polygonOffsetUnits: -y * 100 });
      m.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 geometryNormal = normal;'); };
      scene.add(m);
    };
    ribbon(CFG.roadHalf + 0.09, 0.015, PAL.roadEdge, 0.17);
    ribbon(CFG.roadHalf, 0.03, PAL.road, 0.17);

    // cliffs
    const S = new Soup();
    cliffUp(S, RIM, 1 * sideOf(RIM, [0, 0]), [{ h: 2.6, off: 0.7 }, { h: 5.4, off: 3.6 }, { h: 8.6, off: 7.4 }, { h: 11, off: 15 }]);
    cliffUp(S, RIGHT, 1 * sideOf(RIGHT, [0, 5]), [{ h: 2.2, off: 0.6 }, { h: 4.6, off: 3.2 }]);
    for (const [x, z, r, h, y] of [[17, -2.5, 4, 4.4, 2], [15.4, -9.5, 4.6, 5, 2], [27, -9, 4.5, 4, 2], [-17, 9.5, 3.2, 4.6, 0], [-16.6, -3, 3, 4, 2], [-8.5, -15, 3.4, 4.5, 2], [6.5, -16.4, 3.6, 4.6, 2], [38, -17, 5, 4, 2], [-20, 15, 4, 5, 2]]) boulder(S, x, z, r, h, y);
    for (const [x, z, r, h] of [[-11.6, 0.6, 0.35, 0.3], [-10.9, -2.4, 0.6, 0.5], [7.8, 9.9, 0.4, 0.35], [-12, 13.4, 0.8, 0.7], [11.6, 18.4, 0.5, 0.4], [-3, 25.3, 0.45, 0.35], [8.7, -6.4, 0.5, 0.4], [1.8, 24.6, 0.28, 0.25], [17.5, 11.8, 0.4, 0.35]]) boulder(S, x, z, r, h);

    // the ridge between the road and the inner yard
    const [ra, rb] = RIDGE, rn = 7, L = [], T = [], B = [];
    for (let i = 0; i <= rn; i++) {
      const k = i / rn, x = lerp(ra[0], rb[0], k), z = lerp(ra[1], rb[1], k) + Math.sin(k * 9) * 0.18, h = 0.12 + k * 1.7;
      L.push([x + 0.25 * k, -0.1, z + 0.5 * k + 0.05]); T.push([x, h + jit(0.12), z]); B.push([x - 0.9 * k, -0.1, z - 1.7 * k - 0.05]);
    }
    for (let i = 0; i < rn; i++) { S.quad(L[i], L[i + 1], T[i + 1], T[i], tone(PAL.rock, 0.14)); S.quad(T[i], T[i + 1], B[i + 1], B[i], tone(0xd9964f, 0.04)); }

    // the drop below the mesa edge, fading into haze
    const steps = [[0, 0], [-0.7, 0.15], [-3.8, 0.7], [-4.3, 2.4], [-8.6, 3.3], [-9, 5.2], [-15, 6.4]];
    const out = sideOf(EDGE, [0, 5]);
    const rows = steps.map(([y, o], r) => edgePts.map((p, i) => { const q = o + (r > 1 ? jit(0.5) : 0); return [p[0] + edgeNor[i][0] * out * q, y + (r > 1 ? jit(0.3) : 0), p[1] + edgeNor[i][1] * out * q]; }));
    for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < edgePts.length - 1; i++) {
      const base = [0xc97f45, PAL.rock, PAL.rockTop2, PAL.rockDark, PAL.rockTop2, PAL.rockDark][r];
      S.quad(rows[r][i], rows[r][i + 1], rows[r + 1][i + 1], rows[r + 1][i], mix(tone(base, 0.1), PAL.haze, r * 0.13));
    }
    scene.add(S.mesh());
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshLambertMaterial({ color: PAL.haze }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -14; scene.add(floor);

    // cracks
    const C = new Soup();
    for (const [x, z, r, l] of [[6, 24, 0.4, 1.4], [10.5, 20.6, -0.6, 1], [-11, 10, 1.2, 0.9], [5.5, 1.8, 0.2, 1.6], [-8.8, -5.5, 0.8, 1], [5.4, 8.4, 0.5, 1.1], [-2, 25.4, -0.3, 1.2], [13, 17.4, 0.7, 1.3], [-9, 19.4, 0.3, 0.9]]) {
      const dx = Math.cos(r), dz = Math.sin(r);
      C.tri([x, 0.02, z], [x + dx * l - dz * 0.1, 0.02, z + dz * l + dx * 0.1], [x + dx * l * 0.5 + dz * 0.07, 0.02, z + dz * l * 0.5 - dx * 0.07], 0x9a5f2c);
    }
    const cm = C.mesh(); cm.castShadow = false; scene.add(cm);

    const put = (o, x, z, ry = 0, s = 1) => { o.position.set(x, 0, z); o.rotation.y = ry; o.scale.multiplyScalar(s); scene.add(o); return o; };
    put(Models.skull(), 7.6, -7.6, 2.5, 1.05); put(Models.deadTree(), 5.4, -10, 0.4, 1.1);
    for (const [x, z, s] of [[-8.4, -8.2, 1.5], [-5, -9.6, 1], [3.6, -9.2, 0.9], [-12.6, 1.8, 1.1], [11, 23.2, 0.7], [-12.8, 21.6, 0.8]]) put(Models.tuft(s), x, z, s * 3);
    const torch = put(Models.torch(), -4.7, 1.5);
    return { torch };
  }
  // +1 / -1: which side of the polyline's normals points away from the given inside point
  function sideOf(pts, inside) {
    let best = 1e9, r = 1;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], mx = (ax + bx) / 2, mz = (az + bz) / 2, d = Math.hypot(mx - inside[0], mz - inside[1]);
      if (d < best) { best = d; r = (-(bz - az) * (inside[0] - mx) + (bx - ax) * (inside[1] - mz)) > 0 ? -1 : 1; }
    }
    return r;
  }

  // ---- collision for the king ------------------------------------------------
  const FENCE = [...RIM.slice(0, -1), [12.2, -8], ...RIGHT.slice(1)], colliders = [];
  const segs = [];
  for (const line of [FENCE, EDGE]) for (let i = 0; i < line.length - 1; i++) segs.push([line[i], line[i + 1], line === EDGE ? 0.75 : 0.95, line]);
  const inSign = new Map([[FENCE, -sideOf(FENCE, [0, 5])], [EDGE, -sideOf(EDGE, [0, 5])]]);
  function constrain(p) {
    for (let pass = 0; pass < 2; pass++) {
      for (const [a, b, m, line] of segs) {
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), k = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (L * L)));
        let ox = p.x - a[0] - dx * k, oz = p.z - a[1] - dz * k, d = Math.hypot(ox, oz);
        if (d >= m) continue;
        const nx = -dz / L * inSign.get(line), nz = dx / L * inSign.get(line);
        // past the end of a segment the corner itself pushes back, not the wall's face
        if (d < 1e-4 || (k > 0 && k < 1 && ox * nx + oz * nz < 0)) { ox = nx; oz = nz; d = 1; }
        p.x = a[0] + dx * k + ox / d * m; p.z = a[1] + dz * k + oz / d * m;
      }
      const [a, b] = RIDGE, dx = b[0] - a[0], dz = b[1] - a[1], k = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz)));
      if (k > WALK) circle(p, a[0] + dx * k, a[1] + dz * k, 0.55 + k * 0.5);
      for (const c of colliders) circle(p, c.x, c.z, c.r);
    }
    p.x = Math.max(-13, Math.min(20, p.x));
  }
  // Height of the ridge underfoot: its low half can be climbed, the rest is a wall
  const WALK = 0.52;
  function heightAt(x, z) {
    const [a, b] = RIDGE, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), k = ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L);
    if (k < 0 || k > WALK + 0.1) return 0;
    const off = ((x - a[0]) * dz - (z - a[1]) * dx) / L, h = 0.15 + k * 1.7;  // + is the yard side
    return Math.max(0, h * (1 - Math.abs(off) / (off < 0 ? 0.5 : 0.4 + k * 1.9)));
  }
  function circle(p, x, z, r) {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    if (d < r) { const q = d || 1; p.x = x + (d ? dx / q : 1) * r; p.z = z + dz / q * r; }
  }

  // ---- light -----------------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xfff0d2, 0.86), hemi = new THREE.HemisphereLight(0xffeedd, 0xb0704a, 0.5);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.12;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 110 });
  const fire = new THREE.PointLight(0xff8a2e, 0, 30, 1.4), fire2 = new THREE.PointLight(0xff9a3e, 0, 16, 1.6);
  fire.position.set(-1.2, 3.4, 5.6); fire2.position.set(1, 5, -5);
  scene.add(sun, sun.target, hemi, fire, fire2);
  const SUN = new THREE.Vector3(-20, 42, -20), col = (a, b, k, o) => o.setHex(a).lerp(tmpC.setHex(b), k), tmpC = new THREE.Color();
  let night = 0, flicker = 0;
  function setNight(k) {
    night = k;
    const dusk = Math.sin(Math.min(1, k * 1.1) * Math.PI) * 0.7;
    col(0xfff0d2, 0x6a78ff, k, sun.color).lerp(tmpC.setHex(0xff7a30), dusk); sun.intensity = lerp(0.86, 0.26, k);
    col(0xffeedd, 0x4a4fa8, k, hemi.color); col(0xb0704a, 0x5a2a4a, k, hemi.groundColor); hemi.intensity = lerp(0.5, 0.36, k);
    col(PAL.haze, 0x2a2140, k, scene.background);
    Models.windowMat.color.setHex(0x4a3f4e).lerp(tmpC.setHex(0xffb640), Math.min(1, k * 1.5));
    props.torch.userData.flame.visible = k > 0.3;
    fire.visible = fire2.visible = k > 0;   // unlit lamps still cost shader time
  }

  // ---- camera ----------------------------------------------------------------
  const EL = 57 * Math.PI / 180, look = new THREE.Vector3(-1, 0, 9), want = new THREE.Vector3();
  let dist = 50, zoom = 1, zoomT = 1, trauma = 0, clock = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1;
  function resize(w, h) {
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const t = 2 * Math.tan(camera.fov * Math.PI / 360);
    dist = Math.max(20.5 / (t * camera.aspect), 25 / t);
    dist = Math.min(dist, 78);
  }
  function follow(x, z, dt, snap) {
    want.set(Math.max(-5, Math.min(12, x)), 0, Math.max(-1, Math.min(18, z - 0.5)));
    look.lerp(want, snap ? 1 : 1 - Math.exp(-dt * 4.2));
    zoom += (zoomT - zoom) * (snap ? 1 : 1 - Math.exp(-dt * 1.6));
    trauma = Math.max(0, trauma - dt * 1.7); clock += dt;
    const sh = trauma * trauma * 0.9 * calm, sx = Math.sin(clock * 71) * sh, sy = Math.sin(clock * 83 + 2) * sh, d = dist * zoom;
    camera.position.set(look.x + sx, Math.sin(EL) * d + sy, look.z + Math.cos(EL) * d);
    camera.lookAt(look.x + sx, sy, look.z);
    // keep the shadow box centred on the view, moved in whole texels so edges do not crawl
    const q = 60 / 1536 * 12, tx = Math.round(look.x / q) * q, tz = Math.round((look.z - 1) / q) * q;
    sun.target.position.set(tx, 0, tz); sun.position.set(tx + SUN.x, SUN.y, tz + SUN.z);
    if (night > 0) {
      flicker += dt; const f = 1 + Math.sin(flicker * 11) * 0.05 + Math.sin(flicker * 23) * 0.04;
      fire.intensity = 2.6 * night * f; fire2.intensity = 1.5 * night * f;
      props.torch.userData.flame.scale.set(1, f * f, 1);
    } else fire.intensity = fire2.intensity = 0;
  }

  const props = build();
  setNight(0);
  return { scene, camera, at, heightAt, len, fastS, colliders, constrain, setNight, resize, follow, props, lerp,
    get night() { return night; }, shake(v) { trauma = Math.min(1, trauma + v); }, zoomTo(v) { zoomT = v; }, inspect: look };
})();
