# Iron Banners

A single-player, offline crowd-runner for the phone. Your army runs down a road; drag to steer through gates that add, multiply, subtract or divide your soldiers, clash with enemy crowds, dodge saws, and beat the boss at the end of each level. Coins buy permanent upgrades (army size, strength, coin bonus). No accounts, ads or paywalls; progress is saved on the device.

It is a plain web app (HTML/CSS/JS, no build step). Once added to the iPhone home screen it runs full-screen like an app and works offline.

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

- `js/level.js`: seeded level generator (each level number always builds the same road) and gate rules
- `js/game.js`: the run simulation: movement, gates, crowd fights, saws, boss (no DOM, so it can be simulated in Node)
- `js/render.js`: pseudo-3D canvas renderer
- `js/main.js`: menu, upgrades, HUD, results, input and the animation loop
- `sw.js`, `manifest.webmanifest`, `icons/`: offline support and home-screen install
- `tools/make-icons.mjs`: regenerates the icons (`node tools/make-icons.mjs`)

The earlier city-building version of the game is in the git history (first commit).
