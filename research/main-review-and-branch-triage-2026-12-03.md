# Main code review and unmerged-branch triage (2026-12-03)

By: Claude (Fable 5.2)
Skill: none (ad hoc session)

Reviewed: `main` at `3a78f06` (Bluebook Citations Fixer 1.3.3, Bluebook Signals 3.0.2), all 20 remote branches not merged into main, and `v2.0` at `09f5c40`.

## Bottom line

- **Nothing should be merged into main as-is today.** The four open PRs are either superseded by `v2.0` or conflict with main; `v2.0` itself is not release-ready by its own ship checklist.
- **Main has one bug that matters for the next release** (finding 1): after a delayed citation has been written, disabling or updating the plugin leaves a dead wrapper behind, and every later citation write fails until Zotero restarts. `v2.0` fixes the cause but does not clean up what 1.3.3 leaves behind, so the 1.3.3 → 2.0 update can trigger it.
- Three more confirmed rendering bugs on main (findings 2–4) are also present on `v2.0`.
- Release plumbing is healthy: both update manifests are served from GitHub Pages at the current versions (1.3.3, 3.0.2) and both XPI download links return 200.

## How this was checked

- Read every source file of both plugins on main.
- Ran `bluebook-citations-fixer/tests/run-node-tests.js` on main: passes.
- Extracted `integration.js` and the citation dialog from the installed Zotero (11.0) and read the hook points against it.
- Wrote throwaway Node scripts that load the plugin's real lib files against stand-ins shaped like Zotero's `Field` / `CitationField` classes. Findings 1–4 are reproduced there. None was reproduced in live Zotero + Word.
- Exported `v2.0`, installed its test dependencies, and ran its full suite: all seven test files pass.
- Trial-merged each candidate branch into main with `git merge-tree` (no working-tree changes).

## Findings on main

### 1. Disable/update after a delayed citation breaks all citation writes (high)

`bluebook-citations-fixer/lib/patch.js:162` instruments the field passed to `writeDelayedCitation`. That field is a `Zotero.Integration.CitationField`, which inherits `setText` from `Field.prototype`. `_instrumentField` (`patch.js:225`) therefore installs an own `setText` on `CitationField.prototype` whose saved original is the plugin's own patched wrapper. `_uninstrumentFields` (`patch.js:260`) then restores that saved original as an own property, so after shutdown `CitationField.prototype.setText` is still the old plugin wrapper, and it calls `BCF.patch._orig`, which uninstall has set to null.

Reproduced result: `TypeError: Cannot read properties of null (reading 'call')` on the next `setText`, both for 1.3.3 → 1.3.3 (disable/re-enable) and 1.3.3 → `v2.0`.

- Trigger: a delayed citation written in the current Zotero session (automatic citation updates off, which Zotero suggests for long documents), then the plugin is disabled, removed, or updated without restarting Zotero.
- Workaround: restart Zotero.
- The instrumentation runs even when the `diag` pref is off.
- `v2.0` gates instrumentation on `BCF.diag.enabled` and restores correctly, but its install does not remove the stale own `setText` that 1.3.3's uninstall leaves on `CitationField.prototype`.
- Fix belongs in whatever ships next: on install, delete an own `setText` on `CitationField.prototype` / `BibliographyField.prototype` when it is a leftover plugin wrapper. On main, also stop instrumenting when diag is off.
- Not verified: whether Zotero applies a plugin update without a restart in practice.

### 2. `book-at` inserts `, at` into journal-article cites (medium)

`lib/features/book-at.js:121-126` matches the title's trailing numeral without a boundary and has no item-type gate. For an article titled `Rethinking Rule 11` starting at page 111, the `11` matches the end of `111`:

```
in:  Jane Roe, {\i{}Rethinking Rule 11}, 100 Harv. L. Rev. 111, 125 (1990)
out: Jane Roe, {\i{}Rethinking Rule 11}, 100 Harv. L. Rev. 111, at 125 (1990)
```

It fires whenever a non-book title ends in digits that are also the last digits of the first page. Fix: require a non-digit (or start) before the title numeral in both regexes, and consider limiting the feature to book-like types.

### 3. `id-suppress` mishandles non-page locators and drops the en dash (medium)

`lib/features/id-suppress.js:244` takes `item.locator` raw and always emits `, at <locator>`, while `ID_SPAN_RE` only consumes an `at <digits>` tail.

```
Id. § 5.        ->  Doe, supra note 1, at 5 § 5.     (section label: garbled)
Id. at 526–27.  ->  Doe, supra note 1, at 526-27.    (hyphen replaces citeproc's en dash)
```

Fix: prefer the locator scraped from the rendered text, and skip (strip the sentinel, leave the text) when the cite's label is not a page label.

### 4. The `setText` path never rewrites anything on current Zotero (medium, mostly a docs problem)

`patch.js:468` requires the string `CSL_CITATION` in `field.getCode()`. Zotero's `Field.getCode()` returns only the JSON between the first `{` and the last `}`, so the check always fails and the chain is skipped. For a new delayed citation the field code has not been written yet anyway (`setCode` runs after `setText`). Net effect: delayed citations are not rewritten until the next Refresh, when the `_updateDocument` prewrite pass handles them. CLAUDE.md and AGENTS.md say delayed citations are covered; they are not. The test harness hides this because its stub `getCode` returns the full `ADDIN ZOTERO_ITEM CSL_CITATION {...}` string.

