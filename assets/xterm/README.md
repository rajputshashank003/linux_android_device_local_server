# Terminal browser assets

Vendored browser distributions, with source maps omitted:

- `xterm.js` and `xterm.css` from `@xterm/xterm` 6.0.0 (MIT; see `LICENSE.xterm`).
- `addon-fit.js` from `@xterm/addon-fit` 0.11.0 (MIT; see `LICENSE.addon-fit`).
- `addon-webgl.js` from `@xterm/addon-webgl` 0.19.0, the release paired with xterm 6.0.0 (MIT; see `LICENSE.addon-webgl`). Optional GPU renderer: the React terminal loads it when hardware WebGL2 is available and falls back to xterm's DOM renderer otherwise or when the GPU context is lost.

They are served only by the authenticated MyForever admin application under `/assets/xterm/`.
