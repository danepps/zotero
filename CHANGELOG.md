# Changelog

Release notes for the plugins in this repo. Versions are per-plugin; the
prefix in each section header identifies which plugin shipped.

## bluebook-citations-fixer

### Unreleased — 2.0 branch

- **Merged 1.3.4 and 1.3.5.** All fixes from both releases are in this branch.
  Teardown now deletes a diagnostic wrapper it placed over an inherited field
  method instead of assigning the saved function back, which pinned a copy on
  `CitationField.prototype` that hid the next instance's `setText` patch until
  restart. Startup also removes that leftover from earlier builds.

- **Author-threshold consistency and status.** Subsequent citations cannot use
  a higher threshold or retain more names than first citations when an override
  is active. Settings disables higher options, preserves saved preferences,
  and displays current override failures without keeping obsolete warnings.
- **Independent style-change gate.** Main-style repair and updates continue
  when optional author-override setup fails. The shared command barrier
  preserves pending work across upgrades and cancels queued preference resets
  during application shutdown.
- **Engine performance and cleanup.** Reuse transformed XML for unchanged
  Style instances and settings; reread after replacement or mode changes.
  Repeated wrapper teardown no longer reports false foreign-patch warnings.

- **Release scope.** The terminal-period Word macro is deferred from 2.0.
  Its source is retained for possible later work; it is not a release asset.

- **Release-review fixes.** Style updates now wait for Zotero’s asynchronous
  document-engine rebuilds before admitting new citation commands, including
  during disable and upgrade. Automatic repair and Settings installs preserve
  conflicting legacy/custom styles and files. Style identity and revision checks
  parse actual CSL metadata rather than matching XML comments.

- **Style-update coordination.** Style installations and author-threshold changes
  now wait for active citation commands and keep new commands waiting until
  engine changes finish. The protection survives disable and upgrade; failed
  installations release waiting commands.

- **Automatic main-style installation and repair.** Each startup checks for
  the Epps main style and silently installs it if missing. Verified installs
  show a brief notice; failed or unverified installs show a warning and Settings
  status. Removed main styles are restored on the next startup. Experimental
  remains opt-in, and document style selections are preserved.

- **Configurable et-al thresholds.** Settings now offers independent first-citation/
  bibliography and subsequent-citation thresholds (3–11 authors), each with
  an installed-style-default option. The former single setting is retained for
  first citations; subsequent citations initially follow the style default. Applies to
  citations and bibliographies under the standard and experimental Epps styles
  in text, HTML, and RTF. Installed CSL files and the plugin's hereinafter /
  Break id. author prefixes are unchanged. Refresh an open document after
  changing the setting. Engine resets wait for an active document command.

### v1.3.5 — 2026-12-03

- **Duplicate year removed even when a parenthetical follows.** The
  year-as-volume and statute-name year fixes only fired when `(YYYY)` was the
  last thing in the cite, so `2010 Wis. L. Rev. 1 (2010) (noting X)` kept its
  year. The year is now removed whenever only parentheticals follow it.
- **Semicolons inside parentheticals no longer disable a footnote.** A
  multi-source citation containing `(noting X; arguing Y)` was split in the
  wrong places, failed its sanity check, and passed through with none of the
  plugin's fixes applied to any source in it.
- Plugin description and supported-version wording brought up to date.

### v1.3.4 — 2026-12-03

- **Disable or update after a delayed citation no longer breaks citation
  writes.** The diagnostic field instrumentation wrapped the `setText` that
  `CitationField` inherits from `Field`, and on shutdown assigned the saved
  function back as an own property. That pinned the old instance's wrapper on
  `CitationField.prototype`, where it called an original that shutdown had
  already cleared, so every later citation write threw until Zotero was
  restarted. Instrumentation now runs only with the `diag` pref on and is
  removed correctly, and startup deletes the leftover wrapper from 1.3.3 and
  earlier.
- **Delayed citations are rewritten when inserted.** The `setText` hook looked
  for the text `CSL_CITATION` in `field.getCode()`, which Zotero's own field
  wrapper never returns (it returns only the JSON), and a new delayed
  citation's field code is not written until after `setText` anyway. The hook
  now takes the live citation from `writeDelayedCitation` and runs the chain
  inside Zotero's delayed-styling wrapper.
- **`book-at` no longer adds ", at" to journal articles.** A title ending in a
  numeral that was also the tail of the first page (title "... Rule 11", first
  page 111) matched and turned `111, 125` into `111, at 125`.