Fix: in the `writeDelayedCitation` wrapper, hand the live `citation` object to `patch.run` instead of re-reading the field code; or drop the claim from the docs. Same on `v2.0` (`patch.js:606`).

### 5. Smaller items

- **`session-run.js:139`**: `itemToCSLJSON` runs once per cited-item occurrence on every update, not once per item. Already cached on `v2.0`.
- **`lib/diag.js:9`**: log path is hard-coded to `/tmp/...`, so diagnostics silently do nothing on Windows. Same on `v2.0`.
- **`patch.js:180`**: `__bcfPrewriteActive` is set even when the prewrite pass threw, which removes the fallback it was meant to complement. Moot until finding 4 is fixed.
- **`bluebook-citations-fixer/bootstrap.js:96`**: stale fallback version `0.1.18`.
- **Docs**: CLAUDE.md and AGENTS.md describe the citation dialog as React and say a plain `.value` assignment is ignored. In Zotero 11 the dialog is plain HTML (`<input id="prefix">`, read back by `popupHandler.mjs`). The native-setter approach still works; the description is out of date.
- **Bluebook Signals `build.sh`**: no `set -e`, no `mkdir -p releases`, does not remove an existing XPI before `zip -r` (stale entries survive), default version is still 3.0.0, and it packs a `version/` directory. `chrome.manifest` registers a locale directory that is not in the repo.
- **Bluebook Signals `bootstrap.js:60`**: `JSON.parse` of the signals pref is unguarded; a malformed user pref kills the Ctrl+S menu with no message. `bootstrap.js:109` misses Ctrl+S with Caps Lock on (`event.key` is `S`).

## Unmerged branches

| Branch | State | Recommendation |
|---|---|---|
| `v2.0` (18 ahead, 8 behind) | Style sync, et-al override, wrapper ownership. Full suite passes. Merges into main with no conflicts. Ship checklist entirely unchecked; live Zotero/Word checks pending. | Do not merge yet. Merge main into it (main's 8 commits are the Signals 3.0.1/3.0.2 work). Add the finding 1 cleanup before release; findings 2–4 apply here too. |
| PR #30 `claude/citations-curly-apostrophes-3w1oxx` | Half landed on main in `5683402`. Still missing on main: word-final possessives, quoted phrases, leading name particles, reporter names. Conflicts in `cite.js`, `manifest.json`, tests; its 1.3.2.1 test build is older than the 1.3.3 release. | Do not merge. Re-apply the remaining `cite.js` / `id-suppress.js` changes and tests on top of `v2.0`, then close. |
| PR #29 `claude/citations-epps-bbook-sync-s0bmdy` | Style sync, first version. `v2.0` carries a later, hardened version. | Close. |
| PR #28 `claude/et-al-threshold-settings-6hd1hz` | Feasibility doc; `v2.0` has it under a new name plus the implementation. | Close. |
| PR #25 `claude/intelligent-shannon-trbs2r` | One proposal doc (`proposals/omit-final-period.md`), not on main or `v2.0`. | Harmless either way; keep open or merge the doc. Your call. |
| `danepps/claude/use-hereinafter-checkbox` | Forced-hereinafter checkbox (second zero-width sentinel). Merges cleanly; existing tests pass on the merged tree. No tests or doc updates of its own; based on 1.2.3. | Not ready. If you still want it, rebase onto `v2.0` and add tests plus CLAUDE.md/AGENTS.md/README entries. |
| `claude/elegant-clarke-fq5su8` | All its code is already on main; released as 1.2.1. | Delete. |
| `claude/quirky-faraday-ria2W`, `claude/relaxed-keller-6p9n6n`, `codex/bluebook-citations-fixer-0.1.5`, `docs/readme-v0.1.16` | Every commit already on main by patch. | Delete. |
| `claude/keen-davinci-53uqqt` | Rebuilt XPI only. | Delete. |
| `claude/refine-local-plan-4sil5m`, `case-citer-export` | bluebook-inserter, since moved to `danepps/case-citer`. | Delete once you confirm that repo has it. |
| `claude/extract-applescript-templates-EcBpp`, `claude/fix-issues-check-status-5OUJ4`, `claude/review-blue-book-signals-Pnn8H`, `claude/zotero-citation-plugin-ASROL` | April, pre-1.0 AppleScript-era work, 159–195 commits behind. | Delete. Not read line by line. |
| `claude/jolly-wright-139och`, `claude/readme-v1.0.0` | June README trims, 49–55 behind. Some of the lines jolly-wright removed are still in the README. | Stale; skim jolly-wright's three README cuts before deleting if you still want them. |

## Suggested order

1. Decide whether finding 1 gets a 1.3.4 hotfix on main or rides with 2.0. Either way the next shipped version needs the stale-wrapper cleanup.
2. Fix findings 2 and 3 with tests (small, self-contained).
3. Fix or document finding 4.
4. Merge main into `v2.0`; port the remainder of PR #30 there.
5. Close PRs #28 and #29; delete the stale branches.

Nothing was changed, committed, merged, or deleted in this review. This file is untracked.
