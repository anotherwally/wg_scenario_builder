# Field Orders: Bolt Action & Konflikt '47

A small static web app for setting up **Battle Scenarios** and keeping score in two-player games of
**Bolt Action** (3rd ed.) and **Konflikt '47** (2nd ed.). It's built for phones. It needs no build
step and no server code, so it runs as-is on GitHub Pages.

**Live site: <https://fieldorders.anotherwally.dev>**

> Unofficial, non-commercial fan-made tool. Not affiliated with Warlord Games. All rights to the Bolt Action and
> Konflikt '47 rules text belong to Warlord Games Ltd; it comes from the rulebooks of those games.

## What it does

| Tab | Purpose |
| --- | --- |
| **Scenario** | Pick or roll (D6) the **victory conditions**, **deployment zones** and **deployment type**. A table map shows the zones, the objective markers and the player names. Each option shows a short summary, and you can expand it to read the full rules. |
| **Battle** | Turn counter (6 turns, with the roll for turn 7), VP for both players with quick-score buttons from the chosen victory conditions, a **kill counter** per player, a battle log with undo, and the final result. Drawn games show the rulebook's optional **kills tie-breaker**: 2 or more kills ahead is a winning draw. |
| **Rules** | Reference for the current battle and the general rules, with a **Summary / Full** toggle. |

- Switch between **BA** and **K47** in the top bar. Each system remembers its own scenario picks.
- Bolt Action has two **scenario sets**, chosen in the burger menu. **Standard Scenarios** (the default) are the
  rulebook's roll-or-pick tables, easy to set up and tied to the rulebook. The **Commander's Compendium** is
  ten fixed tournament missions: pick one, or roll a D10 (1 Seek & Destroy, 2 Key Positions, 3 Breakthrough,
  4 Sectors, 5 Pin Grid, 6 Tick-tack-toe, 7 Timely Objectives, 8 Heartbreak Ridge, 9 Shifting Priorities,
  10 Secret Missions). A 3 selects Breakthrough on Long Edges; the players then roll their own D6 for
  deployment and, on a 4–6, switch to Breakthrough (Quarters). The Rules tab adds the Compendium's
  guidelines, optional rules, standard terrain and FAQ. Each set remembers its own picks.
