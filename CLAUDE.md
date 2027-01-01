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

## Where things are

| Path | What | Notes on every file |
|---|---|---|
| `web/` | `measure/` the calculation, shared by every platform (`measure.js` first) · `hand3d/` the 3D hand · `fit/` the try-on with a mouse · `site/` the pages' own scripts and styles · `vendor/` libraries, unchanged | `web/CLAUDE.md` |
| `index.html`, `hand3d.html`, `webcam.html` | The web pages (GitHub Pages). They stay at the root: their addresses are in use | `web/CLAUDE.md` |
| `ios/` | `HandMatch/` the app for everyone · `HandMatchDev/` the team's app (Xcode target `HandMeasure`) · `Shared/` scanner, results and engine of both · `Tests/` | `ios/CLAUDE.md` |
| `tools/` | Makes something: the apps' pages (`make_engine.py`), the printed mat, icons, the prototype · `lab/` trials and comparisons on real scans | `tools/CLAUDE.md` |
| `tests/` | The checks, most of them on made-up hands and offline | `tests/CLAUDE.md` |
| `mat/` | Printable A4 mat with markers. Never change a printed layout without bumping its version | `tools/CLAUDE.md` |
| `docs/` | `PLAN-TH.md` plan and status · `VERSIONS-TH.md` every version with its errors · `HISTORY.md` what was tried and what came out · guides for the owner | `docs/README.md` |
| `models/` | 3D models. `models/README.md`: units (glTF metres), axes (+Y up, +Z to the mouse's front), origin (centre of the base, on the table), size check against `spec.json` within 1 mm, no brand logos, `.blend` files stay in the team's Drive (git-ignored). `models/mouse/<slug>/`: one folder per mouse with `model.glb`, `spec.json`, `README.md` (beast-x-v2 and beast-x-mini-v2: ไมร่า; g-pro-x-superlight and viper-v3-pro: บุ้งกี๋). | `models/README.md` |
| `planning/` | Scrum planning (the professor asked for sprints and a Product Backlog): `BRIEF.md` (project, team, status, constraints; keep it current), `make_backlog_xlsx.py` (the bots' files in `planning/out/` → `Product Backlog.xlsx`, needs openpyxl). The planning bots themselves (roles, order, models, Hermes setup) are the owner's private setup, kept on his own PCs outside this public repo on purpose (2026-12-22): never add them to the repo or describe them here. | |
| `scans/`, `ipa/` | The owner's scans and tape values (`scans/tape.txt`: date, result key, mm). Git-ignored. `ipa/`: downloaded app files, git-ignored too | |
| `AGENTS.md`, `CONTRIBUTING-TH.md` | For every AI agent on any teammate's machine; the team's guide in Thai | |

Every folder has a `README.md` in Thai, one line per file, for people; its `CLAUDE.md` holds the details and is read by itself when you open a file there. **A new file gets a line in
both.** Nothing is explained here that belongs there: this file is read at the start of every session.

**Built, never edited by hand:** `ios/Shared/engine.html`, `ios/HandMatchDev/hand3d.html`, `ios/HandMatch/fit.html`, and the result section in `webcam.html`. Run
`python tools/make_engine.py` after every change in `web/`, in `mat/` or to the result section of `index.html`.

## Platforms and branches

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
1. Change `web/measure/measure.js` (measuring) and/or `ios/Shared/*.swift` (app).
2. `python tools/make_engine.py`, then `python tools/lab/compare_scans.py` (every scan in `scans/`, `main` against the
   change); `python tests/test_engine.py scans/<scan>` for the details of one scan. Which check in `tests/` covers what: `tests/README.md`.
3. Commit and push the branch (ask the owner before pushing). There is no Mac: Swift compiles only in GitHub Actions,
   which builds on a push to **any** branch that touches `ios/**` (`gh run list -b <branch> -L 3`,
   `gh run view <id> --log-failed`), so the owner tests the branch's IPA before anything is merged.
   **Every app file handed to the owner gets its own version number** (owner, 2026-12-23): `VERSION` in `web/measure/measure.js` is
   the only place to set it (`make_engine.py` copies it into `ios/project.yml`; the app shows it on the home screen, next to
   every result and in the scan's `manifest.json` as `app`). First number up when measured values change, second when only
   the rest of the app does. Add its row to `docs/VERSIONS-TH.md` with the errors from `tools/lab/compare_versions.py`,
   and its entry at the top of "Versions" in `docs/HISTORY.md`. Before
   picking a number look at the other branches' tables too: several chats build app files.
4. Download the IPA: `gh run download <run-id> -n HandMeasure-ipa -D ipa/v<version>`. When the task works: `gh pr create`
   (title starts with the backlog id; body: what changed, how it was tested, the acceptance criteria met), have Hermes
   review it, and merge with squash only when the owner says so.
5. The owner installs it with Sideloadly and scans. You cannot do these two steps.

## What the owner has decided

These stand until he says otherwise. The words behind them are in `docs/HISTORY.md`, under the version or date given.

- **Hand length is what a tape laid on the skin reads** (2026-12-23), measured to the first wrist crease.
- **Nothing is compared with the person's other scans**, in no version: accuracy has to come from the calculation (version 31). Do not bring that back.
- **Three rounds, and the hand stays where it is** (version 29.2). Fewer rounds were not wanted.
- **Finger thickness comes from the camera alone**: no tape, no paper strip (2026-12-19). From version 33 on it is worked out from the width, without an extra step; five poses, the leaning phone and the front camera were no better.
- **The base of a finger is measured 1 cm above the web**, the thumb's too (version 24). Finger length for a ruler goes to the last fold at the base; of two folds the one nearest the palm counts (version 26).
- **The 3D hand rests on the scan**; only what is missing is filled in. "Real" means proportions and form, not skin: one plain colour, no pictures of the scan's skin (2026-12-27).
- **Hand Match keeps no names, no history and no errors**: only the last hand's sizes, and the pictures are deleted after measuring (2026-12-29). All that is in Hand Match Dev.
- **Measuring from photos needs the sheet of A4** (version 30).
- **The buttons on the camera screen sit at the bottom left**: he holds the phone in the left hand.
- **On hold:** webcam and card (2026-12-21), the printed mat and the front camera (2026-12-19).

## Rules

- **Never commit scans, photos or the owner's measurements**: the repo is public and scans show a real hand.
- Never ask for, type or store Apple ID / GitHub passwords or codes; the owner signs in himself.
- The app is signed with a free Apple ID: it stops opening 7 days after each install and must be reinstalled.
- **New measuring goes into Hand Match Dev first** (owner, 2027-01-01: "แก้แค่แอป dev พอ ถ้าจะให้แอปจริงใช้ผมจะสั่งเอง"); Hand Match, the app for everyone, gets it when the owner says so. That was said for everything up to
  Dev 37 on 2027-01-02 ("เอาversion dev 37 เข้าเลย เอาเข้าแอปจริงด้วย"): from 37.1 both measure alike, so a later change that is only for Dev needs a switch of its own again: `DEV` in `measure.js` (from version 39, `HandMatchDev` in `ios/project.yml`).
- Keep changes small and test each one on real scans; say plainly what got better or worse.

## Where it stands

The newest version is the first entry under "Versions" in `docs/HISTORY.md`; what is still open is at the top of that file. **Read both before changing how something is measured**, and search the file
for the name you are about to change: it says what was already tried and dropped. Tasks and their status: `docs/PLAN-TH.md`.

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
