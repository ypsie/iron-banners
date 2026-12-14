# Iron Banners

A single-player, offline strategy game for the phone: grow a city, train an army, and clear monster camps in turn-based battles on a grid. No accounts, ads, or paywalls. Progress is saved on the device.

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

- `js/data.js`: buildings, units, enemies, camps and every balance formula
- `js/state.js`: save/load, real-time economy (also catches up after the app was closed), player actions
- `js/battle.js`: battle engine and enemy AI (`Battle`) plus the touch UI (`runBattle`)
- `js/quests.js`: guided goals
- `js/main.js`: screens, sheets, the one-second game loop
- `sw.js`, `manifest.webmanifest`, `icons/`: offline support and home-screen install
- `tools/make-icons.mjs`: regenerates the icons (`node tools/make-icons.mjs`)
