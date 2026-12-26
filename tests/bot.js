// Autoplay for balance checks. Load the game, then paste this into the console
// (or eval it) and call Bot.run(maxSeconds). It plays at roughly human pace:
// limited reaction speed, walks to coins, then to pads. skill 0..1.
window.Bot = {
  think: 0, goal: null, log: [],
  steer(skill) {
    const G = Game, h = G.hero, need = G.pads.map(p => ({ p, left: p.cost - p.paid })).sort((a, b) => a.left - b.left)[0];
    const on = need && G.onPad(need.p);
    if (need && G.S.coins > 0 && (on || G.S.coins >= need.left)) this.goal = need.p.pos;
    else {
      let best = null, bd = 1e9;
      for (const c of G.coins) if (c.st === 'rest') { const d = Math.hypot(c.x - h.x, c.z - h.z); if (c.x < 18 && d < bd) { bd = d; best = c; } }
      const f = G.enemies[0];
      this.goal = best && (skill > 0.3 || bd < 6) ? [best.x, best.z] : f && f.x < 18 ? [f.x * 0.65 - 0.5, f.z * 0.65 + 4] : [-4, 9.5];
    }
  },
  drive(dt, skill) {
    const G = Game, h = G.hero;
    if ((this.think -= dt) <= 0) { this.think = 0.45 - skill * 0.3; this.steer(skill); }
    let [gx, gz] = this.goal || [h.x, h.z];
    // walk round the tall part of the ridge
    const side = (x, z) => (x + 1) * -7.6 - (z - 14.2) * 11.5 > 0, over = side(h.x, h.z) !== side(gx, gz);
    if (over && h.x > 2.2) { gx = 1; gz = side(h.x, h.z) ? 12 : 16.4; } else if (over && gx > 2.2) { gx = 1.6; gz = side(h.x, h.z) ? 15.6 : 11.6; }
    const ex = gx - h.x, ez = gz - h.z, d = Math.hypot(ex, ez), v = d < 0.4 ? 0 : 1, k = 0.5 + skill * 0.5;
    if ((this.seen = (this.seen || 0) + dt) > 1.2) { this.stuck = Math.hypot(h.x - (this.px ?? 99), h.z - (this.pz ?? 99)) < 0.5 && v; this.px = h.x; this.pz = h.z; this.seen = 0; }
    const q = this.stuck ? 1 : 0;
    G.stick.x = v * k * (ex / d * (1 - q) - ez / d * q || 0); G.stick.y = v * k * (ez / d * (1 - q) + ex / d * q || 0);
  },
  run(max, skill = 0.7, until) {
    const G = Game, dt = 1 / 30, out = []; let t = 0, next = 0;
    while (t < max && G.mode !== 'night' && G.mode !== 'lost' && !(until && until(G))) {
      if (G.mode === 'play') this.drive(dt, skill); else G.stick.x = G.stick.y = 0;
      G.advance(dt); t += dt;
      if (t >= next) { next += 10; out.push([Math.round(G.dayTime), 'coins ' + G.S.coins, 'ground ' + G.coins.length, 'alive ' + G.enemies.length, 'front ' + (G.enemies[0] ? Math.round(World.len - G.enemies[0].s) : '-'), 'hp ' + G.hp, 'T' + G.S.towers.join(''), G.S.castleUp ? 'castle' : ''].join(' ')); }
    }
    G.stick.x = G.stick.y = 0;
    return { mode: G.mode, day: G.S.day, dayTime: Math.round(G.dayTime), hp: G.hp, coins: G.S.coins, bow: G.S.bow, towers: G.S.towers.join(), log: out };
  },
  campaign(skill, days) {
    localStorage.clear(); document.getElementById(Game.mode === 'title' ? 'play' : 'fresh').click(); const out = [];
    for (let i = 0; i < days; i++) {
      const r = this.run(700, skill), near = Math.min(...r.log.map(l => +(/front (\d+)/.exec(l) || [0, 99])[1]));
      out.push(`${r.mode} day ${r.mode === 'night' ? r.day - 1 : r.day} ${r.dayTime}s hp ${r.hp} coins ${r.coins} bow ${r.bow} T ${r.towers} closest ${near}`);
      if (r.mode !== 'night') break; document.getElementById('nNext').click();
    }
    return out;
  },
};
