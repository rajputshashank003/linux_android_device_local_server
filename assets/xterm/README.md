# Terminal browser assets

Vendored browser distributions. The `.map` source maps are not included (the files keep their trailing `sourceMappingURL` comment, so browser devtools may log a harmless 404):

- `xterm.js` and `xterm.css` from `@xterm/xterm` 6.0.0 (MIT; see `LICENSE.xterm`).
- `addon-fit.js` from `@xterm/addon-fit` 0.11.0 (MIT; see `LICENSE.addon-fit`).
- `addon-webgl.js` from `@xterm/addon-webgl` 0.19.0, the release paired with xterm 6.0.0 (MIT; see `LICENSE.addon-webgl`). Optional GPU renderer: the React terminal loads it when hardware WebGL2 is available and falls back to xterm's DOM renderer otherwise or when the GPU context is lost. Copied unchanged from the npm package (`npm pack @xterm/addon-webgl@0.19.0`, `lib/addon-webgl.js`); SHA-256 `b85f8d4b3e9756bebb757e3fe47134d70f03ea3d6b187624426d2e2b65dec06c`.

They are served only by the authenticated MyForever admin application under `/assets/xterm/`.
