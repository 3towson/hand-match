# Hand Match: the hand measuring app (repo `3towson/hand-match`, called `hand-measure` until 2026-12-27)

> **Helping ไมร่า or บุ้งกี๋ (the 3D mouse models) rather than มอส?** Read `AGENTS.md`, `CONTRIBUTING-TH.md` and
> `models/README.md` instead. The rest of this file is about มอส's measuring app (iPhone, scans, Sideloadly), which
> you do not need; "the owner" below means มอส.

Measures a right hand (hand length/width, each finger's length, width, thickness, circumference) with an iPhone Pro's
camera + LiDAR. Part of a student project; the owner is a Thai university student. **Reply in Thai, in plain words.**
Setup and day-to-day steps for the owner: `docs/SETUP-notebook-TH.md`.
Goal: the user's 3D hand holding 3D models of 4 mice in palm, claw and fingertip grips, with a fit score.
**The two values that matter most and must be the most accurate (owner, 2026-12-17): hand length (middle fingertip to
the first, palm-side wrist crease) and hand width.** Judge every change to scanning or measuring by these two first.
Plan and task status: `docs/PLAN-TH.md` (Thai). Tick its boxes when a task is done.

## Layout (branch `main` is the working branch)

| Path | What |
|---|---|
| `web/measure.js` | **The measuring code, shared by every platform.** `measureFrame` measures one frame, `findCrease` finds the wrist crease (palm-up), `summarize` takes medians, `renderTable` fills the results, `CIRC_K` turns finger width into circumference, `FH` holds finger heights above the table, `manualHand` checks hand length and width typed in by the user (`MANUAL_LIMITS`, backlog E1-04) and returns a summary shaped like `summarize`'s (every other value null). `alongFinger` and `fingerShape` give the fingers' shape for the 3D hand (E4-05, `window.__result.shape`): per finger the three segments (adding up to the finger length), the width every 5 mm from the tip, and `from`: 'scan' or 'estimate' for the length and the segments; `renderShape` shows the segments (`~` = estimated). `fleshEnd` keeps long nails out of the finger and hand length. `baseFold` (from version 26, E1-13) finds the last fold at a finger's base on the palm side: `<finger>_fold`, fingertip to that fold, what a ruler on the finger reads; `<finger>_length` still counts from the knuckle and is what the 3D hand is built from. Without depth (`measureFrame(..., null, null, K, lm, up, {plane, exclude})`) it measures against a given plane (the back of the hand, from a card) with heights from `FH` and `CREASE_H_NO_DEPTH`; the LiDAR path is unchanged (same output with `test_engine.py --seed`). |
| `index.html` | The LiDAR web page (GitHub Pages): markup only. Loads `web/style.css`, MediaPipe from CDN, `web/measure.js`, `web/stray.js`, then `web/manual.js`. Its `<section id="out">` is also the app's results section. |
| `web/stray.js` | Web page only: reads Stray Scanner zips (own zip/PNG readers), tracks the hand with MediaPipe, runs the measurement. |
| `web/manual.js` | Web page only: the "กรอกค่ามือเอง" form (`#manual`, for anyone without an iPhone Pro). Good values go to `window.__result` with `source: 'manual'`; a scan's result has `source: 'scan'`. The 3D hand and fit score should read either. |
| `web/hand3d.js` | **The 3D hand from the measured values** (E4-01), no library and no ready-made hand: `Hand3D.build({summary, shape})` (`window.__result` or `manualHand`'s answer; null without hand length and width), `distance(pose, point)` (mm to the skin, negative inside: also meant for the contact with a mouse), `surface(hand, pose, step)` (triangles, recomputed for every pose, with `folds`: where on a joint every point lies), `measure` (sizes read back off the triangles), `change` (one value changed). Frame: mm, palm down, origin at the wrist crease, +Z to the fingers, +Y the back of the hand, +X the thumb side. Knuckles and joints from a photo of the back when there is one (`shape.back`: `knuckles` side/behind/high, `joints` end/middle/knuckle from the tip; any value may be null), and `hand.from[finger].knuckle` says 'scan' or 'estimate'. A finger has two ends at the hand: `pose.base`, where the palm side ends the finger length (the palm, the webs and the hand width go by it), and `pose.knuckle`, the joint, `beyond` mm deeper when the back shows it. **With `shape.palm`** (a scan) the outline, where the fingers start, their sideways curve (`driftOf`), the thumb's size, root and direction (`thumbLies`), the depth of the gaps and the palm's relief are that hand's own (`ownPalm`, `fitRelief`, and `settle`, which moves the parts nobody sees until the outline from above is the scan's; `hand.from.outline` and `.relief` say 'scan' or 'estimate'), and the flat hand's fingers and thumb point as in the scan (`fingersApart`; `close` 0-1 in a pose brings them side by side). `surface` also gives `open` (how open to the light, for the shade between the fingers). Without a photo of the back the joints come from the creases and CT bone lengths (`LINK`, `JOINT_BEHIND`). A measured value that cannot belong to this hand is not followed (`BELIEVE`, `believe`, `believeLengths`, `fingerSizes`): what the person's other values say takes its place, as for a missing one; `hand.eased` lists those, `hand.fingers[f].told` keeps what was measured. Usual proportions for what was not measured (`WIDTH`, `THICK`, `KNUCKLE`, `THUMB_*`) and the shape of the palm (`THUMB_SIDE`, `LITTLE_SIDE`: its sides; `RELIEF`: how thick it is where, from LiDAR) are at the top of their sections. |
| `web/handscan.js` | **What a scan shows of the hand as a whole, for the 3D hand only** (from 2026-12-27; no measured value depends on it). `HandScan.add(shape, sum, frames)` puts `shape.palm` into a scan's result (engine_main.js, stray.js, after the tables are drawn: `renderShape` takes every entry of `shape` for a finger): `sides` (outline of palm and wrist, [z, little finger's side, thumb's side] every 4 mm), `bases` (per finger and thumb: where its middle line starts, which way it points, `len` to its tip, and `edges`: [mm from the tip, how far the outline reaches to the thumb's side, to the other]), `gaps` and `web` (how deep the gaps between the fingers go), `heights` (LiDAR's height of the palm, 6 mm grid), `steady` (how far the frames' outlines differ; over 3 mm nothing is used). Frame: hand3d.js's, but found from the outline, because the tracked points lie about 5 mm to the little finger's side of the fingers' middles. |
| `hand3d.html`, `web/hand3d_page.js` | Web page and app: the 3D hand to turn around (three.js 0.170, `web/vendor/three/`), a finger-bending slider, and every size as a box to change next to the size on the finished hand (`~` = estimated), the knuckles' distances from the middle one too. The skin folds at the joints, the lines of the palm and the nails are finer than the triangles, so the page draws them per pixel (`FOLDS`, a few lines of shader on three.js's own material) from the surface's `folds`. One plain skin colour on purpose (owner, 2026-12-27: real means proportions and form, not skin); a lamp and a small made-up room that turn with the camera, shadows, the arm fading out. Values come from index.html through `sessionStorage` (`offer3d` in `web/stray.js`, button "ดูมือ 3D จากค่านี้"), from a `.json` file with `{summary, shape}`, or a typical hand. **In the app** (from version 13, button "ดูมือ 3D" under a scan's result): `make_engine.py` builds `ios/HandMeasure/Engine/hand3d.html` from this page (`<body data-app>`, parts of class `web` hidden), `HandView` in `ResultView.swift` shows it, and the values are the open scan's `hand.json`, which `engine_main.js` sends with the result (none without hand length and width: no button). |
| `web/fit/`, `index.html` `#fit` | **The try-on: my hand, a mouse, the hand on the mouse** (from 2026-12-29, branch `mos/E6-07-web-ui`; also the page of the iPhone app Hand Match, `ios/HandMatch/`). Three steps at `#hand`, `#mouse`, `#try`; the measuring page is the same file at `#measure`. `grip.js` solves a grip: 28 numbers (where the hand is, every joint), damped least squares from the grip's usual posture (`GRIPS`) until fingertips, palm and wrist lie on mouse and table and nothing pierces, about 0.05 s; bones and sizes are `hand3d.js`'s own. `judge.js` measures the result on that pose (six places, reach of the thumb with the palm kept still; `LIMITS`), `say.js` puts it into words. `mice.js`: outer sizes with their source, form and button places drawn by hand **until `models/mouse/<slug>/model.glb` exists**; `mouse-shape.js` turns them into a closed surface and a grid of distances. `skin.js` ties one `Hand3D.surface` to the bones, so grips and mice change on the graphics card; `stage.js` draws (the skin gives way where it meets the mouse, from the distance grid as a 3D texture), `worker.js` does the slow parts, `app.js`/`app.css` the page, in a shadow root. **Drafts, not checked on people with real mice:** usual postures, limits, mouse forms, button places. Values come from the tab's storage `fit-hand` (`hand3d.html`, or `[data-try-mouse]` on the measuring page), a `.json` file, or a made-up hand; nothing leaves the browser. |
| `web/vendor/three/` | three.js 0.170.0 from npm (MIT): `three.module.min.js`, `OrbitControls.js`, `LICENSE`, unchanged. `ios/project.yml` puts them into the app as they are, so it works offline. |
| `webcam.html`, `web/webcam.js` | EXPERIMENT, **paused 2026-12-21: not usable yet** (the page says so), web page: webcam + an ID-1 card (bank/student card, 85.60 × 53.98 mm) pressed upright on the palm gives the scale without LiDAR. Live MediaPipe tracking and card outline with guidance (right palm: MediaPipe's handedness, 'Left' on these unmirrored frames, plus the palm side, so the left hand pressing the card is not taken; whole hand, forearm below the wrist in view, fingers straight, card found and upright, clear of the crease, facing the camera, 33–75 cm, still), 12 frames, then `runFrames` in card mode; "บันทึกไฟล์สแกน" saves a zip in the app's scan format (no depth, `focal: 'guess'`) for `test_engine.py`. `?mind=` and `?shots=` are for tests. Its result section is copied from `index.html` by `make_engine.py`. |
| `web/card.js` | Finds the card on the palm (`findCard`: colour edges + Hough near the palm, outermost parallel edge so a magnetic stripe or the wrist crease is not taken for the card's edge, sub-pixel edge lines), its pose (`cardPose`, via `poseFromMat`), a webcam's focal length from tilted cards (`focalFromCards`). `CARD_PALM_T` (30 mm, palm thickness) puts the back-of-hand plane behind the card. `cardAxisDeg` over `CARD_UPRIGHT_DEG` (30°): the card lies across the palm and hides the hand's edges at the knuckles (refused by the page and the engine). Shared: in engine.html too, for an iPhone without LiDAR later. |
| `web/paper.js` | Finds a plain A4 sheet lying under the hand (`findPaper`: lines that face away from the hand with 15 mm of paper inside them, the four that make an A4, then each edge fitted to a fraction of a pixel where the hand and forearm leave it free) and from it the table plane for `measureFrame` without depth, plus `clean`, the picture with the table beside the sheet painted as paper. Refuses with a reason (`why`): table as white as the paper, bent sheet or another size (`PAPER_RMS_MM`); `wide`, the width that would fit best, shows two sheets lying apart (the note on the result page then says so). In the app's engine from version 20.2: frames without depth of a scan whose manifest has `paper` {w, h}, and `window.checkPaper` (engine_main.js), which tells the camera screen where the sheet is. |
| `web/style.css` | Style for the web page and the app's results page. |
| `web/engine_main.js` | App only: reads a scan saved by the app (`manifest.json`, JPEG, Float32 depth in metres 256×192, UInt8 confidence) and posts the result to Swift (`webkit.messageHandlers.hm`). Frames with a `round` (placements): each round is summarized on its own and `combineRounds` (measure.js) averages them; a round with fewer than 6 measured frames is dropped; the round values go to the note and `window.__result.rounds`. `runFrames(man, file)` is the same flow for frames held in memory (the webcam page); frames without `depth` are measured against the card (`window.__result.source` 'card'; with `man.focal === 'guess'` the focal length comes from the cards when 3+ are tilted enough). |
| `web/mat.js` | Finds the printed mat in a frame (`matPose`): js-aruco2 with `maxHammingDistance: 5`, homography, then least squares on the pixel error → camera pose, table plane `{n, d}` as in `measureFrame`, camera position on the mat. Not used by the measurement yet: the engine runs it only with `?mat` (`test_engine.py --mat`). |
| `web/vendor/js-aruco2/` | js-aruco2 2.0.0 from npm (MIT): `cv.js` and `aruco.js`, unchanged. |
| `tools/make_engine.py` | Builds `ios/HandMeasure/Engine/engine.html` by copying in `web/style.css`, the result section of `index.html`, js-aruco2, `web/measure.js`, `mat/hm-mat-a4.json` (as `MAT`), `web/mat.js`, `web/card.js`, `web/side.js` and `web/engine_main.js` (one file, so Swift is unchanged), `ios/HandMeasure/Engine/hand3d.html` from `hand3d.html`, and the same result section into `webcam.html`. **Never edit the two pages in `Engine/` by hand; run this after every change in `web/`, `mat/` or to the result section.** |
| `tools/test_engine.py` | Runs engine.html headless on scans in `scans/` and prints the summary and per-frame crease lengths. `--mat`: first, per frame, the mat's camera height and table plane next to LiDAR's, and how far the mat centre moves in the app's world (camera `pose`). `--seed`: a fixed Math.random, so a change that should not move the numbers can be shown to give exactly the same output (the plane fit and colour model sample at random: thumb length moves up to ~3 mm between plain runs). |
| `tools/compare_versions.py`, `docs/VERSIONS-TH.md` | Which version is good or bad: runs the engine of every version in the table of `docs/VERSIONS-TH.md` on the scans listed in `scans/version-set.tsv` (git-ignored: scan folder, whose hand, real length, real width) and prints only the differences in mm. Results are kept in `scans/_versions/`, so a new version costs a minute or two. |
| `tools/crease_lab.py` | The wrist line on all real scans in seconds: `dump` (once, 5 minutes) keeps what every frame shows of the wrist in `scans/_lab/` (real measurements, git-ignored), `try` prints which line each round gives by several rules, `first` rules for a first line fainter than the second, `show <scan>` every line of one scan round by round with a picture of each wrist, `dump --add` adds new scans; differences only. |
| `tools/compare_scans.py` | **Run this after a change to the measuring** (after `make_engine.py`; `--both --changes`: as a scan without a lift, prints only what changed): every real scan under `scans/` through the engine on `main` and the new one, side by side, with the error against `scans/tape.txt`. Two to three minutes for 41 scans. `--old <commit>` compares with another version. Its output holds real measurements: only differences may go into tracked files. |
| `tools/test_sim.py`, `tools/sim_hand.js` | The measuring code on simulated hands of known size (size, curl, spread, skin and table colours vary; coarse LiDAR), `main` against the working copy; exit code 1 when hand length or width got worse. Needs no scan, under half a minute. The simulated LiDAR is a guess: it checks the geometry, it does not show that a real scan gets better (see the finger-height trial below). |
| `tools/test_card.py`, `tools/card_test.html`, `tools/card_test.js` | Card path on real frames before there is a webcam scan: draws a card on the palm of LiDAR scan frames where LiDAR puts the palm's surface, finds it, measures without depth and compares with LiDAR (true palm thickness / 30 mm / guessed focal length). |
| `tools/test_paper.py` | Plain-paper path on real hands: an A4 sheet drawn under the hand in LiDAR scan frames (seven kinds of table, shadow), found by `web/paper.js`, measured without depth and compared with LiDAR on the untouched frame. About a minute for seven scans with `--frames 1`. |
| `tools/measure_photos.py` | Measures a hand from ordinary photos of it on an A4 sheet (any phone's camera app, JPEG): MediaPipe for the hand points, `web/paper.js` for the scale, `summarize` over the photos of each phone; writes pictures to check to `<folder>/_checked/`. Photos go to `scans/a4/` (git-ignored). |
| `tools/test_webcam.py` | webcam.html end to end in headless Chrome with a fake camera playing such frames (`scans/_fake_webcam.y4m`); needs the internet (MediaPipe CDN). |
| `tools/test_manual.py` | Checks `manualHand` (good and bad values, same result twice) and the web page's form, headless, offline. |
| `tools/test_crease.py` | What a scan on a sheet of A4 takes hand length and width from: the wrist crease in the joined picture of a round (`creaseTogether`) on made-up wrists (faint, bent, a palm line, a second fold, a shadow's edge, a shadow growing slowly darker, a side of the arm lost in the shade, a sleeve, none at all), on simulated hands with the arm in the shade, and on simulated hands that knuckles and fingertips tracked 10 mm off change nothing (`KNUCKLE_PAST_WEB`, `fingertip`). The same noise every time, about half a minute, offline. |
| `tools/test_shape.py` | Checks `fingerShape` headless, offline: a drawn hand with known creases and widths (tracked joints put wrong on purpose), the same hand with long nails, and that whatever is not measured is marked as estimated. |
| `tools/test_hand3d.py` | Checks the 3D hand headless: every size within 2 mm on made-up and typed-in hands, one changed value moves only itself, no holes, bending keeps the sizes; the knuckles sit where `shape.back` puts them (all, half or none of it given, impossible values), every joint stands out and has its folds, straight and bent, the palm has no hollow and the back no dent behind the knuckles; with a `.json` of a real hand the same (prints differences only); `--page` also hand3d.html and the app's copy of it (run `make_engine.py` first). About a minute; `wrong`: the same hand with single values spoilt or taken away. `--only made-up`, `typed`, `wrong`, `back` or `page` runs one part, so that the parts can run at once. |
| `tools/test_handscan.py` | Checks `web/handscan.js` and the 3D hand made from it on simulated hands of known shape (`sim_hand.js`): outline, finger bases, tips, palm heights, the finished hand from above on the true outline, a leaning fingertip, a wrong palm refused, no measured value changed. Under a minute; `--pictures <folder>` also draws them (nobody's hands, so they may be looked at). |
| `tools/test_grips.py` | The try-on: 36 grips in numbers (three made-up hands, four mice, three grips: nothing pierces, every fingertip touches, the grips differ) and the pages walked through on desktop, phone and with values handed over. Its five parts run at once, half a minute; `--only solver`, `desktop`, `phone`, `handover` or `app` (the page inside the iPhone app, with the iPhone's side played by the test). |
| `tools/make_prototype.py` | Packs the try-on alone into a folder: `HandMatch.html` (one file, opens with a double click, offline) and `site/` for a web host. Takes only the files it lists. **To show it on a phone serve that `site/`, never this folder: `scans/` lies in it.** |
| `tools/make_sim_scan.py` | Simulated app scan of the mat (flat hand, 15 frames from the 5 guidance directions, true camera positions in `truth.json`) in `scans/sim-mat/`, to check the mat code. Needs numpy and pillow. |
| `tools/make_degraded.py` | Copies of real scans with another table (white, grey, wood, cloth, near skin colour, glare), shadows, side light or dim light, in `scans/_bad/<condition>/<scan>/`; the hand's pixels and the depth stay, so the untouched copy's value is the right answer. Make them once with the old engine on disk, then run both versions on the same copies. Also things worn (ring, watch, hair tie, sleeve, long painted nails), other skin colours, glaring sun and the edge of a mouse mat under the hand (`--only`, `--frames 7` for a quick set). Needs numpy, pillow, playwright. |
| `tools/test_outline.py` | The app's outline of the hand (`ios/HandMeasure/HandEdge.swift`, compiled as it is) on one frame of each scan given, against measure.js's mask in mm, `--picture` to look at it. Needs `swiftc`, so cloud sessions only (Ubuntu's package `swiftlang`; swift.org is not reachable from there). |
| `tools/test_bent_crease.py` | Checks the search for a faint, bent wrist crease (`bentCrease`, `outlineCrease`, `combineRounds`) and the choice between two lines (`creasePlace`, `firstCrease`, `both` in `summarize`, `summarizeRounds`) on made-up wrists: found where it is, silent for other lines, never from one round alone. Headless, offline. |
| `tools/test_fold.py` | Checks `<finger>_fold` (`baseFold`) on simulated hands with folds drawn on the fingers: one, two (the one nearest the palm counts), a palm line beside it, and none at all (no value). Headless, offline, about 20 s. |
| `tools/test_warnings.py` | Checks what the result page warns about (`warnings` in `web/measure.js`) and where a sleeve is seen (`coverStart`), on made-up values, headless, offline. |
| `tools/test_rounds.py` | Whole simulated scans of three rounds through engine.html with the app's side played by the test: the mean of the rounds, a round with another length left out, a table that seems to slope, something flat past the fingertips, a sheet of A4 under the hand, `?sheet`, and that the page asks for nothing but the scan (no other scans of the person). Headless, offline, two to three minutes. |
| `tools/shift_wrist.py` | Copies a scan with the wrist landmark moved toward the knuckles (what dim light does) to check the crease search. |
| `tools/stray_to_app.py`, `tools/scan_diag.py` | Convert a Stray Scanner folder to the app format (needs mediapipe 0.10.21, Python ≤ 3.12, ffmpeg); per-frame plane/height diagnosis. |
| `mat/`, `tools/make_mat.py` | Printable A4 measuring mat for scans without LiDAR: 20 ArUco markers (ARUCO_MIP_36h12, 22 mm) around the border; a pale palm patch in the middle that the palm must hide (nothing printed may lie next to the fingers: their edges are measured) and wrist ticks at the sides; `mat/hm-mat-a4.json` holds each marker's corners and the guides in mm (x right, y down the page toward the wrist). Current layout: v2. Read with js-aruco2 using `maxHammingDistance` ≈ 5. Never change a printed layout without bumping its version. Plan: `docs/PLAN-TH.md`, task 1B. |
| `ios/` | SwiftUI + ARKit (sceneDepth) + Vision hand pose. `ScanView.swift`: camera, `HandGuide` (the user's own hand outline, taken with "ถ่ายกรอบมือ" with the phone straight above the hand: the edge the picture's colours show, `ScanModel.snugEdge` and `HandEdge.swift` (in Hand Match from 37.1); where that fails, the edge of Vision's subject cut-out, `ScanModel.handEdge`, kept to the area around the 21 points, or capsules along the points when that fails too; it stays on screen through the scan so the phone keeps its distance, with a sheet of A4 it lies on the table and moves with the picture, `pinned`), skeleton overlay, HUD. `ScanModel.swift`: outline capture and fit check (`fit`/`fitHint`: hand size on screen within ±15% of the outline, guidance only, frames are saved either way), live guidance (lifted-hand, wrist-in-view, brightness, right-side-up and finger-spread ≤ 60° checks; the zone the phone leans toward is still worked out but only "center", under 8°, is saved), rounds of 12 frames: 3 of them, one after the other with the hand left where it is (`lifting: false`, Hand Match Dev from version 29.2, Hand Match from 37.1). Still in the code, used by no app: a lift in between (`rounds`, `round`, `betweenRounds`: after a round the owner lifts the hand and puts it down again, which needs LiDAR to have seen the hand leave its place (`watchLift`, `lifted`; then the old outline goes, the hand may lie anywhere, and once it is still (`settled`) the app makes a new outline and starts the round by itself, from version 14; how each lift was seen goes to `manifest.json` as `lifts`: after which round, seconds since it ended, mm of change at the five places, `again` = when the next round began, `button` = started by hand); "จบที่ n รอบ" ends early; every frame records its `round`), frame capture (a light tap per saved frame; why the other frames were not saved goes to `manifest.json` as `skipped`, "zone: reason" → count, which `test_engine.py` prints). Buttons sit in one column at the bottom left: the owner holds the phone in the left hand. Hand points are mapped to the screen with the camera view's own size (`CameraSCNView`). `ScanStore.swift`: saving and zipping scans. `ResultView.swift`: WKWebView loading engine.html via `hm://local/`. `project.yml` is XcodeGen. |
| `ios/project.yml` | **Two apps from one project** (the owner, 2026-12-29), always with the same version number, installed next to each other without seeing each other's files. `HandMeasure` = **Hand Match Dev**, everything described in this file (called Hand Match until 25; same bundle id `com.threetowson.handmeasure`, so it installs over it and keeps the scans). `HandMatch` = **Hand Match** (`com.threetowson.handmatch`), for everyone: `ios/HandMatch/` plus the shared scanner, side view and engine of `ios/HandMeasure/` (left out: its home screen, errors, front camera). The workflow makes `HandMeasure-ipa` and `HandMatch-ipa`. Icons: `tools/make_icons.py`. |
| `ios/HandMatch/` | The app for everyone. `TryOnView.swift` shows `fit.html` (the try-on of `web/fit/`, **built by `make_engine.py`, never edited by hand**; `sure-worker.js` runs its calculations in the page when iOS starts no worker) and answers its messages (`native` in `web/fit/app.js`: scan, forget, tap, open). `MeasureView.swift`: how to lay the hand, `ScanView` with `onDone`, engine.html out of sight, the sizes with the engine's warnings (`EngineBridge.notes`). From 37.1 it measures exactly as Hand Match Dev does (`lifting: false`, no finger poses), with a sheet of A4 on phones without LiDAR, and from photos on A4 (`MeasureView.Way`, the button under "สแกนมือ" on the page). `HandStore.swift`: only the last hand's sizes are kept (`hand.json`, Application Support, not in backups); pictures are deleted after every measurement and at every start. No names, history or errors on purpose (owner, 2026-12-29). |
| `ios/HandMeasure/People.swift`, `ErrorsView.swift` | Whose hand and how far off (2026-12-22, for the professor's error test): the name typed on the home screen goes to `person.txt` in the scan's folder; the real sizes typed into the results table ("วัดเอง") belong to the person (`Documents/people.json`) and count for all their scans; `Documents/hand-errors.csv` holds every value next to the real one, `ErrorsView` the summary per person: hand length, hand width and the four fingers to their fold (`*_fold`), in mm and %. The thumb's fold is not measured; its real size (`thumb_fold`) is only kept. The page side is `loadReal` in `web/engine_main.js` (messages `real`, file `real.json`), checked by `tools/test_real.py`. |
| `ios/HandMeasure/SteadyLight.swift` | Against lamps that flicker in the picture: holds ARKit's camera at 1/100 s (one beat of 50 Hz mains) and only follows the light with the ISO; the camera decides again when that is too dark or far too bright. Switch on the home screen (ทดลอง). Frames carry `exposure` (ms), the manifest `steadyLight`. From version 24.2 also, with or without that switch, brightens the picture until the palm reads `palmGoal` (`lift`, `brightening`), for white tables; only while scanning (`ScanModel` hands over the palm's brightness, `FingerSideView` does not). |
| `ios/HandMeasure/Paper.swift` | **iPhones without LiDAR** (made for the iPhone XR): a plain A4 sheet under the hand gives the scale. In Hand Match Dev from 35 on; on branch `claude/project-thread-n8k525` still an app of its own, "Hand Match NonLiDAR" (bundle id `com.threetowson.handmatchnonlidar`, `ios/project.yml`), with its own scans. From version 30 everything for that is in it: the app sees for itself whether the phone has LiDAR, the home screen says which way it will measure and how ("เครื่องนี้วัดแบบไหน"), and a phone with LiDAR can try the other way with a switch (ทดลอง). `Paper.offered` is the key `HandMatchPaper` in `ios/project.yml`, in both targets from 37.1 on (the switch is in Hand Match Dev only: Hand Match takes LiDAR wherever there is one). `Paper.mode` switches `ScanModel` (section "a sheet of A4 instead of LiDAR"). `PaperFinder` asks a hidden engine page where the sheet is, about once every 2 s before a round; an outline may only be taken after that answer, frames are saved without depth, the phone's tilt comes from gravity. Lower bar for the palm's brightness (95: the white sheet makes the camera darken the palm). The camera picture is shown whole (3:4). Left out: finger thickness, palm thickness, a check that the hand is not held above the paper. |
| `ios/HandMeasure/Photos.swift` | **Measuring from photos**, with LiDAR or without (Hand Match NonLiDAR from version 30, Hand Match Dev from 35, Hand Match from 37.1; the owner: the A4 sheet stays a must). `PhotoScanView`: take photos or pick them, 1 to 10, 3-5 advised; each is checked at once and refused with its reason: no hand, left hand or the back of it, no sheet, slanted over 15° (`PHOTO_TILT` in engine_main.js); one without a clear wrist crease counts for the width, and the list says so. `PhotoScan` draws them upright at 1440 x 1920, takes the focal length from EXIF (else a usual iPhone's) and saves them as a scan of one round with `photos` in the manifest, so the result page, the history and the 3D hand are the usual ones. |
| `ios/HandMeasureTests/` | Tests of the app itself on an iPhone simulator, run by GitHub Actions (job `test`): photos saved as a scan, and the result page answering. Made-up pictures only, never a hand. |
| `ios/HandMeasure/FrontDepthView.swift` | EXPERIMENT (home screen → ทดลอง): records the front TrueDepth camera (640×480 colour + Float32 depth, calibration with lens-distortion tables, Vision hand points, phone tilt) with the phone held screen down over the palm-up hand, guided by Thai speech and taps, to `Documents/FrontScans/<date>/`. Nothing is measured on the phone yet. |
| `web/side.js` | Finger thickness from a side view (app only, in engine.html). The hand stands on its little-finger edge, camera above: a finger's outline is its thickness. From version 18 the four fingers are taken in one and the same pose (`left_index` to `left_little`, `SIDE_LEFT`): that finger alone bent at its knuckle to the left of the screen, the others up (`sideTips` finds the fingertips in the skin, `sideLeftwards` the one pointing left, `sideAlong` follows it). Older recordings, still read as before: index and middle straight, ring and little bent together (`fan`). `SIDE_VIEWS` says which recorded pose shows width or thickness of which finger (the thumb is the other way round: the flat hand shows its side). `measureSideFrame` gives each finger's size at `SIDE_AT` (5, 7.5, ... mm from the fingertip) and stops where a neighbour begins; `judgeSidePose` refuses a pose that shows the wrong side of the finger (thickness over `SIDE_NAIL` of the width near the tip, or over `SIDE_MAYBE` with the fist lying; needs the flat hand, so without one nothing is accepted), a shaky one, a hand off the table, several fingers where one is asked for, or a finger hidden by others (in the fan each finger counts on its own); `summarizeSide` gives width and thickness profiles, plus the `base` and `mid` spots of `index_width` / `index_width2` (`est` = not seen there, worked out from this finger's own thickness/width). Of a pose taken again the newest whole take that was accepted counts, so a refused or broken-off retake does not cost the good one (`kept` in `poses`; `take`, `ok`, `why` are always about the newest). A flat-hand frame with an unsure knuckle or joint (`SIDE_SURE`) is not used: the hand's span comes from it. From version 14: a table that is dark in under a quarter of the picture, or dark only in places, is read by colour (`sideColours`: groups of skin and table colours as in `measureFrame`; a finger touching the table and a raised one end by different rules, see its comment), a dark one exactly as before; the flat hand can be a scan's frames (`lm`, no `lmc` or `box`); the flat hand's thumb may be unsteady or missing (`noThumb`) without costing the other fingers; the thumb's width comes from pose `print` (nail up, level with the table; its distance from LiDAR along it, `thumbLine`), in older recordings from `thumb`. A table of nearly the skin's colour (`colourGap` under `NEAR_SKIN`) is refused by name. Pose `back` (from version 15: `measureBackFrame`, `judgeBack`): the hand palm down gives no size but the joints for the 3D hand: `side.back`, and in `shape.back` `knuckles` {side, behind, high} from the middle knuckle and `joints` {end, middle, knuckle} from the fingertip (the middle joint from the skin folds, `folds` of `alongFinger`); they lie deeper in the hand than `seg` and `length` of the palm side say. `applySide` puts it into a normal scan's summary (`*_thickness`, `*_thickness2`, `*_circ`, `thumb_width`) in place of the estimate from the width. **For the 3D hand:** `addSideShape` adds `thickness` (`[[mm from the tip, mm], ...]`, only where seen) and `ratio` (thickness/width, for the rest) to each finger of `window.__result.shape`, next to the `widths` that E4-05 puts there in the same form. All distances start at the end of the flesh, as E4-05's do (from version 22; `sideFlesh`: from the side a nail is a thin strip, on the flat hand it is told by its colour, `fleshEnd`). On a dark mat under a bright lamp skin and mat are told apart by `sideRed` and `sideEdgeLit`. |
| `web/lean.js` | Finger thickness from pictures of the flat hand with the phone leaning over it (taken by version 32 only, frames with `lean` in the manifest). **Not used by the app from 33 on**: no nearer to the tape than the width times a constant; `engine_main.js` leaves those frames out unless the address has `?lean`. `leanWorld` puts the pictures of a scan into one world (ARKit's `pose`), `leanLine` finds a finger's middle line in space, `leanSide(straight, leaned, shape, why, note)` answers in `summarizeSide`'s form (`way: 'lean'`). |
| `tools/test_lean.py`, `tools/lean_scan.py`, `tools/tilt_lab.py` | `web/lean.js` on simulated hands of known thickness (a minute, `--print`); on real scans with leaned frames, against `--real` sizes, `--pictures` to see the outlines (they show a hand, keep them in `scans/`); and how wrong thickness gets with the angle and with edges that are a little off. |
| `tools/edge_lab.py`, `tools/edge_lab.js` | Where a finger ends in the picture: other ways next to measure.js's on every scan of a hand, by how much its width differs between scans and tables. Prints ratios and differences only. Run it before changing `edge` in measure.js. |
| `ios/HandMeasure/FingerSideView.swift` | The second step after a scan (button in `ResultView`, then the 3D hand opens; the recordings are on the home screen under the saved scans): records the side views. Poses index, middle, ring, little (the same pose, each pointing left), thumb, twice, and the back of the hand once; the flat hand comes from the scan's rounds (`ScanStore.flatHands`, copied into the recording by `ScanWriter.adopt`) and is asked for only when the engine refuses those, 6 rear-camera + LiDAR frames each, to `Documents/SideScans/<date>/` (scan format plus `pose`, `set`, `take`, `box`: the on-screen frame in image pixels, `lmc`: hand points with confidence; `person.txt`; `side.json`: the result). After every pose a hidden engine page (`EngineBridge.live`) measures the recording so far (`run`, message `side`), and a refused pose is taken again on the spot; a recording left before its last answer, or measured by another version of the app, is measured by `SideCatchUp` (ResultView.swift; `ScanStore.unmeasuredSides`) when the list of recordings opens, and before a scan of that person is shown, else the first scan opened after an update was saved with estimated thickness; one that fails is skipped until the app starts again. Results of other versions are not used. `ScanStore.side(of:)` finds the person's best recording, served to a scan's page as `thickness.json`. Pictures in `Poses/`: the owner's drawings; only the wrong pose, `pose-nail.png`, comes from `tools/make_pose_art.py`. |
| `tools/test_side.py` | `web/side.js` on a SideScans folder anywhere on disk (every pose with the reason when refused, profiles, `--picture`), or without arguments on simulated fingers of known size (about a minute; exit code 1 when a check fails). The simulated skin, light and LiDAR are a guess: they check the geometry, not a real hand. |
| `tools/paint_side.py` | Real side recordings from a dark mat with the table painted another colour, measured against the untouched ones. |
| `tools/front_depth.py` | Reads a FrontScans folder: lens distortion removed, table plane around the hand, cross-sections along each finger as the median over frames, each finger's top found in the depth profile (the depth map is offset from the colour image), only where the finger stands free of its neighbours. |
| `planning/` | Scrum planning (the professor asked for sprints and a Product Backlog): `BRIEF.md` (project, team, status, constraints; keep it current), `make_backlog_xlsx.py` (the bots' files in `planning/out/` → `Product Backlog.xlsx`, needs openpyxl). The planning bots themselves (roles, order, models, Hermes setup) are the owner's private setup, kept on his own PCs outside this public repo on purpose (2026-12-22): never add them to the repo or describe them here. |
| `models/` | 3D models. `models/README.md`: units (glTF metres), axes (+Y up, +Z to the mouse's front), origin (centre of the base, on the table), size check against `spec.json` within 1 mm, no brand logos, `.blend` files stay in the team's Drive (git-ignored). `models/mouse/<slug>/`: one folder per mouse with `model.glb`, `spec.json`, `README.md` (beast-x-v2 and beast-x-mini-v2: ไมร่า; g-pro-x-superlight and viper-v3-pro: บุ้งกี๋). |
| `AGENTS.md` | For every AI agent, on any teammate's machine: the project, whose part it is helping (and what to read and install for it), branch and PR rules, the hard rules. Hermes's reviewer job is in `docs/agents/hermes-review.md`. |
| `CONTRIBUTING-TH.md` | The team's guide in Thai: GitHub Desktop, branch names, PR steps, who owns which folder, what never to commit. |
| `.github/workflows/ios.yml` | Builds an unsigned `HandMeasure.ipa` on macos-15 when `ios/**` changes; artifact `HandMeasure-ipa`. |
| `scans/` | The owner's scans and tape values (`scans/tape.txt`: date, result key, mm). Git-ignored. |

Platforms are folders, not branches: one measuring code for all, one iOS app (LiDAR when the device has it, a sheet of A4
otherwise, `Paper.swift`), Android later in `android/`.
**Branches (from 2026-12-19, three people):** `main` is protected: no direct pushes, every change comes through a Pull
Request. Claude (มอส's app work) uses a short branch per backlog item, `mos/<backlog id>-<slug>` (e.g.
`mos/E2-02-mat-photo-test`; a change outside the backlog gets a plain slug, e.g. `mos/fix-round-count`), reviewed by
Hermes or a teammate, squash-merged, then deleted (`gh pr merge --squash --delete-branch`: the repo does not delete
merged branches on its own, so the personal branches survive). ไมร่า and บุ้งกี๋ keep personal branches `myra` and
`bungkie` (owner's choice, 2026-12-19): they push there freely and open PRs from them, merged with a **merge commit**
(squash would make the next PR from the same branch conflict); never delete them.
`main` serves `index.html` on GitHub Pages, so a merge changes the live page. The team's guide: `CONTRIBUTING-TH.md`.
The repo owner may merge his own PR without an approval (admin bypass) when no teammate is around; ask him first.

## Working loop

0. `git switch main && git pull` first. The owner switches between a desktop PC and a notebook; GitHub is the only
   link between them. Not synced: `scans/` (with `tape.txt`), `ipa/`, Claude memory and chat history. Write what both
   machines need here. Then `git switch -c mos/<id>-<slug>` (or go back to the open branch of that task).
1. Change `web/measure.js` (measuring) and/or `ios/HandMeasure/*.swift` (app).
2. `python tools/make_engine.py`, then `python tools/compare_scans.py` (every scan in `scans/`, `main` against the
   change); `python tools/test_engine.py scans/<scan>` for the details of one scan.
3. Commit and push the branch (ask the owner before pushing). There is no Mac: Swift compiles only in GitHub Actions,
   which builds on a push to **any** branch that touches `ios/**` (`gh run list -b <branch> -L 3`,
   `gh run view <id> --log-failed`), so the owner tests the branch's IPA before anything is merged.
   **Every app file handed to the owner gets its own version number** (owner, 2026-12-23): `VERSION` in `web/measure.js` is
   the only place to set it (`make_engine.py` copies it into `ios/project.yml`; the app shows it on the home screen, next to
   every result and in the scan's `manifest.json` as `app`). First number up when measured values change, second when only
   the rest of the app does. Add its row to `docs/VERSIONS-TH.md` with the errors from `tools/compare_versions.py`. Before
   picking a number look at the other branches' tables too: several chats build app files.
4. Download the IPA: `gh run download <run-id> -n HandMeasure-ipa -D ipa/v<version>`. When the task works: `gh pr create`
   (title starts with the backlog id; body: what changed, how it was tested, the acceptance criteria met), have Hermes
   review it, and merge with squash only when the owner says so.
5. The owner installs it with Sideloadly and scans. You cannot do these two steps.

## Team (from 2026-12-19)

A group of three: มอส builds the measuring app (the work in this repo so far); ไมร่า makes the 3D models of the WLmouse Beast X V2 (medium)
and Beast X Mini V2; บุ้งกี๋ those of the Logitech G Pro X Superlight and Razer Viper V3 Pro (method not chosen yet).
Later work (3D hand from the measurements, the three grips, app + web taking a scan or a photo, tests) is not assigned.
The team works in sprints from a Product Backlog that the owner makes with his own planning bots (outputs in `planning/out/`).

## Other AI agents (from 2026-12-19)

Hermes Agent (Nous Research desktop app), running on a model API from the owner's professor, reviews Claude's work;
its instructions are `docs/agents/hermes-review.md` (tell it to read that file; `AGENTS.md` at the root holds the
rules for every AI agent). It works in its own git worktree next to the repo folder, named like it with `-hermes`
(`C:\Mouse-X-Fit-Project-hermes` on the desktop), on branch `hermes/review` (fix proposals on `hermes/<topic>`).
`hermes/review` is on GitHub (2026-12-19) so both machines share it: `git pull` in the worktree before a Hermes run,
push it afterwards when the owner agrees. Hermes itself (app, provider, key, sessions) is set up per machine:
`docs/SETUP-notebook-TH.md` section 11. Hermes writes findings to `reviews/YYYY-MM-DD-<topic>.md` there, and
never touches `main` or this checkout. That worktree has no `scans/` on purpose: hand photos must not reach its model.
Read its findings with `git -C C:/Mouse-X-Fit-Project-hermes log --oneline -5` and the newest file under `reviews/`
there. To review a PR, tell it the branch: it fetches and reviews `origin/main...origin/<branch>`. It cannot run `test_engine.py`, so check every finding against the code and the real scans before acting; fix
on `main` and name the finding in the commit message. Never merge or push a `hermes/*` branch without the owner.
The professor's key (OpenRouter, provider `Aj.Plenoi-group` in Hermes) has about US$10 for the whole group: reviews
on `openai/gpt-6-luna`, second opinions on `deepseek/deepseek-v4.1-flash-1017`, chores on `z-ai/glm-5.3-flash`
(prices and the token-saving rules in `docs/agents/hermes-review.md`). Keep review requests small: name the commit range and files.

## Rules

- **Never commit scans, photos or the owner's measurements**: the repo is public and scans show a real hand.
- Never ask for, type or store Apple ID / GitHub passwords or codes; the owner signs in himself.
- The app is signed with a free Apple ID: it stops opening 7 days after each install and must be reinstalled.
- **New measuring goes into Hand Match Dev first** (owner, 2027-01-01: "แก้แค่แอป dev พอ ถ้าจะให้แอปจริงใช้ผมจะสั่งเอง"); Hand Match, the app for everyone, gets it when the owner says so. That was said for everything up to
  Dev 37 on 2027-01-02 ("เอาversion dev 37 เข้าเลย เอาเข้าแอปจริงด้วย"): from 37.1 both measure alike, so a later change that is only for Dev needs a switch of its own again.
- Keep changes small and test each one on real scans; say plainly what got better or worse.

## State (2026-12-15)

- Version 39 (2027-01-02, branch `claude/project-thread-6nbxzo`, 37.1 joined with 38; differences in mm): the wrist line on paper and photos with a side of the arm in the shade, now by the rule of 38, **in Hand Match Dev only**. Everything else, and all of Hand Match, measures as in 37.1.
  - **A switch of its own for Dev again:** `HandMatchDev` in `ios/project.yml` makes the app open its engine page with `?dev` (`Paper.dev`), which sets `DEV` in `web/measure.js`; `compare_scans.py --dev` for the tools. When the owner orders it for Hand Match too, take `DEV` and the old rule (`TOGETHER.floor`) out of `creaseTogether`.
  - Kept from 37 for both: from three pictures on a line must lie within 6 of where the hand's own size puts it (`reach`).
  - Why: 37 and 38 on the 22 paper and photo sets there are (the photo with the shade among them, which 38 had not seen): that photo has no length in 37 and the right line in 38 (length -2.7, width -1.3), together with a second one none and -2.2; the other 19 sets the same, no set loses anything.
    23 single photos: 21 lengths in 37, 22 in 38, none over 3 off. One such photo of one hand, so it is one case mended, not every shadow.
  - 39 itself on the same sets and photos: length and width as in 38 in all of them; without `?dev` every value of every frame as in 37.1; the ten newest LiDAR scans with `?dev` as in 37.
- Version 38 (2027-01-02, branch `claude/project-thread-n8k525`, from 36; app Hand Match NonLiDAR; differences in mm; 37 is the LiDAR chat's): a fault of 36, found by that chat in a real photo: the shade had taken one side of the arm away, a line farther up the arm passed for the crease, one single photo came out 17 too long without a word. With 38 it has the right line, -2.7 against the tape.
  - An arm seen slimmer than 0.65 of the hand's width (`TOGETHER.arm` in `web/measure.js`, its comment has the numbers) is slim or has lost a side, and the two cannot be told apart. So the crease is looked for both ways (`creaseTogether`, `share`), and there is a length only when both find the same.
  - Strips of 6 to 30 cut off one side of the arm in 80 real scans (3360 copies with the uncut ones): more than 2 off in 13% before, in none now; right in 27% before, 55% now. Shadows drawn over wrists: as in 36. Painted sleeves, watches, rings (72 copies): one more has its length, right.
  - The five XR scans, a set of five photos and LiDAR scans (3, every third frame): every value as in 36. Two of those five photos have no length on their own any more: that arm looks slim in them (0.51 and 0.54). Together they have it, so 3 to 5 photos stay the advice.
    The scans and photos made with 30.1 (two scans, 17 photos, each photo alone too): the same as 36 in all; 16 photos have a length, at most 3.0 off their set's, one (the arm seen 0.33 of the hand) has none and now names the shade.
  - 37 has another rule for the same (no length under 0.55 of the hand's width): on that photo it gives no length. 39 puts 38's in its place, for Dev.
- Version 37.1 (2027-01-02, branch `claude/project-thread-272n0i`, from 37; differences in mm): **Hand Match, the app for everyone, measures as Hand Match Dev 37 does** (owner's order of that night), with a sheet of A4 on phones without LiDAR, seen by the app itself, and from photos on A4. The measuring
  code is that of 37 to the letter, Dev is unchanged but for the number. **Not tried on a phone yet.**
  - What the change is for Hand Match, on 184 old scans (29, the version it had, against 37): the 111 scanned with a lift give the same in both; of the 73 others 24 lie on A4, which 29 cannot measure, and the 49 LiDAR scans without a lift differ in length by 1.1 on average, nine by over 2 (-8.3 to +4.2: the wrong wrist lines and
    tilted planes of 29), width 0.3 (1.8 at most), circumference at the base mostly 1-2 less.
  - Gone from Hand Match: the lift between rounds and the step "วัดความอ้วนนิ้วเพิ่ม" (five poses), as in Dev since 29.2 and 33.
  - A4 rests on one hand and one iPhone XR: length about 1-2 short, width about 1.6 too narrow.
- Version 37 (2027-01-01, branch `claude/project-thread-6nbxzo`, 35 joined with 36; differences in mm): fingers on ground of their own redness, **in Hand Match Dev only** (`both`), and a guard for 36's wrist line on paper and photos. On the iPhone 13 Pro since 2 January (00:18), no scan made with it seen yet.
  - 21 scans with 35 that evening, first hand, length against the tape: green table -0.2 to -1.1, green cutting mat -0.3 to -1.0, laptop lid -1.8 and -2.5, LiDAR on A4 -1.5 twice, **orange floor tiles** -3.2 -0.5 -3.5 -3.4 and the width 1.0-1.6 too narrow there. The owner asked for the tiles.
  - Two causes there. The tiles are nearly as red as a finger: `fleshEnd` took the finger's own blurred rim for a nail and cut off 1-2 (now a nail has to be seen there, `RED_NAIL`); and the finger's shaded side is as dark as the tiles, so it went to the ground and every finger came out 1 too narrow
    (`skinShade`, `SHADE`: told apart by hue alone, only where ground and skin are far apart in colour).
  - All 115 LiDAR scans, 35 -> 37: first hand (99) length mean -0.64 -> -0.59, mean size 1.07 -> 1.02, within 2: 88 -> 89; width 0.59 -> 0.54; circumference middle segment 1.64 -> 1.45, base 2.06 -> 1.85. Second hand (16): the same within 0.1. Length moved by over 0.5 only on the tiles
    (-3.2 -3.5 -3.4 -> -2.5 -2.3 -2.3). Width worse in two old scans on patterned tables (-0.9 -> +1.2, +3.1 -> +3.7), gone in one. Without `both` five older scans are exactly as in 35.
  - Six scans made after the rules were fixed: two on tiles length -1.9 -1.3 -> -1.8 -1.3, width -1.6 -0.4 -> 0.0 +0.8, circumference about 3 too small -> within 1; LiDAR on A4 -1.2, A4 without LiDAR -1.7 and -2.2, three photos -2.2. So the fingers are mended there, the length hardly changed: about 2 short on the floor
    is left, perhaps the arm held higher (not shown).
  - The guard: in one photo the shade took a side of the arm out of the mask; the arm then looked 0.45 as wide as the hand, the right line did not count and another 19 farther up the arm won, 17 too long without a word. In 36 too. Now such an arm gives no length and the page names the shadow (`TOGETHER.arm`),
    and from three pictures on a line must lie within 6 of where the hand's own size puts it (`reach`). 22 paper and photo sets: that photo (twice in there) has no length now, the other 20 exactly as before the guard; ten LiDAR scans too.
  - `?sheet` on the first two real LiDAR scans on A4: -2.9 and -2.7 instead of -1.5, so a sheet still does not help with LiDAR. About 11% slower on the notebook.
  - The simulator test of the app failed twice on time alone (`testTheResultPageAnswers`): in the log "WebContent process took 120 seconds to launch", the page then answered. 11 to 163 s for the same page on that machine: look for that line before looking for a fault.
- Version 36 (2027-01-01, branch `claude/project-thread-n8k525`, from 30.1; differences in mm; 31 to 35 are the LiDAR chat's): the wrist crease on a sheet of A4 also in the shade. Only the way without LiDAR; still the app **Hand Match NonLiDAR**.
  - From the first scans with 30.1 on the iPhone XR (two scans, three sets of photos, one hand): lengths within 0.9 and widths within 0.6 of each other, one set of 7 photos without a length. A shadow lay slanted over its wrist, the light falling slowly to a seventh up the arm.
    Single photos showed the crease, all of them together not. Now that set has a length in every run, 0 to 1.0 from the other four sets, and its width stays within 0.1 when the colour samples start elsewhere (before: up to 2).
  - Three things (`web/measure.js`): skin of the arm may be as dark as the arm is there (`armShade`, `DIM`: before, the shaded arm went to the table or passed for a sleeve); `creaseTogether` sets every picture against its own light first where the arm is lit unevenly or no line is found (`even`, `fall`);
    `shadowEdge` finds the edge of a shadow, which looks like a line: it is no crease, nor is the second fold behind it. An edge within about 6 of the crease gives no length, and the page says why (`shadow`). Behind an edge it must stay dark (`left`): the heel of a well lit palm, darker towards the crease, passed for one on the second hand. A fainter joined line counts when most of the photos show it by themselves (`faint`).
  - Shadows drawn over the wrist pictures of 75 real scans (four hands): light falling slowly over 25-75: 87% right, 1% more than 2 off (before 31% and 9%, the rest none); hard edges: 56% right, 3% more than 2 off, the rest none (before 70% and 28%). Drawn on whole photos and frames of three XR sets: 30 of 36 copies within 1.0, six without a length (before: 11 of 12 without, one set tried).
  - With LiDAR nothing changes: 10 of 10 scans exactly as in 30.1. The XR sets without a shadow: length within 0.2, width within 0.1. LiDAR scans without their depth: the same crease in all but a few of 230 rounds, for the better in those. Painted sleeves, watches and hair ties (72 copies): no new wrong length, four that had one have none now, two the other way round; five are 2-3 short as before (a hair tie or cuff close to the crease, one hand).
    A first try let any arm be dark: then a brown strap passed for skin (up to 14 off).
  - Weak: a shadow that begins 1-2 cm up the arm from the crease still passes for a sleeve (no length, the message names both). Single photos of a hand in the shade can still be 1-2 off in width; the median of the set hides it.
  - The same photo gave another answer in every run (a photo in the shade by several mm in width): the colours were sampled at random. Without depth the samples now lie evenly, 12000 instead of 4000, always the same ones. The way with LiDAR keeps its random samples (36 frames even them out).
- Version 35 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 34; differences in mm): the table under the hand, and measuring from photos on a sheet of A4, **both in Hand Match Dev only**. On the iPhone 13 Pro since that evening; its scans: see 37.
  - Why: the owner's first four scans with 34 were 0.8, 1.9, 3.5 and 4.2 short, in two of them every round alike, and he asked why the length swings. A laptop stood past his fingertips and `fitPlane` took one tilted plane through table and laptop (3.6-3.9 degrees, in 16-38-10 of 34's list 7). Wrist line and fingertip
    were right. Now (`ownGround`, `GROUND`, for `both`) only ground of the colour right beside the fingers counts, and of that only what goes on level with it: the four are 0.6, 0.8, 0.6 and 1.7 short.
  - All 106 scans of the two hands, 34 -> 35. First hand, 82 without glass and leather: mean -0.53 -> -0.48, sd 1.38 -> 1.10, mean size 1.08 -> 0.98, largest 5.7 -> 3.0, within 2: 70 -> 77, within 1: 51 -> 45. Its 20 of that day: sd 1.56 -> 0.79, all within 2 (15 before), mean -1.0. Second hand, 15: +2.1 as before.
    Changed by over 0.5 in 20, 9 nearer to the tape and 11 farther (about 1.4 at most, in one scan of the second hand), the latter mostly on the green cutting mat, where the old plane took in the desk below the mat as well. Width as before. **Not mended:** glass and tablets (-0.4 to +10), leather. `SLOPE.some` 3 -> 2.8, as the iPad scan lies right at the old limit.
  - **Does a sheet of A4 help with LiDAR?** (the owner's question.) Not seen so far. Ten scans of the first hand lie on a mat with a printed grid: 34 sd 1.23, `ownGround` (by colour alone) 0.39, scale and table taken from the grid 0.63 and 1.1 shorter. LiDAR reads 0.93% farther than that grid (sd 0.27% between scans, 0.5 of the length), and every constant was fitted to LiDAR,
    so a sheet's scale would need its own. On paper `ownGround` takes the paper as ground anyway. `?sheet` measures a LiDAR scan with scale and table from the A4 under the hand, for the tools; no real scan with LiDAR on A4 exists yet. To try: ten scans on A4 and ten beside it.
  - The colour alone is nearly as good on these scans (sd 1.14, 75 within 2) but takes a silver thing beside a white sheet for the sheet (simulated, 0.6 short); the level alone is not (1.35: the laptop stood too near). Nearer than about 3 cm to the fingertips a flat thing of the table's colour still tilts the plane. Tried and dropped: pulling what `alongSkin` adds towards the mean of two hands (first hand sd 1.14 -> 0.97, second 0.84 -> 1.01:
    there it makes up for a wrist that is not flat, correlation with the flat length -0.82).
  - Photos: the work of 30.1 merged (`git revert` of a4d383e, then that branch); the button is on the home screen of phones with LiDAR too, photos of the 0.5x camera (under 20 mm) are refused, `lifting: false` in their manifest gives the fingers as in Dev's scans. Scans on paper are named in the list and counted apart in `ErrorsView` and the CSV (`ScanStore.onPaper`).
    The switch "ลองวัดด้วยกระดาษ A4 แทน LiDAR" came along. Accuracy of photos is that of 30 (one hand, an iPhone XR); none of the iPhone 13 Pro yet.
  - Finger circumference, first hand, eight places: 0.5-0.6 off where the table was right, 1.9-2.6 with the tilted one in 34. Against finger by finger (11 pairs): middle segment 1.4 and 1.3, base 1.7 and 2.2.
- Version 34 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 33; differences in mm): the first wrist crease also where it is fainter than the second, **in Hand Match Dev only** (`both`). On the iPhone 13 Pro since that evening, no scan with it seen yet.
  - Why: the owner saw 33 use the second line. Of his 16 scans with 33 (14 of the first hand, 2 of the second) two, both on worn wood, were 8.2 and 7.7 too long: the first line there is only half to three quarters as dark as the second, about 7 further up the arm, so neither `findCrease`'s vote nor the darkest line took it.
    The code for the length was the same in 31 and 32; the table and light brought it out.
  - `firstCrease` (web/measure.js, `FIRST`): where the outline of the arm and the hand's own size put the crease at the same place (within 3), a line over the whole wrist within 4 of that place and at least half as dark as the darkest one counts, when it is 3 or more nearer the fingers than the line found so far. `summarizeRounds` takes those two places as the middle of the rounds.
    The two scans: +8.2 -> +0.8 and +7.7 -> -0.8. Of 335 rounds of 129 scans only the 5 wrong rounds of these two change their line; none of 104 older scans changes its line. Best case again: the limits come from these scans.
  - A length seen in one round of several only is said on the result page.
  - **The plane under the hand**: 16-38-10 was 5.7 short because a laptop's deck beside the hand was fitted as table (5.6 degrees off the phone's own sense of up); on black glass (a tablet, three scans that day) LiDAR reads far too deep and the length came out 1.8 to 4.5 too long. The slope between LiDAR's plane and gravity (`m._slope`, from the frames' `pose`) is
    1.3 in the middle of 132 scans, about 1.2 of it fixed in this phone's LiDAR, 90% under 3.2. Now a warning (`SLOPE`: 5 and more, or 3 with 0.07 of the ground beside the fingers 12 too deep or not seen, `m._deep`; 0.07 for the sake of one scan, the iPad of 28 Dec, +10); values are not touched. It names 12 of 102 scans, among them all six that
    are off because of the ground (-5.7 to +10.1); the other six are within 2.5.
  - Tried and dropped, 102 scans with a tape value: a plane level by gravity (mended 16-38-10 and the leather seat, glass +7 to +10, sd between scans unchanged, second hand +0.7 further off); the ground right beside the hand as the plane where it lies higher (glass cannot be read, so nothing gained); a warning for something at the fingertip (two false, the right one missed).
  - Left: the second hand (long nails) +3.9 and +3.2 to +4.1 in length on the right line, +2.1 on average over 15 scans; cause not known. Glass gives a wrong length, only warned about.
- Version 33 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 32; differences in mm): finger circumference and thickness from the width alone, no extra step, **in Hand Match Dev only** (`both`). Hand length, width and all else as in 31. On the iPhone 13 Pro that day, 16 scans: see 34.
  - 32 on real hands (7 scans that day, first and second hand, all pictures taken, the owner: easy to scan): no finger passed its checks, and with them opened 2-6 too much circumference. Two faults of ours: fingers taken for level while the phone stood 30-50 degrees towards the wrist (`leanLine` in
    web/lean.js now finds the middle line in space from ARKit's poses first; simulated, thickness right within 0.15 with the phone anywhere), and heights that do not fit together (-4 to 13 above the table: ARKit's and LiDAR's places of the phone differ by up to 5). With the first mended, three fingers of
    four are still refused and the rest is 2.1 off on average, where the usual share of the width gives 2.0 on the same scans; thickness/width of one finger 0.92-1.06 from scan to scan. **So: three ways to see the thickness tried (five poses, leaned, multi-angle fit), none better than the width times a constant.** People's fingers
    differ by about 3% in circumference for their width, less than any of the three measures. The code stays for the tools (`?lean`, `ScanModel(lean:)`), the app leaves such pictures out.
  - `BASE_K` 0.966, `MID_THICK` 0.86 (web/engine_main.js): the mean of two hands. Circumference / (pi x width) over 67 and 13 scans, index, middle, ring, little: base 0.978 1.005 1.015 0.977 and 0.938 0.934 0.962 0.923; middle segment 0.948 0.951 0.932 0.961 and 0.955 0.920 0.884 0.908, each the same within 0.02-0.03 (sd).
    Off the tape (mean size), `CIRC_K` 0.99 -> 0.966: base 1.4 -> 1.7 (first hand), 3.3 -> 2.1 (second); middle segment 1.2 and 1.5, as before. Fitted on these two people: a third and fourth decide.
  - Where a finger ends in the picture (`tools/edge_lab.py`, 80 scans): half way in Lab, as it is, is the best of six ways, widths of the same finger sd 0.3-0.4 (middle) and 0.4-0.7 (base); in light, by steepness, by a fitted blurred step or by hue 0.4-0.9. By table, against the same hand's usual width: dark 0.0 to +0.2,
    white +0.1 to +0.4, beige and wood +0.6, green cutting mat -0.6 and -0.3 (a dark rim of the finger counts as half table; 0.6 is 1.9 of circumference). Not mended: what helps the first hand there does not help the second. The home screen says so and advises a black mat.
  - Four scans on tables of nearly the skin's colour or with a pattern raise those sd to 0.7-1.6 for the first hand by every way: leave such scans out of any fit.
- Version 32 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 31; differences in mm): finger thickness from the scan itself, the phone leaning over the flat hand after the three rounds, **given up in 33**. The owner that day, after scanning with 31: length and width
  are good now, finger thickness is hard to take and not accurate, find a better way or another pose.
  - Why not the five finger poses (15 recordings since version 18): no better than the width alone. Circumference against the tape, mean size, first / second hand: base 2.2 / 2.7 (width alone 1.2 / 1.9), middle segment 1.3 / 1.5 (width with the usual thickness 1.1 / 1.7); 11-30 takes and
    60-130 s each, many right poses refused. So they are off the main way (still under "ความอ้วนนิ้วที่ถ่ายไว้"); their `back` photo still gives the 3D hand its joints.
  - An outline seen from angle q beside a finger is w^2 = P + Q cos 2q + R sin 2q; the view from above and two leaned ones give the ellipse. On simulated hands 0.2 off; no real finger ever passed with both sides.
  - The scans kept since December show **three people** (first and second hand, and a third without tape values); the codes typed as names are not people. So 31's wrist rule was tried on three people too. Only more people, and a caliper on width and thickness of a finger, can tell methods apart below 1-2.
  - 31 on the iPhone (3 scans of two hands, 2027-01-01): length -0.4, -0.2, +1.8, width -0.5, -0.8, +2.2 against the tape, the wrist line on the first fold, the outline by colour in 0.2-0.4 s, three rounds in 9 s, sleeves did no harm. The 7 scans with 32: first hand length -0.7 to -1.4, width
    -0.9 to +0.2; second hand length +0.9 to +3.1, width +2.6 to +3.3; rounds within 0.4.
- Version 31 (2027-01-01, branch `claude/project-thread-6nbxzo`; differences in mm): 29.3 (outline, never installed by itself) and the wrist line of a scan without a lift checked by the calculation itself, **in Hand Match Dev only** (`both` in `summarize`, from `"lifting": false` in
  the manifest). The owner, 2027-01-01: "ไม่เอาเทียบจากสแกนเดิมที่ชื่อเดียวกัน ผมต้องการให้แม่นจากสูตรคำนวณ". So nothing is compared with the person's other scans any more, in no version from here on. **Do not bring that back.** Hand Match Dev on the iPhone 13 Pro since that day.
  - Every old round taken by itself (260 rounds, 103 scans, `tools/crease_lab.py try`): the line of `findCrease`'s straight strip was wrong in 3 (+12, +19, -10) and missing in 3, the rest within 0.6 (mean size) of the hand's usual line. In all six the darkest line over the whole wrist (`darkestLine`) was the right one.
  - Rule: where strip and dark line are over 4 apart, the one nearer to `creasePlace` counts: the middle of three guesses without lines (outline of the arm, middle finger to its fold with the hand width, tracked wrist; 1.5 sd, none over 8 off). Of 89 pairs of the right line and another dark one it picks the right one in all.
    Without a line in the strip the dark one is offered within 4 of that place. The result page says when two lines were seen.
  - Through the whole engine (`tools/compare_scans.py --old kept --both --changes`, 106 scans): 104 the same in every value, two changed: their rounds were -0.4 / +11.6 / -10.0 and -0.7 / +19.8 / 0.0 off the middle one, now all within 0.7. Without `both` every value as in 29 (12 scans).
  - Best case: `CREASE_BY_SIZE` and the limits come from these same scans, and the repaired hands have no tape value, so this shows that the rounds agree, not that they are right. A line that is wrong in both searches is still not noticed. New hands have to show it.
  - Version 30 (iPhones without LiDAR, a sheet of A4, `claude/project-thread-n8k525`) was **not** in it: the owner wanted that work kept apart (2027-01-01; merged in df2d032, taken out by a4d383e). In from 35 on, when he asked for photos in this app.
  - Lost with the comparison: the warning about soft or curved ground (palm 3.5 thinner than that person's usual; two scans on a leather seat, 2-5 short). Cloth and beds are still refused.
- Version 30.1 (2027-01-01, same branch, 30 joined with 29.3): two faults the owner found with 30 on the iPhone XR, whose accuracy he called good enough ("แม่นใช้ได้"): two scans, length 0.3 and width 0.5 apart. Swift only, the measuring code is that of 30.
  - Measuring from photos never went on: `PhotoScan.save` let go of its `ScanWriter`, which works on its own queue and holds itself only weakly, so it ended after the first photo and never answered (18 folders without a manifest on the phone). Now it is kept until it has answered;
    the button says what it waits for, and a photo the page does not answer about three times no longer holds up the rest. Checked on a simulator by GitHub Actions: `ios/HandMeasureTests/`, job `test`, apart from the build of the app files.
  - The outline: the edge of 29.3 (`snug`; on the white sheet it follows the hand in 15 of 15 frames of five scans, looked at for 5), and with a sheet of A4 it now lies on the table instead of on the screen (`pinned`, `showPinned` in `ScanModel.swift`, by ARKit's camera position). Fixed to the screen it was up to
    7.9% of the hand's size off within a round, pinned 1.7% (15 rounds of five scans, worked out from the poses in the manifests). The hint about the phone's distance goes by the hand's size when the outline was made, the one about the place by the hand against the pinned outline (8%). With LiDAR the outline stays on the screen as before.
- Version 30 (2027-01-01, branch `claude/project-thread-n8k525`, from 29.2; differences in mm): phones without LiDAR measure nearer, from photos too, and the app sees for itself which way (`Paper.swift`, `Photos.swift`). Still an app of its own, **Hand Match NonLiDAR**: the owner asked on 2027-01-01
  that the LiDAR chat's version 31 does not hold this work, and had said on 2026-12-31 that the two become one app when this is good enough. Joining: that branch's history holds a merge of this one (df2d032) and its revert, so after merging run `git revert a4d383e`. Hand Match is as in 29.
  **The numbers are from scans and photos there already were. One hand, one iPhone XR.** LiDAR scans: all values of 80 real scans exactly as in 29.2. No comparison with the person's earlier scans any more (owner, as in 31).
  - Five scans of the iPhone XR against the tape, all frames: length -1.7 -1.4 -1.0 -1.2 +0.3 (20.3 had none in three of them), width -1.2 -2.0 -1.3 -2.1 -1.6. Rounds of a scan within 1.5 and 0.8. Nothing was fitted to the tape.
  - Length: that hand's crease is faint and bent, and the strip of `findCrease` smears it. All frames of a round are laid over each other (`wristPatch`) and the line is followed in the joined picture (`creaseTogether`, its comment has the numbers): where the slim arm begins to widen, so that
    a palm line 10 nearer the fingers does not pass for it. On 80 LiDAR scans without their depth the same crease as the strip in 228 of 230 rounds. `fingertip`: the XR puts the tracked tip up to 15 before the finger's end, and the rays down its middle were thrown away as run into another finger.
  - Width: the XR puts the knuckles about 10 nearer the fingertips than the iPhone 13 Pro, so the width was taken somewhere else in every scan. Now they are set from the webs (`KNUCKLE_PAST_WEB`, where four hands have them in LiDAR scans).
    **Steady now, but about 1.6 too narrow, cause not known.** Ruled out: the edges found, the place of the line, the sheet's size and tilt. Not corrected on purpose: it may be this phone or the heights assumed (half the hand's height 14). To settle it: the same hand on the iPhone 13 Pro with LiDAR and with the switch.
  - Five photos (the two stacked sheets of 2026-12-27): together length -2.2, width -2.1; a single photo up to -3.7 and -4.1, three about as good as five. That set has no EXIF, so the focal length was a guess.
  - For the LiDAR way later, not done: knuckles from the webs bring the second hand's width from +2.3 to +0.5 on its LiDAR scans measured without depth.
  - Tests: all of `tools/` but the card's and webcam's. `test_grips.py` fails in the cloud container (no internet, and "desktop" fails on 29.2 there too). `test_side.py` passes all its 79 checks there but does not end by itself.
- Version 29.3 (2027-01-01, branch `claude/project-thread-dyidfp`, from 29.2; differences in mm): the outline made with "ถ่ายกรอบมือ" lies on the hand's real edge, **in Hand Match Dev only** (`ScanModel(snug: true)`; the owner asked for an outline that fits the hand better). Hand Match keeps the old
  one until he says so. No measured value changes: the outline is guidance, the fit check goes by the 21 points. On the iPhone as part of 31, no scan with it seen yet.
  - Before: Vision's cut-out on a 3-pixel grid, smoothed by a running mean (fingertips pulled in, gaps filled up) and clipped 0.9 finger widths from the bones, which cut a step into the little finger's side of the palm; without a cut-out capsules along the points, 4-7 off (29 frames).
  - Now `HandEdge.swift` (Foundation only): hand and table told apart by their colours in this very picture (`colourGroups`, `colourFit` of measure.js), a second look with the finger lines moved to the middle of the fingers and the colours between them learnt too (the torch's shine), the edge where the two colours fit
    equally well, smoothed by a parabola over 9 points. The cut-out counts a little, and for all where the table has the skin's colour. Order: `snugEdge`, `handEdge`, points; which one it was and how long it took goes to `manifest.json` as `outline`.
  - Colours alone against measure.js's own mask, above the wrist: 25 of 29 frames 0.1-0.3 on average, 0.3-0.7 at the worst 5% (13 frames not used while writing the method, one of them palm down: no worse). Two more (patterned wood under the torch, a hand on an iPad) are right by eye, there the mask is wrong:
    it bridges shiny gaps, and **cuts up to about 3 into the thumb's side of the wrist where the skin lies in the hand's own shade**, in other scans a little too (not changed in measure.js: hand width is not taken there, `shape.palm.sides` is). HandEdge learns those darker colours after its first look. Two on the skin-coloured
    table give no outline by colour and depend on Vision, which cannot run on a computer: unknown. Painted ring: kept whole; painted watch strap: the outline ends before it. 0.25-0.4 s in the cloud container. Test: `tools/test_outline.py`.
- Version 29.2 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 29; differences in mm): three rounds that follow each other by themselves, the hand stays on the table, **in Hand Match Dev only** (`ScanModel(lifting: false)`); Hand Match keeps the lift between
  its rounds until the owner says so. The measuring is that of 29. Never installed by itself, see 31.
  - The owner asked whether the lift helps and wanted to be rid of it, **not of the rounds** (2026-12-31: "ผมไม่ได้อยากให้ลดรอบการสแกน"; the rounds may run on by themselves or start with a tap). 29.1 had read that as two rounds with one lift and a third on demand; it was on his iPhone for a
    few minutes and is taken out again (76b7626; the same for Hand Match in d4fa4fe).
  - What the lift gave (36 scans with three lifted rounds, every second frame, against the tape): one placement alone 0.80 off in length and 0.85 in width, all three 0.74 and 0.70. Rounds without a lift do not help (15 older scans: length 1.17 with one, 1.31 with three). So on average the
    lift is worth about 0.1; its real use was a wrong wrist line, in 3 of 111 rounds (9-21 off), which the other two rounds outvoted. Now a scan can be that far off with all its rounds agreeing. A tap instead of running on changes nothing about that.
  - It asked the person's other scans instead (one of the same name was enough for a warning). The owner does not want that: see 31. When the lift should come back for doubtful scans only: 29.1's `ScanModel(adding:)` does that.
  - Tests: `tools/test_warnings.py`, `tools/test_rounds.py` (whole simulated scans through the app's page). The Swift side has only been compiled.
- Version 29 (2027-01-01, branch `mos/E1-13-fold-choice`, from 28; differences in mm): which fold at a finger's base counts, finger by finger. Both apps on the iPhone 13 Pro since that day (Hand Match Dev over 20.1, which Sideloadly's auto refresh had put back over 27). **Not tried there yet, not compared with a ruler.**
  - The first five scans not used for the rules of 26 (2026-12-29, two hands) had 2 of 20 lengths wrong, the same in all three rounds and so without a warning: a ring finger 4.8 short (its last fold only 0.4 as dark as the one before it) and an index finger 5.9
    long (a line of the palm past its fold, 0.6 as dark). Now `FOLD.before` and `FOLD.share` are per finger, and a fold counts as part of a darker one only within 3 of that fold itself, not of its shade.
  - Then the 20 lengths fit: the new hand's two scans within 1.3 of each other, the first hand's three within 1.8. These scans are used up now: new ones have to show whether it holds.
  - 101 older scans: no other value changed, two folds moved by over 1 (one index finger 6.8, one ring finger without a value now); the scatter as in 26. A skin-coloured or patterned table can still give a wrong fold.
- Version 28 (2027-01-01, branch `mos/v28-joined`): 27 (two apps, `mos/E6-07-web-ui`) and 26 (finger length to the fold) joined. Built that day (both apps), never installed: see 29. No measured value differs from 26 (so hand length, width and all
  older values as in 25). Hand Match for everyone looks as in 27: the warning about the folds (`foldWarnings`) is shown by the engine page only, that is in Hand Match Dev, and is not handed to Swift; `hand.json` holds the `*_fold` values, which the try-on does not use.
- Version 26 (2026-12-29, branch `mos/E1-13-finger-base-fold`, from `main` = 25; differences in mm): a new value per finger (index to little), from the end of the flesh to the last fold at the finger's base, for a ruler (E1-13).
  **No scan was made with it, no ruler value of these lengths exists yet, and the Swift part has not been compiled.** Every other value is as in 25.
  - Why: `<finger>_length` counts from the knuckle, which the tracker guesses and nobody can see palm up; a person cannot find it twice in the same place either. Sizes typed into the old boxes stay with the old value (`index_length` ...).
  - How: the skin before the knuckle in seven strips along the finger, averaged over the pictures of a round, then the darkest line at any slant; of two folds the one nearest the palm (his word), if at least half as dark as the other. Not dark enough: no value.
  - On the scans there are (every second frame): one hand, 52 scans, sd between scans 0.7-1.1 per finger, the largest 1.5-3.3 off that hand's usual value; the old length in the same scans 1.4-1.9 and 3.8-6.1. A second hand, 9 scans: index and middle 0.5-0.7, ring and little about 2 (one scan on a skin-coloured table 5 off). Steady is not yet right: only a ruler can tell. Rounds of a scan within 0.3-0.4 (median). 16 scans with all frames against 25: every other value identical, no slower.
  - Where there is no fold to see it stays silent: on a bare stretch of the three long fingers a line passed in 0.7% of 684 rounds, on simulated hands without folds never. Tried and dropped: placing the search by the webs (the knuckle does as well; with one web hidden it lost the fold).
  - Weak: a fingertip that hangs in the air is taken for one on the table (simulated: 13 up makes the finger 4 longer), as with the hand length; fingers held together give no value; on a table of nearly the skin's colour or a patterned one it can take another line
    (the result page warns when the rounds took different ones, `foldWarnings`). The pink line in the picture shows the fold taken.
- Version 25 (2026-12-29, branch `mos/bent-crease`, from 24.2; differences in mm): hand length also where the wrist crease is faint and bent. On the iPhone 13 Pro since that day, no scan with it seen yet when it went into `main`.
  - Why the first hand had none at 10:17 on 28 Dec (0 of 36 frames, good light): the crease is there from side to side (the round's twelve pictures averaged from above show it), but a third fainter than in its good scans (darkness 0.012 against 0.016-0.021) and
    3-5 lower towards the thumb, and the straight 12 mm strip of `findCrease` smears it. Why it was fainter that day is not known; a wrist laid out flatter would do it.
  - Now, only where the vote and `averagedCrease` find nothing: `bentCrease` follows the darkest line over 9 columns of the whole wrist, averaged over the round. Darkness alone is no proof (with the crease taken out of 224 real rounds it took another line 94 times,
    mostly the edge of the ball of the thumb, 11 nearer the fingers), so the line must lie where the outline says the arm widens into the hand (`outlineCrease`, 3 of 224), and another round must put it within 2 (`combineRounds`): then a wrong
    length in 1 of 68 whole scans without a crease, in none of 204 with one round of three spoilt. A scan of one round gets nothing from it, and the result page says that the length comes from a faint crease.
  - 104 real scans, all frames: 102 exactly as before, every value. 10-17-00 now has a length, 0.1 off that hand's usual one, its rounds within 0.1; 12-02-45 has it from three rounds instead of one (0.3 nearer). Where the vote has a crease (229 rounds) the bent search
    gives the same one within 1 in 189, none in 40. Painted sleeves, watches, hair ties, sun, dark skin (72 copies): no offer at all.
  - Never used for the rules: five scans of the iPhone XR app (same hand, no LiDAR, tried in memory only). Two wrong offers (-5.4, -3.4) were stopped by the second round, one scan got a length 2.4 short, two still none. So it is weaker than on LiDAR scans.
  - The outline's distances (`WIDER`) are the first hand's; on the second they are about 7 off, so there it mostly stays silent, as before. More people are needed. Test: `tools/test_bent_crease.py`. The calculation takes 1% longer.
- Version 24.2 (2026-12-28, branch `mos/fix-dark-palm`, from 24): the scan did not start on a white table ("มืดไป", 0/12). Swift only, the measuring code is that of 24. On the iPhone 13 Pro since that evening: one scan on a dark mat, 36 of 36 frames kept, the palm bright enough without help. Not tried on a white table yet.
  - Cause: the camera exposes for the whole picture. In the owner's screenshots a white table gives 4.8-6.4 times the light of the palm (which lies in the phone's own shadow: in his clips the palm is darker than the arm), so the palm read
    86-104 where the app wanted 150, with the camera at ISO 34-72 (`SteadyLight` goes up to 1600). On a small black mat 124; two mats, 150. His five scans of that day all began just as the palm passed the bar, after 0-200 frames thrown away as too dark.
  - The bar was also stricter than meant: the app reads the camera's own picture, the 150 came from saved JPEGs, which are sRGB and say about 10 more (app 150 = JPEG 160, 110 = 121, 95 = 105). Frames carry `palm` (the app's reading) and `lift` from now on.
  - Now `SteadyLight` brightens the picture by what the palm needs (goal 140, at most 2 EV, never darker than the camera would have it; ISO while it holds 1/100 s, else the camera's exposure bias), frames wait for it for 4 s at most ("light settling"
    in `skipped`), and the bar is 110. A palm that is still too dark is named before the scan and between rounds too, and with the torch on the message no longer says to turn it on.
  - Goal and bar from 12 real scans (two hands) exposed anew in linear light and put on a table 5.5 times as light as the palm: hand length in every copy that had it untouched from 104 up, one lost at 95; length within 0.8 (mean 0.3). Width comes
    out narrower on the white copies, the more the brighter: -0.5 at 95, -0.64 at 140, -0.76 at 161, 2.3 in the worst scan (how much of it is the painting is not known). The light control itself was only run as a copy in Python on a made-up camera.
  - Version 24.1 (`mos/fix-palm-light`, f555a4b) is another chat's fix of the same fault, never pushed and not on the notebook: do not build it as well.
  - Found on the way, **not fixed here**: the wrist crease of the first hand itself. Of its five scans that day (four carry the name ทดสอบ; until 2026-12-29 this file took them for other people's, but the lines of the palm and the sizes are the first hand's)
    one has no hand length (crease in 0 of 36 frames), one has it from one round of three, one from a single short round (all but the last solved in version 25). Not the light: 0 of 12 at every brightness. The fold is there, but fainter than usual and bent, and `findCrease` looks for a
    straight line (the chat about the app without LiDAR found the same).
  - One of the five (10-12-48) lay on an iPad in its case, 8-9 above the desk by LiDAR, and the desk was taken for the ground: palm 9.2 and hand length 10.6 too much, without a warning (a new name has no older scans to compare with). Not fixed.
- Version 24 (2026-12-28, branch `mos/finger-base-spot`, from 23; differences in mm): the base of a finger is measured 1 cm above the web, where the owner's tape went round both hands, by his word. Not tried on the iPhone.
  - Before, it was 55% of the way between the tracked knuckle and joint: 1-6 above the web, already in the widening into the hand and hidden from the side by the neighbours. Now `measureFrame` looks for the webs in every frame's outline
    (`webBetween`, found in 96-99% of 724 real frames; `BASE_SHARE` where fingers touch), measures `WEB_UP` above the nearer one, and `shape[f].base` tells the side view (`applySide`) and the 3D hand where. Thickness not seen there comes from `sideRatio` at that very place.
  - Circumference at the base against the tape, as the app shows it, 23 -> now: second hand (2 recordings) 5.4 -> 3.2 mean size (index 4.5 -> 3.6, middle 7.0 -> 7.0, ring 2.5 -> 0.1, little 7.7 -> 1.9); **first hand (10) 2.0 -> 2.2, not better** (index 3.6 -> 3.0, middle
    2.0 -> 2.9). From the width alone 1.9 -> 1.3 and 4.3 -> 2.8. Nothing was fitted; the place was not chosen by the errors. The thickness is really seen at 36 of 48 bases (21 before) and repeats of the first hand scatter less (ring 2.3 -> 1.4).
  - 94 real scans: hand length and width, finger lengths, middle segments and thumb exactly as before (the hand width keeps the finger's width where it meets the hand, `atHand`); base widths move by 0.1-0.4 on average, much more only in scans on a skin-coloured table.
    3D hands of 97 results: at most 1.4 different, sizes read back within 0.4. Simulated hands: the spot within 0.5, its width within 0.1.
  - Five recordings made after the rule was fixed (2026-12-28, pointing poses, versions 22.1 and 23), base 23 -> now: second hand (1) 4.7 -> 3.5, first hand (4) 2.0 -> 2.0 (one recording by one 2.3 -> 2.6). The gain for the second hand holds, the first
    hand still has none. They are also the first recordings with the finger thickness of 22: middle segments of the second hand 1.3 off (2.3 in version 21), all 13 poses usable, but 29 takes for them; its thumb came out 9.5 too large (next point).
    Tried on all 17 pairs and not taken: the recording's thickness/width times the scan's width instead of its millimetres (repeats scatter more, 1.3 -> 1.4, further off the tape).
  - The thumb too, 1 cm above the web between it and the index finger (his word, 2026-12-28). It was 55% of the way between its joints, on the second hand 4-6 **past** that web, in the palm; and `thumbEnd` cuts the web off only behind a waist, which that thumb does not
    have. The web is looked for in the scan (`thumbWeb`, seen in every frame of 17 scans; the recording's own flat hand tells skin from a shiny mat too badly), and `sum._thumb_base` tells `applySide` where: along the bones from the thumb's end, nail included.
    Circumference against the tape, 23 -> now: second hand (3) 5.4 -> 2.1 mean size (+5.2 +1.4 +9.5 -> +2.7 -1.9 +1.6); **first hand (13) 1.0 -> 1.4, a little worse** (mean -0.5 -> -1.3: its thumb is narrowest just there). Nothing else changes on 42 real scans.
    A recording opened by itself has no scan and takes `BASE_SHARE`.
  - Left: nearly all bases of the four fingers still come out too large, the middle finger most, also where everything is seen. Width, thickness or a tight tape: only a caliper on both axes at that spot can tell. `CIRC_K` was fitted at the old spot and left alone.
- Version 23 (2026-12-28, branch `mos/v22.1-review-fixes`, from 7631fd0; differences in mm): faults from an outside review of 22.1 (GPT-6.3 Astra's report, every point checked against the code). On the iPhone 13 Pro since that day, works by the owner's word.
  Each has a check that fails on 22.1. **94 real scans, 22.1 -> fixes: no hand length moved (88), one hand width by 0.08 (87), no finger width; 17 base circumferences by up to 2.1.** So this makes nothing more accurate, it takes faults away:
  - Hand length: depth points without a value counted as height 0, a dent the tape would have to follow (3 x 3 points in the palm: up to 9.6 longer). Now bridged (`alongSkin`). A precaution only: not one such
    point in 145 million of 2,952 real frames, and 99.96% of those on the way over the palm have the highest confidence.
  - Hand width: from one frame of twelve it was shown without a word, and that round counted as much as a full one. Now by the crease's rule (3 frames and 40%): `few`, a warning, and a fuller round goes first.
    One real scan of 90 has this (7, 1 and 0 of 12 frames); all others had the width in 83% of the frames or more.
  - 3D hand: a size typed over one that the form does not follow was scaled from the wrong row (18 typed gave 22.5); with folds missing on the back photo the fingers bent at the old places; a palm line in the single frames, or a crease
    that only the frames together show, cost the hand its own palm (`m._place`). Real: a missing fold on 1 of 10 back photos, 12 sizes on 4 of 88 hands where typing went wrong (3.2 on average), one scan that now keeps its own palm (whether that form is right was not checked).
  - The result picture could show another wrist line than the one the length is measured from (3 of 88 scans, 6-12 off); now it shows the chosen one (`creaseLines`).
  - Base circumference: from the same rounds as its width; a thickness worked out instead of seen is marked `est` and said so, and its range is the one the thickness makes.
  - Left open: LiDAR noise only ever makes the hand longer (0.2 / 0.8 / 1.6 for 1 / 2 / 3 of noise per point; a median over the heights would take it out but moves every value a little, so together with `TAPE_EXTRA` and more people);
    `Hand3D.distance` is within 0.5 of the true distance up to 3 from the skin, but up to 4 off at 12: good for contact in the grips, not for wide gaps.
- Version 22.1 (2026-12-28, branch `mos/v22.1-joined`; differences in mm): 22 joined with the 3D hand that does not follow impossible values (both below). No measured value changes: 94 real scans (every second
  frame) within 0.05 of 21.1. 20 finger recordings with their scans through the joined code: every 3D hand is built and closed. In three scans on a skin-coloured table (fingers up to 9 off) two hands had fingers grown together
  in 21.1, now all stand free. With the finger thickness of 22 the form gives way by at most 1.2 (second hand, 8 from the fingertip). As before the thumb is up to 4 too thick on the 3D hand 45 from its tip, where it joins the palm.
  `test_hand3d` (five parts), `test_handscan`, `test_shape`, `test_sim`, `test_warnings`, `test_manual`, `test_real` and `test_side` pass; the card and webcam tests were not run. Not tried on the iPhone.
- Version 22 (2026-12-27, branch `mos/v22-second-hand`; differences in mm): only finger thickness, from the second hand's first recording in the poses of version 18
  (long nails, shiny black mat under the phone's lamp; 25 takes, 9 accepted by 21). **Not yet used for a new recording.** Three causes:
  - The mat beside the hand, lit up in the hand's colour, passed for skin (red over 95 and 25 over blue), so the pointing finger was lost or the end of the bright patch taken for its tip. In
    pictures with a very bright hand (`SIDE_BRIGHT`) a pixel darker than the hand has to be as red as shaded skin (`sideRed`), and an edge without dark beside it is found by colour (`sideEdgeLit`).
  - A long nail was in the outline of some frames and not of others (refused as "moved"), and always in the flat hand's, so width and thickness were taken 3-6 apart along the finger. `sideFlesh` cuts it off everywhere.
  - Its ring finger comes no farther left than 25-29 degrees (bar 30). Ring and little finger now count from 24 on when they stand 25 away from the next finger and nothing of the hand lies farther left.
  - Result: 22 of 25 takes; against the tape middle segments 2.3 -> 2.0 (index -3.7 -> -1.4, ring still +3.5), **bases 4.3 as before** (middle +6.6, index and little +5.2), thumb +0.8 -> +1.4. Its older recording
    (other poses): middle segments 3.1 -> 3.2, bases 6.1 -> 6.6, the fans accepted for the first time.
  - First hand, 20 recordings: same verdicts, middle segments 0.8, bases 2.3, thumb 0.9 as before (largest change at a middle segment 0.5, one old pose). Length and width the same to the last digit on 31 scans.
  - 546 takes judged as a pointing finger they are not: 130 accepted by 21, 142 now; the 12 more all have a finger that does point left. One finger shown for another is still not noticed (as since 18).
  - `test_side.py` has a lamp on the mat with long nails, fingers at 27 degrees, and fingers at rest; 21 fails the first two.
- Version 21 (2026-12-27, branch `mos/more-situations`; differences in mm; owner: usable in as many situations as possible). **Tried on painted copies of
  real scans only, not on a real sleeve, ring or painted nail yet.** Three sets of copies (14 scans of two hands, 7 frames each), old engine / new:
  - Sleeve, watch or hair tie on the wrist: the crease was searched into the cloth; of 70 copies 21 had a wrong hand length (up to 31 too long) and 38 none. Now the search ends where the skin's colour jumps
    (`coverStart`), and with the cover within 5 of the tracked wrist (`COVER_HIDES`) there is no hand length but a message. A cuff nearer than about 1 cm to the crease gives none either.
  - Long nails painted red or pink counted as finger; 23 of 28 copies over 2 off, up to 5.3 -> none, 1.1 at most (`polish`). Nails longer than `fingertip`'s reach made it short (up to 2.5); fixed too.
    Polish of the skin's own colour is not told apart. A lamp's reflection beside the flesh once passed for polish (a real scan, +4.2): only the run over
    all real scans showed it, no painted copy did.
  - A ring where the finger's width is taken: over 2 off or missing in 23 of 70 finger widths -> 7. Now the width comes from both sides of it (`ringOn`), and a black ring on a
    dark mat no longer cuts the finger off from the hand.
  - A wrist bleached by the sun gave a length 30 off in one copy; now none (`GLARE_L`), and the camera screen warns over a palm brightness of 243.
  - Other skin colours (painted, two darker tones, dark and white table): length and width within 0.9 of the untouched copy (two scans with long nails 3.2, because the tint colours the nail too).
  - `warnings` lists what to check above the result table (`#warn`): no length and why, ground of the skin's colour, rounds 3 apart, odd or missing finger widths, a ring, and values unlike
    the same person's other scans (`history.json`, `ScanStore.others`; **taken out in 31**). A palm 3.5 thinner than usual means soft or curved ground: it finds both scans on a leather seat (length 2.1 and
    5.2 short); how flat LiDAR sees the ground does not. A person's first scan cannot be checked this way.
  - The 93 real scans (every second frame): every value as before but one thumb length (0.6); 15 of them now carry a warning, all for something really missing or off.
  - First real scan with it on the phone (2026-12-27, second hand, dark mat, long nails, nothing worn): length +0.6, width +3.3 off the tape, every value as 20.1 gives; the phone and the computer agree
    within 0.04. Against that hand's scan of the day before on the same mat the length is 2.4 shorter, 0.8 of it along the table: the rest is the way over the skin (`alongSkin`), the palm read 2.1 lower.
    Part of the scatter of the hand length is that height. Its first recording in the poses of version 18: both sets complete, thumb circumference +0.8 (+5.2 before), but 12 takes for the ring finger:
    in most it was not bent far enough. The index finger came out too thin (circumference -3.7 and -4.9), cause not known. **No scan yet with a real ring, watch or sleeve.**
- Plain A4 sheet instead of LiDAR (2026-12-27, branch `mos/E2-02-blank-a4`, for the iPhone XR and photos of an iPhone 6; differences in mm). One hand, one placement
  so far. First five photos of an iPhone XR (own camera app, three without flash and two with, sent through the chat: 2000 x 1500, no EXIF): sheet, crease and width found in all five,
  length -1.8 and width -1.4 off the tape, the five within 0.5 and 1.1 of each other. Two sheets lay on each other, the lower one sticking out by 1.0 along a long side;
  every photo fitted a sheet 211.4-211.8 wide, and with 211.6 instead of 210 it is -1.3 and -1.2. `PAPER_RMS_MM` (1) lets that pass (misfit 0.7-0.8), the result page's note names it. Sheets drawn under the hand in real scans (`tools/test_paper.py`): on ten scans not used while writing it, found in 35 of 36 pictures, camera height within 0.1,
  hand length 0.6 off LiDAR's on average (largest 1.9), width 0.3 (0.6). The same pictures with the true plane give the same, so what is left is the hand's height, which is
  assumed (`CREASE_H_NO_DEPTH`), not the paper. A white table is refused (7 of 7). No photo of the iPhone 6 yet.
  Version 20.2 had it in an app of its own, version 30 is the next one. LiDAR scans give the values of 20.1 (4 scans, `--seed`).
  - First two scans with the app on the iPhone XR (2026-12-27, one hand, floor tiles, torch on): sheet found in 72 of 72 frames, three rounds each started by themselves, no frame refused,
    result about 30 s after the scan. Width -0.1 and -0.8 (rounds within 0.7). Length +4.3 and -11.4, both from the wrist crease, none of it from the sheet.
  - Version 20.3 had a rule for two folds that rested on one scan of one hand (`foldsTwice`); version 30 looks for the crease in another way and has dropped it.
- Version 20 (2026-12-26, branch `mos/v20-hand-pictures`): pictures only. The flat hand and its back are the owner's drawings too, and the scan screen shows the one for the
  chosen side until the outline is taken (`ScanView`). The measuring code is that of 19.
- Version 19 (2026-12-26, branch `mos/v19-pose-pictures`): the pictures of the five finger poses are the owner's own drawings (`Poses/pose-left-*.png`, `pose-print.png`;
  `make_pose_art.py` no longer makes them), and a finger counts as pointing left from 30 degrees on (was 40, `SIDE_LEFTWARDS`), one hanging 25 or more behind it does not.
  Sizes as in 18 on all 23 recordings.
- Version 18 (2026-12-26, branch `mos/v18-one-side-pose`; differences in mm): the same pose for the four fingers (the owner: three different poses confuse
  people). **One hand so far**: a trial round made with version 17's steps and renamed, and two rounds in the app itself; other people are not tried.
  - The two rounds in the app: thickness within 0.4-1.0 of each other at the worst spot of each finger; against the tape, middle segments 0.4 mean size (+1.1 to +0.1),
    bases 1.0 (index +1.6, ring -0.9). 5 takes of 15 refused: a ring finger bent only 33 degrees, and four times the thumb (twice hardly out of the fist, once
    another finger, once pointing left).
  - The trial round against the tape, new pose / old poses (7 recordings): middle segments 0.6 / 0.2 mean size (index +1.3, the largest), bases 1.3 / 1.6 (with the usual finger widths;
    that round's flat hand came out narrow at two bases). The neighbours hide the base of index (seen to 45 from the tip), middle (50) and ring (55): worked out there.
  - `SIDE_BASE`: the middle finger's thickness/width rises to 1.10 at its base only after the part seen. From the old pose of both hands, not from the tape; without it
    the base was 3 too thin. The index finger's differs between the two hands (1.13, 1.01), so it has none and may come out 1-2 too thin.
  - Refused: no finger or several pointing left, and in the thumb's pose a thumb pointing left (it showed half its nail and passed version 17). A thumb pointing up and
    half turned is still only asked for once more (`SIDE_ROUND`): the second hand's thumbs look the same by size.
  - Not noticed: another finger than the one asked for pointing left. The finger's height above the table is assumed, not measured (`SIDE_HEIGHT`, `SIDE_FAN`).
  - All 22 recordings, under their old pose names, give the sizes and verdicts of version 17, except that thumb.
- Version 17 (2026-12-26, branch `mos/v17-finger-spots`; differences in mm): only finger sizes. Against the tape, 8 recordings of one hand and
  one of a second (its first on the dark mat):
  - The middle segment was measured between the tracked joints, 2-4 (second hand 5-9) nearer the palm than half way between the creases, and circumference
    grows there by 5-6 per cm. Now half way (`shape[f].middle`, `middleSpots`, `applySide`): mean size 1.6 -> 0.6, second hand 4.1 -> 3.1. Nothing was
    fitted. It also settles the index finger's old +3 to +4 there; at the index finger's base +2 to +6 is still open.
  - Thumb 2.0 -> 0.8 (its thickness is believed only up to `SIDE_WEB` from the tip, the web follows). A round thumb looks like one seen from the side:
    17 right takes of the second hand were refused; up to `SIDE_ROUND` the second take is now believed.
  - Second hand still too large everywhere: middle segments +0.9 to +5.9, bases +4 to +8, thumb +5. Tape too tight or the app: not known.
  - Second hand, hand length: its tape size of 23 Dec was wrong (taken again on 26 Dec, 8 shorter). Against the new one the app is not short but long:
    +2.1 on average over 8 scans on four surfaces (+1.5 to +3.1), width +2.2 over 6 (+0.7 to +3.3). So every "second hand 5.9 / 6.3 / 12 short" further
    down is void. The first hand is at -0.4 and -0.3 (15 scans): `TAPE_EXTRA` (1.7, one hand's) is probably about 1 too much for the two together.
    Not changed: two hands are too few, wait for a third and fourth and keep one out of the fit.
  - 3D hand with these sizes: all test parts and two recordings of the first hand pass; the second hand's has one of 111 sizes over the limit of 2
    (the little finger's knuckle, 2.07 off).
  - Not handled: a long nail is part of a side outline in some takes and not in others (5 apart on one finger).
- Version 16 (2026-12-26, branch `mos/v16-wrist-line`; differences in mm): `CREASE_SHARE`, how dark a line across the wrist must be against the
  darkest one, 0.65 -> 0.8. A palm line 12 nearer the fingers, 0.55-0.69 as dark, had won two rounds of three (length 12.7 short, and `combineRounds`
  then left out the right round). In 150 rounds of 53 scans of two hands: 4 wrong rounds -> 0, the other 145 with a crease unmoved; six scans dimmed to
  25-45% as before. The first crease was the darkest line in all of them: a hand where a line up the arm is darker is not in the set.
  - Version 15 on the phone (2026-12-26, one hand, dark mat, 3 finger recordings): 27 of 28 takes passed at once; thumb circumference +0.3, +1.6, +2.1 off
    the tape, middle segments 1.4-2.0 (mean size), bases 2.1-2.7; knuckles and joints from the back agree within 1.5 between the three (one 2.5).
  - `SteadyLight` held 10 ms in every scan but only in some finger poses (else the camera's own 16.7), probably for want of light in the evening; frames
    carry the ISO from version 16 on. Still no recording with lamp bands.
  - Second hand: finger circumference from the width alone is 3-9 above its tape on every finger (`CIRC_K` is one hand's). It has no side
    recording yet.
- Version 15 (2026-12-26, branch `mos/v15-back-of-hand`; differences in mm).
  - Version 14 on the phone (2026-12-25, 6 scans, 5 finger recordings): the next round started by itself 12 of 12 times, a scan takes 16-20 s. All 12
    lifted scans of one hand: length 0.7 off on average, 1.6 at most; width 0.6 and 1.6. On the dark mat all 8 poses passed at the first try, twice.
  - A table of nearly the skin's own colour: 26 flat hands refused, nearly all as "moved", width 1-1.6 too large. The engine's distance between the two colours
    is 1-8 there and 15-60 on the ten other surfaces; under 11 it is now named, and the camera screen warns before the scan (its own rougher measure).
  - Thumb: version 14 took it as lying on the table, it was held 7-8 cm above. With its distance from LiDAR and the profile ended where the thumb
    joins the web, circumference is -0.1 and +1.7 off the tape (was +6.3, +6.6), one hand. The first thumb circumference the app gives.
  - Back of the hand, from the one palm-down scan there is (36 frames): the folds over the middle joint lie 5-9 nearer the hand than
    `JOINT_PAST_CREASE` puts that joint from the palm side, and within 4 of average bone lengths. `seg` was left alone: decide after more hands.
    A palm crease lies on top of the finger but is measured at its middle's height, which makes it 1-2 too near the tip; not corrected either.
  - Flicker: no recording shows it (the scans of 25 Dec have no bands, checked by comparing rows of neighbouring frames), so `SteadyLight` is
    built from Apple's documentation and unproven.
  - Second hand: 6.3 short of its tape again (5.9 on 23 Dec). Its tape size is to be taken again before anything is changed for it.
- Version 14 (2026-12-25, branch `mos/v14-one-flow`; differences in mm).
  - Seven scans of one hand with real lifts (E1-09): length 0.6 off on average, 1.3 at most, mean -0.2; width 0.4, 1.0, 0.0. The first round
    alone: length 0.9 and 2.0. So the lifts stay; what was hard was the way back into the old outline, and that is gone.
  - Of 27 flat hands of a thickness recording the phone had refused 25: 19 on a light desk (the table was looked for where the picture is
    dark), 6 for an unsteady thumb tip. All pass now. Finger widths there against the dark mat: first 1.2 too wide, because beside a finger
    that touches the table its shadow is skin-coloured; now 0.3 off on average, 0.8 in the worst scan. Raised fingers on a light table exist only as
    painted copies: 0.1-0.5 too thin.
  - The scan's own rounds as the flat hand: accepted in 21 of 21 rounds on five surfaces, the circumference of the middle segment within 0.3 (mean size)
    of what a flat hand of its own gives: 1.2-1.4 off the tape in four scans, 1.7 and 2.6 in two; the seventh has the wrong index finger below.
  - Open: the circumference at the middle finger's base jumps by up to 6 on the same pictures (the outline breaks off before the base or not, `SIDE_JUMP`; since
    version 11); one scan (2026-12-24 13-29-02, patterned table) has the index finger 6 too wide in `measureFrame` while `web/side.js` gets it
    right on the same frames, and nothing warns.
- 3D hand from the scan itself (2026-12-27, branch `mos/E4-01-scan-shape`; differences in mm; owner: rest on the scan, fill only what is missing; "real" is proportions and form, **not skin**: pictures of
  the scan's skin on the hand were built (087085a) and taken out again the same day, do not bring them back):
  - Repeated scans of one hand: outline of the palm within 0.2-0.5 (sd), of each finger mostly within 0.5; two people's palms 3-5 apart, up to 10. The fingertips curve: on one hand index, ring and little
    finger 1-1.5 towards the middle one, on the other hardly. Heights of the palm depend on how the hand lies (offset 2-5, tilt up to 8 over 60): that plane is taken off, then the same
    hand differs by 0.95 (sd), two people by 2.0. The palm's thickness keeps its own measured value.
  - The 3D hand's outline on the real one, six scans of two people, before (20.1) -> now: whole hand 1.5-3.1 -> 0.7-1.0 on average, palm and wrist 1.2-2.9 -> 0.5-0.7. Built from one scan and laid on
    three others of the same hand: 1.3-1.6 -> 0.9; the second person's two scans (days apart, long nails in one) 3.5 -> 1.7. Locally up to 4 at the thumb's first joint and in the thumb's gap.
    Palm heights against LiDAR without the tilt: sd 1.4-1.9 -> 1.1-1.7. Simulated hands: 1.1-1.3 from the true outline.
  - The wrist's thickness is its measured width times 0.694, the mean "wrist ratio" of healthy adults (SD 0.034, Palve & Palve 2019, PMC6472216, table 3; read from a search result, the paper itself was not opened): LiDAR counts in the gap under a wrist that does not touch the table.
  - The thumb of a flat hand lies on its side (`roll` 60, was 45): the outline shows its thickness, which sizes it when there is no side recording.
  - Where the fingers bend without a photo of the back (proposed by another chat of the owner's): the joints were 5-8 too near the tip and the knuckles 5-9 too shallow. Now (`LINK`, `JOINT_BEHIND`) a scanned hand's
    joints lie 3.7 (middle) and 1.2 (end) nearer the palm than its own creases, and the knuckle one CT bone length further; a typed-in hand uses the CT shares of the hand length throughout (Cao et al. 2021,
    Applied Sciences 11(13) 5857, table 2: 15 men about 24 years old, right hands, ten postures; it does not say how it takes the hand length, and the flesh past the bone, 0.017, is our inference). 3.7 and 1.2 are the mean of
    two people's creases against CT; the photos of the back were not used for them, so they can check it: 9 scans built without their photo, mean size of the error over the four fingers, before -> now, first / second hand:
    middle joint 8.0 / 7.0 -> 1.8 / 0.9, knuckle 7.1 / 4.8 -> 1.8 / 2.5; only length and width typed in: 5.0 / 8.8 -> 1.4 / 4.1 and 6.6 / 8.8 -> 2.2 / 1.5. The largest left are 4 (ring) and 6 (middle finger, typed in).
    Hands with a photo keep their joints exactly (9 of 9), the creases stay where they were. The check is the folds on the back seen by this app, not an X-ray, and the second hand has one such photo. It disagrees with `JOINT_PAST_CREASE`
    in measure.js (5 and 2.5 to the other side, published averages), which was left alone: `shape.*.seg` still has it.
  - By eye, not measured: the tendons on the back (0.55 high), the bump of the ulna (2.2), how the thumb's muscle melts into the palm.
  - A long nail counted into a side recording made the fingertip pointed; a tip under four fifths of the usual size is now taken for nail (`flesh`).
  - All test parts and four real hands pass (the second hand's had one size over the limit before). No measured value changed (6 scans, a finger recording, exact). Building a hand takes about 0.3 s more on the
    notebook, a surface up to 20% more; not tried on the iPhone. A scan on a skin-coloured or patterned table gets the usual palm.
  - Something worn: where `sum._cover` (from version 21 on) says that a sleeve, watch or hair tie begins, the outline of the arm and the heights end 3 before it and the wrist is worked out from what is still bare. Painted copies of 14 real scans
    against the untouched ones, version 21 joined with this branch, wrist width off before -> now: sleeve further up 2.7 -> 0.4 (and no longer the usual palm in 6 of 14), watch 0.8 -> 0.2, hair tie 0.6 -> 0.9 (1.5 at most). A sleeve over the
    crease gives no hand length, so no 3D hand. Rings do not disturb the form. No scan with a real sleeve, watch or ring has been tried.
- 3D hand and wrong or missing values (2026-12-27, branch `mos/E4-01-trusted-values`, from 21.1; differences in mm; owner: it should be what was measured and still look right where the measurement is off or incomplete):
  - What was wrong: every measured number was followed. Of 85 real scans with a hand (engine 21.1, no finger recording) four gave fingers with bulges or waists, up to 8-15 off: fingers mixed up with their neighbour, the ground or a shadow.
  - Now (`BELIEVE`): inside the limits a value is taken exactly as measured; further off, less of it is kept, down to nothing at two and a half times the limit, and what this person's other values say takes its place. Compared are: a spot with
    the 18 mm around it, a stretch with the whole finger, a finger with the others, lengths with lengths, the palm's thickness with the usual one, the little finger's side of the palm with the 30 mm around it. The limits are just past what 80 scans of
    five hands show, so a hand unlike all of them could be pulled towards the usual one: look at `hand.eased` when new people are scanned. Hand length and width are never touched, nor what the user types in; the results stay as measured.
  - 78 of the 85 scans are built exactly as before; three more change by 0.3-1.8 in one value. The four bad ones against the same people's good scans, finger widths off on average / at most: 2.9 / 14.6 -> 0.7 / 1.0, 4.3 / 10.1 -> 1.6 / 2.5,
    4.8 / 10.4 -> 2.1 / 3.9 (first hand), 2.5 / 7.7 -> 2.9 / 4.0 (second hand: all its widths were too small in that scan, which nothing in it shows).
  - A finger whose width was not measured is worked out from the person's other fingers: off by 0.3-0.5 on average on 78 good scans (0.8-1.3 with the usual proportions). A wrong value that could be right is not noticed: up to about 9% in the
    width of one finger, 5% in its length, 20% in the thumb's.
  - The page names the values the form does not follow (`#odd`, "ไม่ตาม" in the table) and keeps the measured number in the table.
- Fuller 3D hand (2026-12-27, branch `mos/E4-01-fuller-hand`, from version 21; differences in mm; owner, on the iPhone: "dry like a very thin person, palm and back look hollow"). He was right, and mostly it was
  the model, not the scan:
  - The palm was up to 4.1 hollow from side to side where LiDAR's own heights of the same scans have 0.3-2.4: the fit to the scan ran before the thumb, the gaps and the thickness were settled and then never again. Now `fitRelief` runs with
    them on the finished surface: 0.5-1.7 left (six scans). By choice a hollow over 0.5 is kept to 40% (`HOLLOW`, `KEEP`): the scan shows a hand pressed flat, not one at rest. Against LiDAR without the tilt still nearer than
    version 21 on all six (rms 1.4-2.4 -> 1.1-2.1).
  - The back sank 2.8-3.5 right behind the knuckles; now 0.8-1.1. Its form is from LiDAR over two people's hands lying palm down (four of the ten recordings with pose `back`): about twice as domed as the model was (`BACK_ROUND`),
    at most 1 under a straight line behind the knuckles. The same for everyone: a person's own back would need `measureBackFrame` to hand over its heights (not done).
  - The grooves between the knuckles, measured as another chat did (depth under a stretched skin across the hand, % of the hand width, median of seven scans, 75 and 88% of the way to the knuckle): 1.2 and 3.1 in version 21, now 0.7 and 1.9.
    LiDAR is too coarse to show them, so how much is left is by eye. That chat also proposed a deeper middle of the palm (3-5%): not done, LiDAR has 0.9 at the same places and the owner finds the palm too hollow, not too flat.
  - The palm heights now follow a cubic spline and the arch of the knuckles has no corners: both had shown as dark stripes down the palm. `RELIEF` was fitted again to LiDAR's heights of the same scans (seven, four hands).
  - By eye, not measured: the muscle between thumb and index finger on the back, the pads between the creases of a finger (0.7), tendons and ulna lower than before, the arch of the knuckles without a photo of the back (`KNUCKLE_HIGH`).
  - Unchanged: every size within 2 (13 hands), joints exactly as far from the fingertip, the outline from above within 0.1 of version 21's (0.7-1.1), the wrist under a sleeve on copies of real scans. Moved: the little finger's root 2-3 up or down.
    Building a hand +0.13 s, a surface +18% on the notebook; not tried on the iPhone. The simulated hand with a sleeve has its wrist 5.5 off instead of 4.2, so that test's limit went from 5 to 6.
- 3D hand (2026-12-23, E4-01, `web/hand3d.js`; differences in mm):
  - Sizes read off the finished triangles against the values put in, five result files of three people's hands: hand length, width and palm thickness
    within 0.3, every width and thickness along the fingers within 1.1 (mean 0.1). A finger is compared only where it stands free of the palm
    (from the tip to at least two thirds of its length).
  - Its outline from above laid over the real outline of four of those scans (three people; whole fingers and the thumb turned to the
    scan's pose, nothing else fitted): 1.1-1.6 off on average, 90% within 2.3-4.0, the most at the bent thumb and in the gap beside it. The palm's outline and the depth of the gaps between
    the fingers were set by eye on one of the four; the other three were not used for that.
  - Palm (2026-12-26, owner: the flesh of the palm caves in, seen in version 16): it did, 5-6 between the finger roots and the heel, on every hand. The app reads
    the palm's thickness around a point close to the knuckles (the mean of the tracker's wrist and knuckles, `cen` in measure.js); the 3D hand
    took it for the middle of the palm. `RELIEF` is now the mean of what LiDAR saw on four hands (seven scans, palm up; between the hands 2-3 apart, near the
    thumb and the outer edge up to 6): the palm rises evenly from the finger roots to the heel, no hollow. The finished hand is within 0.8 of that
    mean, and read at the app's own spots it gives the app's thickness. Left on the same real hand: 2.8 instead of 6.5; 0-2 on the others.
    `RELIEF` is the same for everyone; a person's own comes with `shape.palm` (2026-12-27, above).
  - LiDAR smears the edge of the palm towards the table, so beside thick fingers the measured palm can come out too thin: then up to 3 of flesh goes under the
    knuckles and the palm gets up to 1.8 thicker than measured (one of four hands). The small pads between the finger roots, the lines of the palm and the nails
    are by eye, the same for everyone; the first wrist line is drawn where the hand length starts. Long nails are not shown.
  - Hand length is a tape's: the knuckles are placed by the straight length; with the real relief the tape fits within 1-2 on its own, the rest is taken up by
    the heel (up to 1.5) and the knuckles.
  - Not measured, so the same proportions for everyone: where the knuckles sit across the palm (up to about 3 mm between the hands scanned), the
    thumb's root and metacarpal, the relief of the palm. Without a side recording the finger thickness is the width times `THICK`, one hand's ratio.
  - Joints (2026-12-26, for version 15): the knuckles, middle and end joints stand out on the back (0.3-0.4 at a straight finger joint, 1-2 at a bent
    one, knuckles 1-3 over the valleys between them) by moving the cross-section, not by making it thicker, so the measured sizes hold. Heights,
    folds and the crease at a finger's base are by eye. Without a photo of the back the fingers bend where the palm-side creases put the joints.
  - With one (`shape.back`, one hand seen from both sides so far): the knuckle lies 3-10 deeper in the hand than the finger length ends, the same for
    the finger's other joints, so `behind` must not be used together with the finger length alone (the fingertips would be up to 7 off). Taken as two
    points the numbers agree: worked back to the palm side, the knuckles come out within 1.5 of `KNUCKLE`. The outline of that hand's palm-up
    scan, laid over the 3D hand again: 1.3 -> 1.1 off on average, gaps between the fingers in place; three hands without a back view: unchanged (within 0.02).
    Knuckles too far apart for the hand width give way to it (3% on that hand, under 1.5).
  - For `JOINT_PAST_CREASE` (measure.js): in four of five result files the fingers are widest at the middle joint about 3 nearer the palm than the crease
    (-1 to 6; widths are read every 5, so this is rough; the fifth shows no clear bulge), not 2.5 nearer the tip, and the folds on the back say the
    same. Not changed; only hands without a back view use it.
  - About 0.6 s for a surface at 2 mm on the notebook, not timed on the iPhone. No limits on the joint angles yet, and nobody outside the team
    has judged the look (E4-03). +X is the holder's left, as in `models/README.md` (corrected on `main` in #17).
- Hand length is now what a **tape laid on the skin** reads (owner, 2026-12-23; differences in mm, never the sizes here):
  - The owner's new tape sizes for two hands were 7-12 longer than the app, and the app's width 1-4 too large. The scale was
    not it: in the same scans a laptop lid of 253.5 (maker's figure) measured 254.0 (sd 0.4) and a 420 mouse pad 417.1.
    The app gave the distance **along the table** (what a ruler gives; the owner's older reference was that one), the tape
    goes down the skin from the wrist, 42 above the table, to the fingertip: about 5 more.
  - `alongSkin` follows LiDAR's heights over the palm and fixed ones over the finger; `summarize` compares the frames along
    the table as before and adds the frames' median difference at the end, plus `TAPE_EXTRA` 1.7, a calibration on one hand
    (49 scans). `summary._hl_flat` keeps the length along the table and the result page names it.
  - Hand width: the outline is taken at half the hand's height (was 8 mm, the fingers') and corrected for spread from 0° up
    (was from 15°). No constant was fitted to the tape for it.
  - Against the new tape, before -> now: owner's 39 older scans, length mean -6.9 -> +0.5 (largest 3.0), width (41) +2.2 ->
    +0.2 (largest 1.4); that day's 10 on firm ground, length -7.7 -> -1.3 (largest 3.0), width (9) +1.6 -> 0.0. Second hand,
    6 scans: length -12.1 -> -5.9, width (4) +4.4 -> +2.5. Simulated hands, whose true width is known: mean size of the width error 0.85 -> 0.40.
  - Why the second hand is still 5.9 short: not found, formula left alone. The nail is not in its tape size (owner). The
    fingertip, the scale and LiDAR's heights hold up, but its wrist has a second clear line 8 further up the arm than the
    one the app uses (7.8-8.2 in all 6 scans; the owner's wrist has one too). A tape started there would leave the app about
    2 from it, so ask which line the tape started from before changing anything.
  - `fleshEnd`: a long nail counted as finger on a black board and not on a silver laptop; now it never does (the code is that of
    `mos/E4-05-hand-shape`, taken over unchanged).
  - `fingertip`: with the fingers closed the index finger came out 15 too long (the ray ran on into the middle finger).
  - Soft ground (cloth on a bed) is refused with a message: the hand sinks in, the palm reads under 18 thick, and the
    length was 5.5 shorter than the same hand's on firm ground.
  - Open: more hands against a tape, held the same way; the owner started the app's rounds 2 and 3 within a second, so
    the hand was probably not lifted (version 12.1 waits for the lift, E1-09; not tried with a real hand when written); finger widths on cream marble (ring still about 2 too wide).
- Light, table colour and table texture (2026-12-22, `tools/make_degraded.py`; differences in mm, no reference value for width):
  - What went wrong before: `measureFrame` knew one skin and one table colour, so a shadow on a light table, wood, cloth
    or a table near skin colour was taken for hand (width 6 mm too large on a white table with a shadow), and the wrist
    crease was looked for one frame at a time, so dim light gave no hand length.
  - Now: up to 3 skin and 4 table colours (`colourGroups`), a table colour in shadow is still table and may turn yellower
    there (`colourFit`), small "skin" groups that are nearer to the table are thrown out (stray samples: in half of 1231
    real frames), LiDAR height over 12 mm counts more, edges weigh lightness, a and b by how steady they are, and when the
    frames' vote finds no crease it is looked for in their averaged profile (`averagedCrease`), which answers only when the
    line is clear.
  - Real scans on rough bright plaster (2, `pull-1222`): width was 5.6 and 12.7 mm over that of (probably) the same hand on
    wood, now -0.4 and +0.5, and the missing finger widths are back, but middle and ring still 2-5 mm too wide. The other
    7 scans there (dark pad, beige, wood) moved at most 0.2.
  - Painted copies, checked once on 8 scans never painted before, 15 conditions each, against the same scan untouched: mean
    size of the error 1.75 -> 0.19 on hand width (largest 10.6 -> 2.3) and 0.59 -> 0.19 on hand length (8.0 -> 1.6); no
    hand length in 16 -> 4 of 120. Older untouched scans: length against tape 0.85 -> 0.84 (35 scans), none moved over 0.3;
    width moved over 0.3 in 2 of 39, both on a white table with real shadows (1.4 and 0.7 narrower, the shadow left out).
    The calculation takes about 30% longer on the notebook; not timed on the iPhone.
  - Still weak: a table of nearly the hand's own colour (up to 1-2 mm). Not covered: how LiDAR reads glass and glossy
    tables, other skin colours. No warning yet when the finger widths look wrong. The app saved no frame under palm
    brightness 150 (`ScanModel.minBrightness`) until version 24.2 (110 from then on), so the dim-light part hardly came into use before.
  - Tried and dropped: filling holes in the mask, the median of 5 rays per edge, one table plane per round, letting the
    red (a) drift in shadows too (good numbers, but it cut the shaded side off the fingers: look at the outline as well).
- Findings 2026-12-17 from 13 scans pulled off the iPhone (no absolute values here: public repo):
  - Light decides the wrist crease: palm brightness (camera luminance, 0-255) 138 → crease in 4 of 23 frames and no
    hand length; 154 and up → most frames. The app now warns below 150, turns the torch on at start, skips dark frames.
  - Tilt biases the two key values: against the <10° frames of the same scan, crease length is about 2.6 mm shorter in
    frames tilted over 20°, and hand width about 1.2 mm wider in frames tilted 10° and more.
  - Little-finger zone: 0 frames in 5 of the 6 latest scans (zones recomputed from the poses), thumb zone always full.
    Cause not known. Owner's decision: take what measures best, so the app now saves straight-down frames only and
    `summarize` takes hand length and width from frames under 10° when there are 5 or more (on the 13 scans: other
    values unchanged, width about 0.5 mm lower on average, scan-to-scan spread about the same).
  - Hand length was about 1.3 mm short on average (up to 3 mm) against the owner's tape, from two causes, both fixed:
    the tracked middle tip often sits near one side of the finger, so the single ray from it met the rounded end early
    (`fingertip` now casts rays across the finger and keeps the farthest), and frames splitting between two wrist
    creases pulled one scan's median 5.8 mm long (`summarize` now lets the frames vote for the crease nearest the palm).
    On 15 owner scans: mean error +0.05 mm, mean |error| 0.6 mm, at most 1.2 mm (was 1.85 and 3.2). Finger lengths
    grew 1–2 mm with the same tip fix (no tape for them yet). Hand width is not checked against tape yet.
  - Placement, not the maths, now limits hand length: frames of one scan agree within about ±0.5 mm and scans without
    moving the hand within about 1 mm, but two sessions half an hour apart (hand placed lower on the pad, wrist over
    its edge, vs. in the middle) differ by about 2 mm. Not a LiDAR scale error: length +1.3%, width +0.5%, fingers
    mixed. Measuring to the crease line instead of the crease point (the standard definition) changes < 0.1 mm here.
    Next levers: a fixed posture (forearm flat in line, wrist straight, as anthropometric surveys do), averaging
    several placements, the printed mat (independent scale and a placement guide), a careful reference measurement.
- Findings 2026-12-19 from the first 3-round scans (pull with `MSYS_NO_PATHCONV=1 pymobiledevice3 apps pull --documents
  com.threetowson.handmeasure.H2U99YFYXU /Documents/Scans scans/<folder>` from Git Bash, else the path is mangled):
  - Rounds of one scan agree within 1.1 mm, but the five palm-up 3-round scans average 1.2 mm longer than tape: every
    round leans the same way, so averaging cannot remove it. Over 26 owner scans: mean +0.6, mean |error| 0.9, max 2.2 mm.
  - Hand width follows finger spread (`spreadDeg`, index vs little finger): +0.10 mm per degree on 29 palm-up scans;
    the owner spread 48–57° on these scans (the home screen said "spread the fingers"). `measureFrame` now brings hand
    width to 25° (`SPREAD_REF`, `SPREAD_K`, palm-up only, spread clamped to 15–60°; raw value in `m._hw_raw`), and the
    app waits while the spread is over 60° (`ScanModel.maxSpread`; 40° stopped the owner's relaxed hand, ~41°). Scan-to-scan sd of hand width 1.36 → 0.76 mm.
    25° is a posture of our choosing; the standard hand breadth has the fingers together. Still no width reference.
  - A palm line 10 mm into the heel of the palm won the crease vote in one scan (11.6 mm short): offers now need 0.65
    of the deepest valley (was 0.5); no other owner scan moved over 0.1 mm.
  - Back-of-hand scans: the tracker-wrist length was 4.4 mm long, so no scan without the crease shows hand length now
    (palm-down too). `measureFrame` rejects frames showing the wrong side of a right hand (sign of the wrist→index ×
    wrist→little knuckle cross product), and the app warns (`ScanModel.palmFacing`). A left hand palm-up reads as the
    back of a right hand.
- Five back-to-back 3-round scans with build ff6bc05 (2026-12-19, 08:31-08:34): hand length +0.5 mm on average against
  tape (each +0.1 to +0.9), sd 0.33 mm between scans; hand width sd 0.29 mm; the rounds of a scan within 0.3 mm.
  Measuring work paused there by the owner (mat test and front-camera thickness waiting).
- Finger heights from LiDAR, tried 2026-12-22 and **not taken**: instead of the fixed 8 mm (`FH`), the height of each
  finger was read from the volume under it, and hand length became that of the finger stretched. On simulated hands the
  length error fell from 1.8 to 0.6 mm, but on the owner's 26 scans of the current app it grew from 0.91 to 1.16 mm
  (mean size against tape; worse in 20 of 26). The fingertip height is noise on a real hand: below the table in 46% of
  the frames, scan medians from -9 to +12 mm for the same hand. Taking the hand's edge where the colour changes fastest
  (instead of half way) made the same scans 0.91 to 0.99 mm and every finger 0.2-0.4 mm wider (`CIRC_K` would need a new
  fit); its effect on a light table is not known, there are hardly any scans on one.
- Webcam + card, first try with the owner's real webcam (2026-12-21): **not usable yet; paused by the owner.** The
  camera opens, but no frame ever passed the checks, so there is no measurement. Fixed on the way: the page tracked
  the left hand pressing the card (#7, MediaPipe handedness) and kept frames with the card lying across or the wrist
  out of view (#6). Still failing: a card with a busy back (stickers) is not found, or an inner print edge is taken
  for the card's edge so it reads as lying across; the owner naturally holds the card across; the hand too close
  (fingertips or wrist off the picture); the webcam tilted up at the ceiling; the palm dark with the light behind.
  To resume: branch `mos/webcam-debug-frames` (not merged) adds "บันทึกภาพไว้ให้ตรวจ", which saves the last 24
  refused frames with the reason; tune `findCard` on such real frames; add a picture of the pose. The test images and
  the fake-camera video were deleted (Recycle Bin) at the owner's request.
- Webcam + card (2026-12-20, `tools/test_card.py`, drawn card on 48 frames of the owner's 14 latest LiDAR scans, hand
  on the table): card found in 48/48, corners within 0.4 px, card plane within 0.3 mm and 0.2° of LiDAR's palm surface.
  Against LiDAR on the same frames: with the true palm thickness, length +0.04 ± 0.23 mm, width −0.01 ± 0.01; with
  `CARD_PALM_T` 30 mm, length +0.38 ± 0.52, width +0.15 ± 0.27; with a focal length 5% off (70° guessed for 67°),
  length +0.65 ± 0.53, width +0.54 ± 0.28. `CREASE_H_NO_DEPTH` (42) and `CARD_PALM_T` (30) come from these same
  scans (one hand), so this is a best case: a real card (bent, half covered), a raised hand, a webcam's image and
  light, and an unknown focal length will add error. A card lying across the palm hardly fits between the crease and
  the knuckles (and cut the wrist off the hand mask), so the page asks for it upright. No real webcam scan yet.
- Mat (2026-12-17, simulated scan only): read in 15/15 frames, camera position within 0.06–0.94 mm of the truth,
  table plane within 0.13° and 0.2 mm of LiDAR. Not yet tried on a photo of the printed mat.
- Finger segments (2026-12-23, E4-05; 48 real scans, seeded: every earlier value exactly as before, about 1% slower):
  - Vision's finger joints are no joints to bend a 3D hand at: they lie 4-5 mm nearer the palm than the finger creases
    (1 to 11) and up to 6 mm to one side. The creases on the palm side are clear, found in every palm-up scan, the same
    within 0.1-0.6 mm between frames; the segments use them (blue lines in the result picture). Between the owner's scans
    the middle segment has sd 0.4-0.8 mm, the end segment 0.9-1.6, the first (it holds the tracked knuckle) 0.9-1.6;
    the widths along the finger 0.2-0.6 for the most part.
  - From crease to joint: published averages, `JOINT_PAST_CREASE`; the end joint may be off by about 3 mm. Not checked
    on a real bent finger yet. The thumb has no segments yet (it lies on its side).
- Long fingernails (2026-12-23) were measured as finger: hand length came out 3-4 mm too long, the index finger 5-6. With
  the palm up `fleshEnd` now ends the finger where the skin's redness ends, when the outline goes 1 mm or more past it
  (`NAIL_MIN`); the note on the result page then says so. On the 44 scans without long nails hand length and width are
  exactly as before (one little finger -0.3 mm, one thumb +0.1). The two 3-round scans with long nails (2026-12-22
  10-30-28, 11-04-38) differed by 1.2 mm in hand length and now by 0.2. No tape value for that hand yet. Nails painted
  red or pink counted as finger until version 21; on a pale table the outline often leaves the nail out by itself.
- Works: Vision tracking + live guidance; crease detection on palm-up scans; width-based circumference
  (`CIRC_K = 0.99`, fitted on the owner's tape values; within ~1.5 mm on 3 of 4 fingers, middle finger 4–5 mm low on every scan).
- Wrist crease: search runs 40 mm back from the tracker's wrist point (it drifts 2–3 cm into the palm in dim light).
  Palm-up scans without enough crease frames show no hand length instead of a too-short one.
- Open issues:
  1. Hand length vs tape: checked on 26 scans (see findings above), about +1 mm on the latest; how the tape value was
     taken is not known yet. Hand width has no reference value yet (ask for one with the fingers as when scanning).
     Tape values are in `scans/tape.txt`; never copy them into tracked files (public repo).
  2. Wrist creases ~1 cm apart: handled by the crease vote in `summarize` (2026-12-17); watch new scans for frames that
     find only the second crease.
  3. Finger lengths vary 3–6 mm between scans (index/middle/ring), more for little finger and thumb.
  4. No thumb circumference yet (thumb cross-section is flatter; factor ≈ 0.91 from one hand).
     Finger thickness must come from the camera alone (owner, 2026-12-19: no tape, no paper strip). LiDAR cannot
     (see the comment in `measureFrame`). The front TrueDepth camera was tried 2026-12-19 (3 palm-up scans, 1 palm-down):
     its depth separates the fingers and orders them right, but the same spot differs by up to ~2.5 mm between scans
     and reads 1-4 mm thicker than the thickness implied by the owner's tape circumferences; palm up and palm down read
     alike. Its depth map sits 4-7 mm off the colour image (`tools/front_depth.py` finds each finger's top in the depth
     itself), and the top-surface curvature cannot give thickness (blurred edges, flat tops). On hold: no better than
     the width-based estimate yet.
     Still wanted by the owner (fat fingers make a mouse feel smaller). Next to try: hand on white paper (the dark pad's
     depth has sd ~2 mm, a likely source of the extra thickness), depth filtering on, phone closer (~20-22 cm), one fixed
     spot per finger; check against reference circumferences from 2-3 more people (development only).
     Side view (2026-12-22/23): the way that works so far. First recording: the outline repeats within 0.5 mm between sets
     and frames, but index to little were taken with the back of the hand up, so only the thumb's thickness came out of
     it. The engine now refuses all 8 of those poses (thickness/width 0.98-1.09 near the tip) and keeps the thumb's (0.91-0.93).
     Simulated fingers: every spot within 0.5 mm, also with the hand turned 15°. They also showed two faults of
     the first script, fixed in `web/side.js`: fingers away from the middle of the picture 3-4% too thick, finger bases
     up to 1.5 mm narrow beside a narrow gap. Second recording (2026-12-23, version 9, the owner's right poses, 37 takes): 20 of the 28 right finger poses were refused, by two
     faults of ours, both fixed in `web/side.js` after version 9: a striped desk edge taken for the fingertip (now found by skin
     colour), and LiDAR letting a finger fade into the table (sizes up to 13% too large, so "shows the nail"). The distance now comes
     from the table and a height per finger (`SIDE_HEIGHT`, a share of the knuckle distance on the flat hand); on the 12 takes of the
     index finger the thickness 15 mm from the tip varies by 0.2 mm (sd) instead of 0.6. All right poses pass now except four where other
     fingers hide the little finger; all 12 wrong ones are refused. The bars (`SIDE_NAIL`, `SIDE_MAYBE`, the fist's height) and the heights
     come from this one hand. Few people can hold the ring finger straight with the others
     curled (owner), and the hand hides ring and little finger from about 25 mm on. Version 10 has one pose for both, the **fan**: index and
     middle straight, ring half and little almost a right angle bent at the knuckles. Tried by the owner in version 9 (10 shots): 8
     usable, in the other two the thumb or the middle finger hides one. Ring seen to 40-57 mm, little to 47 mm (before: 28 and 25-37),
     both middle joints measured; over the 8 shots sd 0.1-0.4 mm, and the ring finger's first 25 mm within 0.2 mm of the straight pose.
     First recording with version 10 (2026-12-23, two sets): index, middle and fan taken at the first try both times; the flat hand was
     refused 4 times because of a smudged lens (the glow filled the gaps between the fingers; fixed in version 11), the thumb twice for a
     bar too high (also 11). Over three recordings of one day the middle joints agree within 1.0 mm (index) and 0.2-0.5 (others).
     **Against the owner's tape (2026-12-23, base and middle segment of four fingers, to 1 mm; `scans/tape.txt`)** three faults came out,
     fixed in version 11 for reasons of their own, not by fitting: the edge was taken half way in the stored numbers instead of
     half way in light (each edge 0.2 mm too far out); index and middle stand 4-6 mm higher than assumed (the takes where LiDAR sees
     them); a hidden base was guessed with the ratio near the tip, though the ratio grows towards the base (now its trend: 1.2 mm
     off instead of 1.6 when the last 10 mm of fingers seen that far are hidden). Circumference, app minus tape, last recording:
     middle segment +2.7 index, 0.0 middle, +1.0 ring, +1.1 little (mean size 1.2; from the width alone about 2.3); base +3.8, +1.2, -0.4,
     +1.7 (1.8; from the width alone 0, -2.4, -3.8, +1.5: 1.9). So the side view helps at the middle segment and **not on average at the
     base**. The tape itself moved up to about 3 mm at the base since 2026-12-10, so it cannot settle less than that.
     **Open:** the index finger reads 3-4 mm too much at both spots, cause not known (its thickness changes 2 mm over 5 mm of length there; it may
     be turned a little); no thumb circumference (the thumb's width is seen for 20-25 mm only); heights and bars come from one hand.
     The app with the side view is version 9 and later (branch `mos/test-tape-thickness` = 8.1 + `mos/finger-thickness`, a test build: do
     not merge it); version 8.1 lacks the screen.
  5. `CIRC_K` comes from one hand, `BASE_K` (Hand Match Dev from 33) from two: more people (tape + scan) are needed.
