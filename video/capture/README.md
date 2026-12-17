# Film captures

Real YouNode screens for the launch film, taken from a demo server with clean seeded data.

0. Photos: 15 free Unsplash photos from picsum.photos in `capture/demo-files/photos/` (git-ignored). Picsum ids: 1015 1036 1043 1018 1039 1022 1016 1050 1071 133 42 1059 192 1067 164, each fetched as `https://picsum.photos/id/<id>/2400/1600`.
1. `cd client && node ../video/capture/make_pdfs.mjs` prints the demo PDFs (once).
2. `python3 video/capture/demo_server.py` starts the real server and Vite on http://127.0.0.1:5175 with its own throwaway
   home, shared folder and database. Nothing touches the real `shared/`, `~/.local` or `~/.config`.
3. From `client/`: `NODE_PATH=$PWD/node_modules npx playwright test -c ../video/capture/playwright.config.ts`
   writes `video/public/ui/<screen>-<dark|light>.png` at 3x. `ONLY=home,files` and `THEMES=dark` narrow a run.

`capture.spec.ts` fills in only what a phone reports but a Mac cannot: health numbers, the PRoot and Node hosting
runtimes with three hosted apps, and an installed on-device model. Those scenes carry the film's "Simulated" label.

## Real UI motion

From `client/`, with the demo server running: `SPEC=motion.spec.ts NODE_PATH=$PWD/node_modules npx playwright test -c ../video/capture/playwright.config.ts`
(`ONLY=ask,kb` for some clips) records each clip into `video/out/motion/<clip>/`: real 3x frames from a
`Page.captureScreenshot` loop (`clip.scale = 3`; the screencast only gives CSS-size frames), with the page's animations
slowed `SLOW` times (default 12, CDP `Animation.setPlaybackRate`) and every input paced the same, so a 70 ms capture is
still ~170 frames per film second. Drags run in lockstep: the loop pauses, the pointer moves 8 ms of film time, the page
paints (two animation frames), one screenshot is taken and stamped with the step's ideal time; overrun is taken out of
later timestamps, so a drag is one even picture per step. Record against `DEMO_BUILD=1 python3 video/capture/demo_server.py`
(a production build): the dev server's lazy module loading stalls the page mid-animation. The page's JS clock is slowed
the same SLOW times (timers, `Date`, `performance.now`, animation-frame times), so JS-driven UI such as the Home ask
bar's rotating placeholder plays at its real speed. Spellcheck is off and the
timezone is pinned (`TZ_ID`, default UTC) so every clip shows the same Home greeting. Typing is one key per 16th note
of the score (87.2 ms). Each clip logs the pointer, every keystroke and every clicked button's box (for the send
flourish) in film seconds, plus named element boxes (`marks`, e.g. the phone's clipboard text box for its glow). Then `python3 video/capture/frames_to_video.py` writes `video/public/motion/<clip>.mp4` and
`<clip>.json`: each 120 fps frame is the newest capture at or before it, on an exact clock (120 so that 1.5x and 2.5x
play a whole number of clip frames per film frame) (ffconcat durations were
rounded and dropped drag steps unevenly; a blended shutter left ghost copies of text mid-drag); the json lists `changes`, the moments the
picture changes a lot (the phone scene uses it to light up when the text lands).

Clips: `ask` (Home ask bar → Agentic answer), `mention` (`@clip` menu → answer citing clipboard entries), `kb`
(attach three PDFs, ask about the lease), `clip` (laptop saves, phone receives: `clip-desktop` + `clip-phone`), `split`
(Agentic and Terminal beside Files, divider dragged), `sheet` (phone tool sheet pulled up). Film-only mocks in the spec:
Agentic answers (`/api/agentic/ask` plus the conversation reload), PDFs listed as attachable (the demo has no PDF text
extractor), and the shared clipboard reset before `clip`. Shared set-up (mocks, theme, xterm workaround, a loaded local
model) lives in `harness.ts`. `DEBUG=1` logs the Agentic requests.
