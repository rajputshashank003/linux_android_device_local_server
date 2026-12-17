# YouNode launch film: plan v2

16:9, about 60 s, for developers and self-hosters. Narrated by Vinay M in English. Mostly dark mode, with light mode shown. Ends on files.costop.in and the GitHub repo.

## What the Claude films do (measured from the three reference recordings)

**Visuals**
- **Titles:** a small pill label ("Now in beta") over a serif title. The title holds for about 2 s, then blurs away.
- **Real product UI:** the UI is always the hero. The camera pushes in onto the exact thing being clicked (the "Share" button fills the frame), then pulls back.
- **Prompts:** a prompt types at a human rhythm, word by word, and the box grows to a second line.
- **Cursors:** named cursors in different colours (June, Marta, Khalil) move like real people.
- **Text morph:** "a good idea" blurs into "everyone's good ideas".
- **Card ring:** about 30 real screens fly in with motion blur and form a slowly turning 3D ring around "Introducing Explore". The ring then scatters, and one card becomes the next scene.
- **Light and dark:** dark scenes carry "AI is working" moments (the orb and "Taking notes…"). A pixel dissolve returns to light.
- **Word swap:** "**Sync** / **Sort** / **Work** at the speed of thought", with a highlight block on the word that changes.
- **Mosaic:** a wall of every screen zooms out, then the title appears.
- **End card:** the logo mark and wordmark, nothing else.
- **Honesty label:** "Simulated and shortened" sits in the corner.

**Audio**
- The music is upbeat and bouncy, not ambient. Widgets runs at about 130 BPM, Explore about 93 BPM, Meetings about 124 BPM.
- Instruments: plucked bass with pitch drops, marimba and pluck hooks, claps and snaps, a light shaker.
- The music stops completely for a beat right before each reveal. It ends on a single sustained chime.

## Story and beat sheet (120 BPM, 1 bar = 2 s)

| # | Time | Theme | Picture | Voice | Sound |
|---|---|---|---|---|---|
| 1 | 0–5 s | dark | Black. A drawer slides open and an old Android phone wakes inside. Termux types `bash run_myforever.sh`; Enter brings up a green "Serving on :8000". Serif text morphs from "Your old phone…" to "…is your new server." | "That old phone in your drawer… is your new server." | Silence, one plucked bass note on Enter, then the beat starts |
| 2 | 5–9 s | dark | Pill "Open source · Self-hosted" over serif "Introducing YouNode". Real screens, dark and light, orbit the title in a 3D ring, then scatter; the Files card flies forward. | "Meet YouNode." | Full stop for one beat before the name |
| 3 | 9–14 s | dark | Terminal close-up: `git clone`, `bash run_myforever.sh`. "Pure Python.", "No root.", "No database." land on beats. | "One command in Termux. Pure Python. No root. No database." | A clap on each claim |
| 4 | 14–21 s | dark → light → dark | Files with wallpaper-style photos: cursors "Laptop" and "Phone" drop files in, push into a photo preview. "You" clicks the theme toggle; a circle from the toggle flips the UI to light and back. | "Your files, in any browser, behind your own sign-in." | Swishes, a soft whoomp on the flip |
| 5 | 21–26 s | dark | **Clipboard.** Laptop cursor copies a command; the Clipboard screen shows it as Current; a phone beside it lights up with the same entry and taps Copy. Library folders (Commands, Links) slide in. | "Copy on your laptop… paste on your phone." | A soft tick per copy, a ding on the phone |
| 6 | 26–34 s | dark | **Agent.** Ask bar: "Summarize my notes from today" → Agentic Chat streams the answer with source chips. Then the composer types `@clip` and the clipboard context menu opens. "Simulated and shortened" in the corner. | "An agent that reads your files and your clipboard… on your device, or with your own key." | A digital shimmer while it thinks |
| 7 | 34–42 s | dark | **Every tool, side by side.** Files is open; Agentic slides in beside it; the splitter drags wider; the panel swaps to Terminal (live shell) then Clipboard while the page stays put. Cut to the terminal split into two shells, then a phone where the terminal sheet pulls up with the rubber-band stretch. | "Every tool, side by side. Files, chat and a real terminal, at once." | Each panel swap lands on a beat |
| 8 | 42–47 s | dark | Hosting: Deploy, status Pulling → Starting → Running; a link card flies out to a laptop and a phone. | "Host your apps. Reach them from anywhere." | A success ding on Running |
| 9 | 47–50 s | dark | Logs: a red crash row, the supervisor restarts it, the dot turns green. | "If something crashes… it restarts itself." | Music drops to bass alone, then back |
| 10 | 50–55 s | mixed | Mosaic of every screen zooms out. Word swap: "Your **files** / **clipboard** / **agent** / **terminal** / **node**." | "Open source. Self-hosted. Yours." | Build-up |
| 11 | 55–61 s | dark | The node-Y draws itself; "YouNode", **files.costop.in**, **github.com/rajputshashank003/younode**, "MIT · Android · Linux · macOS". | none | A stop, the final chime, 1 s of silence |

