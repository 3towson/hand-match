# tests/: notes on every file

The short list of files is in [README.md](README.md). `test_engine.py` is also the toolbox of the others: the small web server (`serve`), the page of the app with its names
reachable (`open_engine`), the seeded random numbers (`SEEDED`) and a file as it was in an older version (`at_version`).

## Made-up hands: run anywhere, offline

### `test_sim.py`, `sim_hand.js`

- The measuring code on simulated hands of known size (size, curl, spread, skin and table colours vary; coarse LiDAR), `main` against the working copy; exit code 1 when hand length or width got worse. Needs no scan, under half a minute.
- The simulated LiDAR is a guess: it checks the geometry, it does not show that a real scan gets better (see the finger-height trial below).

### `test_rounds.py`

Whole simulated scans of three rounds through engine.html with the app's side played by the test: the mean of the rounds, a round with another length left out, a table that seems to slope, something flat past the fingertips, a sheet of A4 under the hand, `?sheet`, the ground with a shadow over a part of it, a knuckle tracked too far into the palm (the width stays), and that the page asks for nothing but the scan (no other scans of the person). Headless, offline, two to three minutes.

### `test_crease.py`

What a scan on a sheet of A4 takes hand length and width from: the wrist crease in the joined picture of a round (`creaseTogether`) on made-up wrists (faint, bent, a palm line, a second fold, a shadow's edge, a shadow growing slowly darker, a side of the arm lost in the shade, a sleeve, none at all), on simulated hands with the arm in the shade, and on simulated hands that knuckles and fingertips tracked 10 mm off change nothing (`KNUCKLE_PAST_WEB`, `fingertip`). The same noise every time, about half a minute, offline.

### `test_bent_crease.py`

Checks the search for a faint, bent wrist crease (`bentCrease`, `outlineCrease`, `combineRounds`) and the choice between two lines (`creasePlace`, `firstCrease`, `both` in `summarize`, `summarizeRounds`) on made-up wrists: found where it is, silent for other lines, never from one round alone. In Dev also the line that is no crease (`SPOT`: a sleeve, a fold of the thumb's ball). Headless, offline.

### `test_fold.py`

Checks `<finger>_fold` (`baseFold`) on simulated hands with folds drawn on the fingers: one, two (the one nearest the palm counts), a palm line beside it, and none at all (no value). Headless, offline, about 20 s.

### `test_shape.py`

Checks `fingerShape` headless, offline: a drawn hand with known creases and widths (tracked joints put wrong on purpose), the same hand with long nails, and that whatever is not measured is marked as estimated.

### `test_handscan.py`

- Checks `web/measure/handscan.js` and the 3D hand made from it on simulated hands of known shape (`sim_hand.js`): outline, finger bases, tips, palm heights, the finished hand from above on the true outline, a leaning fingertip, a wrong palm refused, no measured value changed.
- Under a minute; `--pictures <folder>` also draws them (nobody's hands, so they may be looked at).

### `test_hand3d.py`

- Checks the 3D hand headless: every size within 2 mm on made-up and typed-in hands, one changed value moves only itself, no holes, bending keeps the sizes; the knuckles sit where `shape.back` puts them (all, half or none of it given, impossible values), no joint is sunken nor much wider than the finger beside it, every one has its folds, straight and bent; opening and closing (`--only close`): every joint only closes, the fist's fingertips lie on the palm, no holes; the palm has no hollow and the back no dent behind the knuckles; with a `.json` of a real hand the same (prints differences only); `--page` also hand3d.html and the app's copy of it (run `make_engine.py` first).
- About a minute; `wrong`: the same hand with single values spoilt or taken away. `--only made-up`, `typed`, `wrong`, `back` or `page` runs one part, so that the parts can run at once.

### `test_grips.py`

The try-on: 36 grips in numbers (three made-up hands, four mice, three grips: nothing pierces, every fingertip touches, the grips differ) and the pages walked through on desktop, phone and with values handed over. Its five parts run at once, half a minute; `--only solver`, `desktop`, `phone`, `handover` or `app` (the page inside the iPhone app, with the iPhone's side played by the test).

### `test_warnings.py`

Checks what the result page warns about (`warnings` in `web/measure/measure.js`) and where a sleeve is seen (`coverStart`), on made-up values, headless, offline.

### `test_manual.py`

Checks `manualHand` (good and bad values, same result twice) and the web page's form, headless, offline.

### `test_real.py`

The real sizes typed into the results table: filled in per person, sent back on every change, slips refused.

### `test_lean.py`

See `lean_scan.py` in [`tools/CLAUDE.md`](../tools/CLAUDE.md).

### `test_side.py`

- `web/measure/side.js` on a SideScans folder anywhere on disk (every pose with the reason when refused, profiles, `--picture`), or without arguments on simulated fingers of known size (about a minute; exit code 1 when a check fails).
- The simulated skin, light and LiDAR are a guess: they check the geometry, not a real hand.

## Needs real scans in `scans/`

### `test_engine.py`

- Runs engine.html headless on scans in `scans/` and prints the summary and per-frame crease lengths. `--mat`: first, per frame, the mat's camera height and table plane next to LiDAR's, and how far the mat centre moves in the app's world (camera `pose`).
- `--seed`: a fixed Math.random, so a change that should not move the numbers can be shown to give exactly the same output (the plane fit and colour model sample at random: thumb length moves up to ~3 mm between plain runs).

### `test_card.py`, `card_test.html`, `card_test.js`

Card path on real frames before there is a webcam scan: draws a card on the palm of LiDAR scan frames where LiDAR puts the palm's surface, finds it, measures without depth and compares with LiDAR (true palm thickness / 30 mm / guessed focal length).

### `test_paper.py`

Plain-paper path on real hands: an A4 sheet drawn under the hand in LiDAR scan frames (seven kinds of table, shadow), found by `web/measure/paper.js`, measured without depth and compared with LiDAR on the untouched frame. About a minute for seven scans with `--frames 1`.

### `test_outline.py`

The app's outline of the hand (`ios/Shared/HandEdge.swift`, compiled as it is) on one frame of each scan given, against measure.js's mask in mm, `--picture` to look at it. Needs `swiftc`, so cloud sessions only (Ubuntu's package `swiftlang`; swift.org is not reachable from there).

### `test_webcam.py`

webcam.html end to end in headless Chrome with a fake camera playing such frames (`scans/_fake_webcam.y4m`); needs the internet (MediaPipe CDN).
