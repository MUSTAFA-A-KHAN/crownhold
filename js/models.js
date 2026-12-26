// Low-poly models assembled from primitives. Each model part is merged into a
// single vertex-coloured geometry, so a whole building is one draw call.
THREE.ColorManagement.legacyMode = false;

const Geo = (() => {
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
  // part = { g: geometry, c: hex, p: [x,y,z], r: [rx,ry,rz], s: [sx,sy,sz] | number }
  function merge(parts) {
    const pos = [], col = [], v = new THREE.Vector3();
    for (const { g, c, p = [0, 0, 0], r = [0, 0, 0], s = 1 } of parts) {
      const src = g.index ? g.toNonIndexed() : g, a = src.attributes.position;
      const sc = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
      _m.compose(new THREE.Vector3(...p), _q.setFromEuler(_e.set(...r)), sc);
      _c.setHex(c);
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(_m);
        pos.push(v.x, v.y, v.z); col.push(_c.r, _c.g, _c.b);
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.computeVertexNormals();
    return out;
  }
  const box = (w, h, d, c, p, r) => ({ g: new THREE.BoxGeometry(w, h, d), c, p, r });
  const cyl = (rt, rb, h, n, c, p, r) => ({ g: new THREE.CylinderGeometry(rt, rb, h, n), c, p, r });
  const ico = (rad, d, c, p, s, r) => ({ g: new THREE.IcosahedronGeometry(rad, d), c, p, s, r });
  const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
  // Beam between two points
  function beam(a, b, t, c) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const e = new THREE.Euler().setFromQuaternion(q), m = A.add(B).multiplyScalar(0.5);
    return { g: new THREE.CylinderGeometry(t, t * 1.12, d.length(), 6), c, p: [m.x, m.y, m.z], r: [e.x, e.y, e.z] };
  }
  // Pitched roof with the ridge along z, laid in separate planks
  function roof(w, len, h, y, cols, planks, x = 0, z = 0) {
    const a = Math.atan2(h, w / 2), sl = Math.hypot(h, w / 2), out = [], pw = len / planks;
    for (const s of [1, -1]) for (let i = 0; i < planks; i++) {
      const extra = ((i * 7 + (s > 0 ? 3 : 0)) % 5) * 0.045;
      out.push(box(sl + extra, 0.13, pw * 0.96, cols[(i + (s > 0 ? 1 : 0)) % cols.length],
        [x + s * (w / 4 + extra / 2), y + h / 2 - extra * 0.35 + (i % 2) * 0.02, z - len / 2 + pw * (i + 0.5)], [0, 0, -s * a]));
    }
    return out;
  }
  function gable(w, len, h, y, c, x = 0, z = 0) {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    return { g: new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }), c, p: [x, y, z - len / 2] };
  }
  function crownPart(w, c, p, r) {
    const s = new THREE.Shape(), h = w * 0.72;
    [[-w / 2, 0], [w / 2, 0], [w * 0.56, h], [w * 0.25, h * 0.55], [0, h], [-w * 0.25, h * 0.55], [-w * 0.56, h]]
      .forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
    return { g: new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }), c, p, r };
  }
  return { merge, box, cyl, ico, beam, roof, gable, crownPart, shade };
})();