Every claim has its proof on screen. There are no invented numbers.

## Look
- **Canvas:** near-black `#0b0b0f` with warm off-white serif text. The light scenes use the warm `#f4f1ea` canvas.
- **Type:** serif (Newsreader) for the lines in sentence case, the app's sans for UI, mono (JetBrains Mono) for commands and URLs. One accent colour, YouNode green.
- **Motion:**
  - opacity changes are short, movement uses long springs;
  - staggers follow `pow(i, 0.8)`;
  - fast moves get motion blur;
  - each scene starts its clock early, so it never arrives blank;
  - transitions are a pixel dissolve for dark ↔ light, card flights between scenes, and hard cuts on the beat.
- **Cursors:** "You" in green, "Laptop" in blue, "Phone" in orange.
- **Render:** 1080p at 60 fps plus 4K, at −14 LUFS, with a poster frame.

## Screens (real app, demo data)
- **Captures:** `video/capture/` (demo server + Playwright). Includes side-by-side tools (`split-*`, `dev-split`), phone sheets (`phone-sheet-*`) and the `@clip` mention menu (`agentic-mention`).
- **Demo data:** realistic seed content (photos, PDFs and notes, clipboard history, two hosted apps with one running, an agent conversation). The agent's streamed answer is scripted through Playwright route interception and labelled as simulated.
- **Resolution:** dark and light captures at 3× device scale, so 2–2.5× push-ins stay sharp. The phone is captured at 390×844, also at 3×.
- **Frame-stepped captures:** the live moments (the sheet pull-up, the theme flip, streaming chat) are captured one frame at a time from the real app.
- **App fixes first:** anything that looks off in a capture gets fixed in the app first, as its own PR.

## Audio sources
- **Music:** ElevenLabs Music, built section by section to this bar grid, with three candidates to choose from. If that's unavailable, it's composed in code with the same structure.
- **Sound effects:** new ElevenLabs effects (click, key bursts, swish, whoomp, shimmer, ding, logo hit), plus the CostOp and Aiksava set.
- **Claude's own tracks and effects aren't used.** The film will be published, and YouTube's Content ID would claim or mute it. We match their tempo, instruments and stops instead.

## Checkpoints
1. Approve this script and beat sheet.
2. ElevenLabs billing fixed. Then three music candidates plus the voice, and you pick one.
3. Demo data and captures, shown as a contact sheet.
4. Animatic: the full 60 s at low resolution with the final audio.
5. Polish, frame-by-frame review, final renders.
6. Afterwards, package the method as the open-source `launch-motion-video-skill` repo.

## Blockers
- ElevenLabs: "failed or incomplete payment", so no voice, music or sound effects can be generated until the latest invoice is paid.
- The GitHub repo needs renaming to `younode` before the film is published, because the end card shows that URL.

## v3 (2026-12-17, after review of animatic v1)

82 s, rendered 4K at 60 fps (`SCALE=2 scripts/render_film.sh`; scenes keep 30 fps timing units through `useF`).
Kept 0–34 s of v1 (the owner liked it); rebuilt the rest from the owner's notes.

