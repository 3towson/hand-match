# ios/: notes on every file

The short list of files is in [README.md](README.md). What was tried and how well it worked: [docs/HISTORY.md](../docs/HISTORY.md).
There is no Mac: Swift compiles only in GitHub Actions, on a push to any branch that touches `ios/`.

**Names.** The app the owner calls **Hand Match Dev** lies in `HandMatchDev/`, but its Xcode target, scheme, app file and bundle id are still called `HandMeasure` (`HandMeasure.ipa`): another bundle id would be another app
on the phone, without the scans. `HandMatch/` is **Hand Match**. `Shared/` is compiled into both.

### `project.yml`: two apps from one project

- **Two apps from one project** (the owner, 2026-12-29), always with the same version number, installed next to each other without seeing each other's files. `HandMeasure` = **Hand Match Dev**, with names, history, errors and the trials (called Hand Match until 25; same bundle id `com.threetowson.handmeasure`, so it installs over it and keeps the scans).
- `HandMatch` = **Hand Match** (`com.threetowson.handmatch`), for everyone: `ios/HandMatch/` plus the shared scanner, side view and engine of `ios/Shared/`. Only in Hand Match Dev (`ios/HandMatchDev/`): its home screen, errors, front camera. The workflow makes `HandMeasure-ipa` and `HandMatch-ipa`. Icons: `tools/make_icons.py`.
- `HandMatchDev: true` (Hand Match Dev only, from version 39): the engine page is opened with `?dev` (`Paper.dev`), for measuring that Hand Match does not have yet.

### The scan: `Shared/ScanView.swift`, `ScanModel.swift`, `HandEdge.swift`, `ScanStore.swift`, `ResultView.swift`