const Models = (() => {
  const { merge, box, cyl, ico, beam, roof, gable, crownPart, shade } = Geo, P = PAL;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = (parts, m = mat) => {
    const o = new THREE.Mesh(merge(parts), m);
    o.castShadow = o.receiveShadow = true;
    return o;
  };

  // ---- characters (all face +z) -------------------------------------------
  const soldierGeo = merge([
    box(0.17, 0.3, 0.2, 0x3a1518, [-0.16, 0.15, 0]), box(0.17, 0.3, 0.2, 0x3a1518, [0.16, 0.15, 0]),
    cyl(0.29, 0.4, 0.5, 7, P.redDark, [0, 0.5, 0]),
    ico(0.42, 1, P.red, [0, 0.98, -0.02], [1, 0.95, 1.02]),
    cyl(0.02, 0.17, 0.3, 5, P.red, [0, 1.36, -0.12], [-0.5, 0, 0]),
    box(0.46, 0.2, 0.12, 0x2a1216, [0, 0.93, 0.35]),
    box(0.08, 0.05, 0.05, 0xffe08a, [-0.1, 0.95, 0.42]), box(0.08, 0.05, 0.05, 0xffe08a, [0.1, 0.95, 0.42]),
    box(0.16, 0.16, 0.42, P.redDark, [0.38, 0.58, 0.18], [0.2, 0, 0]),
    box(0.09, 0.05, 0.72, P.steel, [0.4, 0.64, 0.66], [-0.12, 0, 0]),
    box(0.24, 0.07, 0.07, P.iron, [0.4, 0.62, 0.34]),
    cyl(0.25, 0.25, 0.09, 7, P.iron, [-0.42, 0.56, 0.16], [Math.PI / 2, 0, 0.35]),
  ]);

  function giant(kind) {
    const big = kind === 'w', breaker = kind === 'b';
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0 });
    const g = new THREE.Group(), body = new THREE.Group();
    const tunic = big ? 0x5b1a6e : breaker ? 0x343a52 : 0xd31a22, tunicD = big ? 0x3d1150 : breaker ? 0xf08a1c : 0x98101a;
    body.add(mesh([
      cyl(0.72, 1.12, 1.35, 9, tunic, [0, 1.35, 0]),
      cyl(1.14, 1.0, 0.35, 9, P.iron, [0, 0.72, 0]),
      cyl(0.95, 0.72, 0.3, 9, tunicD, [0, 2.08, 0]),
      box(0.44, 0.34, 0.12, P.gold, [0, 0.74, 1.05]),
      ico(0.5, 1, P.skin, [0, 2.5, 0.16]),
      cyl(0.42, 0.56, 0.5, 9, P.iron, [0, 2.76, 0.08]),
      cyl(0.6, 0.6, 0.12, 9, 0x55535f, [0, 2.54, 0.08]),
      cyl(0.0, 0.13, 0.5, 5, P.cream, [-0.6, 2.86, 0.08], [0, 0, 0.7]),
      cyl(0.0, 0.13, 0.5, 5, P.cream, [0.6, 2.86, 0.08], [0, 0, -0.7]),
      box(0.12, 0.09, 0.08, 0x2a1216, [-0.18, 2.46, 0.62]), box(0.12, 0.09, 0.08, 0x2a1216, [0.18, 2.46, 0.62]),
      ...(big ? [crownPart(1.0, P.gold, [0, 3.0, 0.02])] : []),
    ], m));
    const arm = (sx, club) => {
      const a = new THREE.Group();
      const parts = [
        ico(0.46, 1, P.skin, [0, 0, 0]), cyl(0.36, 0.42, 0.95, 7, P.skin, [sx * 0.14, -0.55, 0.12], [-0.2, 0, sx * 0.2]),
        ico(0.46, 1, shade(P.skin, 0.96), [sx * 0.24, -1.12, 0.26]), cyl(0.44, 0.44, 0.2, 8, P.iron, [sx * 0.2, -0.84, 0.2], [-0.2, 0, sx * 0.2]),
      ];
      if (club) parts.push(cyl(0.34, 0.13, 1.9, 7, P.wood, [sx * 0.26, -0.98, 1.1], [Math.PI / 2 - 0.25, 0, 0]),
        cyl(0.4, 0.4, 0.2, 7, P.iron, [sx * 0.26, -0.8, 1.72], [Math.PI / 2 - 0.25, 0, 0]));
      a.add(mesh(parts, m)); a.position.set(sx * 1.12, 2.0, 0);
      return a;
    };
    const armL = arm(-1, false), armR = arm(1, true);
    body.add(armL, armR);
    const leg = sx => { const l = mesh([cyl(0.34, 0.4, 0.62, 7, 0x4a2a2e, [0, 0, 0]), box(0.56, 0.22, 0.8, P.iron, [0, -0.3, 0.12])], m); l.position.set(sx * 0.5, 0.42, 0); return l; };
    const legL = leg(-1), legR = leg(1);
    g.add(body, legL, legR);
    g.scale.setScalar(big ? 1.5 : breaker ? 1.15 : 1.0);
    g.userData = { mat: m, body, armL, armR, legL, legR };
    return g;
  }

  function hero() {
    const g = new THREE.Group(), body = new THREE.Group();
    body.add(mesh([
      cyl(0.3, 0.42, 0.62, 8, 0x26304f, [0, 0.72, 0]),
      cyl(0.44, 0.46, 0.12, 8, P.gold, [0, 0.48, 0]),
      cyl(0.36, 0.3, 0.14, 8, P.gold, [0, 1.0, 0]),
      ico(0.36, 1, 0xf2c49b, [0, 1.3, 0.03]),
      ico(0.24, 0, P.cream, [0, 1.14, 0.24], [1.15, 1, 0.8]),
      box(0.08, 0.08, 0.06, 0x2a1c16, [-0.13, 1.35, 0.36]), box(0.08, 0.08, 0.06, 0x2a1c16, [0.13, 1.35, 0.36]),
      ico(0.2, 0, P.steel, [-0.42, 0.98, 0]), ico(0.2, 0, P.steel, [0.42, 0.98, 0]),
    ]));
    const crown = [cyl(0.43, 0.37, 0.22, 8, P.gold, [0, 0, 0]), cyl(0.31, 0.31, 0.02, 8, 0x7a4a12, [0, 0.125, 0])];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      crown.push(box(0.16, 0.24, 0.1, i % 2 ? P.gold : 0xffcf4a, [Math.sin(a) * 0.4, 0.2, Math.cos(a) * 0.4], [0, a, 0]));
    }
    crown.push(ico(0.08, 0, 0x2f7bff, [0, 0.02, 0.42]));
    const crownM = mesh(crown); crownM.position.y = 1.63; body.add(crownM);

    // The cape is a small grid whose vertices wave in Hero.animate
    const cg = new THREE.PlaneGeometry(0.85, 1.15, 3, 5); cg.translate(0, -0.575, 0);
    const cape = new THREE.Mesh(cg, new THREE.MeshLambertMaterial({ color: P.blue, side: THREE.DoubleSide, flatShading: true }));
    cape.position.set(0, 1.1, -0.3); cape.castShadow = true;
    cape.userData.base = cg.attributes.position.array.slice();
    body.add(cape);

    const bow = new THREE.Group(), arc = [];
    for (let i = 0; i < 6; i++) {
      const a0 = -1.15 + i * 0.383, a1 = a0 + 0.383, f = a => [Math.sin(a) * 0.68, 0, Math.cos(a) * 0.5 - 0.14];
      arc.push(beam(f(a0), f(a1), 0.055, i === 2 || i === 3 ? P.wood : P.gold));
    }
    arc.push(beam([-0.62, 0, 0.06], [0.62, 0, 0.06], 0.015, P.cream), beam([0, 0, -0.1], [0, 0, 0.62], 0.03, P.cream),
      ico(0.15, 0, 0xf2c49b, [0, 0, 0.34]), ico(0.14, 0, 0xf2c49b, [0.1, 0, 0]));
    const bowM = mesh(arc); bow.add(bowM); bow.position.set(0, 0.86, 0.36); body.add(bow);

    const leg = sx => { const l = mesh([box(0.2, 0.42, 0.22, P.cream, [0, -0.14, 0]), box(0.22, 0.14, 0.34, P.woodDark, [0, -0.32, 0.05])]); l.position.set(sx * 0.17, 0.4, 0); return l; };
    const legL = leg(-1), legR = leg(1);
    g.add(body, legL, legR); g.scale.setScalar(1.18);
    g.userData = { body, cape, bow, legL, legR, crown: crownM };
    return g;
  }

  // ---- ballista towers ------------------------------------------------------
  const TOP = 2.45;
  function tower(lvl) {
    const g = new THREE.Group(), base = [];
    if (lvl === 1) {
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        base.push(beam([x * 0.86, 0, z * 0.86], [x * 0.46, TOP - 0.15, z * 0.46], 0.11, P.woodDark),
          cyl(0.16, 0.16, 0.14, 6, 0xc7a27a, [x * 0.69, 1.05, z * 0.69]));
      }
      for (const [a, b] of [[[-0.7, 0.95, 0.7], [0.7, 0.95, 0.7]], [[-0.7, 0.95, -0.7], [0.7, 0.95, -0.7]], [[-0.7, 0.95, -0.7], [-0.7, 0.95, 0.7]], [[0.7, 0.95, -0.7], [0.7, 0.95, 0.7]],
        [[-0.66, 0.95, 0.66], [0.52, 2.1, 0.52]], [[0.66, 0.95, -0.66], [0.52, 2.1, 0.52]]]) base.push(beam(a, b, 0.07, P.wood2));
      for (let i = 0; i < 4; i++) base.push(box(0.31, 0.14, 1.3, i % 2 ? P.wood : P.wood2, [-0.49 + i * 0.327, TOP - 0.1, 0]));
    } else {
      base.push(box(1.9, 0.4, 1.9, P.stoneDark, [0, 0.2, 0]), box(1.55, 0.3, 1.55, P.stone2, [0, 0.5, 0]),
        cyl(0.78, 1.0, 1.6, 4, P.stone, [0, 1.3, 0], [0, Math.PI / 4, 0]),
        box(1.45, 0.3, 1.45, P.stone2, [0, TOP - 0.25, 0]),
        box(0.62, 0.9, 0.06, P.blue, [0, 1.42, 0.66], [-0.1, 0, 0]), crownPart(0.34, P.gold, [0, 1.38, 0.68], [-0.1, 0, 0]));
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) base.push(box(0.36, 0.34, 0.36, P.stone, [x * 0.62, TOP + 0.02, z * 0.62]));
      if (lvl >= 3) base.push(box(1.52, 0.1, 1.52, P.gold, [0, TOP - 0.42, 0]), box(1.62, 0.09, 1.62, P.goldDark, [0, 0.68, 0]));
      if (lvl >= 4) for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) base.push(cyl(0, 0.2, 0.36, 4, P.gold, [x * 0.62, TOP + 0.36, z * 0.62], [0, Math.PI / 4, 0]));
    }
    g.add(mesh(base));
    const head = new THREE.Group(), trim = lvl > 1 ? P.blue : P.woodDark, w = lvl > 1 ? 1.15 : 1;
    head.add(mesh([
      cyl(0.2, 0.26, 0.3, 7, P.iron, [0, 0.1, 0]), box(0.3, 0.2, 1.5, P.wood, [0, 0.32, 0.05]), box(0.36, 0.26, 0.4, trim, [0, 0.34, 0.55]),
      beam([0, 0.38, 0.62], [-0.62 * w, 0.42, 0.42], 0.09, P.wood2), beam([-0.62 * w, 0.42, 0.42], [-0.98 * w, 0.46, 0.02], 0.07, P.woodDark),
      beam([0, 0.38, 0.62], [0.62 * w, 0.42, 0.42], 0.09, P.wood2), beam([0.62 * w, 0.42, 0.42], [0.98 * w, 0.46, 0.02], 0.07, P.woodDark),
      ico(0.13, 0, 0xc7a27a, [-0.62 * w, 0.42, 0.42]), ico(0.13, 0, 0xc7a27a, [0.62 * w, 0.42, 0.42]),
      beam([-0.96 * w, 0.46, 0.02], [0, 0.5, -0.5], 0.028, P.cream), beam([0.96 * w, 0.46, 0.02], [0, 0.5, -0.5], 0.028, P.cream),
    ]));
    const bolt = mesh([beam([0, 0.52, -0.55], [0, 0.52, 1.15], 0.045, P.wood), cyl(0, 0.13, 0.36, 4, P.steel, [0, 0.52, 1.3], [Math.PI / 2, 0, 0]),
      box(0.26, 0.04, 0.24, P.cream, [0, 0.52, -0.5])]);
    head.add(bolt); head.position.y = TOP;
    g.add(head); g.userData = { head, bolt, muzzle: TOP + 0.5 };
    return g;
  }

  // ---- castle ---------------------------------------------------------------
  function flag(len) {
    const g = new THREE.PlaneGeometry(len, 0.55, 8, 1), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const k = (a.getX(i) + len / 2) / len; a.setXY(i, a.getX(i) + len / 2, a.getY(i) * (1 - k * 0.92)); }
    const f = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: P.blue, side: THREE.DoubleSide }));
    f.castShadow = true; f.userData.base = a.array.slice(); f.userData.len = len;
    return f;
  }
  function woodCastle() {
    const g = new THREE.Group(), r1 = [0x9a6350, 0x8a5747, 0xa56c57, 0x7d4d40], w = P.woodDark, p = [];
    p.push(box(2.7, 2.7, 2.9, P.plaster, [0, 1.35, 0]), gable(2.7, 2.88, 1.5, 2.7, P.plaster));
    for (const x of [-1.36, 1.36]) for (const z of [-1.44, 0, 1.44]) p.push(box(0.24, 2.8, 0.24, w, [x, 1.4, z]));
    p.push(box(2.9, 0.22, 0.2, w, [0, 2.7, 1.48]), box(0.2, 0.22, 3, w, [1.4, 2.7, 0]), box(0.2, 0.22, 3, w, [-1.4, 2.7, 0]));
    p.push(...roof(3.7, 3.7, 1.95, 2.52, r1, 6));
    p.push(crownPart(0.85, 0xe8871c, [0, 2.75, 1.5]));
    p.push(box(0.06, 0.8, 0.7, P.cream, [1.4, 1.95, 0.55]), box(0.09, 0.08, 0.76, w, [1.42, 1.95, 0.55]), box(0.09, 0.86, 0.08, w, [1.42, 1.95, 0.55]));
    // porch
    p.push(...roof(2.0, 1.7, 0.85, 1.5, r1, 4, -0.1, 2.2), gable(1.6, 0.1, 0.7, 1.52, P.plaster, -0.1, 2.85));
    for (const x of [-0.95, 0.75]) p.push(box(0.2, 1.65, 0.2, w, [x, 0.82, 2.9]));
    p.push(box(0.9, 1.3, 0.1, 0x3c2529, [-0.1, 0.65, 1.47]));
    // side sheds
    for (let i = 0; i < 4; i++) p.push(box(0.46, 0.1, 1.7, r1[i], [-1.65 - i * 0.4, 1.95 - i * 0.2, -0.3], [0, 0, 0.45]));
    p.push(box(1.3, 1.1, 1.4, 0x9a8f92, [-2.0, 0.55, -0.3]), box(0.2, 1.4, 0.2, w, [-2.75, 0.7, 0.5]), box(0.2, 1.4, 0.2, w, [-2.75, 0.7, -1.1]));
    for (let i = 0; i < 4; i++) p.push(box(0.44, 0.1, 1.6, r1[(i + 1) % 4], [1.65 + i * 0.42, 1.62 - i * 0.03, 0.7]));
    for (const [x, z] of [[1.7, 1.4], [3.0, 1.4], [3.0, 0], [1.7, 0]]) p.push(box(0.17, 1.6, 0.17, w, [x, 0.8, z]));
    p.push(box(0.8, 0.75, 0.8, P.wood2, [2.3, 0.38, -0.9]), box(0.65, 0.6, 0.65, P.wood, [3.1, 0.3, -0.95], [0, 0.4, 0]), box(0.6, 0.55, 0.6, P.wood, [2.45, 1.0, -0.9], [0, 0.3, 0]));
    for (const x of [-0.22, 0.22]) p.push(beam([2.6 + x, 0, 2.2], [2.6 + x, 1.65, 1.5], 0.06, w));
    for (let i = 1; i < 5; i++) p.push(box(0.5, 0.07, 0.07, P.wood, [2.6, i * 0.33, 2.2 - i * 0.14]));
    p.push(cyl(0.07, 0.09, 1.9, 6, w, [0, 5.2, 1.2]));
    g.add(mesh(p));
    const f = flag(2.3); f.position.set(0.05, 5.85, 1.2); g.add(f);
    g.userData = { flag: f }; g.rotation.y = -0.5; g.scale.setScalar(1.22);
    return g;
  }
  function stoneCastle() {
    const g = new THREE.Group(), blue = [0x1d5ae0, 0x174bc4, 0x2566ee, 0x133fa8], p = [], w = P.woodDark;
    p.push(box(5.6, 0.5, 4.8, P.stoneDark, [0.3, 0.25, 0]), box(5.2, 1.5, 4.4, P.stone, [0.3, 1.1, 0]));
    for (let i = 0; i < 6; i++) for (const z of [-2.1, 2.1]) p.push(box(0.5, 0.42, 0.32, i % 2 ? P.stone2 : P.stone, [-2.05 + i * 0.94, 2.03, z]));
    for (let i = 0; i < 4; i++) for (const x of [-2.15, 2.75]) p.push(box(0.32, 0.42, 0.5, i % 2 ? P.stone : P.stone2, [x, 2.03, -1.3 + i * 0.9]));
    p.push(box(4.6, 0.1, 3.8, P.wood, [0.3, 1.86, 0]));
    for (let i = 0; i < 14; i++) p.push(box(0.55, 0.24, 0.07, i % 2 ? 0xa9b0c2 : P.stone2, [-1.9 + (i * 1.37) % 4.4, 0.7 + (i * 0.53) % 1.1, 2.22]),
      box(0.07, 0.24, 0.55, i % 2 ? 0xa9b0c2 : P.stone2, [2.92, 0.7 + (i * 0.41) % 1.1, -1.8 + (i * 1.13) % 3.7]));
    // keep
    p.push(box(2.9, 3.9, 2.9, 0xb0b5c4, [0, 2.3, -0.2]), gable(2.9, 2.88, 1.7, 4.25, 0xb0b5c4, 0, -0.2));
    for (const x of [-1.46, 1.46]) for (const z of [-1.62, 1.24]) p.push(box(0.32, 4, 0.32, P.stoneDark, [x, 2.3, z]));
    p.push(box(3.1, 0.26, 0.24, P.wood, [0, 4.2, 1.28]), box(0.24, 0.26, 3.1, P.wood, [1.5, 4.2, -0.2]));
    p.push(...roof(4, 4, 2.3, 4.02, blue, 6, 0, -0.2), ...roof(2.5, 4.16, 1.42, 5.02, [0x2f72f5, 0x1d5ae0], 6, 0, -0.2));
    p.push(box(0.2, 0.2, 4.1, P.wood, [0, 6.42, -0.2]));
    p.push(crownPart(1.05, P.gold, [0, 3.0, 1.28]));
    // porch
    p.push(...roof(2.2, 1.8, 1, 1.9, blue, 4, -0.1, 2.75), gable(1.8, 0.1, 0.85, 1.92, P.plaster, -0.1, 3.45));
    for (const x of [-1, 0.8]) p.push(box(0.26, 2, 0.26, P.stone2, [x, 1, 3.5]), box(0.4, 0.3, 0.4, P.stoneDark, [x, 0.15, 3.5]));
    p.push(box(1.1, 1.7, 0.12, 0x3c2529, [-0.1, 0.85, 2.2]));
    for (const x of [-0.24, 0.24]) p.push(beam([2 + x, 0, 3.1], [2 + x, 2, 2.35], 0.07, w));
    for (let i = 1; i < 6; i++) p.push(box(0.55, 0.08, 0.08, P.wood, [2, i * 0.34, 3.1 - i * 0.127]));
    p.push(cyl(0.07, 0.09, 1.5, 6, w, [0, 7.0, 1.2]));
    g.add(mesh(p));
    const glow = new THREE.Mesh(merge([box(0.5, 0.75, 0.05, 0xffffff, [-0.75, 2.2, 1.27]), box(0.5, 0.75, 0.05, 0xffffff, [0.75, 2.2, 1.27]),
      box(0.05, 0.8, 0.6, 0xffffff, [1.47, 3, 0.4]), box(0.05, 0.8, 0.6, 0xffffff, [1.47, 3, -0.8])]), Models.windowMat);
    g.add(glow);
    const f = flag(2.6); f.position.set(0.05, 7.45, 1.2); g.add(f);
    g.userData = { flag: f }; g.rotation.y = -0.5; g.scale.setScalar(1.02);
    return g;
  }
  function house(i) {
    const g = new THREE.Group(), blue = [0x1d5ae0, 0x174bc4, 0x2566ee];
    g.add(mesh([box(1.5, 1.1, 1.7, P.plaster, [0, 0.55, 0]), gable(1.5, 1.7, 0.8, 1.1, P.plaster), ...roof(2.15, 2.2, 1.15, 0.92, blue, 4),
      box(0.18, 0.18, 2.4, P.wood, [0, 2.08, 0]), box(0.42, 0.75, 0.06, P.woodDark, [0, 0.38, 0.87]), box(0.34, 0.7, 0.34, P.wood2, [0.5, 1.95, -0.4]),
      box(0.18, 1.1, 0.18, P.woodDark, [-0.76, 0.55, 0.86]), box(0.18, 1.1, 0.18, P.woodDark, [0.76, 0.55, 0.86])]));
    g.add(new THREE.Mesh(merge([box(0.28, 0.32, 0.05, 0xffffff, [-0.46, 0.66, 0.88]), box(0.28, 0.32, 0.05, 0xffffff, [0.46, 0.66, 0.88])]), Models.windowMat));
    g.rotation.y = [0.5, -0.35, 0.9, -0.9, -0.5][i % 5];
    return g;
  }
  function gate(half) {
    const g = new THREE.Group(), p = [];
    const turret = x => {
      p.push(box(2, 0.6, 2, P.stoneDark, [x, 0.3, 0]), box(1.6, 3.6, 1.6, P.stone, [x, 2, 0]), box(1.95, 0.4, 1.95, P.stone2, [x, 3.8, 0]), box(1.4, 0.1, 1.4, P.wood, [x, 4.02, 0]));
      for (const dx of [-0.8, 0, 0.8]) for (const dz of [-0.8, 0, 0.8]) if (dx || dz) p.push(box(0.4, 0.42, 0.4, dx && dz ? P.stone : P.stone2, [x + dx, 4.2, dz]));
      p.push(box(0.6, 1.2, 0.06, P.blue, [x, 2.4, 0.84]), crownPart(0.34, P.gold, [x, 2.4, 0.85]));
    };
    const wall = (a, b) => {
      const n = Math.round((b - a) / 0.8);
      p.push(box(b - a, 2.4, 1.1, P.stone2, [(a + b) / 2, 1.2, 0]));
      for (let i = 0; i < n; i++) if (i % 2 === 0) for (const z of [-0.45, 0.45]) p.push(box(0.55, 0.45, 0.26, P.stone, [a + (i + 0.5) * (b - a) / n, 2.6, z]));
    };
    turret(-half - 0.9); turret(half + 0.9);
    wall(-half - 4.4, -half - 1.8); wall(half + 1.8, half + 4.4);
    g.add(mesh(p));
    const bars = [];
    for (let x = -half + 0.2; x <= half; x += 0.5) bars.push(box(0.13, 2.7, 0.13, P.iron, [x, 1.35, 0]));
    for (const y of [0.6, 1.4, 2.2]) bars.push(box(half * 2, 0.13, 0.16, P.iron, [0, y, 0]));
    const grate = mesh(bars); g.add(grate);
    g.userData = { grate };
    return g;
  }

  // ---- props ----------------------------------------------------------------
  const skull = () => mesh([ico(0.5, 1, 0xe9dccb, [0, 0.42, 0], [1, 0.8, 1]), box(0.45, 0.34, 0.8, 0xe2d3bf, [0, 0.28, 0.62], [0.2, 0, 0]),
    ico(0.14, 0, 0x3a2a2a, [-0.26, 0.46, 0.4]), ico(0.14, 0, 0x3a2a2a, [0.26, 0.46, 0.4]),
    beam([-0.4, 0.55, -0.1], [-0.95, 0.7, 0], 0.11, 0x4a3a38), beam([-0.95, 0.7, 0], [-1.1, 1.25, 0.15], 0.07, 0x3a2c2c),
    beam([0.4, 0.55, -0.1], [0.95, 0.7, 0], 0.11, 0x4a3a38), beam([0.95, 0.7, 0], [1.1, 1.25, 0.15], 0.07, 0x3a2c2c)]);
  const deadTree = () => mesh([beam([0, 0, 0], [0.2, 1.3, 0], 0.22, 0x5b3b38), beam([0.2, 1.2, 0], [-0.4, 2.3, 0.1], 0.14, 0x5b3b38), beam([-0.4, 2.2, 0.1], [-0.1, 3.3, 0], 0.08, 0x4c302e),
    beam([0.2, 1.1, 0], [0.95, 1.8, 0.1], 0.11, 0x4c302e), beam([0.95, 1.8, 0.1], [1.0, 2.5, 0], 0.06, 0x4c302e)]);
  function tuft(s = 1) {
    const p = [];
    for (let i = 0; i < 15; i++) { const a = i * 2.4, r = 0.35 + (i % 4) * 0.17; p.push(beam([0, 0, 0], [Math.sin(a) * r, 0.45 + (i % 3) * 0.26, Math.cos(a) * r], 0.035, i % 2 ? 0xe0a51f : 0xc48a18)); }
    const m = mesh(p); m.scale.setScalar(s); return m;
  }
  const torch = () => {
    const g = new THREE.Group();
    g.add(mesh([beam([0, 0, 0], [0.06, 1.9, 0], 0.1, P.woodDark), cyl(0.34, 0.2, 0.32, 7, P.iron, [0.06, 2.02, 0]), box(0.42, 0.1, 0.42, P.stoneDark, [0, 0.05, 0])]));
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.75, 6), new THREE.MeshBasicMaterial({ color: 0xffa63a }));
    flame.position.set(0.06, 2.5, 0); flame.visible = false; g.add(flame); g.userData = { flame };
    return g;
  };

  const coinGeo = merge([cyl(0.3, 0.3, 0.12, 14, 0xe08d12, [0, 0, 0]), cyl(0.235, 0.235, 0.145, 12, 0xffc02e, [0, 0, 0]),
    crownPart(0.24, 0xc9730c, [0, 0.03, 0.08], [-Math.PI / 2, 0, 0])]);
  const arrowGeo = merge([beam([0, 0, -0.55], [0, 0, 0.5], 0.04, P.wood), cyl(0, 0.12, 0.32, 4, P.steel, [0, 0, 0.62], [Math.PI / 2, 0, 0]), box(0.2, 0.03, 0.2, P.cream, [0, 0, -0.5])]);

  return { mat, mesh, soldierGeo, coinGeo, arrowGeo, giant, hero, tower, woodCastle, stoneCastle, house, gate, skull, deadTree, tuft, torch, windowMat: new THREE.MeshBasicMaterial({ color: 0x4a3f4e }) };
})();