| # | Time | Content | Voice line |
|---|---|---|---|
| 1 | 0–5 | Phone in the drawer becomes a server | l01 |
| 2 | 5–8.5 | Introducing YouNode, orbit ring | l02 |
| 3 | 8.5–19 | Termux: install Node + Codex, ask Codex to deploy the repo, or one command; Pure Python / No root / No database | l03c |
| 4 | 19–25.5 | Files, photos, theme flip | l04 |
| 5 | 25.5–30.5 | Clipboard: select + ⌘C on the laptop, the card lands on the phone, tap to copy | l05 |
| 6 | 30.5–38.5 | Agentic chat with sources, @clip | l06 |
| 7 | 38.5–44.5 | Knowledge base: PDFs fly in, indexed on the device, answer with a cited source | l06k |
| 8 | 44.5–53.5 | Real recorded UI motion: Agentic opens beside Files, the divider is dragged, Terminal opens; phone sheet opens and is pulled up | l07 |
| 9 | 53.5–58 | Hosting: count, Pulling → Starting → Running, the public link reaches devices | l08 |
| 10 | 58–62 | Crash → restart | l09 |
| 11 | 62–69.5 | Privacy: your own private drive, data stays at your place, a globe of devices reaching it | l11p |
| 12 | 69.5–74.5 | Wall + word swap: Open source / Self-hosted / Private / Yours | l10p |
| 13 | 74.5–82 | End card; voice says "YouNode", GitHub link lights up as the handle is spoken | l12e |

Real motion: `capture/motion.spec.ts` records Chrome screencast frames plus a pointer log; `capture/frames_to_video.py` makes
60 fps clips in `public/motion/`. Sound effects are original (`scripts/make_sfx.py` → `public/sfx2/`); swap in reference
effects by replacing files there with the same names.

## v4 work in progress (2026-12-18) — owner rated v3 6/10

Owner's flaws: ask-bar overlay looks unlike the site; @clip menu appears with no motion; clipboard hand-off UI breaks;
knowledge base not in the real Agentic UI; live clips at ~0:50 not smooth or sharp; typing sounds off the keystrokes
(worst at 0:11). Keep: the start and everything after 1:00.

Findings so far:
- Owner's Claude references are in `ref/claude1-3.mov` (+ .wav, git-ignored). claude1 (Claude Design) and claude2
  (Cowork) are music only, no voice. Owner explicitly allows using this audio for a private cut.
- claude1 track: 172 BPM grid, beat 0.34885 s, first downbeat 0.064 s, bar 1.3954 s, sound 0.5–91 s; Share-burst hit
  80.06 s, logo ~85.5 s. Plan: film t < 44.717 → track t; t ≥ 44.717 → track t + 11.163 (8 bars), so the logo lands
  at film ~74.37. Snap scene cuts to beats: 4.948, 8.436, 18.902, 25.53, 30.414, 38.437, 44.717, 53.438, 57.973,
  62.159, 69.485, 74.369.
- Typing: one key tick per character on 16ths (0.0872 s), generated from the same keystroke timeline the picture
  uses (one shared JSON) instead of a typing loop.
- Replace overlays with live recordings (motion.spec.ts): home ask bar typing + send; "@clip" typed in Agentic so
  the real menu animates; clipboard added on desktop and shown on the phone; knowledge base through the Agentic
  composer's paperclip (AttachMenu: "Attach shared files") with the answer mocked on /api/agentic/ask.
- Smoother and sharper live clips: record at DPR 3 with CDP Animation.setPlaybackRate(0.25) and 4x slower input,
  then speed the clip back up 4x in frames_to_video.py.
- Optional tools, pending owner OK to install: Leonxlnx/earshot (code-made SFX, MIT), Vincentwei1021/video-shotcraft
  (Remotion promo skill with beat sync).

### v4 as built (2026-12-18)

- Score: `scripts/build_claude_score.py` → `public/music-claude.wav` (git-ignored): the owner's Claude Design recording,
  0.163 s lead-in, 8 bars skipped at the 44.717 s downbeat, so the logo hit lands at 74.5 s on the end card.
- One clock (`kit.tsx` BEAT/GRID0/typedAt/keyTimes): typed characters land on 32nd notes and Film.tsx plays one
  peak-aligned key sound (`public/sfx3`, rendered with Earshot) per character, a thock per Enter. No typing loops.
