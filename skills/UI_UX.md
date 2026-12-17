# UI/UX knowledge base

How YouNode's React interface should look, move and behave, and how to check a change before it ships. It is a living
document: when you learn something the hard way (a layout bug, a slow effect on a phone, a confusing control), add it
under **Lessons** with the fix, so the next agent does not repeat it. Verify every detail in source; where this file and
the code disagree, the code wins and this file gets fixed.

Read with [modules/FRONTEND_REACT.md](modules/FRONTEND_REACT.md) (structure and components) and
[FRONTEND.md](FRONTEND.md). Baseline measurements and the issues this work fixed: [../docs/ui-overhaul/AUDIT.md](../docs/ui-overhaul/AUDIT.md).

## Principles

1. **Calm and fast first, impressive second.** The app runs on an Android tablet and is used from cheap phones over a
   tunnel. Every effect must have a cheap fallback (lite mode) and must not delay first paint or input.
2. **One look everywhere.** Use the shared tokens and primitives; never invent a second button, pill, search box or
   tooltip. If a screen needs something new, add it to `components/` or `styles/components.css` and use it everywhere.
3. **Content never scrolls sideways.** Every page must fit a 280 px screen. Only things that are meant to scroll
   (pill-tab rows, code, the terminal's extra keys, wide tables) scroll, inside their own container.
4. **Every icon explains itself.** Icon-only buttons have an `aria-label`; the shared tooltip shows it on hover, keyboard
   focus and long-press.
5. **Show state honestly.** Loading, empty, error and "working on it" states are explicit; a spinner never runs without
   text saying what is happening, and a button that cannot work yet says why (disabled + label/tooltip).
6. **Keep the green identity.** Accent is green; light and dark themes both come from tokens.

## Tokens (`client/src/styles/tokens.css`)

- Colour: `--bg`, `--bg-subtle`, `--surface`, `--surface-raised`, `--surface-muted`, `--surface-hover`, `--ink`,
  `--ink-soft`, `--muted`, `--faint`, `--line`, `--line-strong`, `--accent` (+ `-hover`, `-ink`, `-soft`, `-line`,
  `-glow`), `--danger`/`--warning`/`--info` (+ `-soft`), `--ring`, `--mesh-1`/`--mesh-2` (background glow colours).
  `--accent-glow` is a **shadow**, not a colour: use `--mesh-1` or `--accent-soft` when you need a tinted fill.
- Glass: `--glass-bg`, `--glass-bg-strong`, `--glass-border`, `--glass-blur`, `--glass-shadow`, `--glass-highlight`.
  Lite mode replaces glass with solid surfaces. Floating menus use `--menu-glass` (frosted, solid without blur);
  three-way switches use `--segment-track` and `--segment-active` (the selection must be lighter than the track in
  both themes).
- Type: `--font-sans` / `--font-mono` are system stacks (no web fonts are loaded), sizes `--text-xs` … `--text-3xl`.
- Space and shape: `--space-1` … `--space-10`, `--radius-xs` … `--radius-xl`, `--radius-pill`, `--shadow-xs` …
  `--shadow-lg`.
- Motion: `--dur-fast`, `--dur`, `--dur-slow`, `--ease`, `--ease-out`, `--ease-spring`. Never hardcode durations.
- Layout: `--header-h`, `--tabbar-h`, `--content-w` (`clamp(1200px, 82vw, 1600px)`: laptops get 1200 px, big monitors use
  more of the screen).

## Shared components

| Need | Use | Notes |
|---|---|---|
| Tooltip | `data-tooltip="…"` (optional `data-shortcut`) or any `.icon-button[aria-label]` | One layer (`components/Tooltip`), installed once. `data-tooltip=""` opts out. Delay 450 ms, glides between neighbours, long-press on touch. |
| Search box | `components/SearchField` | Icon outside the input, clear button, Escape clears. Never put an absolutely positioned icon over a plain input. |
| Tabs / filters | `components/PillTabs` or `.pill-tabs` | Scroll sideways inside themselves with an edge fade; the active pill has the sliding indicator, drawn with `--chip-active-bg` and `--chip-active-shadow` (a green glass chip, accent icon). The top nav (`.app-nav`) and the phone tab bar use the same chip; never paint a selected tab with solid `--ink`. |
| Bottom sheet / drawer | `components/Sheet` | Half or full height, drag to resize or close, Escape or the scrim closes it, follows the on-screen keyboard (`visualViewport`). `role=dialog`, modal only at full height (half height leaves the page usable). Focus moves into it on open and back on close; at full height Tab stays inside; Escape inside a menu is left to the menu. |
| Logo | `components/BrandMark` | The YouNode mark: a Y drawn as three connected nodes on an `--ink` tile, the root node in `--accent`. Classic pages show a plain "Y" letter tile. Write the name as **YouNode** in text and `younode` in URLs and handles. |
| Theme switch | `components/ThemeToggle` | Glass toggle, follows the system until the user chooses. |
| Menu / segmented switch | `components/GlobalMenu` | Frosted glass panel (`--menu-glass` + `backdrop-filter`). A three-way switch draws one sliding highlight from `--segment-index`/`--segment-on` set on the radiogroup. |
| Bare text field | class `bare-input` on an `<input>` | Opts out of the global `.app-main input` box (border, background, ring) when the field sits inside its own styled bar (Home Ask bar). |
| Dialogs | `Modal`, `useDialog().confirm/prompt` | Never `window.confirm`. |
| Toasts | `react-hot-toast` with the global `Toaster` (`containerClassName='app-toaster'`) | Use a fixed `id` for toasts that update in place (see `Agent/components/ModelToast.tsx`). |
| Page loading | `PageLoading` from `AppShell` | Skeleton shown while a lazy page loads. |

## Layout rules

- **Grids:** a single-column grid that holds unknown content must say `grid-template-columns: minmax(0, 1fr)`. A plain
  `display: grid` gives an `auto` column that grows to the widest child (a long log line, a row of chips) and the whole
  page then scrolls sideways. `1fr` alone has the same problem: its minimum is `auto`. The same goes for
  `grid-auto-columns`.
- **Flex:** children that hold text need `min-width: 0`; fixed-width decorations (sparklines, badges) need
  `flex: 0 1 <size>` so they can shrink.
- **Breakpoints:** phones ≤ 760 px (tab bar, sheets), small phones ≤ 560 px, tiny ≤ 360 px (icon-only header pills),
  ≤ 300 px (tab bar icons only). Screens that also render inside the tool side panel repeat the rule as
  `@container tool-panel (max-width: …)`.
- **Safe areas:** fixed bars add `env(safe-area-inset-*)`; content above the tab bar pads by `--tabbar-h` plus the inset.
- **Dynamic viewport:** use `dvh`, never `100vh`, for full-height layouts on phones.

## Motion and performance

- Animate only `transform` and `opacity`. No layout-affecting animations, no animation on scroll.
- `prefers-reduced-motion: reduce` and lite mode (`data-lite` on `<html>`, `utils/lite_mode.ts`) turn off animations,
  blur, glows and page prefetching. Lite mode is automatic on devices with ≤ 2 GB RAM, ≤ 2 cores or Data Saver, and can
  be forced on or off. Its blanket rule (`styles/base.css`) also removes blurs and animations written with literal
  values; only `.spinner` keeps turning. `prefers-reduced-transparency` swaps glass for solid surfaces.
- `backdrop-filter` is expensive on phones: only on fixed chrome (header, tab bar, sheets, toasts, menus), never on list items.
- The header is clear while the page is at the top and turns to glass once content scrolls under it (iOS large-title
  style). Its glass is on `.app-header::before`, never on the header element: see Lessons.
- Apple-style motion here means: ease-out glides (no overshoot at edges), short staggered entrances (≤ 520 ms, ≤ 360 ms
  of delay), resistance instead of hard stops when a drag goes past its limit, and depth (dim + blur) instead of a
  sudden overlay. Every looping animation stops with reduced motion and in lite mode.
- Pages are lazy (`routes/lazy_pages.ts`) and prefetched when idle; workspace sections stay mounted (keep-alive) and
  pause their polling while hidden (`ActiveContext`, `usePolling`).
- Drag interactions (splitters) write CSS variables once per animation frame; never set React state per pointer move.

## Accessibility checklist

- Every interactive element is reachable by keyboard with a visible focus ring (`--ring`).
- Icon-only buttons: `aria-label`; toggles: `aria-expanded` / `aria-pressed`; current nav item: `aria-current='page'`.
- Visually hidden text uses the clip pattern (`position:absolute; width:1px; height:1px; overflow:hidden;
  clip-path:inset(50%)`), never `display:none`, when it must stay readable to screen readers.
- Touch targets are at least 44 px on touch screens: small controls get an invisible `::after` hit area under `@media (pointer: coarse)` (`styles/components.css`); add new small controls to that list.
- Text contrast meets WCAG AA in both themes; check new token pairs before using them for text. `--faint` is the lightest text colour allowed (4.5:1); form field borders use `--field-line` (3:1).

## How to verify a UI change

1. Run the unit tests for what you touched (`npx vitest related --run <files>`), plus types, lint and build.
2. Open the page in a browser at **280, 390, 768, 1024, 1440 and 1920 px**, in both themes and with lite mode on.
3. At each width, check `document.documentElement.scrollWidth === innerWidth`. If not, find the widest element that is
   not inside a scrolling container (walk up its parents and look for an `auto`/`1fr` grid column or a flex child
   without `min-width: 0`).
4. Use the keyboard alone for the main flow; open and close every menu, sheet and dialog.
5. On a phone (or emulated), open the on-screen keyboard on every input: nothing important should hide behind it.
6. **Open every overlay at the narrow widths** (tool drawer, sheets, model and attach menus, the @ menu): each must
   stay inside the screen and above the tab bar. Checking only the resting page missed the collapsed drawer and the
   off-screen menus. `client/e2e/layout.spec.ts` covers the known cases at 320 and 390 px; extend it for new overlays.

## Lessons

- **Workspace and system pages scrolled sideways on phones** (audit L1/L2): `auto` grid columns. Fixed with
  `minmax(0, 1fr)` on `.ws-screen`, `.sys-panel`, `.sys-tile`, `.home`, and on the tab bar's `grid-auto-columns`.
- **Search icon over the placeholder** (audit L4): a global `.app-main input` rule out-ranked the field's padding. The
  shared `SearchField` puts the icon outside the input, and the global rule excludes `.search-field-input`.
- **File names collapsed to one letter in a narrow panel** (audit L5): a long badge sat in a non-shrinking actions
  column. Status badges belong in the meta line under the name.
- **Split terminals only reflowed on drop:** the PTY heard the new size only after the drag settled. The resize
  scheduler now also reports at most every 250 ms during a long drag (`resizeScheduler.ts`).
- **Raw Cloudflare HTML in error messages:** never show a non-JSON error body; `api_request/utils.ts` maps it to a short
  message.
- **The phone tab bar covered the terminal and the chat composer:** full-height pages subtracted the header but not
  the floating tab bar. They now subtract `--tabbar-space` (0 when there is no bar or it is hidden), and `--header-h`
  is 56 px at ≤760 px to match the real header.
- **Loaders froze in lite mode:** the blanket lite rule stops every animation, so `.spinner` is the one exception
  (and keeps turning with reduced motion): a stopped loader reads as a hang.
- **The sliding tab highlight vanished mid-slide:** inactive tabs painted an opaque chip over it. With an indicator,
  inactive tabs are transparent and hover uses a translucent tint.
- **Clipboard copy failed on iOS Safari after a fetch:** Safari only allows the write during the tap. Start
  `navigator.clipboard.write([new ClipboardItem({ 'text/plain': promise })])` immediately; fall back to `writeText`.
- **Disabled buttons hide their reason:** a `disabled` button cannot be focused or hovered, so its tooltip and label
  never reach anyone. While waiting (model loading) use `aria-disabled` and ignore the press instead.
- **Hidden text must keep the name:** `display: none` on a label removes the link's accessible name. Hide visually
  with the clip pattern, or give the link `aria-label`.
- **Tool drawer drew its links over the page with no surface:** the rail's desktop `align-self: flex-start` also
  applies to `position: fixed` boxes in current Chrome, so the drawer shrank to its (absolute, zero-height) content.
  A fixed overlay that reuses a flex child's class must set `align-self: stretch` and an explicit height.
- **Phone tab bar vanished on the terminal page:** it hid whenever a text field had focus, and the terminal's input
  is always focused. "Typing" now means a touch device, a focused field AND the visible height down by 120 px or more
  (`useTyping`): focus alone never hides navigation.
- **Choppy card hover:** the Home tiles had `backdrop-filter` and moved on hover, re-rendering the blur every frame.
  Don't blur a surface that sits on the page background, and give every hover property one duration and curve.
- **Highlights swinging past the bar's edge:** a spring (overshooting) curve on a sliding highlight overshoots on the
  last tab. Use `--ease-out` for anything that slides to an edge; keep springs for small icon nudges.
- **Composer wider than the phone:** a `nowrap` row inside an `auto` grid column grew to the long cloud model name.
  Grid containers that hold text rows need `grid-template-columns: minmax(0, 1fr)`.
- **Menus anchored to a small button ran off the screen:** on phones, anchor a popover to the full-width composer
  (`left: 0; right: 0`), open it upward, and cap its height so it can't pass the top edge.
- **Closed slide-in drawers must leave the Tab order:** `transform` alone keeps their buttons focusable off-screen;
  add `visibility: hidden` after the slide (`visibility 0s linear <duration>`).
- **The menu could not blur the page:** an element with `backdrop-filter` is a *backdrop root*, so a blurred menu inside
  the blurred header only sampled the header. Put the parent's glass on a pseudo-element (`.app-header::before`) so
  popovers inside it blur the real page.
- **The header looked like a black strip over Home's glow:** the glow lived inside the page, below the header, and the
  header painted its own background. The glow is now a fixed layer behind the whole screen and the header is clear
  until the page scrolls.
- **Pulling the phone sheet up showed the page under it:** the sheet moved up but nothing filled the gap. Its surface
  now continues below its edge and the upward pull is a rubber band.
- **A start-aligned grid item takes its content width:** `justify-items: start` on Home's hero let the sideways-scrolling
  status row size the page. Keep grid items stretched and give fixed widths with `width: min(…, 100%)`.
- **Moving the caret a frame late swallowed typing:** after filling a field from a button, set the caret in a layout
  effect, not `requestAnimationFrame`, or a fast first keystroke lands before it moves.
- **Small headers squeezed the logo:** flex shrank the SVG logo and icons to 17 px and 8 px at 360 px. Logos and icons
  in a row get `flex: none`; drop a secondary header button instead (landing hides GitHub at ≤ 400 px).
