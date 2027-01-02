# web/: notes on every file

The short list of files is in [README.md](README.md). What was tried and how well it worked: [docs/HISTORY.md](../docs/HISTORY.md).
After a change here run `python tools/make_engine.py`: it builds the apps' three pages from these files.

## The pages

### `index.html` (the page, markup only)

The LiDAR web page (GitHub Pages): markup only. Loads `web/site/style.css`, MediaPipe from CDN, `web/measure/measure.js`, `web/site/stray.js`, then `web/site/manual.js`. Its `<section id="out">` is also the app's results section.

### `hand3d.html` and `hand3d/hand3d_page.js`

- Web page and app: the 3D hand to turn around (three.js 0.170, `web/vendor/three/`), a slider and three buttons (`data-bend`: open, at rest, fist) that close the hand (`Hand3D.curl`), and every size as a box to change next to the size on the finished hand (`~` = estimated), the knuckles' distances from the middle one too.
- While the slider moves, the surface is a `SkinnedMesh` tied to the bones by `fit/skin.js` (`tie`, `numbers`; the page loads `fit/grip.js` and `fit/skin.js` for it); when it is let go the exact surface is built.
- The skin folds at the joints, the lines of the palm and the nails are finer than the triangles, so the page draws them per pixel (`FOLDS`, a few lines of shader on three.js's own material) from the surface's `folds`. One plain skin colour on purpose (owner, 2026-12-27: real means proportions and form, not skin); a lamp and a small made-up room that turn with the camera, shadows, the arm fading out.
- Values come from index.html through `sessionStorage` (`offer3d` in `web/site/stray.js`, button "ดูมือ 3D จากค่านี้"), from a `.json` file with `{summary, shape}`, or a typical hand. **In the app** (from version 13, button "ดูมือ 3D" under a scan's result): `make_engine.py` builds `ios/HandMatchDev/hand3d.html` from this page (`<body data-app>`, parts of class `web` hidden), `HandView` in `ResultView.swift` shows it, and the values are the open scan's `hand.json`, which `engine_main.js` sends with the result (none without hand length and width: no button).

### `webcam.html` and `site/webcam.js`

- EXPERIMENT, **paused 2026-12-21: not usable yet** (the page says so), web page: webcam + an ID-1 card (bank/student card, 85.60 × 53.98 mm) pressed upright on the palm gives the scale without LiDAR. Live MediaPipe tracking and card outline with guidance (right palm: MediaPipe's handedness, 'Left' on these unmirrored frames, plus the palm side, so the left hand pressing the card is not taken; whole hand, forearm below the wrist in view, fingers straight, card found and upright, clear of the crease, facing the camera, 33–75 cm, still), 12 frames, then `runFrames` in card mode; "บันทึกไฟล์สแกน" saves a zip in the app's scan format (no depth, `focal: 'guess'`) for `test_engine.py`.
- `?mind=` and `?shots=` are for tests. Its result section is copied from `index.html` by `make_engine.py`.

## measure/: the calculation, the same for app and web

### `measure.js`

- **The measuring code, shared by every platform.** `measureFrame` measures one frame, `findCrease` finds the wrist crease (palm-up), `summarize` takes medians, `renderTable` fills the results, `CIRC_K` turns finger width into circumference, `FH` holds finger heights above the table, `manualHand` checks hand length and width typed in by the user (`MANUAL_LIMITS`, backlog E1-04) and returns a summary shaped like `summarize`'s (every other value null).
- `alongFinger` and `fingerShape` give the fingers' shape for the 3D hand (E4-05, `window.__result.shape`): per finger the three segments (adding up to the finger length), the width every 5 mm from the tip, and `from`: 'scan' or 'estimate' for the length and the segments; `renderShape` shows the segments (`~` = estimated).
- `DEV` (from version 39; the page opened with `?dev`, which only Hand Match Dev does): what the owner has not yet ordered for Hand Match too. `ownGround` is the table under the hand; `lightAndShade` keeps it right where a shadow lies over a part of it (from 41, `DEV`). The width line of the hand starts from the knuckles the webs show (`fromWebs`, `KNUCKLE_PAST_WEB`, on paper always, with LiDAR from 42, `DEV`), unless a web was seen too far out (`KNUCKLE_OUT`). A wrist line far from where the hand says the crease is gives no length, or a warning (`SPOT`, from 43, `DEV`, LiDAR).
- `fleshEnd` keeps long nails out of the finger and hand length. `baseFold` (from version 26, E1-13) finds the last fold at a finger's base on the palm side: `<finger>_fold`, fingertip to that fold, what a ruler on the finger reads; `<finger>_length` still counts from the knuckle and is what the 3D hand is built from.
- Without depth (`measureFrame(..., null, null, K, lm, up, {plane, exclude})`) it measures against a given plane (the back of the hand, from a card) with heights from `FH` and `CREASE_H_NO_DEPTH`; the LiDAR path is unchanged (same output with `test_engine.py --seed`).

### `engine_main.js`

- App only: reads a scan saved by the app (`manifest.json`, JPEG, Float32 depth in metres 256×192, UInt8 confidence) and posts the result to Swift (`webkit.messageHandlers.hm`). Frames with a `round` (placements): each round is summarized on its own and `combineRounds` (measure.js) averages them; a round with fewer than 6 measured frames is dropped; the round values go to the note and `window.__result.rounds`.
- `runFrames(man, file)` is the same flow for frames held in memory (the webcam page); frames without `depth` are measured against the card (`window.__result.source` 'card'; with `man.focal === 'guess'` the focal length comes from the cards when 3+ are tilted enough).

### `handscan.js`

- **What a scan shows of the hand as a whole, for the 3D hand only** (from 2026-12-27; no measured value depends on it). `HandScan.add(shape, sum, frames)` puts `shape.palm` into a scan's result (engine_main.js, stray.js, after the tables are drawn: `renderShape` takes every entry of `shape` for a finger): `sides` (outline of palm and wrist, [z, little finger's side, thumb's side] every 4 mm), `bases` (per finger and thumb: where its middle line starts, which way it points, `len` to its tip, and `edges`: [mm from the tip, how far the outline reaches to the thumb's side, to the other]), `gaps` and `web` (how deep the gaps between the fingers go), `heights` (LiDAR's height of the palm, 6 mm grid), `steady` (how far the frames' outlines differ; over 3 mm nothing is used).
- Frame: hand3d.js's, but found from the outline, because the tracked points lie about 5 mm to the little finger's side of the fingers' middles.

### `paper.js`

- Finds a plain A4 sheet lying under the hand (`findPaper`: lines that face away from the hand with 15 mm of paper inside them, the four that make an A4, then each edge fitted to a fraction of a pixel where the hand and forearm leave it free) and from it the table plane for `measureFrame` without depth, plus `clean`, the picture with the table beside the sheet painted as paper.
- Refuses with a reason (`why`): table as white as the paper, bent sheet or another size (`PAPER_RMS_MM`); `wide`, the width that would fit best, shows two sheets lying apart (the note on the result page then says so). In the app's engine from version 20.2: frames without depth of a scan whose manifest has `paper` {w, h}, and `window.checkPaper` (engine_main.js), which tells the camera screen where the sheet is.

### `card.js`

- Finds the card on the palm (`findCard`: colour edges + Hough near the palm, outermost parallel edge so a magnetic stripe or the wrist crease is not taken for the card's edge, sub-pixel edge lines), its pose (`cardPose`, via `poseFromMat`), a webcam's focal length from tilted cards (`focalFromCards`).
- `CARD_PALM_T` (30 mm, palm thickness) puts the back-of-hand plane behind the card. `cardAxisDeg` over `CARD_UPRIGHT_DEG` (30°): the card lies across the palm and hides the hand's edges at the knuckles (refused by the page and the engine). Shared: in engine.html too, for an iPhone without LiDAR later.

### `mat.js`

Finds the printed mat in a frame (`matPose`): js-aruco2 with `maxHammingDistance: 5`, homography, then least squares on the pixel error → camera pose, table plane `{n, d}` as in `measureFrame`, camera position on the mat. Not used by the measurement yet: the engine runs it only with `?mat` (`test_engine.py --mat`).

### `side.js`

- Finger thickness from a side view (app only, in engine.html). The hand stands on its little-finger edge, camera above: a finger's outline is its thickness. From version 18 the four fingers are taken in one and the same pose (`left_index` to `left_little`, `SIDE_LEFT`): that finger alone bent at its knuckle to the left of the screen, the others up (`sideTips` finds the fingertips in the skin, `sideLeftwards` the one pointing left, `sideAlong` follows it).
- Older recordings, still read as before: index and middle straight, ring and little bent together (`fan`). `SIDE_VIEWS` says which recorded pose shows width or thickness of which finger (the thumb is the other way round: the flat hand shows its side).
- `measureSideFrame` gives each finger's size at `SIDE_AT` (5, 7.5, ... mm from the fingertip) and stops where a neighbour begins; `judgeSidePose` refuses a pose that shows the wrong side of the finger (thickness over `SIDE_NAIL` of the width near the tip, or over `SIDE_MAYBE` with the fist lying; needs the flat hand, so without one nothing is accepted), a shaky one, a hand off the table, several fingers where one is asked for, or a finger hidden by others (in the fan each finger counts on its own); `summarizeSide` gives width and thickness profiles, plus the `base` and `mid` spots of `index_width` / `index_width2` (`est` = not seen there, worked out from this finger's own thickness/width).
- Of a pose taken again the newest whole take that was accepted counts, so a refused or broken-off retake does not cost the good one (`kept` in `poses`; `take`, `ok`, `why` are always about the newest). A flat-hand frame with an unsure knuckle or joint (`SIDE_SURE`) is not used: the hand's span comes from it.
- From version 14: a table that is dark in under a quarter of the picture, or dark only in places, is read by colour (`sideColours`: groups of skin and table colours as in `measureFrame`; a finger touching the table and a raised one end by different rules, see its comment), a dark one exactly as before; the flat hand can be a scan's frames (`lm`, no `lmc` or `box`); the flat hand's thumb may be unsteady or missing (`noThumb`) without costing the other fingers; the thumb's width comes from pose `print` (nail up, level with the table; its distance from LiDAR along it, `thumbLine`), in older recordings from `thumb`.
- A table of nearly the skin's colour (`colourGap` under `NEAR_SKIN`) is refused by name. Pose `back` (from version 15: `measureBackFrame`, `judgeBack`): the hand palm down gives no size but the joints for the 3D hand: `side.back`, and in `shape.back` `knuckles` {side, behind, high} from the middle knuckle and `joints` {end, middle, knuckle} from the fingertip (the middle joint from the skin folds, `folds` of `alongFinger`); they lie deeper in the hand than `seg` and `length` of the palm side say.
- `applySide` puts it into a normal scan's summary (`*_thickness`, `*_thickness2`, `*_circ`, `thumb_width`) in place of the estimate from the width. **For the 3D hand:** `addSideShape` adds `thickness` (`[[mm from the tip, mm], ...]`, only where seen) and `ratio` (thickness/width, for the rest) to each finger of `window.__result.shape`, next to the `widths` that E4-05 puts there in the same form.
- All distances start at the end of the flesh, as E4-05's do (from version 22; `sideFlesh`: from the side a nail is a thin strip, on the flat hand it is told by its colour, `fleshEnd`). On a dark mat under a bright lamp skin and mat are told apart by `sideRed` and `sideEdgeLit`.

### `lean.js`

- Finger thickness from pictures of the flat hand with the phone leaning over it (taken by version 32 only, frames with `lean` in the manifest). **Not used by the app from 33 on**: no nearer to the tape than the width times a constant; `engine_main.js` leaves those frames out unless the address has `?lean`.
- `leanWorld` puts the pictures of a scan into one world (ARKit's `pose`), `leanLine` finds a finger's middle line in space, `leanSide(straight, leaned, shape, why, note)` answers in `summarizeSide`'s form (`way: 'lean'`).

## hand3d/: the 3D hand

### `hand3d.js`

- **The 3D hand from the measured values** (E4-01), no library and no ready-made hand: `Hand3D.build({summary, shape})` (`window.__result` or `manualHand`'s answer; null without hand length and width), `distance(pose, point)` (mm to the skin, negative inside: also meant for the contact with a mouse), `surface(hand, pose, step)` (triangles, recomputed for every pose, with `folds`: where on a joint every point lies), `measure` (sizes read back off the triangles), `change` (one value changed).
- Frame: mm, palm down, origin at the wrist crease, +Z to the fingers, +Y the back of the hand, +X the thumb side. Knuckles and joints from a photo of the back when there is one (`shape.back`: `knuckles` side/behind/high, `joints` end/middle/knuckle from the tip; any value may be null), and `hand.from[finger].knuckle` says 'scan' or 'estimate'.
- A finger has two ends at the hand: `pose.base`, where the palm side ends the finger length (the palm, the webs and the hand width go by it), and `pose.knuckle`, the joint, `beyond` mm deeper when the back shows it. **With `shape.palm`** (a scan) the outline, where the fingers start, their sideways curve (`driftOf`), the thumb's size, root and direction (`thumbLies`), the depth of the gaps and the palm's relief are that hand's own (`ownPalm`, `fitRelief`, and `settle`, which moves the parts nobody sees until the outline from above is the scan's; `hand.from.outline` and `.relief` say 'scan' or 'estimate'), and the flat hand's fingers and thumb point as in the scan (`fingersApart`; `close` 0-1 in a pose brings them side by side).
- Joints do not stand out at the sides, also where the scan has them so (owner, 2027-01-02): `even` smooths each finger's widths and thicknesses for the 3D hand; the table still shows what was measured.
- `curl(hand, 0-1)` is a pose for the whole hand: 0 as in the scan, 0.5 at rest, 1 a fist (`CURL`, `LEAD`; sources in its comment). Bent fingers end the back of the hand over their joints (`backFold`).
- `surface` also gives `open` (how open to the light, for the shade between the fingers). Without a photo of the back the joints come from the creases and CT bone lengths (`LINK`, `JOINT_BEHIND`). A measured value that cannot belong to this hand is not followed (`BELIEVE`, `believe`, `believeLengths`, `fingerSizes`): what the person's other values say takes its place, as for a missing one; `hand.eased` lists those, `hand.fingers[f].told` keeps what was measured.
- Usual proportions for what was not measured (`WIDTH`, `THICK`, `KNUCKLE`, `THUMB_*`) and the shape of the palm (`THUMB_SIDE`, `LITTLE_SIDE`: its sides; `RELIEF`: how thick it is where, from LiDAR) are at the top of their sections.

### `hand-skin.js`

The folds at the joints, the lines of the palm and the nails, drawn per pixel: a few lines of shader put on a three.js material (`applyHandSkin`). Used by `hand3d.html` and the try-on: `fit/stage.js` replaces some of its lines word for word, so change a colour in both.

## fit/: the try-on

### All of `fit/`

- **The try-on: my hand, a mouse, the hand on the mouse** (from 2026-12-29, branch `mos/E6-07-web-ui`; also the page of the iPhone app Hand Match, `ios/HandMatch/`). Three steps at `#hand`, `#mouse`, `#try`; the measuring page is the same file at `#measure`.
- `grip.js` solves a grip: 28 numbers (where the hand is, every joint), damped least squares from the grip's usual posture (`GRIPS`) until fingertips, palm and wrist lie on mouse and table and nothing pierces, about 0.05 s; bones and sizes are `hand3d.js`'s own.
- `judge.js` measures the result on that pose (six places, reach of the thumb with the palm kept still; `LIMITS`), `say.js` puts it into words. `mice.js`: outer sizes with their source, form and button places drawn by hand **until `models/mouse/<slug>/model.glb` exists**; `mouse-shape.js` turns them into a closed surface and a grid of distances.
- `skin.js` ties one `Hand3D.surface` to the bones (`tie`, used by `hand3d.html` too), so grips and mice change on the graphics card; `stage.js` draws (the skin gives way where it meets the mouse, from the distance grid as a 3D texture), `worker.js` does the slow parts, `app.js`/`app.css` the page, in a shadow root.
- **Drafts, not checked on people with real mice:** usual postures, limits, mouse forms, button places. Values come from the tab's storage `fit-hand` (`hand3d.html`, or `[data-try-mouse]` on the measuring page), a `.json` file, or a made-up hand; nothing leaves the browser.

## site/: the pages' own scripts and styles

### `stray.js`

Web page only: reads Stray Scanner zips (own zip/PNG readers), tracks the hand with MediaPipe, runs the measurement.

### `manual.js`

Web page only: the "กรอกค่ามือเอง" form (`#manual`, for anyone without an iPhone Pro). Good values go to `window.__result` with `source: 'manual'`; a scan's result has `source: 'scan'`. The 3D hand and fit score should read either.

### `style.css`

Style for the web page and the app's results page.

### `handmatch.js`, `handmatch.css`

The frame around the web pages: header, steps, help. In the browser only, not in the app.

### `sample-hand.png`

The made-up hand on the first page; the app Hand Match shows it too (`ios/project.yml`).

## vendor/: libraries, unchanged

### `three/`

three.js 0.170.0 from npm (MIT): `three.module.min.js`, `OrbitControls.js`, `LICENSE`, unchanged. `ios/project.yml` puts them into the app as they are, so it works offline.

### `js-aruco2/`

js-aruco2 2.0.0 from npm (MIT): `cv.js` and `aruco.js`, unchanged.

### `noto-sans-thai/`

The font of the web pages and the try-on, with its licence.