- Live scenes (`scenes3.tsx`, `live.tsx`) replace the overlays: clipboard laptop → phone, Home ask → Agentic answer,
  `@clip` menu → answer citing clipboard entries, knowledge base (paperclip, three PDFs, answer cites the lease), split
  tools + phone sheet. Typing parts play at 2x so recorded 16th-note keys sit on the 32nd grid; each send holds 12
  frames while the send flourish (arrow out, new arrow in, one ring) plays over the real button's logged box.
- Sounds for live scenes come from the recordings' own keystroke and click logs (`liveEvents`).
- Tools (outside the repo, in ~/tools): Earshot (MIT, CPU-only, venv) for the key/click/send sounds; video-shotcraft
  read for its sound-sync rules (peak-aligned SFX, cues derived from the timeline), none of its code run.

### v5 and v6 (2026-12-18) — owner: draft 4 good except lag after 0:31 and when the divider is dragged

- Cause of the lag, measured frame by frame: (1) the Chrome screencast only gave 1440x900 frames, not 3x; (2) about a
  third of drag steps were captured before the page repainted; (3) ffconcat rounded the 8 ms frame durations and
  dropped frames unevenly (a repeating 5-frame judder in every clip).
- Fixes: screenshot loop at real 3x with SLOW 12; lockstep drags (one painted screenshot per 8 ms step); exact 240 fps
  sample-and-hold 60 fps encode (draft 6 also blended a 1/60 s shutter, which left ghost copies of text
  mid-drag at 4K; removed for draft 7); the divider drag plays at real speed (1x); the @clip switch is a clean
  cut on the beat at 35.46 s; spellcheck off; timezone pinned so every clip says "Working late".
- Checks used: distinct frames per second, repeated frames inside motion, per-step picture hashes in the drag,
  key-sound onsets vs on-screen character changes (`sync_check.py` in the session scratchpad: 92% within ±25 ms on
  the terminal typing), loudness (−14 LUFS, peak −0.9 dBFS), black-gap scan, contact sheets.
- Drafts: `~/Downloads/youNodeDraft4.mp4` (v4), `youNodeDraft5.mp4`, `youNodeDraft6.mp4`, `youNodeDraft7.mp4`.
- Audio: `render_film.sh` adds a 4x-oversampled limiter at −3 dBFS after loudnorm (draft 6 measured +0.1 dBFS: AAC
  overshoot).

### v8 (2026-12-18) — owner: drafts 6 and 7 still judder at 0:32–0:52 when the camera zooms while the pointer moves

- Why three drafts missed it: the checks counted repeated frames; camera judder repeats nothing. New check,
  `scripts/cam_track.py film.mp4 start end`: matches 24 patches per frame, fits zoom + pan, counts frames whose
  camera motion jumps against its neighbours. Draft 7 at 0:32–0:52: 204 jumps; the smooth opening: 0–5.
- Causes, both in our code: `followCam` averaged 5 samples of a stepped zoom (2–4% jumps per frame), and its first
  fix sampled zoom on a 0.4 grid while frames advance 0.5 (1,1,1,2 bursts, a 15 Hz beat); clip rates 1.35/1.8/2.5
  on 60 fps clips advanced 1,1,2 frames. Remotion's frame picking was tested with a synthetic clip and is exact.
- Fixes: Gaussian camera smoothing with every sample on the frame grid; rates in multiples of 0.5; clips at 120 fps.
  Result: 0:32–0:52 has 17 flagged frames, all at cuts or the laptop-to-phone transition.
- `scripts/sync_check.py film.mp4 start end x y w h`: key-sound onsets vs on-screen character changes.

### v9 (2026-12-18) — owner on draft 8: clipboard glow broken; "Find the bug in…" flashing on the phone

- Placeholder: AskBar rotates it with setInterval; CDP slows only CSS/Web Animations, so every JS timer ran 12x fast
  in the film. The recorder now slows the page's JS clock too (init script in motion.spec.ts).
- Clipboard glow: drawn at fixed coordinates from an older recording (30 px low). The recording now logs the phone
  text box (`marks.text`) and the glow is drawn from it; the receive time is the phone's first big change after Save.
- Voice: the end line stops after "YouNode. Get it on GitHub," (owner: the handle is not spoken). Film.tsx mutes the
  voice at 2.1 s into line l12e; no voice file was regenerated.