- SwiftUI + ARKit (sceneDepth) + Vision hand pose. `ScanView.swift`: camera, `HandGuide` (the user's own hand outline, taken with "ถ่ายกรอบมือ" with the phone straight above the hand: the edge the picture's colours show, `ScanModel.snugEdge` and `HandEdge.swift` (in Hand Match from 37.1); where that fails, the edge of Vision's subject cut-out, `ScanModel.handEdge`, kept to the area around the 21 points, or capsules along the points when that fails too; it stays on screen through the scan so the phone keeps its distance, with a sheet of A4 it lies on the table and moves with the picture, `pinned`), skeleton overlay, HUD.
- `ScanModel.swift`: outline capture and fit check (`fit`/`fitHint`: hand size on screen within ±15% of the outline, guidance only, frames are saved either way), live guidance (lifted-hand, wrist-in-view, brightness, right-side-up and finger-spread ≤ 60° checks; the zone the phone leans toward is still worked out but only "center", under 8°, is saved), rounds of 12 frames: 3 of them, one after the other with the hand left where it is (`lifting: false`, Hand Match Dev from version 29.2, Hand Match from 37.1).
- Still in the code, used by no app: a lift in between (`rounds`, `round`, `betweenRounds`: after a round the owner lifts the hand and puts it down again, which needs LiDAR to have seen the hand leave its place (`watchLift`, `lifted`; then the old outline goes, the hand may lie anywhere, and once it is still (`settled`) the app makes a new outline and starts the round by itself, from version 14; how each lift was seen goes to `manifest.json` as `lifts`: after which round, seconds since it ended, mm of change at the five places, `again` = when the next round began, `button` = started by hand); "จบที่ n รอบ" ends early; every frame records its `round`), frame capture (a light tap per saved frame; why the other frames were not saved goes to `manifest.json` as `skipped`, "zone: reason" → count, which `test_engine.py` prints).
- Buttons sit in one column at the bottom left: the owner holds the phone in the left hand. Hand points are mapped to the screen with the camera view's own size (`CameraSCNView`). `ScanStore.swift`: saving and zipping scans. `ResultView.swift`: WKWebView loading engine.html via `hm://local/`. `project.yml` is XcodeGen.

### `HandMatch/`: the app for everyone

- The app for everyone. `TryOnView.swift` shows `fit.html` (the try-on of `web/fit/`, **built by `make_engine.py`, never edited by hand**; `sure-worker.js` runs its calculations in the page when iOS starts no worker) and answers its messages (`native` in `web/fit/app.js`: scan, forget, tap, open).
- `MeasureView.swift`: puts the steps in order, with engine.html out of sight and its warnings (`EngineBridge.notes`); `MeasurePages.swift`: the pages before and after the camera (prepare, working, result, failed), `Theme.swift`: colours of `web/fit/app.css`, the main button, the hand of `web/site/sample-hand.png`.
- **The camera screen is its own from 37.2 on** (`GuideView.swift`; Hand Match Dev keeps `ScanView`), on the same `ScanModel`: `ScanLook.swift` holds what it knows at one moment and what follows from it: the one thing to do (`hint`; `ScanHint.parted` makes two lines of the scanner's sentence), the ghost hand, points, outline and the bubble that shows where the phone is beside the hand (`beyond`).
- One press (`ScanModel.begin`) makes the outline and starts. From 37.1 it measures exactly as Hand Match Dev does (`lifting: false`, no finger poses), with a sheet of A4 on phones without LiDAR, and from photos on A4 (`MeasureView.Way`, the button under "สแกนมือ" on the page).
- `HandStore.swift`: only the last hand's sizes are kept (`hand.json`, Application Support, not in backups); pictures are deleted after every measurement and at every start. No names, history or errors on purpose (owner, 2026-12-29).

### `Shared/People.swift`, `HandMatchDev/ErrorsView.swift`

- Whose hand and how far off (2026-12-22, for the professor's error test): the name typed on the home screen goes to `person.txt` in the scan's folder; the real sizes typed into the results table ("วัดเอง") belong to the person (`Documents/people.json`) and count for all their scans; `Documents/hand-errors.csv` holds every value next to the real one, `ErrorsView` the summary per person: hand length, hand width and the four fingers to their fold (`*_fold`), in mm and %.
- The thumb's fold is not measured; its real size (`thumb_fold`) is only kept. The page side is `loadReal` in `web/measure/engine_main.js` (messages `real`, file `real.json`), checked by `tests/test_real.py`.

### `Shared/SteadyLight.swift`

- Against lamps that flicker in the picture: holds ARKit's camera at 1/100 s (one beat of 50 Hz mains) and only follows the light with the ISO; the camera decides again when that is too dark or far too bright. Switch on the home screen (ทดลอง).
- Frames carry `exposure` (ms), the manifest `steadyLight`. From version 24.2 also, with or without that switch, brightens the picture until the palm reads `palmGoal` (`lift`, `brightening`), for white tables; only while scanning (`ScanModel` hands over the palm's brightness, `FingerSideView` does not).

### `Shared/Paper.swift`

- **iPhones without LiDAR** (made for the iPhone XR): a plain A4 sheet under the hand gives the scale. In Hand Match Dev from 35 on; on branch `claude/project-thread-n8k525` still an app of its own, "Hand Match NonLiDAR" (bundle id `com.threetowson.handmatchnonlidar`, `ios/project.yml`), with its own scans.
- From version 30 everything for that is in it: the app sees for itself whether the phone has LiDAR, the home screen says which way it will measure and how ("เครื่องนี้วัดแบบไหน"), and a phone with LiDAR can try the other way with a switch (ทดลอง).
- `Paper.offered` is the key `HandMatchPaper` in `ios/project.yml`, in both targets from 37.1 on (the switch is in Hand Match Dev only: Hand Match takes LiDAR wherever there is one). `Paper.mode` switches `ScanModel` (section "a sheet of A4 instead of LiDAR").
- `PaperFinder` asks a hidden engine page where the sheet is, about once every 2 s before a round; an outline may only be taken after that answer, frames are saved without depth, the phone's tilt comes from gravity. Lower bar for the palm's brightness (95: the white sheet makes the camera darken the palm).
- The camera picture is shown whole (3:4). Left out: finger thickness, palm thickness, a check that the hand is not held above the paper.

### `Shared/Photos.swift`

- **Measuring from photos**, with LiDAR or without (Hand Match NonLiDAR from version 30, Hand Match Dev from 35, Hand Match from 37.1; the owner: the A4 sheet stays a must). `PhotoScanView`: take photos or pick them, 1 to 10, 3-5 advised; each is checked at once and refused with its reason: no hand, left hand or the back of it, no sheet, slanted over 15° (`PHOTO_TILT` in engine_main.js); one without a clear wrist crease counts for the width, and the list says so.
- `PhotoScan` draws them upright at 1440 x 1920, takes the focal length from EXIF (else a usual iPhone's) and saves them as a scan of one round with `photos` in the manifest, so the result page, the history and the 3D hand are the usual ones.

### `Shared/FingerSideView.swift`

- The second step after a scan (button in `ResultView`, then the 3D hand opens; the recordings are on the home screen under the saved scans): records the side views. Poses index, middle, ring, little (the same pose, each pointing left), thumb, twice, and the back of the hand once; the flat hand comes from the scan's rounds (`ScanStore.flatHands`, copied into the recording by `ScanWriter.adopt`) and is asked for only when the engine refuses those, 6 rear-camera + LiDAR frames each, to `Documents/SideScans/<date>/` (scan format plus `pose`, `set`, `take`, `box`: the on-screen frame in image pixels, `lmc`: hand points with confidence; `person.txt`; `side.json`: the result).
- After every pose a hidden engine page (`EngineBridge.live`) measures the recording so far (`run`, message `side`), and a refused pose is taken again on the spot; a recording left before its last answer, or measured by another version of the app, is measured by `SideCatchUp` (ResultView.swift; `ScanStore.unmeasuredSides`) when the list of recordings opens, and before a scan of that person is shown, else the first scan opened after an update was saved with estimated thickness; one that fails is skipped until the app starts again.
- Results of other versions are not used. `ScanStore.side(of:)` finds the person's best recording, served to a scan's page as `thickness.json`. Pictures in `Poses/`: the owner's drawings; only the wrong pose, `pose-nail.png`, comes from `tools/make_pose_art.py`.

### `HandMatchDev/FrontDepthView.swift`

EXPERIMENT (home screen → ทดลอง): records the front TrueDepth camera (640×480 colour + Float32 depth, calibration with lens-distortion tables, Vision hand points, phone tilt) with the phone held screen down over the palm-up hand, guided by Thai speech and taps, to `Documents/FrontScans/<date>/`. Nothing is measured on the phone yet.

### `Tests/HandMatch/`

Pictures of every state of Hand Match's screens around the scan, taken on a simulator by GitHub Actions (job `screens`, artifact `screens`), with the made-up hand. Look at them after every change there.

### `Tests/HandMatchDev/`

Tests of the app itself on an iPhone simulator, run by GitHub Actions (job `test`): photos saved as a scan, and the result page answering. Made-up pictures only, never a hand.

### Built pages: `Shared/engine.html`, `HandMatchDev/hand3d.html`, `HandMatch/fit.html`

Made by `tools/make_engine.py` from `web/`. Never edit them by hand.

### `.github/workflows/ios.yml`

On a push that touches `ios/`: builds the two unsigned app files (artifacts `HandMeasure-ipa` and `HandMatch-ipa`), runs the tests of Dev on a simulator (job `test`) and takes pictures of Hand Match's screens (job `screens`).
