---
title: Bluebook Citations Fixer
description: Bluebook rule fixes for Zotero citations
---

# Bluebook Citations Fixer

Zotero plugin that rewrites rendered citation text to apply Bluebook rules
that are awkward or impossible to express cleanly in CSL alone.

> ⚠️ This plugin is in active development and possibly buggy.
> It seems to be working well, but use at your own risk. 

## Install

Download [Bluebook_Citations_Fixer_v1.3.6.xpi](https://github.com/danepps/zotero/releases/download/bluebook-citations-fixer-v1.3.6/Bluebook_Citations_Fixer_v1.3.6.xpi)
and install it via **Zotero → Tools → Plugins → gear menu → Install Plugin From File**.

> 💡 Pairs with [Bluebook Signals](../bluebook-signals/README.md) —
> [installing both](#companion-plugin) is recommended.

> ## 🚨 Requires the Epps Bluebook CSL style
>
> This plugin runs when your document uses **Dan Epps's Bluebook style** (or
> its experimental variant) — under other citation styles it stays dormant by
> default and changes nothing. You must install and select one of those styles
> for the fixer to do anything.
>
> - **Get the style:** [BluebookDSEStyle.csl](https://danepps.github.io/bluebook/BluebookDSEStyle.csl)
> - **More info:** [danepps.github.io/bluebook](https://danepps.github.io/bluebook/)
> - If the style isn't installed yet, the plugin's Settings pane offers a
>   one-click **Install style** button.
>
> (The Epps styles are always active — no setup needed. To run the fixer under
> *additional* styles, check them in **Settings → BB Citations Fixer → Style
> gate**, where the traditional Bluebook Law Review style is offered
> first-class, or check "Apply under all citation styles".)

> ## 🔄 Run a full refresh to apply the rules
>
> The document-aware rules don't update as you type — you must run a **full
> Zotero refresh** (the **Refresh** button in the Zotero tab of your word
> processor) after adding, editing, or removing citations. Adding or deleting
> one cite changes what *other* cites should say, and only a full refresh
> re-runs every citation in the document.
>
> - **Need a refresh:** the *hereinafter* rule and the *"Break id."* short-form
>   fix — both depend on the whole document (who shares an author, how often a
>   work is cited, which footnote a source first appears in).
> - **Apply on insert too:** the *journal volume/year*, *statute name/year*, and
>   *book ", at"* fixes are local to a single cite, so they take effect
>   immediately — but a refresh never hurts.
>
> When in doubt, **refresh** — it's the only way to guarantee every rule is
> applied consistently across the document.

## Current Features

- Hereinafter support for ambiguous same-author works
  - First full cite gets `[hereinafter Author, <short title>]` — placed before
    any explanatory-parenthetical suffix you've added to the cite, per Rule
    4.2(b)
  - Subsequent `supra note` cites get the short title inserted before
    `supra note`
  - Only fires when the work actually has a subsequent cite — no
    `[hereinafter Short]` tags on works that are never referenced again
  - Author names and short titles use the same typefaces as the Epps style:
    large-and-small caps for books and reports; a roman author with an
    italic title for articles, chapters, webpages, and numbered working
    papers; all roman for speeches, unpublished manuscripts, and theses
  - Films, interviews, letters, bills, and patents are never grouped by
    author, because the style never cites one for them
  - Up to three authors are listed (`A, B & C`); four or more become
    `A et al.`, with "et al." not italicized — as in the style's own `supra`
    cites
  - `Id.` cites, including signal-prefixed forms such as `See id.`, are
    never given a `[hereinafter ...]` tag
  - Editing a short title in the Zotero library is picked up on the next
    document refresh without needing to re-insert the citation
- Suppress the trailing year parenthetical for journal articles when the
  volume itself is a four-digit year-like number
- Suppress the trailing year parenthetical for statutes when the statute's
  name already ends in that same four-digit year (e.g. "...Act of 2010, Pub.
  L. No. 111-203 (2010)" → drop the "(2010)"), per Bluebook 12.3.2. Only fires
  when the parenthetical year matches the year in the name, so a codified
  statute's code-edition year (e.g. "15 U.S.C. § 7201 (2018)") is preserved
- Insert `, at` for qualifying citations when a title ends in a numeral and
  the rendered cite would otherwise look like `... 1868 45 (2006)`. Works
  regardless of what follows the pincite — `(YYYY)`, `(rev. ed. 2005)`,
  `(Sarah Smith ed., 2010)`, citing-parentheticals, or nothing at all.
  Handles compressed page ranges like `403-07` whether the CSL style renders
  the separator as a hyphen or en-dash.
- Manual **"Break id."** toggle. A checkbox in the citation dialog's bubble
  settings (under *Omit Author*) flags a cite whose immediately preceding
  same-source citation is hand-typed — invisible to Zotero, which then
  wrongly renders the cite as `Id.` When flagged, the plugin rewrites that
  `Id.` into the correct Bluebook short form: `Short, Vol Reporter at
  Pincite` for cases (`Short, 2020 WL 123456, at *3` or `Short, slip op. at 3`
  when a docket number marks the case as unreported), or `Author, supra note N`
  for books (`2 Author, supra note N` for a volume of a set), articles,
  reports, webpages, blog posts, working papers, theses, podcasts (by host or
  show name), films, interviews and letters (by title), and other secondary
  sources
  (italic *supra*; the hereinafter rule adds the short title when the author
  is ambiguous; authorless works are cited by title). Only the `Id.` is
  replaced — signals you typed before it and suffixes after it (e.g. an
  explanatory parenthetical) are preserved, and pincites like `12, 15`, `*3`,
  or a `1:02:15` timestamp come through whole. The flag is invisible and
  persists across refreshes. First-cite long forms, statutes, bills,
  regulations, treaties, patents, reported cases missing the reporter/volume,
  and documents without footnote numbering are detected and left untouched.
- **Style gate.** The plugin always runs under the Epps Bluebook style and its
  experimental variant — that's hard-wired, so it can never accidentally go
  dormant under your own styles. Under every other style it stays inactive
  unless you opt in: **Settings → BB Citations Fixer → Style gate** lists your
  installed citation styles as checkboxes (with the traditional Bluebook Law
  Review style pinned at the top) and offers an "Apply under all citation
  styles" switch. Styles missing from the current machine get a one-click
  **Install style** button. If the active style can't be read for any reason,
  the gate fails open so the plugin never silently stops working.

## Companion plugin

This plugin pairs with **[Bluebook Signals](../bluebook-signals/README.md)**, a
Ctrl+S signal picker for the citation-dialog Prefix field (*See*, *E.g.*,
*Accord*, etc.). The two are built for the same law-review workflow and are
meant to be used together — **installing both is recommended.**

## Compatibility

Zotero 7 or later on macOS, Windows, and Linux (currently developed against
Zotero 11). RTF output
only — Word and LibreOffice work; Google Docs is not yet supported.

## Latest Released Version

- `1.3.6`
- Git tag: `bluebook-citations-fixer-v1.3.6`
- GitHub release asset: [Bluebook_Citations_Fixer_v1.3.6.xpi](https://github.com/danepps/zotero/releases/download/bluebook-citations-fixer-v1.3.6/Bluebook_Citations_Fixer_v1.3.6.xpi)

## Release History

See [`../CHANGELOG.md`](../CHANGELOG.md) for the full history. Recent releases:

### v1.3.6

- **Typefaces now match the style for every item type.** A single "book-like"
  test picked small caps or italics for both the author and the title in
  `[hereinafter ...]` brackets, injected short titles, and "Break id." short
  forms. Reports came out roman and italic instead of small caps, manuscripts
  came out in small caps instead of roman, and encyclopedia entries got a
  small-caps author and title. Author and title are now classified separately
  (`BCF.cite.authorFont` / `titleFont`), mirroring `BluebookDSEStyle.csl`.
- **Author lists match the style's own `supra` cites.** Three authors are
  listed (`Epps, Nelson & Ortman`) instead of being cut to "et al.", and
  "et al." for four or more is no longer italicized; for books and reports it
  sits inside the small caps.
- **"Break id." works on more sources.** Reports, webpages, blog posts,
  working papers and preprints, theses, and generic items were silently
  skipped, leaving the wrong `Id.` in place. They now get
  `Author, supra note N`. Statutes, bills, regulations, treaties, and patents
  are still left as rendered.
- **"Break id." on podcasts** gives the show name in small caps (podcaster, else
  the show or series title): `Epps, supra note 1, at 1:02:15`.
- **"Break id." keeps a book's volume:** `2 Wright, supra note 1, at 12`.
- **"Break id." on unreported cases.** A case with a docket number now gets
  `Doe, 2020 WL 123456, at *3`, or `Doe, slip op. at 3` with no reporter. Before,
  the page was missing and a star pincite was repeated (`2020 WL at *3 at *3`).
- **"Break id." on a reported case with no pincite** ends with the first page
  (`Roe, 410 U.S. 113`) instead of the bare reporter, as in the style.
- **Films, interviews, letters, bills, and patents are treated as authorless**,
  as in the style: films, interviews, and letters are short-cited by title, and
  none of these is grouped by author for hereinafter. Interview, letter, and
  speech titles are roman.
- **Pincites that don't start with a digit** (`A1`, `xii`, `*3`) are no longer
  repeated by "Break id."
- **Name particles are kept** in short forms (`van Gogh`, not `Gogh`).
- **Apostrophe after an italicized word in a title** (*Erie*'s) no longer turns
  into an opening quote, which also made each refresh add a second
  `[hereinafter ...]`.
- **Regulations keep their year.** A Statute item with `type: regulation` in
  Extra is no longer subject to the statute-name year rule.
- **"Break id." on a forthcoming article** no longer repeats the pincite: the
  result is `supra note N (manuscript at 5)`, not
  `supra note N, at 5 (manuscript at 5)`.

### v1.3.5

- **Duplicate year removed even when a parenthetical follows.** The
  year-as-volume and statute-name year fixes only fired when `(YYYY)` was the
  last thing in the cite, so `2010 Wis. L. Rev. 1 (2010) (noting X)` kept its
  year. The year is now removed whenever only parentheticals follow it.
- **Semicolons inside parentheticals no longer disable a footnote.** A
  multi-source citation containing `(noting X; arguing Y)` was split in the
  wrong places and passed through with none of the plugin's fixes applied.

### v1.3.4

- **Disabling or updating the plugin no longer breaks citations.** If you had
  inserted a citation with automatic citation updates turned off, then
  disabled or updated the plugin without restarting Zotero, every later
  citation insert or refresh failed until a restart. Fixed, including for
  updates from 1.3.3 and earlier.
- **Citations inserted with automatic updates off are fixed right away**
  instead of waiting for the next Refresh.
- **No stray ", at" in journal articles.** An article whose title ends in a
  number that matched the end of its first page (a title ending "Rule 11",
  first page 111) had ", at" inserted before the pincite.
- **"Break id." pincites.** Page ranges keep their en dash, a page-and-note
  pincite is no longer repeated, and a section or paragraph pincite is left
  as Zotero rendered it.
- **Curly apostrophes everywhere.** Possessives like *Regents’*, quoted
  phrases in titles, name particles, and case reporters now match the
  typographic apostrophes in the rest of the citation.

### v1.3.3

- **Curly apostrophes in author surnames.** v1.2.2 fixed this for short
  titles; surnames took the same path into the document but kept the straight
  apostrophe from Zotero’s item data. A name like *O’Connor* now uses the
  typographic right single quotation mark (U+2019) in `[hereinafter ...]`
  brackets, supra cites, and "Break id." short forms, matching what citeproc
  emits for the first cite.

### v1.3.2

- **Hereinafter survives "Omit Author" on subsequent cites.** Suppressing the
  author on a subsequent cite of a hereinafter'd work made citeproc render a
  bare `supra note N` — and the plugin, which anchored its short-title
  injection on the comma after the author, silently dropped the title too.
  The short title is now injected before the bare `supra` (italic for
  articles, small caps for books), so the cite renders
  `Short Title, supra note N`. Gated on the cite's own Omit Author flag.

### v1.3.1

- **Embedded italics in short titles render with flip-flop, not flattened.** A
  Short Title with `<i>`/`<em>` markup (e.g. a case name inside an article
  title) previously rendered in uniform italics — or uniform small caps for
  books — in `[hereinafter ...]` brackets, supra injections, and "Break id."
  short forms. The marked span now flips to roman inside an italic title and
  stays italic inside a small-caps book title, matching the full cite.

### v1.3

- **New rule: suppress the redundant statute year.** When a statute's name
  already ends in its year (e.g. "...Act of 2010, Pub. L. No. 111-203 (2010)"),
  the trailing "(2010)" date parenthetical is now dropped, per Bluebook 12.3.2.
  The fix fires only when the parenthetical year matches the year in the name,
  so a codified statute's code-edition year (e.g. "15 U.S.C. § 7201 (2018)") is
  preserved. Applies to Zotero "Statute" items and, like the journal
  volume/year rule, takes effect on insert.
- **Book-at fix for page-plus-note pincites.** The ", at" insertion for
  numeral-ending book titles skipped citations whose pincite included a
  footnote reference (e.g. `94 n.30`, Bluebook 3.2(b)) — the locator check
  only accepted a bare page or page range. Such locators are now handled.

### v1.2.4

- **Startup crash fix.** The `dialog.js` `TITLE` string used straight double
  quotes around `"Id."` without escaping them, which closed the string early
  and left `Id.` as a bare identifier — Zotero failed to load the plugin with
  `SyntaxError: unexpected token: identifier`. The quotes are now escaped.

### v1.2.3

- **`[hereinafter ...]` placement before URLs.** When citeproc appends the
  item's URL to the citation (e.g. an SSRN link after the date parenthetical),
  the bracket now lands before the URL rather than after it.

### v1.2.2

- **Curly apostrophes in hereinafter short titles.** Short titles containing
  apostrophes (e.g. *Children's Rights*) now use the typographic right single
  quotation mark (U+2019) in the injected `[hereinafter ...]` bracket and supra
  cites, matching what Zotero's citeproc typography pass emits for the first
  cite.

### v1.2.1

- **Robustness fixes from a code review.** The `CSL_CITATION` field-code parser
  is now string-aware, so a brace typed into a citation prefix or suffix can no
  longer disable rewriting for that cite. Item-key resolution handles a
  singular-string URI without collapsing unrelated sources together. Plugin
  shutdown fully removes its diagnostic patches even after a partial startup.
  No behavioral changes to the citation rules themselves.

### v1.2.0

- **Epps Bluebook styles hard-wired into the style gate** — the fixer always
  runs under the main and experimental Epps styles, with no configuration to
  drift out of sync.
- **Style-gate checkbox picker** in Settings: an "Apply under all citation
  styles" switch, a pinned option for the traditional Bluebook Law Review
  style, a checkbox per installed style, and one-click **Install style**
  buttons when the Epps styles aren't installed on this machine.
- **"Break id." improvements:** keeps your suffixes and multi-pincites,
  supports authorless sources (title-based supra form), and never emits
  `supra note 0`.
- **Hereinafter placement:** the `[hereinafter ...]` bracket lands before an
  explanatory-parenthetical suffix, per Rule 4.2(b).
- **Robustness & speed:** RTF splices can no longer produce unbalanced output
  that Word rejects; Google Docs (HTML) sessions are passed through untouched
  by both hook paths; refreshes on large documents skip a redundant
  per-field round trip.

### v1.1.0.1

- **Style gate.** The fixer now checks the document's active CSL style and only
  rewrites citations when it matches the configured style ID (default: Dan
  Epps's Bluebook style), so it stays dormant under every other style. Surfaced
  in Settings; clearing the box restores the old "apply under all styles"
  behavior, and an unreadable style fails open so the plugin never goes silently
  dark.

### v1.0.0

- **First stable release.** Promotes the 0.2.x line to 1.0 with no behavioral
  changes since v0.2.0.

### v0.2.0

- **Manual "Break id." toggle.** New checkbox in the citation dialog (under
  *Omit Author*) flags a cite whose preceding same-source citation is
  hand-typed and therefore invisible to Zotero, which otherwise renders the
  cite as `Id.` The plugin rewrites the wrong `Id.` into the correct short
  form — `Author, supra note N` for secondary sources (italic *supra*,
  composing with hereinafter when the author is ambiguous) or
  `Short, Vol Reporter at Pincite` for cases. First-cite long forms,
  statutes, and cases missing reporter/volume are detected and skipped.

### v0.1.18

- **Hereinafter options + Settings pane.** The hereinafter rule is now
  configurable from Zotero's Settings under **BB Citations Fixer**:
  - A checkbox toggles whether same-author works that do *not* first appear in
    the same footnote still get hereinafter treatment (the frequency path).
  - A numeric field sets how many times each such work must be cited for that
    path to apply (default `3`, minimum `2`).
  - Defaults preserve the prior behavior; works that first appear together in
    the same footnote always receive hereinafter treatment.
- **Removed the Tools → "Bluebook Citations Fixer: Status" menu item** (a
  testing aid). File diagnostics (`/tmp/bluebook-citations-fixer-diag.txt`,
  enabled via the `…diag` pref) and Error Console reporting are unchanged.

### v0.1.17

- Chapters now render like articles instead of books: only the containing
  book takes small caps (Rule 15.5/B14), so a hereinafter naming a chapter
  uses an italic title and roman author.