- **"Break id." pincites.** The rewritten short form now reuses the pincite as
  rendered, so a range keeps its en dash and a page-plus-note pincite is not
  duplicated. A cite with a non-page locator label (`Id. § 5`) is left as
  rendered instead of becoming `supra note N, at 5 § 5`.
- **Curly apostrophes, completed.** Word-final possessives (`Regents'`),
  quoted phrases, name particles (`'t Hooft`) and case reporters now get the
  same typographic apostrophes citeproc renders (PR #30).
- One library lookup per cited item per update instead of one per citation;
  diagnostics log to the system temp directory on Windows.

### v1.3.3 — 2026-09-05

- **Curly apostrophes in author surnames.** v1.2.2 converted straight
  apostrophes (U+0027) to the typographic right single quotation mark
  (U+2019) in short titles, matching citeproc’s smart-quotes pass — but only
  in titles. Author surnames took the same path into the document and never
  got the same treatment: `BCF.cite.surnames` returned the CSL `family` field
  verbatim, so a surname like *O’Connor* was injected into a
  `[hereinafter ...]` bracket, a `supra` cite, or a "Break id." short form
  with a straight apostrophe, disagreeing with the U+2019 citeproc had
  already written into the rendered first cite. The conversion is now
  factored out as `BCF.cite.smartApostrophes` and applied by both
  `normalizeTitleMarkup` and `surnames`. Because `authorKey` buckets off
  `surnames`, ambiguity grouping also now survives a straight/curly mismatch
  between two library items for the same author.

### v1.3.2 — 2026-08-15

- **Hereinafter survives "Omit Author" on subsequent cites.** The
  subsequent-cite rewrite in `lib/features/hereinafter.js` located its
  insertion point by searching for `, supra note` — the comma that follows the
  author's surname. With Omit Author ticked, citeproc drops the author and
  renders a bare `supra note N`; the anchor missed and the cite lost both
  author *and* short title. A fallback now injects the short title directly
  before the bare `supra` (italic for articles, small caps for books),
  producing `Short Title, supra note N`. The fallback is gated on the cite's
  own `suppress-author` flag so an oddly-rendered authored cite can't pick up
  a stray title, and the insertion point is computed to land outside the
  italic group wrapping `supra` so the injected comma stays roman.

### v1.3.1 — 2026-07-26

- **Embedded italics in short titles render with flip-flop, not flattened.** A
  Short Title carrying `<i>`/`<em>` markup (e.g. "\<i>Katz\</i> as
  Originalism") previously had the tags stripped and the whole title rendered
  in uniform italics — or uniform small caps for books — in `[hereinafter ...]`
  brackets, supra injections, and "Break id." short forms. The marked span now
  flips to roman inside an italic title and stays italic inside a small-caps
  book title, matching how citeproc renders the full cite. New helpers:
  `BCF.cite.titleSegments`/`shortTitleRaw` (cite.js) and
  `BCF.rtf.italicTitle`/`smallCapsTitle` (rtf.js), shared by `hereinafter` and
  `id-suppress` via `hereinafter._titleFrag`. Output is byte-identical to the
  old path when a title has no markup, and `BCF.cite.shortTitle` remains the
  plain projection, so idempotency checks are unchanged.

### v1.3 — 2026-07-18

- **New rule: suppress the redundant statute year (Bluebook 12.3.2).** When a
  statute's name already ends in its year (e.g. "...Act of 2010, Pub. L. No.
  111-203 (2010)"), the trailing "(2010)" date parenthetical is now stripped.
  The strip fires only when the parenthetical year equals the four-digit year
  the name ends in, so a codified statute's code-edition year (e.g. "15 U.S.C.
  § 7201 (2018)") is left intact. Scope is the CSL `legislation` type (Zotero
  "Statute"). Implemented as a new `lib/features/statute-year.js` feature in the
  rewrite chain, running between `journal-volume-year` and `book-at`; like the
  journal volume/year rule it is local to a single cite and takes effect on
  insert.
- **Book-at fix: page-plus-note pincites.** `book-at`'s locator-acceptance
  check required a bare page or range (`94`, `94-96`), so a footnote pincite
  like `94 n.30` (Bluebook 3.2(b)) fell through to text-inference — which also
  couldn't reconstruct it — and the feature silently skipped the citation
  instead of inserting ", at". The check now requires only that the locator
  open on a digit; the downstream rewrite anchors solely on what follows the
  locator, so this is sufficient.

### v1.2.4 — 2026-06-18

- **Startup crash fix.** `lib/dialog.js`'s `TITLE` constant wrapped `"Id."` in
  unescaped straight double quotes, closing the string early and leaving `Id.`
  as a bare identifier. Zotero failed to load the plugin at startup with
  `SyntaxError: unexpected token: identifier`. The inner quotes are now escaped.

### v1.2.1 — 2026-06-11

Robustness fixes from a code review of the rewrite pipeline. No changes to the
citation rules themselves.

- **String-aware field-code parsing.** The `CSL_CITATION` JSON boundary scanner
  now tracks string/escape state, so an unmatched brace typed into a citation
  prefix or suffix (which JSON does not escape) can no longer truncate or
  overrun the parsed object and silently disable rewriting for that cite on the
  `setText` path.
- **Item-key URI handling.** A singular string `uri` is no longer indexed down
  to its first character, which would have collapsed unrelated sources onto one
  run-level key (corrupting citation counts, first-note lookup, ambiguity, and
  hereinafter eligibility).
- **Complete shutdown cleanup.** Uninstall no longer skips restoring the
  `execCommand`/session diagnostic patches when shutdown happens during the
  `Field.setText` patch-retry window.
- **`build.sh`** derives its default version from `manifest.json` instead of a
  hardcoded stale value.

### v1.2.0 — 2026-06-10

Bug-fix release from a full code review of the rewrite pipeline.

- **Epps Bluebook styles are hard-wired into the style gate.** The fixer now
  always runs under the Epps Bluebook style **and its experimental variant** —
  no configuration involved, so the plugin can never sit dormant under either
  (which is exactly what happened when the old single-ID pref only listed the
  main style).
- **Style-gate checkbox picker.** Settings → BB Citations Fixer now shows an
  "Apply under all citation styles" switch and a checkbox per citation style
  instead of a raw URL box. The Epps styles appear as always-on rows, the
  traditional **Bluebook Law Review** style is pinned as a first-class option,
  and every other installed style is listed below. The `styleID` pref now
  holds only the *extra* styles (space/comma/semicolon separated; the new
  `allStyles` bool pref replaces "empty pref = all styles"). Configured-but-
  not-installed IDs stay visible so they can't be silently dropped; if the
  picker ever fails to render, the raw style-ID input reappears as a
  fallback. On a machine missing the Epps styles (or Bluebook Law Review),
  those rows are marked "(not installed)" with a one-click **Install style**
  button, and the pane links to danepps.github.io/bluebook for manual
  installs — a missing style is otherwise harmless (the plugin just stays
  dormant until it's installed and selected).
- **Hereinafter bracket placement (Rule 4.2(b)).** `[hereinafter ...]` is now
  inserted *before* the cite's explanatory-parenthetical suffix instead of
  after it.
- **Faster refreshes on large documents.** While the prewrite pass has
  already rewritten every cluster for an update, the per-field `setText` hook
  short-circuits instead of re-running the chain (which cost a `getCode()`
  round trip to the word processor per field).
- **"Break id." keeps your suffix.** The id-suppress rewrite now replaces only
  the `Id. [at <pincite>]` span. A user-typed suffix on the flagged cite —
  e.g. an explanatory parenthetical `(discussing X)` — survives the rewrite
  instead of being silently dropped, and multi-pincites (`Id. at 12, 15`)
  come through whole.
- **"Break id." works for authorless sources.** Student notes and other
  unsigned pieces are now tracked in the first-note map and rewritten in the
  title-based form the Bluebook style itself uses for their supra cites:
  `<i>Short Title</i>, supra note N, at <loc>`.
- **Never `supra note 0`.** If note numbering is unavailable, the `Id.` is
  left in place (with the sentinel stripped) rather than pointing at a
  nonexistent note.
- **Output-format gate on the prewrite pass.** The `Session._updateDocument`
  prewrite pass now skips non-RTF sessions (Google Docs HTML, plain text),
  matching the `setText` hook — previously it could inject RTF fragments into
  HTML output.
- **RTF splice safety.** New `BCF.rtf.findPlainRange` / `plainIndexToRtf` /
  `repairGroups` helpers ensure rewrites that cut through formatting groups
  (e.g. a style that italicizes the comma before a pincite) can never emit
  unbalanced RTF that Word/LibreOffice would reject.
- **Lifecycle hygiene.** Delayed citations rebuild the per-run eligibility
  cache; the prewrite pass can no longer break document updates if it throws;
  diagnostic field wrappers are removed on shutdown; and a stale `setText`
  patch left by a failed unload is recovered instead of adopted.

### v1.1.0.1 — 2026-06-08

- **Style gate.** The fixer now reads the document's active CSL style (from the
  integration session's `data.style.styleID`, with fallbacks) and only runs its
  rewrite chain when that style matches a configured style ID. The new pref
  `extensions.bluebook-citations-fixer.styleID` **defaults to Dan Epps's
  Bluebook style** (`https://danepps.github.io/bluebook/BluebookDSEStyle.csl`),
  so out of the box the plugin stays completely dormant under every other style.
  - Matching is exact and applies to **both** hook paths (the `Field.setText`
    patch and the `Session._updateDocument` prewrite pass).
  - **Empty pref disables the gate** — rewrite under all styles, the prior
    behavior — and an **unreadable styleID fails open** (rewrite + diagnostic)
    so the plugin never silently stops working.
  - Surfaced in **Settings → Bluebook Citations Fixer → Style gate**.

### v1.0.0 — 2026-06-08

- **First stable release.** Promotes the 0.2.x line to 1.0 with no
  behavioral changes since v0.2.0 — the manual "Break id." toggle, the
  hereinafter / id-suppress / journal-volume-year / book-at feature chain,
  and the citation-dialog checkbox are all carried forward as-is.
- **Relicensed under the GNU General Public License v3 (GPLv3).** `COPYING.txt`
  now carries the full GPLv3 text (previously AGPLv3), and the Settings → About
  pane states the license.

### v0.2.0 — 2026-06-06

- **Manual "Break id." toggle.** A new checkbox in the citation dialog's
  bubble settings (under *Omit Author*) lets you flag a cite whose
  immediately preceding same-source citation is **hand-typed** — and
  therefore invisible to Zotero/citeproc, which then wrongly renders the
  cite as `Id.` When flagged, the plugin rewrites that wrong `Id.` into the
  correct Bluebook short form:
  - secondary sources → `Author, supra note N` (with italic *supra*;
    composes with the hereinafter rule, which inserts the short title when
    the author is ambiguous);
  - cases → `Short, Vol Reporter at Pincite` (short name italic, from the
    item's Short Title field or the full case name).
  The flag is stored as an invisible zero-width sentinel on the cite's
  prefix, so it round-trips across Refresh and document reopen. The `supra`
  target is resolved by the earliest note the source appears in, combining
  the item URI with an author+title signature so a duplicate library item or
  URI mismatch can't make a repeat cite point at itself. First-cite long
  forms, statutes, and cases missing the reporter/volume are detected, the
  sentinel stripped, and the text left untouched.

### v0.1.18 — 2026-06-06

- **Hereinafter options + Settings pane:** the "hereinafter" rule can now be
  tuned from Zotero's Settings under **BB Citations Fixer**. A checkbox
  controls whether same-author works that do *not* first appear in the same
  footnote still receive hereinafter treatment (the frequency path), and a
  numeric field sets how many times each such work must be cited for it to
  apply (default 3, minimum 2). Defaults preserve the previous behavior.
- **Removed the Tools → "Bluebook Citations Fixer: Status" menu item**, a
  testing aid. File diagnostics (`/tmp/bluebook-citations-fixer-diag.txt`,
  enabled via the `…diag` pref) and Error Console reporting are unchanged.

### v0.1.17 — 2026-05-26

- **Hereinafter:** chapters now render like articles instead of books.
  Previously a chapter shared the book-like rendering, so a hereinafter
  for a chapter came out in small caps for both the author and the
  short title (e.g. `[hereinafter MERRILL, PRIVATE AND PUBLIC LAW]`).
  Under Bluebook Rule 15.5/B14 only the containing book takes small
  caps — the chapter title is italic and the chapter author is roman —
  so a hereinafter that names the chapter now renders in article form
  (e.g. `[hereinafter Merrill, Private and Public Law]` with the title
  in italics).

### v0.1.16 — 2026-05-23

- **book-at:** insert `, at` correctly for compressed page ranges
  like `403-07`. The locator regex anchored on a literal hyphen, but
  CSL styles often re-render hyphens as en-dashes (`–`) in the output,
  so the action check missed and the cluster went out without `, at`.
  Normalize hyphens/en-dashes in the regex and rewrite the splice
  through `findPlainOffset` so the locator is matched in the plain-text
  projection rather than its RTF encoding.
- **hereinafter:** refreshing a document now picks up a short title
  edited in the Zotero library without re-inserting the citation. The
  per-run builder was using the snapshot embedded in the field code,
  which dates from the last insert/full refresh, so library edits were
  invisible. It now consults `Zotero.Items.get` + `itemToCSLJSON`
  first and falls back to the embedded snapshot only when the live
  fetch fails (item deleted, group library unavailable, etc.).

(Version 0.1.15 was skipped; 0.1.14 → 0.1.16.)

### v0.1.14 — 2026-05-23

- **Zotero 10 beta:** enrich `citationItem.itemData` from
  `Zotero.Items` when the prewrite hook sees it empty. In Zotero 10
  the live `citationsByIndex[i].citationItems[]` objects don't carry
  `itemData` at the moment `_updateDocument` fires — Zotero populates
  it lazily, after citeproc, which is after the plugin's pass. With
  no `itemData`, every feature bailed (empty author key, empty title,
  etc.), so working cites silently lost their `, at` and `[hereinafter]`
  rewrites. `BCF.run` now resolves the underlying item by id and
  converts it via `Zotero.Utilities.Item.itemToCSLJSON`
  (with a legacy fallback), caching the result on the citation item.
- **Diagnostics:** each `book-at` skip now records its reason
  (`title-not-numeric`, `label-mismatch`, `no-locator`,
  `segments-mismatch`, `no-replace`) plus the relevant fields, and
  the session event reports `liveHadData` / `enriched` / `noData`
  counts so future regressions are visible at a glance.

### v0.1.13 — 2026-05-23

- **book-at:** drop the year-only constraint on the trailing
  parenthetical. The tail regex previously required `(YYYY)` (or
  nothing) after the locator, so a book ending in an edition
  parenthetical like `1763–1789 12 (rev. ed. 2005)` went out without
  `, at`. The trailing content shouldn't gate the rewrite — only what
  precedes the pincite matters — so the tail now accepts any sequence
  of trailing parentheticals (year, edition, editor, citing
  parenthetical, or nothing). The `$` anchor is preserved so the
  rewrite still targets the *last* `<sep><locator>` in the segment
  rather than locator-shaped digits earlier in the title.

### v0.1.12 — 2026-05-23

- **Zotero 10 beta startup:** resolve the `Zotero` global without the
  dead XPCOM fallback. The previous bootstrap declared `var Zotero;`
  at the module top, which shadowed the free variable that Zotero 10's
  plugin sandbox injects, and Zotero 10 also doesn't expose `Zotero`
  on `globalThis` — so both modern paths missed and we fell through to
  `Components.classes["@zotero.org/Zotero;1"]`, a contract ID Zotero 10
  no longer ships. Startup threw and the plugin failed to install.
  Bootstrap now walks the scope chain in order (free variable →
  `globalThis.Zotero` → legacy XPCOM, guarded so it no-ops when
  `Components` is gone).
- **Diagnostics:** rate-limit `BCF.diag.err` to one
  `Components.utils.reportError` per `(tag, message)` pair. Zotero 10
  changed `Field._code` storage, so the setText path's
  `await field.getCode()` throws on every call, which previously
  flooded the Error Console. The prewrite path doesn't go through
  `getCode`, so rewriting still happens — only the setText hook is
  degraded.

### v0.1.11 — 2026-05-23

- **Hereinafter eligibility tightened:** `[hereinafter Short]` no
  longer attaches to works that are never cited again. Same-footnote
  ambiguity used to flag a work even if neither sibling was cited a
  second time, leaving a short-form tag that was never used.
  `eligibleKeys` now intersects with `itemCounts >= 2`.
- **Feature order fixed:** reorder the registry to `journal-volume-year`
  → `book-at` → `hereinafter`. With `hereinafter` running first, the
  trailing `[hereinafter …]` bracket broke `book-at`'s `$`-anchored
  locator match, so `, at` rewrites silently dropped on
  hereinafter-eligible cites. Hereinafter runs last on purpose so the
  end-of-segment rewriters see the un-bracketed tail first.
- **Small caps for book-like items:** hereinafter on book-like items
  now renders the author surname and short title in large-and-small
  caps (`{\scaps …}`), per Bluebook rules 15.1, 16, and B14. "Et al."
  remains italic. Adds `BCF.rtf.smallCaps(s)` alongside the existing
  `BCF.rtf.italic(s)`.

### v0.1.10 — 2026-05-06

- **book-at:** apply the rewrite using the rendered long-form title
  even when the user has a `title-short` that doesn't preserve the
  trailing numeral. The `titleEndsInNumeral` predicate now reads the
  long title (or falls back to `title-short`), matching what CSL
  actually emits into the first cite. Force-built XPI for side-load
  verification before release.

### v0.1.9 — 2026-05-06

- **Hereinafter author surname fix:** correct author rendering inside
  the `[hereinafter …]` bracket (single surname, "X & Y" for two
  authors, "X et al." with italicized "et al." for three or more,
  per Bluebook Rule 15.1).

### v0.1.8 — 2026-04-23

- **Status menu visibility:** install the Tools > Bluebook Citations
  Fixer menu item via direct DOM (`menu_ToolsPopup` + a XUL
  `menuitem`) instead of `Zotero.MenuManager.registerMenu`.
  MenuManager only honors `l10nID`, which Fluent resolves against
  the main window's localization — and this plugin's FTL isn't
  registered there, so the entry rendered blank. The direct-DOM path
  uses `setAttribute("label", …)`, which is honored. Window watcher
  kept in sync so the menu shows up in newly opened windows.

### v0.1.7 — 2026-04-23

- **Status menu label:** drop the unregistered `l10nID` from the
  status menu registration. MenuManager wrote the id to
  `dataset.l10nId`, Fluent resolved it to empty (FTL not registered
  with the main document), and the empty l10n value won out over the
  static label — leaving the Tools menu item visible but blank.

### v0.1.6 — 2026-04-23

- Side-load build for the menu-label fix work that landed in 0.1.7,
  cut alongside 0.1.5 for bug testing.

### v0.1.5 — 2026-04-21

- Stabilization release.

### v0.1.4 — 2026-04-21

- Stabilization release.

### v0.1.1 — 2026-04-20

- First side-load build under the `bluebook-citations-fixer` name.

### v0.1.0 — 2026-04-19

- Initial cut. Renamed from `legal-citations-fixer` for naming
  consistency with `bluebook-signals`; plugin id, update JSON, namespace
  (`LCF` → `BCF`), diag pref, diag file, release tag convention, and
  XPI filename all renamed in lock-step.

For the underlying commits, see the [git history on `main`](https://github.com/danepps/zotero/commits/main/bluebook-citations-fixer).

## bluebook-signals

### v3.0.3 — 2026-12-03

- A hand-edited `extensions.bluebook-signals.signals` pref that is not a JSON
  list no longer leaves Ctrl+S dead; the default signals are used and a line
  goes to the Error Console.
- Ctrl+S opens the menu with Caps Lock on.
- `build.sh` stops on errors, defaults to the manifest version, creates
  `releases/`, and no longer adds to an existing XPI.

### v3.0.2 — 2026-10-31

- **Sans-serif italic menu labels.** v3.0.1's Mathematical Italic letters are
  a serif design, so the Ctrl+S menu looked like Times. Labels now use Unicode
  Mathematical Sans-Serif Italic (U+1D608 A, U+1D622 a), which is contiguous,
  so the italic-h special case is gone. Font size can't be changed: the native
  macOS menu ignores CSS. Display only — inserted text is unchanged.

### v3.0.1 — 2026-10-31

- **Italic signals in the Ctrl+S menu.** The menu tried to italicize its
  labels with CSS (`font-style: italic`), but on macOS the popup is drawn as a
  native menu that ignores CSS, so the signals always showed upright. Labels
  are now built from Unicode Mathematical Italic letters (`italicLabel` in
  `bootstrap.js`), which render slanted in any menu. Display only — the text
  inserted into the Prefix field is unchanged.
- **Packaging fix.** A source reorganization (5f279cf) had nested the plugin's
  `chrome/` directory as `chrome/chrome/`, so any build from the repo lacked
  `chrome/content/defaultprefs.js`; startup threw and the plugin did nothing.
  The directory is back at `bluebook-signals/chrome/`.

### v3.0.0 — 2026-04-03

- Initial release: Frank Bennett's signal picker updated for Zotero 7/9.
