# Third-party notices

MyForever is released under the [MIT License](LICENSE). It redistributes the following third-party software. Each component stays under its own license; the license texts are kept next to the files.

## Vendored in `assets/`

| Component | Version | License | License file |
| --- | --- | --- | --- |
| [xterm.js](https://github.com/xtermjs/xterm.js) | see `assets/xterm/README.md` | MIT | `assets/xterm/LICENSE.xterm` |
| [@xterm/addon-fit](https://github.com/xtermjs/xterm.js) | see `assets/xterm/README.md` | MIT | `assets/xterm/LICENSE.addon-fit` |
| [PDF.js](https://github.com/mozilla/pdf.js) | 6.4.299 | Apache-2.0 | `assets/pdfjs/6.4.299/LICENSE` |
| PDF.js CMaps (Adobe) | 6.4.299 | BSD-3-Clause | `assets/pdfjs/6.4.299/cmaps/LICENSE` |
| PDF.js standard fonts (Foxit, PDFium) | 6.4.299 | BSD-style | `assets/pdfjs/6.4.299/standard_fonts/LICENSE_FOXIT` |
| PDF.js standard fonts (Liberation) | 6.4.299 | SIL Open Font License 1.1 | `assets/pdfjs/6.4.299/standard_fonts/LICENSE_LIBERATION` |
| PDF.js wasm: JBIG2 (PDFium), OpenJPEG, QCMS | 6.4.299 | BSD-3-Clause, BSD-2-Clause, MIT | `assets/pdfjs/6.4.299/wasm/LICENSE_*` |

Do not remove these license files when updating a vendored component; replace them with the new version's files.

## Bundled into the React client (`client/dist`, built locally)

Runtime dependencies from `client/package.json`, all permissive:

| Package | License |
| --- | --- |
| react, react-dom | MIT |
| react-router-dom | MIT |
| react-hot-toast | MIT |
| framer-motion | MIT |
| lucide-react | ISC |

Development-only tools (Vite, TypeScript, ESLint, Prettier, Vitest, Playwright, Tailwind CSS and others) are not shipped in the build. Run `npx license-checker --production` in `client/` for the full transitive list.

## Optional Python packages

Installed by the user, not redistributed: `pypdf` (BSD-3-Clause) for PDF text extraction, see `requirements-agent.txt`. The core server uses only the Python standard library.
