# tools/: notes on every file

The short list of files is in [README.md](README.md). The checks are in [`tests/`](../tests/README.md).
Everything in `lab/` reads real scans from `scans/`, which is not on GitHub: its output holds real measurements, and only differences may go into tracked files.

## Builds something

### `make_engine.py`

- Builds `ios/Shared/engine.html` by copying in `web/site/style.css`, the result section of `index.html`, js-aruco2, `web/measure/measure.js`, `mat/hm-mat-a4.json` (as `MAT`), `web/measure/mat.js`, `card.js`, `handscan.js`, `paper.js`, `side.js`, `lean.js` and `web/measure/engine_main.js` (one file, so Swift is unchanged), `ios/HandMatchDev/hand3d.html` from `hand3d.html`, and the same result section into `webcam.html`.
- **Never edit the apps' pages by hand; run this after every change in `web/`, `mat/` or to the result section.**

### `make_prototype.py`

Packs the try-on alone into a folder: `HandMatch.html` (one file, opens with a double click, offline) and `site/` for a web host. Takes only the files it lists. **To show it on a phone serve that `site/`, never this folder: `scans/` lies in it.**

### `make_mat.py` and `mat/`

- Printable A4 measuring mat for scans without LiDAR: 20 ArUco markers (ARUCO_MIP_36h12, 22 mm) around the border; a pale palm patch in the middle that the palm must hide (nothing printed may lie next to the fingers: their edges are measured) and wrist ticks at the sides; `mat/hm-mat-a4.json` holds each marker's corners and the guides in mm (x right, y down the page toward the wrist).
- Current layout: v2. Read with js-aruco2 using `maxHammingDistance` ≈ 5. Never change a printed layout without bumping its version. Plan: `docs/PLAN-TH.md`, task 1B.

### `make_icons.py`

The home-screen icons of the two apps, from the logo of the web page.

### `make_pose_art.py`

Draws the picture of the wrong finger pose, `ios/Shared/Poses/pose-nail.png`. The other pictures there are the owner's own drawings.

## lab/: comparing versions on real scans

### `compare_scans.py`

- **Run this after a change to the measuring** (after `make_engine.py`; `--both --changes`: as a scan without a lift, prints only what changed): every real scan under `scans/` through the engine on `main` and the new one, side by side, with the error against `scans/tape.txt`.
- Two to three minutes for 41 scans. `--old <commit>` compares with another version, `--dev` opens the new engine as Hand Match Dev does. Its output holds real measurements: only differences may go into tracked files.

### `compare_versions.py` and `docs/VERSIONS-TH.md`

Which version is good or bad: runs the engine of every version in the table of `docs/VERSIONS-TH.md` on the scans listed in `scans/version-set.tsv` (git-ignored: scan folder, whose hand, real length, real width) and prints only the differences in mm. Results are kept in `scans/_versions/`, so a new version costs a minute or two.

### `crease_lab.py`

The wrist line on all real scans in seconds: `dump` (once, 5 minutes) keeps what every frame shows of the wrist in `scans/_lab/` (real measurements, git-ignored), `try` prints which line each round gives by several rules, `first` rules for a first line fainter than the second, `show <scan>` every line of one scan round by round with a picture of each wrist, `dump --add` adds new scans; differences only.

### `edge_lab.py`, `edge_lab.js`

Where a finger ends in the picture: other ways next to measure.js's on every scan of a hand, by how much its width differs between scans and tables. Prints ratios and differences only. Run it before changing `edge` in measure.js.

### `lean_scan.py`, `tilt_lab.py` and `tests/test_lean.py`

`web/measure/lean.js` on simulated hands of known thickness (a minute, `--print`); on real scans with leaned frames, against `--real` sizes, `--pictures` to see the outlines (they show a hand, keep them in `scans/`); and how wrong thickness gets with the angle and with edges that are a little off.

## lab/: making and changing scans

### `make_degraded.py`

- Copies of real scans with another table (white, grey, wood, cloth, near skin colour, glare), shadows, side light or dim light, in `scans/_bad/<condition>/<scan>/`; the hand's pixels and the depth stay, so the untouched copy's value is the right answer.
- Make them once with the old engine on disk, then run both versions on the same copies. Also things worn (ring, watch, hair tie, sleeve, long painted nails), other skin colours (`-lit`: exposed for the palm, as the app does), lamps that flicker (`flicker`), a faint crease and one drawn with a pen, glaring sun and the edge of a mouse mat under the hand (`--only`, `--frames 7` for a quick set). Needs numpy, pillow, playwright.

### `paint_side.py`

Real side recordings from a dark mat with the table painted another colour, measured against the untouched ones.

### `make_sim_scan.py`

Simulated app scan of the mat (flat hand, 15 frames from the 5 guidance directions, true camera positions in `truth.json`) in `scans/sim-mat/`, to check the mat code. Needs numpy and pillow.

### `shift_wrist.py`

Copies a scan with the wrist landmark moved toward the knuckles (what dim light does) to check the crease search.

### `stray_to_app.py`, `scan_diag.py`

Convert a Stray Scanner folder to the app format (needs mediapipe 0.10.21, Python ≤ 3.12, ffmpeg); per-frame plane/height diagnosis.

## lab/: other ways to measure

### `measure_photos.py`

Measures a hand from ordinary photos of it on an A4 sheet (any phone's camera app, JPEG): MediaPipe for the hand points, `web/measure/paper.js` for the scale, `summarize` over the photos of each phone; writes pictures to check to `<folder>/_checked/`. Photos go to `scans/a4/` (git-ignored).

### `front_depth.py`

Reads a FrontScans folder: lens distortion removed, table plane around the hand, cross-sections along each finger as the median over frames, each finger's top found in the depth profile (the depth map is offset from the colour image), only where the finger stands free of its neighbours.
