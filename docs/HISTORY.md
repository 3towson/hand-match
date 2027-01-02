# History: what was tried, what came out

> บันทึกละเอียดของทุกเวอร์ชันและทุกการทดลอง เขียนเป็นภาษาอังกฤษไว้ให้ AI ที่มาทำต่อ **ถ้าแค่อยากรู้ว่าเวอร์ชันไหนแม่น ดู [VERSIONS-TH.md](VERSIONS-TH.md)**

The newest version comes first in every chapter. Before you change something, search this file for its name (`bentCrease`, `FOLD`, a file): it often says what was
already tried and dropped, and why. What the owner has decided for good is also listed in [CLAUDE.md](../CLAUDE.md). A new version gets its entry at the top of "Versions",
a row in [VERSIONS-TH.md](VERSIONS-TH.md), and no absolute sizes of anyone's hand: the repository is public.

"First hand" and "second hand" are the two people scanned most. "Against the tape" means against a tape laid on the skin. Differences are in mm.

**Chapters:** [Open issues](#open-issues) · [Versions](#versions) · [The 3D hand](#the-3d-hand) · [Measuring: findings by date](#measuring-findings-by-date)

## Open issues

Written in December 2026, before version 14. Some of it is settled since: how hand length and width compare with a tape (2026-12-23), the thumb's circumference (versions 15 and 24).

1. Hand length vs tape: checked on 26 scans (see the findings further down), about +1 mm on the latest; how the tape value was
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
   alike. Its depth map sits 4-7 mm off the colour image (`tools/lab/front_depth.py` finds each finger's top in the depth
   itself), and the top-surface curvature cannot give thickness (blurred edges, flat tops). On hold: no better than
   the width-based estimate yet.
   Still wanted by the owner (fat fingers make a mouse feel smaller). Next to try: hand on white paper (the dark pad's
   depth has sd ~2 mm, a likely source of the extra thickness), depth filtering on, phone closer (~20-22 cm), one fixed
   spot per finger; check against reference circumferences from 2-3 more people (development only).
   Side view (2026-12-22/23): the way that works so far. First recording: the outline repeats within 0.5 mm between sets
   and frames, but index to little were taken with the back of the hand up, so only the thumb's thickness came out of
   it. The engine now refuses all 8 of those poses (thickness/width 0.98-1.09 near the tip) and keeps the thumb's (0.91-0.93).
   Simulated fingers: every spot within 0.5 mm, also with the hand turned 15°. They also showed two faults of
   the first script, fixed in `web/measure/side.js`: fingers away from the middle of the picture 3-4% too thick, finger bases
   up to 1.5 mm narrow beside a narrow gap. Second recording (2026-12-23, version 9, the owner's right poses, 37 takes): 20 of the 28 right finger poses were refused, by two
   faults of ours, both fixed in `web/measure/side.js` after version 9: a striped desk edge taken for the fingertip (now found by skin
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

## Versions

### 43 · 2027-01-02 · No length from a line that is no wrist crease (Dev)

Version 43 (2027-01-02, branch `claude/project-thread-6nbxzo`; differences in mm): made for scanning classmates on 2027-01-04 (the owner: skins of every colour, creases hard to see, lamps that flicker at 50 Hz). Built and kept, **not on the phone: the owner asked to stay at 42** until he says so. Measuring changes in Hand Match Dev only (`DEV`), LiDAR only.

- Real scans repainted (`tools/lab/make_degraded.py`, 42 against the same scan unpainted). Ten LiDAR scans on A4, one hand with a clear crease: skin brown, near black or very fair, lamps flickering at 25 and 60%, both together, a crease at 40% of its contrast, a pen's line along it: length at most 0.6 off, width at most 1.4, none without a value.
  Twelve scans of three hands on every kind of table: dark skin length at most 1.7, width up to 3.1 on wood; very fair skin once took the edge of a white sleeve for the crease (+18).
- **The weak spot is a crease that cannot be seen:** faint, 6 of 12 without a length and one 19 off; gone, 5 of 12 wrong by 17-20 without a word. **With a pen's line along it all 12 have a length, at most 2.0 off.** So the page now says so where it finds no crease, and so does the guide for the classroom. No real pen line and no really dark hand scanned yet.
  The +17 to +18 come mostly from the painting itself (rubbed out 10 farther up the arm, that line is gone in all four); the ones at the ball of the thumb (-12, -19) and the sleeve are real lines.
- Now (`SPOT`, in `summarize`) the line that counts is held against where the hand itself says the crease is (`middleGuess`: outline, size, tracked wrist). Over 8 off, a line within 4 of that place from a fifth of the darkest one's darkness on counts instead; where there is none, over 12 the round has no length (`_crease.astray`) and over 8 the page says that the length may be wrong.
- 175 real LiDAR scans, 42 -> 43: **nothing changed**, no length lost, no new warning. The line lies -6.1 to +7.2 from that place in all 451 rounds (first hand -0.8, sd 1.3; second +1.1, 2.2; third -3.6, two scans). The place itself can be far off in one of its three parts (outline up to 39) and is still right in the middle.
- The 27 painted scans that 42 had wrong by over 3 (17 of them without a word): now right 7, no length 17, wrong with a warning 1 (+5.5), **wrong without a word 2** (one scan on wood that takes the second crease, +3.7). With a limit of 14 six more kept a length 12-19 off, with a warning; they lay 12.7 to 15 from the place, hence 12.
- Limits: all from three hands, and the warning at 8 is only 0.8 above the most of the second one. A hand of other proportions may get the warning with a right length; that was preferred to the other mistake.
- Lamps: the owner's clip has 7-11% bands at 50 Hz, one beat 2.1 pictures long. Of its frames in a row width and crease stay within 0.1. `SteadyLight` holds 1/100 s in every frame of the scans made with its switch on.

### 42 · 2027-01-02 · The hand's width where the webs say the knuckles are (Dev)

Version 42 (2027-01-02, branch `claude/project-thread-6nbxzo`; differences in mm): the width of the hand with LiDAR, **in Hand Match Dev only** (`DEV`), and the 3D hand of 37.3 in both apps (the owner: "ถ้าจะทำversionใหม่เอา hand 3D มาลองด้วย"). 41.1 was 41 with that hand, never handed out. On the iPhone 13 Pro since that day (08:39), no scan made with it seen yet.

- From the first 13 scans with 41 on the iPhone 13 Pro. First hand, length against the tape: seven with LiDAR (A4, tiles, green mat, three with a shadow over the hand) mean -0.8, sd 0.4, the largest -1.3; two on A4 without LiDAR -1.7 -2.0, three photos -2.2. All 13 LiDAR scans of 37 and 41: mean -1.05, sd 0.45. Wrist line and fingertip right in all.
  The shade rule of 41 was asked in one of them (21 of 36 frames) and changed nothing in length: that these are better than those of 37 is not its doing.
- **A4 without LiDAR and photos come out about 1 shorter than LiDAR** on the same hand, each time (7: mean -2.1, sd 0.3). Cause not looked for yet.
- Second hand (three scans, long nails): length -0.5 +0.6 +1.2, width **+4.7 +4.8 +3.8**. The phone puts its little finger's knuckle 5 too far into the palm, so the width line lay aslant. At other places along the hand that width is right (+0.7 at 15 nearer the wrist), so it is not the tape (taken twice, the same).
- Now the line starts from the knuckles as the webs show them, as on paper since 30 (`fromWebs`, `KNUCKLE_PAST_WEB`; nothing else with LiDAR does). 141 scans against the tape, 41 -> 42, mean size: first hand 0.54 -> 0.51 (113), on glass and leather 0.78 -> 0.58 (7); **second hand 3.08 -> 0.82 (17, mean +3.1 -> +0.8, over 2: 15 -> none)**. Nobody over 2 now.
  Two got worse by over 0.7 (tiles +0.8 -> +1.7; a black mat with the fingers nearly closed 0.0 -> -1.1). Length and finger sizes as before in all.
- Without `KNUCKLE_OUT` five scans of the first hand went over 2, up to +4.0: in glare between the fingers or on a table of the skin's colour a web is seen too near the fingertips. 7% of the first hand's frames, 2% of the second's, keep the old line. The limits were chosen on these very scans, and the second hand is one hand: new ones, of more people, have to show it.
- **Fingers that come out too thin in the shade (base up to 5.7 in circumference), cause found, not mended:** the edge lies where the skin ends there. In the scans with the right circumference it lies 0.3-1.2 outside on each side, on the thin dark rim beside the finger, and the constants (`CIRC_K`, `BASE_K`) were fitted with that rim in. Next: one edge in every light, then the constants anew.

### 41 · 2027-01-02 · The ground in the shade (Dev)

Version 41 (2027-01-02, branch `claude/project-thread-6nbxzo`, 39 joined with 37.2; differences in mm; 40 is kept for the NonLiDAR chat): the ground under the hand where somebody's shadow lies over a part of it, **in Hand Match Dev only** (`DEV`), LiDAR only. On the iPhone 13 Pro since that day (06:41); the scans made with it are under 42.

- From the first ten scans with 37 on the iPhone 13 Pro (first hand), length against the tape: orange tiles -1.9 -1.5, green cutting mat -1.5 -1.2, LiDAR on A4 -1.1 and **-4.3**, A4 without LiDAR -1.9 -2.2 -2.5, eight photos -1.7; width within 1.1 but -1.8 in the -4.3 one; wrist line and fingertip right in all ten, no warning in any.
  All are short, as with 35: the owner says his hand is about 1 less than the tape size noted; asked for a new one.
- The -4.3: half the sheet and the arm in a shadow, the floor around the sheet. Beside the fingers lay lit paper 45%, shaded paper 12%, floor 43%; the middle L, a and b, each by itself, made a colour that is nobody's, `ownGround` kept a strip of shaded paper along the thumb, and the plane was 4 degrees off (under `SLOPE`, so nothing was said).
- Now (`lightAndShade`), only where the middle colour fits under half of the ground beside the fingers (`most`): the commonest colour counts, and the same hue in the other light with it, if that is 8% or more (`other`). The scan: -0.7, width +0.2, plane 1.1 degrees, the same with five other seeds. Of 131 real scans six have such a frame, the other five (black glass,
  a tablet, a cutting mat) keep length and width; for the 125 others the rule is never asked. Without that 8% the glass tablet went from +1 to +7 to +8 to +10. One shaded scan, and the 8% was chosen after seeing it. A shadow over most of the sheet: made-up ground only (`tests/test_rounds.py`).
- **Not mended:** finger widths of a hand in the shade depend on the random samples (width of the hand 0.3 sd between seeds, the middle finger's base by up to 11 in circumference), before and now; circumference there, mean size, middle segment 2.0 -> 3.3, base 2.6 -> 1.7. Nothing warns. Next: even samples as without depth (36), or a warning for shade.

### 39 · 2027-01-02 · 38's wrist line in Dev

Version 39 (2027-01-02, branch `claude/project-thread-6nbxzo`, 37.1 joined with 38; differences in mm): the wrist line on paper and photos with a side of the arm in the shade, now by the rule of 38, **in Hand Match Dev only**. Everything else, and all of Hand Match, measures as in 37.1.

- **A switch of its own for Dev again:** `HandMatchDev` in `ios/project.yml` makes the app open its engine page with `?dev` (`Paper.dev`), which sets `DEV` in `web/measure/measure.js`; `compare_scans.py --dev` for the tools. When the owner orders it for Hand Match too, take `DEV` and the old rule (`TOGETHER.floor`) out of `creaseTogether`.
- Kept from 37 for both: from three pictures on a line must lie within 6 of where the hand's own size puts it (`reach`).
- Why: 37 and 38 on the 22 paper and photo sets there are (the photo with the shade among them, which 38 had not seen): that photo has no length in 37 and the right line in 38 (length -2.7, width -1.3), together with a second one none and -2.2; the other 19 sets the same, no set loses anything.
  23 single photos: 21 lengths in 37, 22 in 38, none over 3 off. One such photo of one hand, so it is one case mended, not every shadow.
- 39 itself on the same sets and photos: length and width as in 38 in all of them; without `?dev` every value of every frame as in 37.1; the ten newest LiDAR scans with `?dev` as in 37.

### 38 · 2027-01-02 · A side of the arm lost in the shade, on A4

Version 38 (2027-01-02, branch `claude/project-thread-n8k525`, from 36; app Hand Match NonLiDAR; differences in mm; 37 is the LiDAR chat's): a fault of 36, found by that chat in a real photo: the shade had taken one side of the arm away, a line farther up the arm passed for the crease, one single photo came out 17 too long without a word. With 38 it has the right line, -2.7 against the tape.

- An arm seen slimmer than 0.65 of the hand's width (`TOGETHER.arm` in `web/measure/measure.js`, its comment has the numbers) is slim or has lost a side, and the two cannot be told apart. So the crease is looked for both ways (`creaseTogether`, `share`), and there is a length only when both find the same.
- Strips of 6 to 30 cut off one side of the arm in 80 real scans (3360 copies with the uncut ones): more than 2 off in 13% before, in none now; right in 27% before, 55% now. Shadows drawn over wrists: as in 36. Painted sleeves, watches, rings (72 copies): one more has its length, right.
- The five XR scans, a set of five photos and LiDAR scans (3, every third frame): every value as in 36. Two of those five photos have no length on their own any more: that arm looks slim in them (0.51 and 0.54). Together they have it, so 3 to 5 photos stay the advice.
  The scans and photos made with 30.1 (two scans, 17 photos, each photo alone too): the same as 36 in all; 16 photos have a length, at most 3.0 off their set's, one (the arm seen 0.33 of the hand) has none and now names the shade.
- 37 has another rule for the same (no length under 0.55 of the hand's width): on that photo it gives no length. 39 puts 38's in its place, for Dev.

### 37.3 · 2027-01-02 · A more lifelike 3D hand

Version 37.3 (2027-01-02, branch `claude/project-thread-urfkcx`, from 37.2): the 3D hand's form, how its fingers move and the three grips, in both apps and on the page. **The measuring code is that of 37.2 to the letter.** Not tried on a phone yet. What changed and where it comes from: "2027-01-02" under [The 3D hand](#the-3d-hand).

### 37.2 · 2027-01-02 · Hand Match: new screens around the scan

Version 37.2 (2027-01-02, branch `claude/project-thread-272n0i`, from 37.1): Hand Match's screens before, at and during the scan made new (the owner that night: "ออกแบบหน้าตา ux-ui ก่อนสแกน/ตอนสแกน/ระหว่างสแกนใหม่ด้วย"). Swift only; scanner and measuring are those of 37.1, Hand Match Dev looks as before.
**Looked at on simulator pictures only** (`ios/Tests/HandMatch`, job `screens`; they are in the job's log too, as a cloud session cannot download artifacts). On the iPhone 13 Pro since 2 January (05:37), no scan with it seen yet.

- One press instead of two, a hand to lay one's own on (as large as at 32 cm), three ticks (hand, straight above, light; on A4 the sheet too), one sentence at a time, a bar for the three rounds, the calculation's real progress. A scan that stands still for 6 s with 12 pictures or more may be ended early.
- The buttons stay at the bottom left. The phone does not lock itself while it calculates (30 s is the shortest lock time, about as long as a calculation takes).

### 37.1 · 2027-01-02 · Hand Match measures as Dev does

Version 37.1 (2027-01-02, branch `claude/project-thread-272n0i`, from 37; differences in mm): **Hand Match, the app for everyone, measures as Hand Match Dev 37 does** (owner's order of that night), with a sheet of A4 on phones without LiDAR, seen by the app itself, and from photos on A4. The measuring
code is that of 37 to the letter, Dev is unchanged but for the number. **Not tried on a phone yet.**

- What the change is for Hand Match, on 184 old scans (29, the version it had, against 37): the 111 scanned with a lift give the same in both; of the 73 others 24 lie on A4, which 29 cannot measure, and the 49 LiDAR scans without a lift differ in length by 1.1 on average, nine by over 2 (-8.3 to +4.2: the wrong wrist lines and
  tilted planes of 29), width 0.3 (1.8 at most), circumference at the base mostly 1-2 less.
- Gone from Hand Match: the lift between rounds and the step "วัดความอ้วนนิ้วเพิ่ม" (five poses), as in Dev since 29.2 and 33.
- A4 rests on one hand and one iPhone XR: length about 1-2 short, width about 1.6 too narrow.

### 37 · 2027-01-01 · Fingers on reddish ground

Version 37 (2027-01-01, branch `claude/project-thread-6nbxzo`, 35 joined with 36; differences in mm): fingers on ground of their own redness, **in Hand Match Dev only** (`both`), and a guard for 36's wrist line on paper and photos. On the iPhone 13 Pro since 2 January (00:18), no scan made with it seen yet.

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

### 36 · 2027-01-01 · The wrist crease in the shade, on A4

Version 36 (2027-01-01, branch `claude/project-thread-n8k525`, from 30.1; differences in mm; 31 to 35 are the LiDAR chat's): the wrist crease on a sheet of A4 also in the shade. Only the way without LiDAR; still the app **Hand Match NonLiDAR**.

- From the first scans with 30.1 on the iPhone XR (two scans, three sets of photos, one hand): lengths within 0.9 and widths within 0.6 of each other, one set of 7 photos without a length. A shadow lay slanted over its wrist, the light falling slowly to a seventh up the arm.
  Single photos showed the crease, all of them together not. Now that set has a length in every run, 0 to 1.0 from the other four sets, and its width stays within 0.1 when the colour samples start elsewhere (before: up to 2).
- Three things (`web/measure/measure.js`): skin of the arm may be as dark as the arm is there (`armShade`, `DIM`: before, the shaded arm went to the table or passed for a sleeve); `creaseTogether` sets every picture against its own light first where the arm is lit unevenly or no line is found (`even`, `fall`);
  `shadowEdge` finds the edge of a shadow, which looks like a line: it is no crease, nor is the second fold behind it. An edge within about 6 of the crease gives no length, and the page says why (`shadow`). Behind an edge it must stay dark (`left`): the heel of a well lit palm, darker towards the crease, passed for one on the second hand. A fainter joined line counts when most of the photos show it by themselves (`faint`).
- Shadows drawn over the wrist pictures of 75 real scans (four hands): light falling slowly over 25-75: 87% right, 1% more than 2 off (before 31% and 9%, the rest none); hard edges: 56% right, 3% more than 2 off, the rest none (before 70% and 28%). Drawn on whole photos and frames of three XR sets: 30 of 36 copies within 1.0, six without a length (before: 11 of 12 without, one set tried).
- With LiDAR nothing changes: 10 of 10 scans exactly as in 30.1. The XR sets without a shadow: length within 0.2, width within 0.1. LiDAR scans without their depth: the same crease in all but a few of 230 rounds, for the better in those. Painted sleeves, watches and hair ties (72 copies): no new wrong length, four that had one have none now, two the other way round; five are 2-3 short as before (a hair tie or cuff close to the crease, one hand).
  A first try let any arm be dark: then a brown strap passed for skin (up to 14 off).
- Weak: a shadow that begins 1-2 cm up the arm from the crease still passes for a sleeve (no length, the message names both). Single photos of a hand in the shade can still be 1-2 off in width; the median of the set hides it.
- The same photo gave another answer in every run (a photo in the shade by several mm in width): the colours were sampled at random. Without depth the samples now lie evenly, 12000 instead of 4000, always the same ones. The way with LiDAR keeps its random samples (36 frames even them out).

### 35 · 2027-01-01 · The table under the hand; photos on A4 in Dev

Version 35 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 34; differences in mm): the table under the hand, and measuring from photos on a sheet of A4, **both in Hand Match Dev only**. On the iPhone 13 Pro since that evening; its scans: see 37.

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

### 34 · 2027-01-01 · A first crease fainter than the second

Version 34 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 33; differences in mm): the first wrist crease also where it is fainter than the second, **in Hand Match Dev only** (`both`). On the iPhone 13 Pro since that evening, no scan with it seen yet.

- Why: the owner saw 33 use the second line. Of his 16 scans with 33 (14 of the first hand, 2 of the second) two, both on worn wood, were 8.2 and 7.7 too long: the first line there is only half to three quarters as dark as the second, about 7 further up the arm, so neither `findCrease`'s vote nor the darkest line took it.
  The code for the length was the same in 31 and 32; the table and light brought it out.
- `firstCrease` (web/measure/measure.js, `FIRST`): where the outline of the arm and the hand's own size put the crease at the same place (within 3), a line over the whole wrist within 4 of that place and at least half as dark as the darkest one counts, when it is 3 or more nearer the fingers than the line found so far. `summarizeRounds` takes those two places as the middle of the rounds.
  The two scans: +8.2 -> +0.8 and +7.7 -> -0.8. Of 335 rounds of 129 scans only the 5 wrong rounds of these two change their line; none of 104 older scans changes its line. Best case again: the limits come from these scans.
- A length seen in one round of several only is said on the result page.
- **The plane under the hand**: 16-38-10 was 5.7 short because a laptop's deck beside the hand was fitted as table (5.6 degrees off the phone's own sense of up); on black glass (a tablet, three scans that day) LiDAR reads far too deep and the length came out 1.8 to 4.5 too long. The slope between LiDAR's plane and gravity (`m._slope`, from the frames' `pose`) is
  1.3 in the middle of 132 scans, about 1.2 of it fixed in this phone's LiDAR, 90% under 3.2. Now a warning (`SLOPE`: 5 and more, or 3 with 0.07 of the ground beside the fingers 12 too deep or not seen, `m._deep`; 0.07 for the sake of one scan, the iPad of 28 Dec, +10); values are not touched. It names 12 of 102 scans, among them all six that
  are off because of the ground (-5.7 to +10.1); the other six are within 2.5.
- Tried and dropped, 102 scans with a tape value: a plane level by gravity (mended 16-38-10 and the leather seat, glass +7 to +10, sd between scans unchanged, second hand +0.7 further off); the ground right beside the hand as the plane where it lies higher (glass cannot be read, so nothing gained); a warning for something at the fingertip (two false, the right one missed).
- Left: the second hand (long nails) +3.9 and +3.2 to +4.1 in length on the right line, +2.1 on average over 15 scans; cause not known. Glass gives a wrong length, only warned about.

### 33 · 2027-01-01 · Finger circumference from the width alone

Version 33 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 32; differences in mm): finger circumference and thickness from the width alone, no extra step, **in Hand Match Dev only** (`both`). Hand length, width and all else as in 31. On the iPhone 13 Pro that day, 16 scans: see 34.

- 32 on real hands (7 scans that day, first and second hand, all pictures taken, the owner: easy to scan): no finger passed its checks, and with them opened 2-6 too much circumference. Two faults of ours: fingers taken for level while the phone stood 30-50 degrees towards the wrist (`leanLine` in
  web/measure/lean.js now finds the middle line in space from ARKit's poses first; simulated, thickness right within 0.15 with the phone anywhere), and heights that do not fit together (-4 to 13 above the table: ARKit's and LiDAR's places of the phone differ by up to 5). With the first mended, three fingers of
  four are still refused and the rest is 2.1 off on average, where the usual share of the width gives 2.0 on the same scans; thickness/width of one finger 0.92-1.06 from scan to scan. **So: three ways to see the thickness tried (five poses, leaned, multi-angle fit), none better than the width times a constant.** People's fingers
  differ by about 3% in circumference for their width, less than any of the three measures. The code stays for the tools (`?lean`, `ScanModel(lean:)`), the app leaves such pictures out.
- `BASE_K` 0.966, `MID_THICK` 0.86 (web/measure/engine_main.js): the mean of two hands. Circumference / (pi x width) over 67 and 13 scans, index, middle, ring, little: base 0.978 1.005 1.015 0.977 and 0.938 0.934 0.962 0.923; middle segment 0.948 0.951 0.932 0.961 and 0.955 0.920 0.884 0.908, each the same within 0.02-0.03 (sd).
  Off the tape (mean size), `CIRC_K` 0.99 -> 0.966: base 1.4 -> 1.7 (first hand), 3.3 -> 2.1 (second); middle segment 1.2 and 1.5, as before. Fitted on these two people: a third and fourth decide.
- Where a finger ends in the picture (`tools/lab/edge_lab.py`, 80 scans): half way in Lab, as it is, is the best of six ways, widths of the same finger sd 0.3-0.4 (middle) and 0.4-0.7 (base); in light, by steepness, by a fitted blurred step or by hue 0.4-0.9. By table, against the same hand's usual width: dark 0.0 to +0.2,
  white +0.1 to +0.4, beige and wood +0.6, green cutting mat -0.6 and -0.3 (a dark rim of the finger counts as half table; 0.6 is 1.9 of circumference). Not mended: what helps the first hand there does not help the second. The home screen says so and advises a black mat.
- Four scans on tables of nearly the skin's colour or with a pattern raise those sd to 0.7-1.6 for the first hand by every way: leave such scans out of any fit.

### 32 · 2027-01-01 · Finger thickness from a leaning phone (given up)

Version 32 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 31; differences in mm): finger thickness from the scan itself, the phone leaning over the flat hand after the three rounds, **given up in 33**. The owner that day, after scanning with 31: length and width
are good now, finger thickness is hard to take and not accurate, find a better way or another pose.

- Why not the five finger poses (15 recordings since version 18): no better than the width alone. Circumference against the tape, mean size, first / second hand: base 2.2 / 2.7 (width alone 1.2 / 1.9), middle segment 1.3 / 1.5 (width with the usual thickness 1.1 / 1.7); 11-30 takes and
  60-130 s each, many right poses refused. So they are off the main way (still under "ความอ้วนนิ้วที่ถ่ายไว้"); their `back` photo still gives the 3D hand its joints.
- An outline seen from angle q beside a finger is w^2 = P + Q cos 2q + R sin 2q; the view from above and two leaned ones give the ellipse. On simulated hands 0.2 off; no real finger ever passed with both sides.
- The scans kept since December show **three people** (first and second hand, and a third without tape values); the codes typed as names are not people. So 31's wrist rule was tried on three people too. Only more people, and a caliper on width and thickness of a finger, can tell methods apart below 1-2.
- 31 on the iPhone (3 scans of two hands, 2027-01-01): length -0.4, -0.2, +1.8, width -0.5, -0.8, +2.2 against the tape, the wrist line on the first fold, the outline by colour in 0.2-0.4 s, three rounds in 9 s, sleeves did no harm. The 7 scans with 32: first hand length -0.7 to -1.4, width
  -0.9 to +0.2; second hand length +0.9 to +3.1, width +2.6 to +3.3; rounds within 0.4.

### 31 · 2027-01-01 · The wrist line checked by the calculation itself

Version 31 (2027-01-01, branch `claude/project-thread-6nbxzo`; differences in mm): 29.3 (outline, never installed by itself) and the wrist line of a scan without a lift checked by the calculation itself, **in Hand Match Dev only** (`both` in `summarize`, from `"lifting": false` in
the manifest). The owner, 2027-01-01: "ไม่เอาเทียบจากสแกนเดิมที่ชื่อเดียวกัน ผมต้องการให้แม่นจากสูตรคำนวณ". So nothing is compared with the person's other scans any more, in no version from here on. **Do not bring that back.** Hand Match Dev on the iPhone 13 Pro since that day.

- Every old round taken by itself (260 rounds, 103 scans, `tools/lab/crease_lab.py try`): the line of `findCrease`'s straight strip was wrong in 3 (+12, +19, -10) and missing in 3, the rest within 0.6 (mean size) of the hand's usual line. In all six the darkest line over the whole wrist (`darkestLine`) was the right one.
- Rule: where strip and dark line are over 4 apart, the one nearer to `creasePlace` counts: the middle of three guesses without lines (outline of the arm, middle finger to its fold with the hand width, tracked wrist; 1.5 sd, none over 8 off). Of 89 pairs of the right line and another dark one it picks the right one in all.
  Without a line in the strip the dark one is offered within 4 of that place. The result page says when two lines were seen.
- Through the whole engine (`tools/lab/compare_scans.py --old kept --both --changes`, 106 scans): 104 the same in every value, two changed: their rounds were -0.4 / +11.6 / -10.0 and -0.7 / +19.8 / 0.0 off the middle one, now all within 0.7. Without `both` every value as in 29 (12 scans).
- Best case: `CREASE_BY_SIZE` and the limits come from these same scans, and the repaired hands have no tape value, so this shows that the rounds agree, not that they are right. A line that is wrong in both searches is still not noticed. New hands have to show it.
- Version 30 (iPhones without LiDAR, a sheet of A4, `claude/project-thread-n8k525`) was **not** in it: the owner wanted that work kept apart (2027-01-01; merged in df2d032, taken out by a4d383e). In from 35 on, when he asked for photos in this app.
- Lost with the comparison: the warning about soft or curved ground (palm 3.5 thinner than that person's usual; two scans on a leather seat, 2-5 short). Cloth and beds are still refused.

### 30.1 · 2027-01-01 · Two faults of 30 mended

Version 30.1 (2027-01-01, same branch, 30 joined with 29.3): two faults the owner found with 30 on the iPhone XR, whose accuracy he called good enough ("แม่นใช้ได้"): two scans, length 0.3 and width 0.5 apart. Swift only, the measuring code is that of 30.

- Measuring from photos never went on: `PhotoScan.save` let go of its `ScanWriter`, which works on its own queue and holds itself only weakly, so it ended after the first photo and never answered (18 folders without a manifest on the phone). Now it is kept until it has answered;
  the button says what it waits for, and a photo the page does not answer about three times no longer holds up the rest. Checked on a simulator by GitHub Actions: `ios/Tests/HandMatchDev/`, job `test`, apart from the build of the app files.
- The outline: the edge of 29.3 (`snug`; on the white sheet it follows the hand in 15 of 15 frames of five scans, looked at for 5), and with a sheet of A4 it now lies on the table instead of on the screen (`pinned`, `showPinned` in `ScanModel.swift`, by ARKit's camera position). Fixed to the screen it was up to
  7.9% of the hand's size off within a round, pinned 1.7% (15 rounds of five scans, worked out from the poses in the manifests). The hint about the phone's distance goes by the hand's size when the outline was made, the one about the place by the hand against the pinned outline (8%). With LiDAR the outline stays on the screen as before.

### 30 · 2027-01-01 · Phones without LiDAR: nearer, and from photos

Version 30 (2027-01-01, branch `claude/project-thread-n8k525`, from 29.2; differences in mm): phones without LiDAR measure nearer, from photos too, and the app sees for itself which way (`Paper.swift`, `Photos.swift`). Still an app of its own, **Hand Match NonLiDAR**: the owner asked on 2027-01-01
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

### 29.3 · 2027-01-01 · The outline on the hand's real edge

Version 29.3 (2027-01-01, branch `claude/project-thread-dyidfp`, from 29.2; differences in mm): the outline made with "ถ่ายกรอบมือ" lies on the hand's real edge, **in Hand Match Dev only** (`ScanModel(snug: true)`; the owner asked for an outline that fits the hand better). Hand Match keeps the old
one until he says so. No measured value changes: the outline is guidance, the fit check goes by the 21 points. On the iPhone as part of 31, no scan with it seen yet.

- Before: Vision's cut-out on a 3-pixel grid, smoothed by a running mean (fingertips pulled in, gaps filled up) and clipped 0.9 finger widths from the bones, which cut a step into the little finger's side of the palm; without a cut-out capsules along the points, 4-7 off (29 frames).
- Now `HandEdge.swift` (Foundation only): hand and table told apart by their colours in this very picture (`colourGroups`, `colourFit` of measure.js), a second look with the finger lines moved to the middle of the fingers and the colours between them learnt too (the torch's shine), the edge where the two colours fit
  equally well, smoothed by a parabola over 9 points. The cut-out counts a little, and for all where the table has the skin's colour. Order: `snugEdge`, `handEdge`, points; which one it was and how long it took goes to `manifest.json` as `outline`.
- Colours alone against measure.js's own mask, above the wrist: 25 of 29 frames 0.1-0.3 on average, 0.3-0.7 at the worst 5% (13 frames not used while writing the method, one of them palm down: no worse). Two more (patterned wood under the torch, a hand on an iPad) are right by eye, there the mask is wrong:
  it bridges shiny gaps, and **cuts up to about 3 into the thumb's side of the wrist where the skin lies in the hand's own shade**, in other scans a little too (not changed in measure.js: hand width is not taken there, `shape.palm.sides` is). HandEdge learns those darker colours after its first look. Two on the skin-coloured
  table give no outline by colour and depend on Vision, which cannot run on a computer: unknown. Painted ring: kept whole; painted watch strap: the outline ends before it. 0.25-0.4 s in the cloud container. Test: `tests/test_outline.py`.

### 29.2 · 2027-01-01 · Three rounds without a lift

Version 29.2 (2027-01-01, branch `claude/project-thread-6nbxzo`, from 29; differences in mm): three rounds that follow each other by themselves, the hand stays on the table, **in Hand Match Dev only** (`ScanModel(lifting: false)`); Hand Match keeps the lift between
its rounds until the owner says so. The measuring is that of 29. Never installed by itself, see 31.

- The owner asked whether the lift helps and wanted to be rid of it, **not of the rounds** (2026-12-31: "ผมไม่ได้อยากให้ลดรอบการสแกน"; the rounds may run on by themselves or start with a tap). 29.1 had read that as two rounds with one lift and a third on demand; it was on his iPhone for a
  few minutes and is taken out again (76b7626; the same for Hand Match in d4fa4fe).
- What the lift gave (36 scans with three lifted rounds, every second frame, against the tape): one placement alone 0.80 off in length and 0.85 in width, all three 0.74 and 0.70. Rounds without a lift do not help (15 older scans: length 1.17 with one, 1.31 with three). So on average the
  lift is worth about 0.1; its real use was a wrong wrist line, in 3 of 111 rounds (9-21 off), which the other two rounds outvoted. Now a scan can be that far off with all its rounds agreeing. A tap instead of running on changes nothing about that.
- It asked the person's other scans instead (one of the same name was enough for a warning). The owner does not want that: see 31. When the lift should come back for doubtful scans only: 29.1's `ScanModel(adding:)` does that.
- Tests: `tests/test_warnings.py`, `tests/test_rounds.py` (whole simulated scans through the app's page). The Swift side has only been compiled.

### 29 · 2027-01-01 · Which fold at a finger's base counts

Version 29 (2027-01-01, branch `mos/E1-13-fold-choice`, from 28; differences in mm): which fold at a finger's base counts, finger by finger. Both apps on the iPhone 13 Pro since that day (Hand Match Dev over 20.1, which Sideloadly's auto refresh had put back over 27). **Not tried there yet, not compared with a ruler.**

- The first five scans not used for the rules of 26 (2026-12-29, two hands) had 2 of 20 lengths wrong, the same in all three rounds and so without a warning: a ring finger 4.8 short (its last fold only 0.4 as dark as the one before it) and an index finger 5.9
  long (a line of the palm past its fold, 0.6 as dark). Now `FOLD.before` and `FOLD.share` are per finger, and a fold counts as part of a darker one only within 3 of that fold itself, not of its shade.
- Then the 20 lengths fit: the new hand's two scans within 1.3 of each other, the first hand's three within 1.8. These scans are used up now: new ones have to show whether it holds.
- 101 older scans: no other value changed, two folds moved by over 1 (one index finger 6.8, one ring finger without a value now); the scatter as in 26. A skin-coloured or patterned table can still give a wrong fold.

### 28 · 2027-01-01 · 26 and 27 joined

Version 28 (2027-01-01, branch `mos/v28-joined`): 27 (two apps, `mos/E6-07-web-ui`) and 26 (finger length to the fold) joined. Built that day (both apps), never installed: see 29. No measured value differs from 26 (so hand length, width and all
older values as in 25). Hand Match for everyone looks as in 27: the warning about the folds (`foldWarnings`) is shown by the engine page only, that is in Hand Match Dev, and is not handed to Swift; `hand.json` holds the `*_fold` values, which the try-on does not use.

### 26 · 2026-12-29 · Finger length to the last fold

Version 26 (2026-12-29, branch `mos/E1-13-finger-base-fold`, from `main` = 25; differences in mm): a new value per finger (index to little), from the end of the flesh to the last fold at the finger's base, for a ruler (E1-13).
**No scan was made with it, no ruler value of these lengths exists yet, and the Swift part has not been compiled.** Every other value is as in 25.

- Why: `<finger>_length` counts from the knuckle, which the tracker guesses and nobody can see palm up; a person cannot find it twice in the same place either. Sizes typed into the old boxes stay with the old value (`index_length` ...).
- How: the skin before the knuckle in seven strips along the finger, averaged over the pictures of a round, then the darkest line at any slant; of two folds the one nearest the palm (his word), if at least half as dark as the other. Not dark enough: no value.
- On the scans there are (every second frame): one hand, 52 scans, sd between scans 0.7-1.1 per finger, the largest 1.5-3.3 off that hand's usual value; the old length in the same scans 1.4-1.9 and 3.8-6.1. A second hand, 9 scans: index and middle 0.5-0.7, ring and little about 2 (one scan on a skin-coloured table 5 off). Steady is not yet right: only a ruler can tell. Rounds of a scan within 0.3-0.4 (median). 16 scans with all frames against 25: every other value identical, no slower.
- Where there is no fold to see it stays silent: on a bare stretch of the three long fingers a line passed in 0.7% of 684 rounds, on simulated hands without folds never. Tried and dropped: placing the search by the webs (the knuckle does as well; with one web hidden it lost the fold).
- Weak: a fingertip that hangs in the air is taken for one on the table (simulated: 13 up makes the finger 4 longer), as with the hand length; fingers held together give no value; on a table of nearly the skin's colour or a patterned one it can take another line
  (the result page warns when the rounds took different ones, `foldWarnings`). The pink line in the picture shows the fold taken.

### 25 · 2026-12-29 · A faint, bent wrist crease

Version 25 (2026-12-29, branch `mos/bent-crease`, from 24.2; differences in mm): hand length also where the wrist crease is faint and bent. On the iPhone 13 Pro since that day, no scan with it seen yet when it went into `main`.

- Why the first hand had none at 10:17 on 28 Dec (0 of 36 frames, good light): the crease is there from side to side (the round's twelve pictures averaged from above show it), but a third fainter than in its good scans (darkness 0.012 against 0.016-0.021) and
  3-5 lower towards the thumb, and the straight 12 mm strip of `findCrease` smears it. Why it was fainter that day is not known; a wrist laid out flatter would do it.
- Now, only where the vote and `averagedCrease` find nothing: `bentCrease` follows the darkest line over 9 columns of the whole wrist, averaged over the round. Darkness alone is no proof (with the crease taken out of 224 real rounds it took another line 94 times,
  mostly the edge of the ball of the thumb, 11 nearer the fingers), so the line must lie where the outline says the arm widens into the hand (`outlineCrease`, 3 of 224), and another round must put it within 2 (`combineRounds`): then a wrong
  length in 1 of 68 whole scans without a crease, in none of 204 with one round of three spoilt. A scan of one round gets nothing from it, and the result page says that the length comes from a faint crease.
- 104 real scans, all frames: 102 exactly as before, every value. 10-17-00 now has a length, 0.1 off that hand's usual one, its rounds within 0.1; 12-02-45 has it from three rounds instead of one (0.3 nearer). Where the vote has a crease (229 rounds) the bent search
  gives the same one within 1 in 189, none in 40. Painted sleeves, watches, hair ties, sun, dark skin (72 copies): no offer at all.
- Never used for the rules: five scans of the iPhone XR app (same hand, no LiDAR, tried in memory only). Two wrong offers (-5.4, -3.4) were stopped by the second round, one scan got a length 2.4 short, two still none. So it is weaker than on LiDAR scans.
- The outline's distances (`WIDER`) are the first hand's; on the second they are about 7 off, so there it mostly stays silent, as before. More people are needed. Test: `tests/test_bent_crease.py`. The calculation takes 1% longer.

### 24.2 · 2026-12-28 · Scanning on a white table

Version 24.2 (2026-12-28, branch `mos/fix-dark-palm`, from 24): the scan did not start on a white table ("มืดไป", 0/12). Swift only, the measuring code is that of 24. On the iPhone 13 Pro since that evening: one scan on a dark mat, 36 of 36 frames kept, the palm bright enough without help. Not tried on a white table yet.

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

### 24 · 2026-12-28 · The base of a finger, 1 cm above the web

Version 24 (2026-12-28, branch `mos/finger-base-spot`, from 23; differences in mm): the base of a finger is measured 1 cm above the web, where the owner's tape went round both hands, by his word. Not tried on the iPhone.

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

### 23 · 2026-12-28 · Faults from an outside review

Version 23 (2026-12-28, branch `mos/v22.1-review-fixes`, from 7631fd0; differences in mm): faults from an outside review of 22.1 (GPT-6.3 Astra's report, every point checked against the code). On the iPhone 13 Pro since that day, works by the owner's word.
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

### 22.1 · 2026-12-28 · 22 joined with the 3D hand

Version 22.1 (2026-12-28, branch `mos/v22.1-joined`; differences in mm): 22 joined with the 3D hand that does not follow impossible values (both below). No measured value changes: 94 real scans (every second
frame) within 0.05 of 21.1. 20 finger recordings with their scans through the joined code: every 3D hand is built and closed. In three scans on a skin-coloured table (fingers up to 9 off) two hands had fingers grown together
in 21.1, now all stand free. With the finger thickness of 22 the form gives way by at most 1.2 (second hand, 8 from the fingertip). As before the thumb is up to 4 too thick on the 3D hand 45 from its tip, where it joins the palm.
`test_hand3d` (five parts), `test_handscan`, `test_shape`, `test_sim`, `test_warnings`, `test_manual`, `test_real` and `test_side` pass; the card and webcam tests were not run. Not tried on the iPhone.

### 22 · 2026-12-27 · The second hand's finger thickness

Version 22 (2026-12-27, branch `mos/v22-second-hand`; differences in mm): only finger thickness, from the second hand's first recording in the poses of version 18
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

### 21 · 2026-12-27 · Sleeves, rings, nails, sun

Version 21 (2026-12-27, branch `mos/more-situations`; differences in mm; owner: usable in as many situations as possible). **Tried on painted copies of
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

### 20.2 and 20.3 · 2026-12-27 · A plain A4 sheet instead of LiDAR

Plain A4 sheet instead of LiDAR (2026-12-27, branch `mos/E2-02-blank-a4`, for the iPhone XR and photos of an iPhone 6; differences in mm). One hand, one placement
so far. First five photos of an iPhone XR (own camera app, three without flash and two with, sent through the chat: 2000 x 1500, no EXIF): sheet, crease and width found in all five,
length -1.8 and width -1.4 off the tape, the five within 0.5 and 1.1 of each other. Two sheets lay on each other, the lower one sticking out by 1.0 along a long side;
every photo fitted a sheet 211.4-211.8 wide, and with 211.6 instead of 210 it is -1.3 and -1.2. `PAPER_RMS_MM` (1) lets that pass (misfit 0.7-0.8), the result page's note names it. Sheets drawn under the hand in real scans (`tests/test_paper.py`): on ten scans not used while writing it, found in 35 of 36 pictures, camera height within 0.1,
hand length 0.6 off LiDAR's on average (largest 1.9), width 0.3 (0.6). The same pictures with the true plane give the same, so what is left is the hand's height, which is
assumed (`CREASE_H_NO_DEPTH`), not the paper. A white table is refused (7 of 7). No photo of the iPhone 6 yet.
Version 20.2 had it in an app of its own, version 30 is the next one. LiDAR scans give the values of 20.1 (4 scans, `--seed`).

- First two scans with the app on the iPhone XR (2026-12-27, one hand, floor tiles, torch on): sheet found in 72 of 72 frames, three rounds each started by themselves, no frame refused,
  result about 30 s after the scan. Width -0.1 and -0.8 (rounds within 0.7). Length +4.3 and -11.4, both from the wrist crease, none of it from the sheet.
- Version 20.3 had a rule for two folds that rested on one scan of one hand (`foldsTwice`); version 30 looks for the crease in another way and has dropped it.

### 20 · 2026-12-26 · The owner's drawings of the flat hand

Version 20 (2026-12-26, branch `mos/v20-hand-pictures`): pictures only. The flat hand and its back are the owner's drawings too, and the scan screen shows the one for the
chosen side until the outline is taken (`ScanView`). The measuring code is that of 19.

### 19 · 2026-12-26 · The owner's drawings of the finger poses

Version 19 (2026-12-26, branch `mos/v19-pose-pictures`): the pictures of the five finger poses are the owner's own drawings (`Poses/pose-left-*.png`, `pose-print.png`;
`make_pose_art.py` no longer makes them), and a finger counts as pointing left from 30 degrees on (was 40, `SIDE_LEFTWARDS`), one hanging 25 or more behind it does not.
Sizes as in 18 on all 23 recordings.

### 18 · 2026-12-26 · One pose for the four fingers

Version 18 (2026-12-26, branch `mos/v18-one-side-pose`; differences in mm): the same pose for the four fingers (the owner: three different poses confuse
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

### 17 · 2026-12-26 · Where a finger is measured

Version 17 (2026-12-26, branch `mos/v17-finger-spots`; differences in mm): only finger sizes. Against the tape, 8 recordings of one hand and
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

### 16 · 2026-12-26 · How dark the wrist line must be

Version 16 (2026-12-26, branch `mos/v16-wrist-line`; differences in mm): `CREASE_SHARE`, how dark a line across the wrist must be against the
darkest one, 0.65 -> 0.8. A palm line 12 nearer the fingers, 0.55-0.69 as dark, had won two rounds of three (length 12.7 short, and `combineRounds`
then left out the right round). In 150 rounds of 53 scans of two hands: 4 wrong rounds -> 0, the other 145 with a crease unmoved; six scans dimmed to
25-45% as before. The first crease was the darkest line in all of them: a hand where a line up the arm is darker is not in the set.

- Version 15 on the phone (2026-12-26, one hand, dark mat, 3 finger recordings): 27 of 28 takes passed at once; thumb circumference +0.3, +1.6, +2.1 off
  the tape, middle segments 1.4-2.0 (mean size), bases 2.1-2.7; knuckles and joints from the back agree within 1.5 between the three (one 2.5).
- `SteadyLight` held 10 ms in every scan but only in some finger poses (else the camera's own 16.7), probably for want of light in the evening; frames
  carry the ISO from version 16 on. Still no recording with lamp bands.
- Second hand: finger circumference from the width alone is 3-9 above its tape on every finger (`CIRC_K` is one hand's). It has no side
  recording yet.

### 15 · 2026-12-26 · The back of the hand; the thumb

Version 15 (2026-12-26, branch `mos/v15-back-of-hand`; differences in mm).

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

### 14 · 2026-12-25 · Rounds that start by themselves

Version 14 (2026-12-25, branch `mos/v14-one-flow`; differences in mm).

- Seven scans of one hand with real lifts (E1-09): length 0.6 off on average, 1.3 at most, mean -0.2; width 0.4, 1.0, 0.0. The first round
  alone: length 0.9 and 2.0. So the lifts stay; what was hard was the way back into the old outline, and that is gone.
- Of 27 flat hands of a thickness recording the phone had refused 25: 19 on a light desk (the table was looked for where the picture is
  dark), 6 for an unsteady thumb tip. All pass now. Finger widths there against the dark mat: first 1.2 too wide, because beside a finger
  that touches the table its shadow is skin-coloured; now 0.3 off on average, 0.8 in the worst scan. Raised fingers on a light table exist only as
  painted copies: 0.1-0.5 too thin.
- The scan's own rounds as the flat hand: accepted in 21 of 21 rounds on five surfaces, the circumference of the middle segment within 0.3 (mean size)
  of what a flat hand of its own gives: 1.2-1.4 off the tape in four scans, 1.7 and 2.6 in two; the seventh has the wrong index finger below.
- Open: the circumference at the middle finger's base jumps by up to 6 on the same pictures (the outline breaks off before the base or not, `SIDE_JUMP`; since
  version 11); one scan (2026-12-24 13-29-02, patterned table) has the index finger 6 too wide in `measureFrame` while `web/measure/side.js` gets it
  right on the same frames, and nothing warns.

## The 3D hand

### 2027-01-02 · Nails, joints, a fist, grips as in photos

Asked for by the owner: study other people's hand models without copying them, look at how hands and fingers move and how a mouse is held in each grip. Differences in mm.

- **Looked at, nothing taken over:** models on Sketchfab, turned around in the browser only (no file downloaded, no form or number read off them): "hand" (kevinruiz), "Human Hand" and "Hand" (thunk3d.scanner), "Rigged hand" (elenaferfor), "Female hand" (deep3dstudio). Two of the collection
  are marked NoAI by their makers ("Male Hand", "FPS- Arms") and were left out. What ours lacked beside them: nails lying in the skin, a flat back of the fingertip, heads of the knuckles, soft webs, a back of the hand that ends at bent fingers.
- **Form** (`hand3d.js`, `hand-skin.js`), all by eye: the nail is a plate sunk at its root and sides (`nailEdge`), the fingertip flatter under it (`flatTop`, `PULP`, `NAIL_FLAT`), the knuckles run into the back more softly (`KNUCKLE_UP`, 1.65 -> 1.1), webs that start higher on the back, folds as a soft valley with a fine line at its bottom.
  `backFold`: when the fingers bend, the back of the hand ends over the joints; before, the palm stuck out over them like a shelf.
- **No joints thicker than the finger** (owner, 2027-01-02, on the first pictures: "ข้อนิ้วมันดูใหญ่กว่าท่อนนิ้ว มันทำให้ดูแปลก ถึงแม้บางคนจะข้อนิ้วใหญ่จริง แต่ทำมาเป็นmodel 3D แล้วมันดูไม่ค่อยสวย"): unmeasured fingers had been made wider at their joints; that is gone, and `even` also takes four fifths of the
  swelling off a measured finger, the 3D hand only, never the results. The middle joint was up to 1.7 wider than the segments beside it on six scans (2.1 on a typed-in hand), now 0.8 (0.6); on the back it stands out 0.1-0.3 straight and less than before when bent. Sizes on the hand against the measured ones: mean 0.2-0.4 instead of 0.2.
  The root of the finger is left alone: the palm's thickness goes by it. Do not bring swollen joints back.
- The palm was **not** made hollower (owner, 2026-12-27), on six scans of real hands as full as before or up to 0.3 fuller; the back right behind the knuckles sinks at most 0.3 more (1.7 at most). One trap on the way: whatever is put on the back near the knuckles (`ridges`) counts in the palm's thickness, so `settle`
  takes it off the palm side; 0.8 there had cost the palm up to 0.9 and stands at 0.3 now.
- Where skin presses on skin in a closing hand the crease is rounded (`distance`, 2.5, only with bent knuckles); without it the edge between thumb and index finger had teeth.
- **Movement** (`Hand3D.curl`, one number: 0 as in the scan, 0.5 at rest, 1 a fist): rest after Neff & Seidel 2006 (a relaxed hand), the fist after how far people bend these joints themselves (Bain et al. 2014, PMC4372184), the end joint at a half to two thirds of the middle one, which it cannot leave freely
  (Roda-Sales et al. 2022, PMC9541616). The little finger a little ahead of the index finger and the thumb closing last are by eye. Before, every finger bent by one and the same amount and the thumb stayed out.
  The page ties the surface to the bones (`fit/skin.js`), so the slider moves the hand 0.6 ms a picture (in a browser on a cloud machine) instead of building it anew; let go, and the exact surface is built.
- **Grips** (`fit/grip.js`): the palm grip lays index and middle finger along the buttons (`along`), the claw holds the tail of the mouse in the heel of the hand with the knuckles clear of it, the end joints follow the middle ones (`FOLLOW`). Compared with Corsair's photos of the three grips and with Lee, McLoone & Dennerlein 2008
  (100 people at desks: wrists bent up 15-30°). Wrists are bent up 2-5° more in claw and fingertip than before; on 36 grips (three made-up hands, four mice) the verdicts and the best mouse for a hand stay nearly the same. **Still drafts:** nobody has been compared with their own grip.
- Checks: all parts of `test_hand3d.py`, with a new one, `close` (the open hand is the flat one, every joint only closes, the fist's fingertips lie on the palm, no holes). It found a hole of one triangle pair in the cut end of the arm of a large hand, there before: on the arm's middle line the cut was not counted. Mended.
  Six scans of real hands: hand length and width within 0.25, palm thickness within 0.1 but on one (1.1; 1.5 before), every other size within 2 but one, the thumb's width 45 from its tip on one hand, 3.8 off (3.3 before): it is web there already.
  On another hand that same spot (3.3 off before) no longer counts as thumb, so nothing is read there.

### 2026-12-27 · The form from the scan itself

3D hand from the scan itself (2026-12-27, branch `mos/E4-01-scan-shape`; differences in mm; owner: rest on the scan, fill only what is missing; "real" is proportions and form, **not skin**: pictures of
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

### 2026-12-27 · Values that are wrong or missing

3D hand and wrong or missing values (2026-12-27, branch `mos/E4-01-trusted-values`, from 21.1; differences in mm; owner: it should be what was measured and still look right where the measurement is off or incomplete):

- What was wrong: every measured number was followed. Of 85 real scans with a hand (engine 21.1, no finger recording) four gave fingers with bulges or waists, up to 8-15 off: fingers mixed up with their neighbour, the ground or a shadow.
- Now (`BELIEVE`): inside the limits a value is taken exactly as measured; further off, less of it is kept, down to nothing at two and a half times the limit, and what this person's other values say takes its place. Compared are: a spot with
  the 18 mm around it, a stretch with the whole finger, a finger with the others, lengths with lengths, the palm's thickness with the usual one, the little finger's side of the palm with the 30 mm around it. The limits are just past what 80 scans of
  five hands show, so a hand unlike all of them could be pulled towards the usual one: look at `hand.eased` when new people are scanned. Hand length and width are never touched, nor what the user types in; the results stay as measured.
- 78 of the 85 scans are built exactly as before; three more change by 0.3-1.8 in one value. The four bad ones against the same people's good scans, finger widths off on average / at most: 2.9 / 14.6 -> 0.7 / 1.0, 4.3 / 10.1 -> 1.6 / 2.5,
  4.8 / 10.4 -> 2.1 / 3.9 (first hand), 2.5 / 7.7 -> 2.9 / 4.0 (second hand: all its widths were too small in that scan, which nothing in it shows).
- A finger whose width was not measured is worked out from the person's other fingers: off by 0.3-0.5 on average on 78 good scans (0.8-1.3 with the usual proportions). A wrong value that could be right is not noticed: up to about 9% in the
  width of one finger, 5% in its length, 20% in the thumb's.
- The page names the values the form does not follow (`#odd`, "ไม่ตาม" in the table) and keeps the measured number in the table.

### 2026-12-27 · A fuller palm and back

Fuller 3D hand (2026-12-27, branch `mos/E4-01-fuller-hand`, from version 21; differences in mm; owner, on the iPhone: "dry like a very thin person, palm and back look hollow"). He was right, and mostly it was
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

### 2026-12-23 · The first 3D hand

3D hand (2026-12-23, E4-01, `web/hand3d/hand3d.js`; differences in mm):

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

## Measuring: findings by date

### 2026-12-23 · Hand length as a tape reads it

Hand length is now what a **tape laid on the skin** reads (owner, 2026-12-23; differences in mm, never the sizes here):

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

### 2026-12-22 · Light, table colour and texture

Light, table colour and table texture (2026-12-22, `tools/lab/make_degraded.py`; differences in mm, no reference value for width):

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

### 2026-12-17 · Findings from 13 scans

Findings 2026-12-17 from 13 scans pulled off the iPhone (no absolute values here: public repo):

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

### 2026-12-19 · Findings from the first scans of three rounds

Findings 2026-12-19 from the first 3-round scans (pull with `MSYS_NO_PATHCONV=1 pymobiledevice3 apps pull --documents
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

### 2026-12-19 · Five scans in a row

Five back-to-back 3-round scans with build ff6bc05 (2026-12-19, 08:31-08:34): hand length +0.5 mm on average against
tape (each +0.1 to +0.9), sd 0.33 mm between scans; hand width sd 0.29 mm; the rounds of a scan within 0.3 mm.
Measuring work paused there by the owner (mat test and front-camera thickness waiting).

### 2026-12-22 · Finger heights from LiDAR (not taken)

Finger heights from LiDAR, tried 2026-12-22 and **not taken**: instead of the fixed 8 mm (`FH`), the height of each
finger was read from the volume under it, and hand length became that of the finger stretched. On simulated hands the
length error fell from 1.8 to 0.6 mm, but on the owner's 26 scans of the current app it grew from 0.91 to 1.16 mm
(mean size against tape; worse in 20 of 26). The fingertip height is noise on a real hand: below the table in 46% of
the frames, scan medians from -9 to +12 mm for the same hand. Taking the hand's edge where the colour changes fastest
(instead of half way) made the same scans 0.91 to 0.99 mm and every finger 0.2-0.4 mm wider (`CIRC_K` would need a new
fit); its effect on a light table is not known, there are hardly any scans on one.

### 2026-12-21 · Webcam and card on a real webcam (paused)

Webcam + card, first try with the owner's real webcam (2026-12-21): **not usable yet; paused by the owner.** The
camera opens, but no frame ever passed the checks, so there is no measurement. Fixed on the way: the page tracked
the left hand pressing the card (#7, MediaPipe handedness) and kept frames with the card lying across or the wrist
out of view (#6). Still failing: a card with a busy back (stickers) is not found, or an inner print edge is taken
for the card's edge so it reads as lying across; the owner naturally holds the card across; the hand too close
(fingertips or wrist off the picture); the webcam tilted up at the ceiling; the palm dark with the light behind.
To resume: branch `mos/webcam-debug-frames` (not merged) adds "บันทึกภาพไว้ให้ตรวจ", which saves the last 24
refused frames with the reason; tune `findCard` on such real frames; add a picture of the pose. The test images and
the fake-camera video were deleted (Recycle Bin) at the owner's request.

### 2026-12-20 · Webcam and card on drawn cards

Webcam + card (2026-12-20, `tests/test_card.py`, drawn card on 48 frames of the owner's 14 latest LiDAR scans, hand
on the table): card found in 48/48, corners within 0.4 px, card plane within 0.3 mm and 0.2° of LiDAR's palm surface.
Against LiDAR on the same frames: with the true palm thickness, length +0.04 ± 0.23 mm, width −0.01 ± 0.01; with
`CARD_PALM_T` 30 mm, length +0.38 ± 0.52, width +0.15 ± 0.27; with a focal length 5% off (70° guessed for 67°),
length +0.65 ± 0.53, width +0.54 ± 0.28. `CREASE_H_NO_DEPTH` (42) and `CARD_PALM_T` (30) come from these same
scans (one hand), so this is a best case: a real card (bent, half covered), a raised hand, a webcam's image and
light, and an unknown focal length will add error. A card lying across the palm hardly fits between the crease and
the knuckles (and cut the wrist off the hand mask), so the page asks for it upright. No real webcam scan yet.

### 2026-12-17 · The printed mat

Mat (2026-12-17, simulated scan only): read in 15/15 frames, camera position within 0.06–0.94 mm of the truth,
table plane within 0.13° and 0.2 mm of LiDAR. Not yet tried on a photo of the printed mat.

### 2026-12-23 · Finger segments

Finger segments (2026-12-23, E4-05; 48 real scans, seeded: every earlier value exactly as before, about 1% slower):

- Vision's finger joints are no joints to bend a 3D hand at: they lie 4-5 mm nearer the palm than the finger creases
  (1 to 11) and up to 6 mm to one side. The creases on the palm side are clear, found in every palm-up scan, the same
  within 0.1-0.6 mm between frames; the segments use them (blue lines in the result picture). Between the owner's scans
  the middle segment has sd 0.4-0.8 mm, the end segment 0.9-1.6, the first (it holds the tracked knuckle) 0.9-1.6;
  the widths along the finger 0.2-0.6 for the most part.
- From crease to joint: published averages, `JOINT_PAST_CREASE`; the end joint may be off by about 3 mm. Not checked
  on a real bent finger yet. The thumb has no segments yet (it lies on its side).

### 2026-12-23 · Long fingernails

Long fingernails (2026-12-23) were measured as finger: hand length came out 3-4 mm too long, the index finger 5-6. With
the palm up `fleshEnd` now ends the finger where the skin's redness ends, when the outline goes 1 mm or more past it
(`NAIL_MIN`); the note on the result page then says so. On the 44 scans without long nails hand length and width are
exactly as before (one little finger -0.3 mm, one thumb +0.1). The two 3-round scans with long nails (2026-12-22
10-30-28, 11-04-38) differed by 1.2 mm in hand length and now by 0.2. No tape value for that hand yet. Nails painted
red or pink counted as finger until version 21; on a pale table the outline often leaves the nail out by itself.

### What works

Works: Vision tracking + live guidance; crease detection on palm-up scans; width-based circumference
(`CIRC_K = 0.99`, fitted on the owner's tape values; within ~1.5 mm on 3 of 4 fingers, middle finger 4–5 mm low on every scan).

### Where the wrist crease is looked for

Wrist crease: search runs 40 mm back from the tracker's wrist point (it drifts 2–3 cm into the palm in dim light).
Palm-up scans without enough crease frames show no hand length instead of a too-short one.
