# Lunar Surface

No build step. Drop this folder on any static host (for example Netlify Drop), or run it locally:
`python3 -m http.server 8080`, then open http://localhost:8080
(ES modules and workers do not load from file://). Three.js r188 is vendored in `vendor/`.

URL options: `?quality=balanced|high|ultra` (balanced is the default on every device), `?ldr` (force the
RGBA8 fallback), `?debug` (exposes `window.moon`).

Third-party: Three.js (MIT, vendor/three.LICENSE); star data from d3-celestial (BSD-3-Clause,
STARS.LICENSE); coastlines from Natural Earth via world-atlas (public domain data).
