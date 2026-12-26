// All tuning lives here: map layout, economy, enemies, weapons, waves.
const CFG = {
  startCoins: 3,

  // Road centre line as [x, z], from the enemy spawn to the castle gate.
  path: [
    [58, -20], [46, -12], [34, -4], [24, 3], [15, 9.4], [9, 13.6], [4.5, 17], [0.5, 18.6],
    [-3.5, 17.4], [-6, 14], [-6.5, 10], [-5, 6.6], [-2.2, 3.6],
  ],
  roadHalf: 1.95,
  fastX: 21,          // enemies jog until they are this close, so nobody waits for off-screen walkers
  fastMul: 2.5,

  hero: { start: [-4.6, 9], speed: 7.2, range: 8, interval: 0.29, magnet: 2.7 },

  towers: [
    { pos: [0.4, 9.6],   cost: 5,  upPad: [-2.5, 8.2] },
    { pos: [-9.8, 5],    cost: 10, upPad: [-10.2, 8.6] },
    { pos: [-5.4, 21],   cost: 15, upPad: [-1.8, 23] },
    { pos: [7.4, 19.6],  cost: 20, upPad: [4, 22.4] },
  ],
  castlePad: { pos: [-2.7, 5], cost: 80 },
  bowPad: { pos: [3.8, 6.2] },

  tower: lvl => ({
    range: 10.8,
    interval: Math.max(0.3, 0.65 - lvl * 0.05),
    dmg: lvl,
    splash: 1 + Math.floor(lvl / 2),   // extra soldiers a bolt cuts through
  }),
  bow: lvl => ({ shots: Math.min(5, 1 + lvl), dmg: 1 + Math.max(0, lvl - 1) }),

  castleHp: 20,
  soldier: { speed: 2.15, gap: 1.05, hp: day => Math.round(1 + Math.pow(day - 1, 1.75) * 1.2), hit: 1, coins: 1 },
  giant: { speed: 1.75, slow: 0.62, r: 1.45, hp: day => Math.round(48 * (1 + 1.2 * Math.pow(day - 1, 1.5))), hit: 8, coins: 6 },
  warlord: { speed: 1.35, slow: 0.45, r: 2.1, hp: day => Math.round(300 * Math.pow(day - 1, 1.5)), hit: 20, coins: 30 },

  // Ends day 1. Arrows do not slow him, so he gets close to the gate; whether he
  // reaches it depends only on how much firepower the player has built.
  breaker: { speed: 2.7, slow: 1, r: 1.6, hp: () => 132, hit: 8, coins: 12 },

  // From day 2 on: two upgrade pads at a time, cycling through this list.
  upgradeOrder: ['bow', 0, 1, 'bow', 2, 3],
  upgradeCost: n => Math.round(55 * Math.pow(1.12, n)),

  // Steps: ['s', n] soldiers, ['g', n] giants, ['w', 1] warlord, ['b', 1] gate breaker,
  //        ['clear', n] wait until n or fewer are alive, ['gap', seconds].
  waves(day) {
    if (day === 1) return [
      ['s', 50], ['g', 1], ['s', 56],
      ['clear', 16], ['gap', 1], ['g', 3], ['s', 74],
      ['clear', 18], ['gap', 1], ['g', 5], ['s', 140],
      ['clear', 8], ['gap', 1.5], ['b', 1],
    ];
    const k = Math.min(1.7, 1 + 0.2 * (day - 2)), n = v => Math.round(v * k), w = [];
    w.push(['s', n(60)], ['g', 2], ['s', n(60)], ['clear', 14], ['gap', 1.5]);
    w.push(['g', Math.min(7, 3 + day)], ['s', n(90)], ['clear', 14], ['gap', 1.5]);
    w.push(['s', n(40)], ['g', 2], ['s', n(40)], ['g', 2], ['s', n(40)], ['clear', 10], ['gap', 2]);
    if (day >= 3) w.push(['w', 1]);
    w.push(['g', Math.min(8, 3 + day)], ['s', n(130)]);
    return w;
  },
  maxAlive: 340,

  url: 'https://mustafa-a-khan.github.io/crownhold/',   // the address players share
};

const PAL = {
  sand: 0xe2a650, road: 0xdcbf92, roadEdge: 0xa8703a,
  rockTop: 0xe0925f, rockTop2: 0xd17f50, rock: 0xa34a33, rockDark: 0x7d3529, haze: 0xb99a92,
  red: 0xee1b20, redDark: 0xa80f18, skin: 0xe8a08c, iron: 0x3b3a45, steel: 0xc9d2de,
  blue: 0x1650d8, blueDark: 0x0d3596, gold: 0xf6b21f, goldDark: 0xb87310,
  wood: 0x8a5a48, wood2: 0x7a4d40, woodDark: 0x53373a, plaster: 0xb9b2b4,
  stone: 0x99a0b2, stone2: 0x838a9f, stoneDark: 0x5f6579, cream: 0xf6ead2,
};
