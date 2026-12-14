# Ashfall

A single-player, offline 3D zombie shooter-runner for the phone. Your squad runs down a ruined highway, firing automatically. Drag to steer through gates: shooting a gate raises its value, and each gate adds soldiers, fire rate or damage, or takes them away. Mow down the hordes, blow up barrels, crack supply crates for coins, and kill the boss at the end of each level. Between levels, open crates for new weapons (common, rare, epic, legendary) and upgrade them with coins. No accounts, ads or paywalls; progress is saved on the device.

It is a plain web app (HTML/CSS/JS, no build step) rendered with [three.js](https://threejs.org) (MIT, vendored in `vendor/three/`). Once added to the iPhone home screen it runs full-screen like an app and works offline.

## Run locally

```bash
python3 -m http.server 8123
```

Then open http://localhost:8123.

## Put it on your iPhone

The app needs to be served over **HTTPS** to work offline from the home screen. Any static host works; for example, GitHub Pages:

1. Create a repository on github.com and upload the contents of this folder (everything except `tools/` and `.claude/`, which are optional).
2. Go to the repository's **Settings → Pages**, set **Source** to "Deploy from a branch" and choose `main` / `(root)`.
3. Open the published `https://<you>.github.io/<repo>/` URL in **Safari** on the iPhone.
4. Tap **Share → Add to Home Screen**.

Quick test without hosting (only while your Mac is running the server; no offline mode): run the server above, then open `http://<your-mac's-local-IP>:8123` in Safari on a phone on the same Wi-Fi.

After changing the code, bump `CACHE` in `sw.js` so installed copies pick up the new files.

## Layout

- `js/data.js`: weapons, rarities, crates, zombie types, upgrade costs and the save file
- `js/level.js`: seeded level generator (each level number always builds the same road): gates, hordes, barrels, crates, boss
- `js/sim.js`: the run simulation: squad, gates, shooting, zombies, explosions, boss (no DOM, so balance can be tested in Node)
- `js/scene.js`: three.js renderer: highway scenery, instanced soldiers and zombies, tracers, particles, gate panels, boss
- `js/main.js`: home screen, armoury, crates, HUD, results, input and the frame loop
- `js/icons.js`: weapon silhouettes
- `sw.js`, `manifest.webmanifest`, `icons/`: offline support and home-screen install
- `tools/make-icons.mjs`: regenerates the icons (`node tools/make-icons.mjs`)

Earlier versions (a city builder and a 2D crowd runner) are in the git history.