- Pick a **table size** in the burger menu: **6' × 4'** (standard), **4' × 4'** or **3' × 3'**. Each system remembers
  its own. The maps are redrawn for the table, a reminder under the map says what changes, and the Rules tab adds
  a Table size card:

  | | 4' × 4' | 3' × 3' |
  | --- | --- | --- |
  | Bolt Action | Distances as written (the rulebook only scales them at 3' wide or less). About 500 points. | Half scale, the rulebook's suggestion: every distance and range halved. The rules text shows distances already halved, with a dotted underline. |
  | Konflikt '47 | Distances as written. About 750 points (the rulebook asks for 1,000 or less). | Deployment 9" from the middle line or centre, as the rulebook's note says. Everything else as written. |

  Compendium maps keep their objectives at the same fractions of the table width (this app's adaptation, said so
  in the app).
- Pick **Auto**, **Light** or **Dark** under **Theme** in the burger menu. Auto follows the device's
  setting; the choice is saved with the rest of the app state.
- Player names, turn, VP and the log are saved in the browser's `localStorage` on the device. A reload,
  a closed tab or a locked phone won't lose the game. **New game** resets everything except the names.
- Once loaded, the app works offline thanks to a service worker. You can add it to the home screen.

## Project layout

```
index.html              App shell and the inline SVG icon sprite
css/styles.css          All styles (colour tokens at the top, light and dark)
js/app.js               Rendering and actions
js/state.js             localStorage save and load
js/diagram.js           Table map (SVG) built from JSON
js/text.js              Escaping and the mini-markup for rule text
data/systems.json       List of game systems
data/bolt-action.json   Bolt Action scenario rules (the "Standard Scenarios" set)
data/bolt-action-compendium.json  Bolt Action "Commander's Compendium" set: missions and reference cards
data/konflikt-47.json   Konflikt '47 scenario rules
rules-text/import.py    Puts pasted rulebook text into a data file (see About the rules text)
downloads/              Our own PDFs offered for download (listed in data/systems.json)
assets/                 App icons
sw.js                   Offline cache
manifest.webmanifest    Home-screen app details
.github/workflows/      Deploys the site to GitHub Pages when a version tag is pushed
CNAME                   Custom domain record (ignored by the Actions deploy; see Hosting)
.nojekyll               Stops Jekyll on branch deploys (not needed by the Actions deploy)
```

## Run it locally

The app loads its JSON files with `fetch`, and browsers block that for `file://` pages. Serve the
folder over HTTP instead:

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765.

## Hosting

The site is served by **GitHub Pages** at the custom domain **`fieldorders.anotherwally.dev`**. What is
live is the **most recently deployed version tag** (`v*`), not the tip of `main`. Pushing a tag runs
[`.github/workflows/pages.yml`](.github/workflows/pages.yml), which checks out that tag and publishes
it. Pushes to `main` do not deploy, and the workflow refuses any tag whose commit isn't on `main`. The
old address, `https://anotherwally.github.io/wg_scenario_builder/`, redirects to the custom domain.

### Releasing a new version

Merge your changes to `main`, then tag the merge commit and push the tag:

```bash
git checkout main && git pull --ff-only
git tag v1.2.3
git push origin v1.2.3
```

The **Actions** tab shows the deploy, and the site updates within a minute or two of it finishing.
Use `vMAJOR.MINOR.PATCH` names. Any tag that starts with `v` starts the workflow, except pre-release tags
(see below). Create tags only from commits on `main` that already contain the workflow file:

- A tag on a commit that isn't in `main`'s history, such as one on an unmerged feature branch, starts the
  workflow but fails at its first check. Nothing is published, and the run's error says why.
- A tag on a commit from before the workflow existed has nothing to run, so it won't deploy.

**Pre-releases don't deploy.** A tag with a hyphen, such as `v1.3.0-rc.1` or `v1.3.0-beta`, counts as a
pre-release. The workflow ignores it, so no run appears in the Actions tab and the site doesn't change.
This goes by the tag name, not by the *Set as pre-release* checkbox on a GitHub release. A tag named
`v1.3.0` deploys even if you tick the box, and a hyphenated tag never deploys even if you don't. When
you're ready to ship, tag the same commit with the plain name, `v1.3.0`.

### Rolling back a bad release

The live site is whichever tag the workflow deployed **most recently**. There is no "highest version wins"
rule, so a rollback is just a deploy of known-good code. You don't need to touch `main` first, so you can
recover quickly and fix the code afterwards.

**Option 1: re-run the last good deploy (fastest)**

1. Open the **Actions** tab and find the successful run for the last good tag.
2. Click **Re-run all jobs**.

This checks out that tag again and publishes it over the broken release. It needs the tag to still exist
and the run to be recent. GitHub allows re-runs for about 30 days after the original run.

**Option 2: tag known-good code with a new version**

This works at any time, even when the old run is gone. If `v1.2.3` is the broken release:

```bash
git tag v1.2.4 <good-commit-sha>
git push origin v1.2.4
```

Or revert the bad change in a PR to `main` and tag the revert. The good commit must be on `main` and
already contain the workflow file, or the tag won't deploy.

Leave the broken tag where it is. Deleting or moving tags makes the history hard to follow.

**What visitors see.** The service worker (`sw.js`) fetches from the network first, so online visitors
get the rolled-back version on their next load. Offline visitors keep their cached copy until they are
back online. A hard refresh clears anything that looks stale.

### One-time GitHub setup

Do these in the repo's **Settings** before pushing the first tag:

1. **Pages → Build and deployment → Source:** choose **GitHub Actions**.
2. **Environments → `github-pages` → Deployment branches and tags:** add a **tag** rule `v*`. The
   environment starts out allowing only the default branch, so without this rule a tag deploy fails with
   *"Tag is not allowed to deploy to github-pages due to environment protection rules"*. Remove the
   `main` rule to make tags the only way to deploy.
3. **Pages → Custom domain:** confirm it still says `fieldorders.anotherwally.dev` (re-enter it if it was
   cleared) and that **Enforce HTTPS** is on.

### How the custom domain is set up

| Where | Setting |
| --- | --- |
| GitHub repo → **Settings → Pages** | Source: *GitHub Actions*. Custom domain: `fieldorders.anotherwally.dev`. **Enforce HTTPS** on. |
| `CNAME` file in the repo root | `fieldorders.anotherwally.dev`. The Actions deploy ignores this file, and the domain comes from the Pages setting above. It is kept so the domain is recorded in the repo and a switch back to branch deploys keeps working. |
| Cloudflare DNS for `anotherwally.dev` | `CNAME` record: name `fieldorders`, target `anotherwally.github.io`, proxy **DNS only** (grey cloud). |
| Cloudflare DNS for `anotherwally.dev` | `TXT` record `_github-pages-challenge-anotherwally` with the code from GitHub **account** Settings → Pages. This verifies the domain so nobody else can claim its subdomains for their own Pages site. Leave it in place. |

Notes:

- Keep the Cloudflare proxy **off** for the `fieldorders` record. With the orange cloud on, GitHub can't
  check the domain or renew its HTTPS certificate.
- `.dev` domains only work over HTTPS. GitHub issues and renews the certificate automatically.
- With the Actions deploy, changing the custom domain in the GitHub settings does not commit a `CNAME`
  file. Update the file by hand if you want the repo to keep matching.

### Traffic analytics

Visits are counted with **Cloudflare Web Analytics**, which is free and doesn't collect visitors' personal
data. It runs from one `<script>` at the bottom of [`index.html`](index.html). The site token in that tag is
public and safe to commit. Read the numbers in the Cloudflare dashboard under **Analytics & Logs → Web
Analytics**, site `fieldorders.anotherwally.dev`.

- The DNS record stays **DNS only**. Cloudflare's automatic setup needs the proxy, so the script is added by
  hand instead. Don't turn the orange cloud on to get it (see the note above).
- Treat the numbers as estimates. Dashboard figures are sampled, and ad blockers (Brave, Adblock Plus, the
  DuckDuckGo extension) block the script, so real traffic is higher than what shows. A visit made offline
  isn't counted, since the script can't load.
- It counts page views, referrers, countries and devices. It can't count custom events, such as which
  scenario was rolled.
- Cloudflare keeps raw data for 7 days, then aggregates it. The dashboard looks back about 6 months.
- A change to this script only goes live when you push a new `v*` tag, like any other change.

### Publishing a copy elsewhere

1. Push this folder to a GitHub repository. GitHub Free needs a public repository for Pages.
2. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
3. Add the `v*` tag rule to the `github-pages` environment (see *One-time GitHub setup* above).
4. Delete or replace the `CNAME` file so your copy doesn't point at `fieldorders.anotherwally.dev`.
5. Remove the Cloudflare Web Analytics `<script>` at the bottom of `index.html`, or swap in your own site
   token. Without that, your copy tries to report to this site's dashboard.
6. Push a version tag such as `v1.0.0`. The app is then live at `https://<user>.github.io/<repo>/`, or at
   your own domain if you set one in **Settings → Pages**.

All paths are relative, so the app works both from a project sub-path and at the root of a custom domain.
The workflow publishes everything in the repo root except hidden files, `rules-text/` and this README.

## Editing the rules data

Each game system has one JSON file. The app is fully data-driven: add, remove or rename options and the
UI follows.

```jsonc
{
  "id": "bolt-action",
  "name": "Bolt Action",
  "edition": "Third Edition",
  "status": "verified",           // anything else (e.g. "review") shows statusNote as a dismissible banner
  "statusNote": "…",
  "source": { "book": "Bolt Action Third Edition rulebook", "pages": "162–174",
              "rights": "Warlord Games Ltd" },   // rights holder, cited on the Rules tab (required for Warlord Games text)
  "table": { "width": 72, "height": 48, "label": "6' × 4' table" },   // inches; used only when systems.json lists no "tables"
  "game": {
    "turns": 6,
    "extraTurn": { "die": 6, "on": 4, "turns": 1, "summary": "…" },  // omit to disable
    "tiebreak": { "margin": 2, "page": 168, "summary": "…" }          // kills tie-breaker for draws; omit to hide the kill counter
  },
  "categories": [                 // the three scenario tables
    {
      "id": "victory", "name": "Victory Conditions", "shortName": "Victory",
      "icon": "target",           // any i-* symbol in index.html: target, map, deploy, dice, flag, book, clock, info, trophy
      "die": 6,                   // sides of the die for this table (Commander's Compendium: 10)
      "rollable": false,          // optional: hide the dice buttons (nothing to roll; pick only)
      "options": [
        {
          "id": "top-secret",
          "name": "Top Secret",
          "roll": [4],            // die results that select this option (e.g. [1,2,3]); omit = choose by agreement only.
                                  // Options may share a result: the first one listed is picked (Compendium Breakthrough)
          "rollNote": "…",        // shown after a roll lands on this option, in the toast and the card (what to roll next)
          "page": 165,            // rulebook page, shown as "p. 165"
          "summary": "Short version shown by default.",
          "full": [               // full version: one entry per line
            "A plain paragraph.",
            "## A sub-heading",
            "- A bullet point with **bold** text"
          ],
          "scoring": [            // quick-score buttons on the Battle tab
            { "label": "Briefcase carried off table (wins)", "points": 1, "endsGame": true }
          ],
          "winMargin": 1,         // lead needed to win; less is a draw (Seek and Destroy uses 2)
          "drawUnlessEnded": true, // only a game-ending score button wins; otherwise a draw whatever the VP say (Top Secret)
          "scoreUnit": "VP",      // label on the score counter, e.g. "Obj" for Key Positions
          "killVP": 1,            // VP added per kill on the kill counter (Seek and Destroy, Grand Tactical)
          "killsPerVP": 2,        // kills needed per "killVP" award (default 1; Tick-tack-toe: 1 VP per 2 kills)
          "tiebreak": false,      // turn the kills tie-breaker off (Seek and Destroy, which already scores kills)
          "excludes": ["fog-of-war"],  // option ids in other tables this rules out (re-rolled)
          "markers": [ { "x": "W/2", "y": "H/2", "label": "Briefcase", "ring": 12 } ],  // map marker + no-deploy ring
          "sizes": {              // optional: changes for one table size (ids from "tables" in systems.json)
            "3x3": { "replace": [["more than 12\" from", "more than 9\" from"]] }  // [from, to] in summary and full text
          }                       // other fields set here (e.g. "summary") replace the option's own
        }
      ]
    }
  ],
  "general": [ { "id": "game-length", "name": "Game length", "icon": "clock", "summary": "…", "full": ["…"] } ]
  // "general" cards can carry a "group" ("Guidelines for Orderly Play"): the Rules tab then shows one
  // heading per group instead of the single "General rules" heading.
}
```

Other optional top-level keys: `"emptyMapText"` (text on the empty map, default "Choose deployment zones") and
`"verbatim"` inside `source`, which changes the Rules tab's "Rules paraphrased from…" note. `true` means everything
is as written. `"full"` means only the `full` texts are, with paraphrased summaries; if `rights` is set too, each
expanded "Full rules" block on the Scenario tab also shows the credit.

**Deployment zone maps.** A deployment-zone option can carry a `diagram`, drawn on the table in inches. The same
map has to fit every table size, so a coordinate is either a number (inches) or a short formula using `W` and `H`
(the table's width and height), `D` (the distance scale: 1, or 0.5 at half scale) and `G` (the deployment gap,
12" scaled for the table). Formulas take `+ - * / ( )` and nothing else.

The three standard maps are built in, as a `layout`. They draw the zones, the middle lines and the gap
measurements for whatever table is chosen:

```json
"diagram": { "layout": "long-edges" }       // also "quarters" and "sectors" (Quarters with two neutral zones)
```

Long Edges takes `"midLabel": false` (no "Table middle line" label), `"dimX": "W-D*6"` (where the gap
measurements go; default `"W*5/6"`) and `"gapDims": false` (no gap measurements). Anything else goes in
`shapes`, `lines` and `dims`, added on top of the layout. `side` is `"a"` (player 1), `"b"` (player 2) or `"none"`
(a no-deployment area drawn on top):

```json
"diagram": {
  "layout": "long-edges",
  "shapes": [ { "type": "polygon", "side": "none", "points": [[0, "H"], ["W/3", "H"], [0, "H/2"]] } ],
  "lines": [ { "x1": "D*12", "y1": "D*12", "x2": "W-D*12", "y2": "D*12", "label": "Place objective" } ],
  "dims": [ { "x1": "W/2", "y1": "H/2+D*5", "x2": "W*3/4", "y2": "H/2+D*5" } ]
}
```

A `dims` line without a `label` shows its own length (`12"`, `9"`, `4½"`). A marker's `ring` is a rules distance,
scaled like any other. In JSON, write inches as `12\"` (escaped quote).

**Table sizes.** List them under the system in `data/systems.json`. The first one is the standard size:

```json
"tables": [
  { "id": "6x4", "name": "6' × 4'", "width": 72, "height": 48, "page": 162,
    "description": "Standard table · 1,000 points", "summary": "…" },
  { "id": "3x3", "name": "3' × 3'", "width": 36, "height": 36,
    "scale": 0.5,          // every distance and range halved: maps, and the inch figures in the rules text
    "zoneScale": 0.75,     // instead, only the deployment gap (Konflikt '47: 9" on 3' × 3'); default = scale
    "description": "…",   // under the switch in the menu
    "note": "…",          // reminder under the map on the Scenario tab
    "summary": "…", "full": ["…"] }   // the Table size card on the Rules tab (never scaled)
]
```

With `scale`, the rules text shows every inch figure scaled, marked with a dotted underline and the written value
in its title. Sizes of things stay as they are: figures followed by "diameter", "template", "gap", "round" or
"x 6"" (a footprint). A system without `tables` uses its data file's `table` and shows no size switch.

**Adding another game system:** copy one of the data files, change its `id` and `name`, and add an
entry to `data/systems.json`. To give it its own colours, add a `:root[data-system="<id>"]` block in
`css/styles.css`.

**Scenario sets.** A system can offer several scenario sets, each its own data file with its own picks. List
them under the system in `data/systems.json`. The first one is the default:

```json
{ "id": "bolt-action", "name": "Bolt Action", "shortName": "BA", "file": "data/bolt-action.json",
  "sets": [
    { "id": "standard",   "name": "Standard Scenarios",     "description": "…", "file": "data/bolt-action.json" },
    { "id": "compendium", "name": "Commander's Compendium", "description": "…", "file": "data/bolt-action-compendium.json" }
  ] }
```

Each set's file needs its own `id` (picks and dismissed notices are saved under it). A system with no `sets`
list works as before from its `file`, and its menu shows no set switch.

After changing which files exist, bump `CACHE` in `sw.js` and update its `CORE` list.

## Offering PDFs for download

The burger button at the top left opens a side menu with the scenario set switch (when the game system has
several sets), the table size switch, the Auto / Light / Dark theme switch and a link for each PDF. The button is always shown, because
of the theme switch. The "Downloads" group only appears when `data/systems.json` lists at least one PDF that
applies to the current game system.

1. Put the PDF in `downloads/`. Only publish your own work here. `.gitignore` blocks `*.pdf` everywhere
   else on purpose (no rulebooks or other copyrighted material), with an exception for `downloads/`.
2. Add an entry to the `downloads` list in `data/systems.json`:

   ```json
   "downloads": [
     {
       "title": "Quick reference sheet",
       "description": "One page, print it double-sided.",
       "file": "downloads/quick-reference.pdf",
       "systems": ["bolt-action"]
     }
   ]
   ```

   `description` is optional. Leave out `systems` to show the PDF for every game system. Add `"sets": ["compendium"]` (scenario set ids from `sets` in the same file) to show it only while one of those sets is active.
3. Release as usual (see Hosting). The deploy copies the whole `downloads/` folder.

A PDF is cached for offline use the first time someone opens it online. To have it available offline from
the first visit, add its path to `CORE` in `sw.js` and bump `CACHE`. Keep files small, since people open them
on phones at venues.

## About the rules text

The bundled rules come from the battle-scenario chapters of the **Bolt Action Third Edition** rulebook
(pp. 162–174) and the **Konflikt '47 Second Edition** rulebook (pp. 142–153). Each option and general rule
carries its page number. What each file contains:

| | Summary | Full |
| --- | --- | --- |
| Bolt Action | Paraphrased | Official wording |
| Konflikt '47 | Paraphrased | Official wording |

Both files have been checked against the books and are marked
`"status": "verified"`, so the app shows no notice. If you make big changes to a file, set its status back
to `"review"` to show its `statusNote` until it's been checked again.

Main differences between the two systems, reflected in the data:

| | Bolt Action | Konflikt '47 |
| --- | --- | --- |
| Standard game | 1,000 points | 1,500 points |
| Who declares reserves first | Higher roller | Lower roller |
| Fog of War reserves | At least half, rounded up. Reserves enter from any edge | Up to half, rounded down. Any edge except the one the last enemy reserve used that turn |
| Demolition | 4+ roll per unit within 3"; deploy more than 18" from enemy base | Automatic with a model within 3"; deploy more than 12" from enemy base |
| Key Positions | Objectives can't be doubled up | Markers that can't be placed legally stack up and count as two |
| Capturing objectives | Unit ends its *activation* within 3" | Unit ends its *movement* within 3" |

**Using the rulebook text.** Warlord Games has said (December 2026) that this tool may use its rulebook text as
is, for both Bolt Action and Konflikt '47, on these conditions:

- **Cite it.** State that the rights to the text belong to Warlord Games Ltd and which rulebook it's from. The
  Rules tab does this from `source.book` and `source.rights`, so keep both set.
- **Keep it non-commercial.** The tool can't be part of a commercial platform, such as a third-party paid app or
  website.

**Summaries stay paraphrased**, because they're quicker to read during a game. The `full` texts carry the
official wording. To correct them, or to import the text again, for `bolt-action` or `konflikt-47`:

1. Run `python3 rules-text/import.py bolt-action`. The first run creates `rules-text/bolt-action.txt`, with one
   section per rule and its page number.
2. Paste the rulebook text into each section. The top of the file explains how to mark headings, bullets and bold.
3. Run the same command again. It replaces only the `full` texts and sets `"verbatim": "full"`. If any section is
   still empty, it lists those and changes nothing. It also lists words that were split by a hyphen, to check by eye.

A data file without `"verbatim": "full"` still has paraphrased `full` texts. The pasted `.txt` files are ignored by
git. The permission covers the rules text only, so the rulebook PDFs themselves still stay out of the repo.

`data/bolt-action-compendium.json` is separate. It reproduces the community-written **Commander's
Compendium** (v1.01, by Bo Mortensen & David Hesselfeldt), whose "How to use this compendium" page invites
readers to copy, adapt and integrate its content. It is shown as written (only obvious typos fixed), with the
authors credited on the Rules tab. It paraphrases nothing from the Warlord Games rulebook. The D10 mission roll
(the `roll`, `rollNote` and `die` values) is this app's own addition, not part of the Compendium.
