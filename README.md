# Crownhold

A hero tower defense for the browser. All art, sound and names are original and made in code.

## Play

Play online: https://mustafa-a-khan.github.io/crownhold/

Or open `index.html` in a browser, or serve the folder (`python -m http.server 5173`) and visit http://localhost:5173.

- Move: drag anywhere, or WASD / arrow keys. The king shoots on his own.
- Walk over coins to collect them, stand on a pad to spend them.
- P or Esc pauses, M mutes. Progress is saved at the start of each day.

## Files

| File | What it holds |
|---|---|
| `js/config.js` | All tuning: map, prices, enemy stats, waves |
| `js/models.js` | Characters, towers, buildings, props |
| `js/world.js` | Canyon, road, lighting, camera, collision |
| `js/fx.js` | Arrows, hit stars, debris |
| `js/audio.js` | Synthesised sound effects |
| `js/game.js` | Rules, input, HUD, main loop |
| `tests/bot.js` | Autoplay bot for balance checks |
| `vendor/` | three.js 0.149 (MIT), Lilita One font (OFL) |
