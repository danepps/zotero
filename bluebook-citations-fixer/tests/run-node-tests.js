"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { DOMParser } = require("@xmldom/xmldom");

const root = path.resolve(__dirname, "..");
const context = {
    BCF: { features: {} },
    console,
    Services: {},
    Components: { classes: {}, interfaces: {}, utils: { reportError() {} } },
    Zotero: {
        getMainWindow: () => ({ DOMParser }),
        Integration: {
            currentSession: null,
            currentDoc: false,
            Field: function () {},
            Session: function () {}
        }
    }
};
context.global = context;

function load(rel) {
    vm.runInNewContext(
        fs.readFileSync(path.join(root, rel), "utf8"),
        context,
        { filename: rel }
    );
}

load("lib/rtf.js");
load("lib/cite.js");
context.BCF.diag = { event() {}, log() {}, err() {} };
load("lib/session-run.js");
load("lib/features/hereinafter.js");
load("lib/features/journal-volume-year.js");
load("lib/features/statute-year.js");
load("lib/features/book-at.js");
load("lib/features/id-suppress.js");
load("lib/features/registry.js");
load("lib/patch.js");
load("lib/style-sync.js");

const BCF = context.BCF;
const Zotero = context.Zotero;

function cit(id, authorFamily, shortTitle, title, position, authors, extraItemData) {
    const item = {
        id,
        uris: [`http://zotero.org/users/local/items/${id}`],
        itemData: Object.assign({
            author: authors || [{ family: authorFamily }],
            "title-short": shortTitle,
            title
        }, extraItemData || {})
    };
    if (position !== undefined) item.position = position;
    return item;
}

function citation(noteIndex, citationItems) {
    return {
        citationItems,
        properties: { noteIndex }
    };
}

function buildRun(citationsByIndex) {
    return BCF.run.forSession({ citationsByIndex, outputFormat: "rtf" });
}

async function runPatch(session, codeJson, text) {
    const field = {
        async getCode() {
            return "ADDIN ZOTERO_ITEM CSL_CITATION " + JSON.stringify(codeJson);
        }
    };
    Zotero.Integration.currentSession = session;
    Zotero.Integration.currentDoc = true;   // patch.run gates on an ACTIVE command
    try {
        return await BCF.patch.run(field, text);
    } finally {
        Zotero.Integration.currentSession = null;
        Zotero.Integration.currentDoc = false;
    }
}

{
    // Same FN, no subsequent cite anywhere in the document: even though both
    // works share an author and first appear together, neither is eligible
    // for hereinafter — a [hereinafter Short] on a work that's never cited
    // again is pure noise.
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = buildRun({
        2: citation(1, [b]),
        1: citation(1, [a])
    });
    assert.strictEqual(run.ambiguousKeys.size, 2);
    assert.strictEqual(run.sameFootnoteKeys.size, 2);
    assert(!BCF.run.shouldUseHereinafter(run, a));
    assert(!BCF.run.shouldUseHereinafter(run, b));
}

{
    // Same FN with at least one subsequent cite for each work: both eligible.
    const a = cit("A2", "Epps", "Checks", "Checks and Balances");
    const b = cit("B2", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = buildRun({
        1: citation(1, [a, b]),
        2: citation(2, [a]),
        3: citation(3, [b])
    });
    assert(BCF.run.shouldUseHereinafter(run, a));
    assert(BCF.run.shouldUseHereinafter(run, b));
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Reich", "Property", "The New Property");
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    });
    assert.strictEqual(run.ambiguousKeys.size, 0);
    assert.strictEqual(run.eligibleKeys.size, 0);
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(2, [b])
    });
    assert.strictEqual(run.ambiguousKeys.size, 2);
    assert.strictEqual(run.sameFootnoteKeys.size, 0);
    assert.strictEqual(run.thresholdKeys.size, 0);
    assert.strictEqual(run.eligibleKeys.size, 0);
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(2, [b]),
        3: citation(3, [a]),
        4: citation(4, [b]),
        5: citation(5, [a]),
        6: citation(6, [b])
    });
    assert.strictEqual(run.thresholdKeys.size, 2);
    assert(BCF.run.shouldUseHereinafter(run, a));
    assert(BCF.run.shouldUseHereinafter(run, b));
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const c = cit("C", "Epps", "Third", "Third Article");
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(2, [b]),
        3: citation(3, [a]),
        4: citation(4, [b]),
        5: citation(5, [a]),
        6: citation(6, [b]),
        7: citation(7, [c])
    });
    assert(BCF.run.shouldUseHereinafter(run, a));
    assert(BCF.run.shouldUseHereinafter(run, b));
    assert(!BCF.run.shouldUseHereinafter(run, c));
}

{
    const coauthors = [{ family: "Epps" }, { family: "Nelson" }];
    const a = cit("A", "Epps", "Checks", "Checks and Balances", undefined, coauthors);
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry", undefined, coauthors);
    const c = cit("C", "Epps", "Solo", "Solo Piece");
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(1, [b]),
        3: citation(2, [c]),
        4: citation(3, [a]),
        5: citation(4, [b])
    });
    assert(BCF.run.shouldUseHereinafter(run, a));
    assert(BCF.run.shouldUseHereinafter(run, b));
    assert(!BCF.run.shouldUseHereinafter(run, c));
}

// Temporarily stub Zotero.Prefs so BCF.run.options() reads the supplied values.
// Unknown pref reads throw, which BCF.run.options() catches and falls back from.
function withPrefs(prefs, fn) {
    const prev = Zotero.Prefs;
    Zotero.Prefs = {
        get(name) {
            if (Object.prototype.hasOwnProperty.call(prefs, name)) return prefs[name];
            throw new Error("unset pref " + name);
        }
    };
    try { return fn(); } finally { Zotero.Prefs = prev; }
}

// Async sibling of withPrefs that also records writes. `fn` receives the
// recorded [name, value] pairs; values written are visible to later reads, so
// a run's lastCheck stamp can be asserted on directly.
async function withPrefsAsync(prefs, fn) {
    const prev = Zotero.Prefs;
    const writes = [];
    Zotero.Prefs = {
        get(name) {
            if (Object.prototype.hasOwnProperty.call(prefs, name)) return prefs[name];
            throw new Error("unset pref " + name);
        },
        set(name, value) { writes.push([name, value]); prefs[name] = value; }
    };
    try { return await fn(writes); } finally { Zotero.Prefs = prev; }
}

{
    // crossFootnote = false: the frequency path is disabled, so a same-author
    // pair cited 3x each across different footnotes is NOT eligible...
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    withPrefs({ [BCF.run.PREF_CROSS_FOOTNOTE]: false }, () => {
        const run = buildRun({
            1: citation(1, [a]),
            2: citation(2, [b]),
            3: citation(3, [a]),
            4: citation(4, [b]),
            5: citation(5, [a]),
            6: citation(6, [b])
        });
        assert.strictEqual(run.thresholdKeys.size, 2);
        assert.strictEqual(run.eligibleKeys.size, 0);
        assert(!BCF.run.shouldUseHereinafter(run, a));
        assert(!BCF.run.shouldUseHereinafter(run, b));
    });
}

{
    // ...but with crossFootnote off, a same-footnote pair (with subsequent
    // cites) is still eligible — that path always applies.
    const a = cit("A2", "Epps", "Checks", "Checks and Balances");
    const b = cit("B2", "Epps", "Asymmetry", "Adversarial Asymmetry");
    withPrefs({ [BCF.run.PREF_CROSS_FOOTNOTE]: false }, () => {
        const run = buildRun({
            1: citation(1, [a, b]),
            2: citation(2, [a]),
            3: citation(3, [b])
        });
        assert(BCF.run.shouldUseHereinafter(run, a));
        assert(BCF.run.shouldUseHereinafter(run, b));
    });
}

{
    // frequencyThreshold = 2: a same-author pair cited only twice each across
    // different footnotes now qualifies (the default of 3 would exclude them).
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const byIndex = {
        1: citation(1, [a]),
        2: citation(2, [b]),
        3: citation(3, [a]),
        4: citation(4, [b])
    };
    // Default threshold (3): not eligible.
    const baseline = buildRun(byIndex);
    assert.strictEqual(baseline.eligibleKeys.size, 0);
    // Lowered threshold (2): eligible.
    withPrefs({ [BCF.run.PREF_THRESHOLD]: 2 }, () => {
        const run = buildRun(byIndex);
        assert.strictEqual(run.thresholdKeys.size, 2);
        assert(BCF.run.shouldUseHereinafter(run, a));
        assert(BCF.run.shouldUseHereinafter(run, b));
    });
}

// Helper: build a session where each work in `items` has at least one
// subsequent cite (so all are hereinafter-eligible under the count>=2 rule).
// Extra subsequent cites land in successive footnotes after the supplied
// initial cluster(s).
function eligibleRun(initialCitationsByIndex, items) {
    const byIndex = Object.assign({}, initialCitationsByIndex);
    const existingKeys = Object.keys(byIndex).map(Number).filter((n) => !isNaN(n));
    let nextIdx = (existingKeys.length ? Math.max(...existingKeys) : 0) + 1;
    let nextNote = nextIdx;
    items.forEach((item) => {
        byIndex[nextIdx++] = citation(nextNote++, [item]);
    });
    return buildRun(byIndex);
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Dan Epps, Checks and Balances",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Dan Epps, Checks and Balances [hereinafter Epps, {\\i{}Checks}]"
    );
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances", 1);
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Epps, supra note 4",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Epps, {\\i{}Checks}, supra note 4");
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry", 1);
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const first = "Dan Epps, Checks and Balances [hereinafter Epps, {\\i{}Checks}]";
    const subsequent = "Epps, {\\i{}Asymmetry}, supra note 4";
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: first,
        rtf: BCF.rtf
    }), first);
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [b] },
        run,
        text: subsequent,
        rtf: BCF.rtf
    }), subsequent);
}

{
    // Suppress Author on a subsequent cite: citeproc renders a bare
    // "supra note N" (no author, no leading comma). The short title must
    // still be injected — before "supra", outside its italic group.
    const a = cit("SA1", "Epps", "Checks", "Checks and Balances", 1);
    a["suppress-author"] = true;
    const b = cit("SA2", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "See {\\i{}supra} note 4, at 10",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See {\\i{}Checks}, {\\i{}supra} note 4, at 10");
    // Idempotency: the injected form passes through unchanged.
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: out,
        rtf: BCF.rtf
    }), out);
}

{
    // Suppress Author, no signal: "supra" opens the segment. The title lands
    // at the very start, before any group wrapping "supra".
    const a = cit("SA3", "Epps", "Checks", "Checks and Balances", 1);
    a["suppress-author"] = true;
    const b = cit("SA4", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "{\\i{}supra} note 4",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}Checks}, {\\i{}supra} note 4");
}

{
    // Suppress Author on a book: title injects in small caps.
    const a = cit(
        "SAB1", "Taslitz", "Reconstructing", "Reconstructing the Fourth Amendment",
        1, undefined, { type: "book" }
    );
    a["suppress-author"] = true;
    const b = cit(
        "SAB2", "Taslitz", "Treatise", "A Treatise on Search & Seizure",
        undefined, undefined, { type: "book" }
    );
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "See {\\i{}supra} note 4",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See {\\scaps Reconstructing}, {\\i{}supra} note 4");
}

{
    // Without the suppress-author flag, a bare "supra note" (no author
    // comma) is left alone — the fallback is gated on the flag.
    const a = cit("SA5", "Epps", "Checks", "Checks and Balances", 1);
    const b = cit("SA6", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "See {\\i{}supra} note 4",
        rtf: BCF.rtf
    }), "See {\\i{}supra} note 4");
}

{
    const a = cit("Aid", "Kerr", "Theory", "An Equilibrium-Adjustment Theory of the Fourth Amendment");
    const b = cit("Bid", "Kerr", "Other", "The Curious History of Fourth Amendment Searches");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const text = "Id. at 485";
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

{
    const a = cit("Aid2", "Kerr", "Theory", "An Equilibrium-Adjustment Theory of the Fourth Amendment");
    const b = cit("Bid2", "Kerr", "Other", "The Curious History of Fourth Amendment Searches");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const text = "See id. at 526-27";
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

{
    const a = cit("A", "Epps", "Checks", "Checks and Balances");
    const b = cit("B", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a, b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a, b] },
        run,
        text: "Dan Epps, Checks and Balances; Dan Epps, Adversarial Asymmetry",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Dan Epps, Checks and Balances [hereinafter Epps, {\\i{}Checks}]; " +
            "Dan Epps, Adversarial Asymmetry [hereinafter Epps, {\\i{}Asymmetry}]"
    );
}

{
    // Two-author work: "Surname1 & Surname2, ShortTitle".
    const coauthors = [{ family: "Epps" }, { family: "Nelson" }];
    const a = cit("CA", "Epps", "Checks", "Checks and Balances", undefined, coauthors);
    const b = cit("CB", "Epps", "Asymmetry", "Adversarial Asymmetry", undefined, coauthors);
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Daniel Epps & William Ortman, Checks and Balances",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Daniel Epps & William Ortman, Checks and Balances " +
            "[hereinafter Epps & Nelson, {\\i{}Checks}]"
    );
}

{
    // Three-author work: "Surname1 et al., ShortTitle" with italic "et al.".
    const triauthors = [
        { family: "Epps" },
        { family: "Nelson" },
        { family: "Ortman" }
    ];
    const a = cit("TA", "Epps", "Checks", "Checks and Balances", undefined, triauthors);
    const b = cit("TB", "Epps", "Asymmetry", "Adversarial Asymmetry", undefined, triauthors);
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Daniel Epps et al., Checks and Balances",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Daniel Epps et al., Checks and Balances " +
            "[hereinafter Epps {\\i{}et al.}, {\\i{}Checks}]"
    );
}

{
    // Idempotency: a document already rewritten under the legacy form
    // ("[hereinafter <ShortTitle>]") must not get a second hereinafter
    // appended on reprocessing.
    const a = cit("LA", "Epps", "Checks", "Checks and Balances");
    const b = cit("LB", "Epps", "Asymmetry", "Adversarial Asymmetry");
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const legacy = "Dan Epps, Checks and Balances [hereinafter {\\i{}Checks}]";
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: legacy,
        rtf: BCF.rtf
    }), legacy);
}

{
    // Issue 3: book-like items render the author surname and short title in
    // large-and-small caps inside [hereinafter ...], not roman + italics.
    // "et al." stays italic.
    const a = cit(
        "BookA", "Taslitz", "Reconstructing",
        "Reconstructing the Fourth Amendment",
        undefined, undefined, { type: "book" }
    );
    const b = cit(
        "BookB", "Taslitz", "Treatise", "A Treatise on Search & Seizure",
        undefined, undefined, { type: "book" }
    );
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Andrew E. Taslitz, Reconstructing the Fourth Amendment",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Andrew E. Taslitz, Reconstructing the Fourth Amendment " +
            "[hereinafter {\\scaps Taslitz}, {\\scaps Reconstructing}]"
    );
}

{
    // Issue 3 — book subsequent cite: short title inserted in small caps
    // before ", supra note".
    const a = cit(
        "BookSA", "Taslitz", "Reconstructing", "Reconstructing the Fourth Amendment",
        1, undefined, { type: "book" }
    );
    const b = cit(
        "BookSB", "Taslitz", "Treatise", "A Treatise on Search & Seizure",
        undefined, undefined, { type: "book" }
    );
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "{\\scaps Taslitz}, supra note 4",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "{\\scaps Taslitz}, {\\scaps Reconstructing}, supra note 4"
    );
}

{
    // Issue 3 — two book authors: both surnames in one small-caps group.
    const coauthors = [{ family: "Taslitz" }, { family: "Friedman" }];
    const a = cit(
        "Book2A", "Taslitz", "Reconstructing", "Reconstructing the Fourth Amendment",
        undefined, coauthors, { type: "book" }
    );
    const b = cit(
        "Book2B", "Taslitz", "Treatise", "A Treatise on Search & Seizure",
        undefined, coauthors, { type: "book" }
    );
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Andrew E. Taslitz & Barry Friedman, Reconstructing the Fourth Amendment",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Andrew E. Taslitz & Barry Friedman, Reconstructing the Fourth Amendment " +
            "[hereinafter {\\scaps Taslitz & Friedman}, {\\scaps Reconstructing}]"
    );
}

{
    // Chapters are book-like in structure (the containing book is in small
    // caps in long form) but the chapter title itself is italic and the
    // chapter author is roman. A hereinafter naming the chapter follows the
    // chapter, not the book — so both the author and the short title render
    // like an article, not like a book.
    const a = cit(
        "ChapA", "Merrill", "Private and Public Law",
        "Private and Public Law",
        undefined, undefined, { type: "chapter" }
    );
    const b = cit(
        "ChapB", "Merrill", "Property and the Right to Exclude",
        "Property and the Right to Exclude",
        undefined, undefined, { type: "chapter" }
    );
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Thomas W. Merrill, Private and Public Law",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Thomas W. Merrill, Private and Public Law " +
            "[hereinafter Merrill, {\\i{}Private and Public Law}]"
    );
}

{
    // Chapter subsequent cite: short title injected in italics before
    // ", supra note", and the existing author surname (roman) is left alone.
    const a = cit(
        "ChapSA", "Merrill", "Private and Public Law",
        "Private and Public Law",
        1, undefined, { type: "chapter" }
    );
    const b = cit(
        "ChapSB", "Merrill", "Property and the Right to Exclude",
        "Property and the Right to Exclude",
        undefined, undefined, { type: "chapter" }
    );
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Merrill, supra note 4",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Merrill, {\\i{}Private and Public Law}, supra note 4"
    );
}

{
    // Regression: editing a short title in Zotero and refreshing the doc must
    // use the new title even though the field-code snapshot still has the old
    // one. _build must prefer a fresh Zotero.Items fetch over ci_.itemData.
    const staleData = { author: [{ family: "Epps" }], "title-short": "OldShort", title: "Checks and Balances" };
    const freshData = { author: [{ family: "Epps" }], "title-short": "NewShort", title: "Checks and Balances" };
    const otherData = { author: [{ family: "Epps" }], "title-short": "Asymmetry", title: "Adversarial Asymmetry" };
    const aStale = { id: 8001, uris: ["http://zotero.org/users/local/items/ST1"], itemData: staleData, position: 0 };
    const bOther = { id: 8002, uris: ["http://zotero.org/users/local/items/ST2"], itemData: otherData, position: 0 };

    const savedItems = Zotero.Items;
    const savedUtils = Zotero.Utilities;
    Zotero.Items = {
        get: function (id) {
            if (id === 8001) return { id: 8001 };
            if (id === 8002) return { id: 8002 };
            return null;
        }
    };
    Zotero.Utilities = {
        itemToCSLJSON: function (item) {
            if (item.id === 8001) return freshData;
            if (item.id === 8002) return otherData;
            return null;
        }
    };

    const run = BCF.run.forSession({
        citationsByIndex: {
            1: citation(1, [aStale, bOther]),
            2: citation(2, [aStale]),
            3: citation(3, [bOther])
        },
        outputFormat: "rtf"
    });

    Zotero.Items = savedItems;
    Zotero.Utilities = savedUtils;

    assert.strictEqual(BCF.run.itemData(run, aStale)["title-short"], "NewShort");

    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [aStale] },
        run,
        text: "Dan Epps, Checks and Balances",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Dan Epps, Checks and Balances [hereinafter Epps, {\\i{}NewShort}]"
    );
}

{
    assert.strictEqual(
        BCF.cite.shortTitle({
            "title-short": "<i>Katz</i> as Originalism",
            title: "Katz as Originalism"
        }),
        "Katz as Originalism"
    );
}

{
    // Straight apostrophes (U+0027) in short titles must be converted to the
    // typographic right single quotation mark (U+2019) to match citeproc’s
    // smart-quotes pass when rendering the first cite.
    const STRAIGHT = String.fromCharCode(0x0027); // straight apostrophe as it arrives from CSL JSON
    const CURLY    = String.fromCharCode(0x2019); // right single quotation mark as citeproc emits
    assert.strictEqual(
        BCF.cite.shortTitle({ "title-short": "Children" + STRAIGHT + "s Rights" }),
        "Children" + CURLY + "s Rights"
    );
    assert.strictEqual(
        BCF.cite.shortTitle({ "title-short": "Don" + STRAIGHT + "t Know" }),
        "Don" + CURLY + "t Know"
    );
    // Verify hereinafter injects the curly form encoded as \uc0舗{} in RTF.
    // (U+2019 decimal = 8217; citeproc-js RTF encoding: \uc0\uNNNN{})
    const item = cit("Apos", "Doe",
        "Children" + STRAIGHT + "s Rights",
        "Children" + STRAIGHT + "s Rights",
        undefined, undefined, { type: "article-journal" });
    const item2 = cit("Apos2", "Doe", "Other Work", "Other Work",
        undefined, undefined, { type: "article-journal" });
    const run = eligibleRun({
        1: citation(1, [item]),
        2: citation(1, [item2])
    }, [item, item2]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [item] },
        run,
        text: "Jane Doe, Children\\uc0\\u8217{}s Rights (2020)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Jane Doe, Children\\uc0\\u8217{}s Rights (2020) " +
        "[hereinafter Doe, {\\i{}Children\\uc0\\u8217{}s Rights}]"
    );
}

{
    // Apostrophes in AUTHOR NAMES get the same treatment as titles: citeproc
    // renders "O'Connor" as "O’Connor" (its flip-flop parser forces the
    // curly form), so an injected hereinafter / supra author must match.
    const STRAIGHT = String.fromCharCode(0x0027);
    const CURLY    = String.fromCharCode(0x2019);
    const OPEN     = String.fromCharCode(0x2018);

    assert.strictEqual(
        BCF.cite.surnames({ author: [{ family: "O" + STRAIGHT + "Connor" }] })[0],
        "O" + CURLY + "Connor"
    );
    // Literal / institutional names take the same path.
    assert.strictEqual(
        BCF.cite.surnames({ author: [{ literal: "Farmers" + STRAIGHT + " Union" }] })[0],
        "Farmers" + CURLY + " Union"
    );
    // A leading apostrophe in a name is a particle, not an opening quote.
    assert.strictEqual(
        BCF.cite.surnames({ author: [{ family: STRAIGHT + "t Hooft" }] })[0],
        CURLY + "t Hooft"
    );
    // Ambiguity buckets: the two spellings of one name must collide.
    assert.strictEqual(
        BCF.cite.authorKey({ author: [{ family: "O" + STRAIGHT + "Connor" }] }),
        BCF.cite.authorKey({ author: [{ family: "O" + CURLY + "Connor" }] })
    );

    // Titles: word-final possessives and quoted phrases, not just the
    // intra-word case. Already-curly input is left alone (idempotent).
    assert.strictEqual(
        BCF.cite.smartApostrophes("The Regents" + STRAIGHT + " Powers"),
        "The Regents" + CURLY + " Powers"
    );
    assert.strictEqual(
        BCF.cite.smartApostrophes("The " + STRAIGHT + "Reasonable" + STRAIGHT + " Officer"),
        "The " + OPEN + "Reasonable" + CURLY + " Officer"
    );
    assert.strictEqual(
        BCF.cite.smartApostrophes("Children" + CURLY + "s Rights"),
        "Children" + CURLY + "s Rights"
    );

    // End to end: the hereinafter bracket carries the curly form, RTF-encoded.
    const item = cit("Apos3", "O" + STRAIGHT + "Connor", "Short Piece", "A Short Piece",
        undefined, undefined, { type: "article-journal" });
    const item2 = cit("Apos4", "O" + STRAIGHT + "Connor", "Other Work", "Other Work",
        undefined, undefined, { type: "article-journal" });
    const run = eligibleRun({
        1: citation(1, [item]),
        2: citation(1, [item2])
    }, [item, item2]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [item] },
        run,
        text: "Sandra Day O\\uc0\\u8217{}Connor, A Short Piece (2020)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Sandra Day O\\uc0\\u8217{}Connor, A Short Piece (2020) " +
        "[hereinafter O\\uc0\\u8217{}Connor, {\\i{}Short Piece}]"
    );

    // Book-like items render the name in small caps; the escape rides inside.
    assert.strictEqual(
        BCF.features.hereinafter._authorPrefix(
            { author: [{ family: "O" + STRAIGHT + "Connor" }] }, true),
        "{\\scaps O\\uc0\\u8217{}Connor}"
    );
}

{
    // titleSegments preserves <i>/<em> spans (case names inside titles) and
    // otherwise normalizes like normalizeTitleMarkup: other tags stripped,
    // entities decoded. Concatenating the texts equals shortTitle's output.
    // (JSON comparison: the segment objects are built in the vm context, so
    // deepStrictEqual would reject them for having a foreign prototype.)
    assert.strictEqual(
        JSON.stringify(BCF.cite.titleSegments("<i>Katz</i> as Originalism")),
        JSON.stringify([
            { text: "Katz", italic: true },
            { text: " as Originalism", italic: false }
        ])
    );
    assert.strictEqual(
        JSON.stringify(BCF.cite.titleSegments("The <em>Erie</em> Doctrine &amp; Beyond")),
        JSON.stringify([
            { text: "The ", italic: false },
            { text: "Erie", italic: true },
            { text: " Doctrine & Beyond", italic: false }
        ])
    );
    // Unbalanced closer never goes negative; non-italic tags strip in place.
    assert.strictEqual(
        JSON.stringify(BCF.cite.titleSegments("</i>Plain <b>Bold</b> Text")),
        JSON.stringify([{ text: "Plain Bold Text", italic: false }])
    );
    // RTF renderers: flip-flop inside italics, plain italics inside scaps.
    const segs = BCF.cite.titleSegments("<i>Katz</i> as Originalism");
    assert.strictEqual(
        BCF.rtf.italicTitle(segs),
        "{\\i{}{\\i0{}Katz} as Originalism}"
    );
    assert.strictEqual(
        BCF.rtf.smallCapsTitle(segs),
        "{\\scaps {\\i{}Katz} as Originalism}"
    );
    // No markup: output identical to the plain italic()/smallCaps() forms.
    assert.strictEqual(
        BCF.rtf.italicTitle(BCF.cite.titleSegments("Checks")),
        BCF.rtf.italic("Checks")
    );
    assert.strictEqual(
        BCF.rtf.smallCapsTitle(BCF.cite.titleSegments("Checks")),
        BCF.rtf.smallCaps("Checks")
    );
}

{
    // First cite, article whose short title carries an italicized case name:
    // the hereinafter renders it with citeproc-style flip-flop (roman inside
    // the italic title), not flattened into uniform italics.
    const a = cit("Ital1", "Doe", "<i>Katz</i> as Originalism",
        "<i>Katz</i> as Originalism: A Study",
        undefined, undefined, { type: "article-journal" });
    const b = cit("Ital2", "Doe", "Other Work", "Other Work",
        undefined, undefined, { type: "article-journal" });
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const first = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Jane Doe, {\\i0{}Katz} as Originalism: A Study (2020)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        first,
        "Jane Doe, {\\i0{}Katz} as Originalism: A Study (2020) " +
        "[hereinafter Doe, {\\i{}{\\i0{}Katz} as Originalism}]"
    );
    // Idempotent on reprocess.
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: first,
        rtf: BCF.rtf
    }), first);
}

{
    // Subsequent cite: the short title injected before "supra note" keeps
    // the flip-flopped case name too.
    const a = cit("Ital3", "Doe", "<i>Katz</i> as Originalism",
        "<i>Katz</i> as Originalism: A Study",
        1, undefined, { type: "article-journal" });
    const b = cit("Ital4", "Doe", "Other Work", "Other Work",
        undefined, undefined, { type: "article-journal" });
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Doe, supra note 4",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Doe, {\\i{}{\\i0{}Katz} as Originalism}, supra note 4"
    );
    assert.strictEqual(BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: out,
        rtf: BCF.rtf
    }), out);
}

{
    // Book-like item: small-caps title with the <i> span staying italic
    // (no flip — small caps isn't italics).
    const a = cit("Ital5", "Doe", "Understanding <i>Miranda</i>",
        "Understanding <i>Miranda</i>",
        undefined, undefined, { type: "book" });
    const b = cit("Ital6", "Doe", "Other Book", "Other Book",
        undefined, undefined, { type: "book" });
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Jane Doe, Understanding Miranda (2020)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Jane Doe, Understanding Miranda (2020) " +
        "[hereinafter {\\scaps Doe}, {\\scaps Understanding {\\i{}Miranda}}]"
    );
}

{
    const journal = cit(
        "J1",
        "Epps",
        "Checks",
        "Checks and Balances",
        undefined,
        undefined,
        { type: "article-journal", volume: "2024", "container-title": "Yale Law Journal" }
    );
    const run = buildRun({ 1: citation(1, [journal]) });
    const out = BCF.features.journalVolumeYear.rewrite({
        codeJson: { citationItems: [journal] },
        run,
        text: "Dan Epps, Checks and Balances, 2024 Yale L.J. 15 (2023)",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Dan Epps, Checks and Balances, 2024 Yale L.J. 15");
}

{
    const journal = cit(
        "J2",
        "Epps",
        "Checks",
        "Checks and Balances",
        undefined,
        undefined,
        { type: "article-journal", volume: "123", "container-title": "Yale Law Journal" }
    );
    const run = buildRun({ 1: citation(1, [journal]) });
    const text = "Dan Epps, Checks and Balances, 123 Yale L.J. 15 (2023)";
    assert.strictEqual(BCF.features.journalVolumeYear.rewrite({
        codeJson: { citationItems: [journal] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

// statute-year: title ends in the same year as the trailing parenthetical ->
// strip the redundant "(YYYY)" (Bluebook 12.3.2).
{
    const statute = cit(
        "S1", null, null, "Dodd-Frank Wall Street Reform and Consumer Protection Act of 2010",
        undefined, [], { type: "legislation" }
    );
    const run = buildRun({ 1: citation(1, [statute]) });
    const out = BCF.features.statuteYear.rewrite({
        codeJson: { citationItems: [statute] },
        run,
        text: "Dodd-Frank Wall Street Reform and Consumer Protection Act of 2010, Pub. L. No. 111-203 (2010)",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Dodd-Frank Wall Street Reform and Consumer Protection Act of 2010, Pub. L. No. 111-203");
}

// statute-year: parenthetical year differs from the title year (a codified
// statute's code-edition year) -> leave it alone.
{
    const statute = cit(
        "S2", null, null, "Sarbanes-Oxley Act of 2002",
        undefined, [], { type: "legislation" }
    );
    const run = buildRun({ 1: citation(1, [statute]) });
    const text = "Sarbanes-Oxley Act of 2002, 15 U.S.C. § 7201 (2018)";
    assert.strictEqual(BCF.features.statuteYear.rewrite({
        codeJson: { citationItems: [statute] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

// statute-year: non-statute item type with a year-ending title is untouched
// (journal-volume-year owns the journal case; this feature must not double-handle).
{
    const journal = cit(
        "S3", "Epps", null, "Some Reform Act of 2010",
        undefined, undefined, { type: "article-journal", volume: "123", "container-title": "Yale Law Journal" }
    );
    const run = buildRun({ 1: citation(1, [journal]) });
    const text = "Dan Epps, Some Reform Act of 2010, 123 Yale L.J. 15 (2010)";
    assert.strictEqual(BCF.features.statuteYear.rewrite({
        codeJson: { citationItems: [journal] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

// statute-year: idempotent -> running on already-stripped text is a no-op.
{
    const statute = cit(
        "S4", null, null, "Tax Reform Act of 1986",
        undefined, [], { type: "legislation" }
    );
    const run = buildRun({ 1: citation(1, [statute]) });
    const once = BCF.features.statuteYear.rewrite({
        codeJson: { citationItems: [statute] },
        run,
        text: "Tax Reform Act of 1986, Pub. L. No. 99-514 (1986)",
        rtf: BCF.rtf
    });
    assert.strictEqual(once, "Tax Reform Act of 1986, Pub. L. No. 99-514");
    const twice = BCF.features.statuteYear.rewrite({
        codeJson: { citationItems: [statute] },
        run,
        text: once,
        rtf: BCF.rtf
    });
    assert.strictEqual(twice, once);
}

{
    const book = cit(
        "B1",
        "Epps",
        "Title 2",
        "Title 2",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "45";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Dan Epps, {\\i{}Title 2}, 45",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Dan Epps, {\\i{}Title 2}, at 45");
}

{
    const book = cit(
        "B1b",
        "Epps",
        "Title 2",
        "Title 2",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "45";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Dan Epps, {\\i{}Title 2} 45",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Dan Epps, {\\i{}Title 2}, at 45");
}

{
    const book = cit(
        "B1c",
        "Epps",
        "Title 2",
        "Title 2",
        undefined,
        undefined,
        { type: "" }
    );
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Dan Epps, {\\i{}Title 2} 45",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Dan Epps, {\\i{}Title 2}, at 45");
}

{
    const book = cit(
        "B1d",
        "Taslitz",
        "Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868",
        "Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "59";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Andrew E. Taslitz, RECONSTRUCTING THE FOURTH AMENDMENT: A HISTORY OF SEARCH & SEIZURE, 1789-1868 59 (2006)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Andrew E. Taslitz, RECONSTRUCTING THE FOURTH AMENDMENT: A HISTORY OF SEARCH & SEIZURE, 1789-1868, at 59 (2006)"
    );
}

{
    const book = cit(
        "B1e",
        "Taslitz",
        "Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868",
        "Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868",
        undefined,
        undefined,
        { type: "report" }
    );
    book.locator = "45";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Andrew E. Taslitz, RECONSTRUCTING THE FOURTH AMENDMENT: A HISTORY OF SEARCH & SEIZURE, 1789-1868 45 (2006)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Andrew E. Taslitz, RECONSTRUCTING THE FOURTH AMENDMENT: A HISTORY OF SEARCH & SEIZURE, 1789-1868, at 45 (2006)"
    );
}

{
    // Regression: edition-bearing trailing parenthetical like
    // "(rev. ed. 2005)" must not block book-at. The screenshot from
    // 2026-05-23 showed Middlekauff's `Glorious Cause` cite ending in
    // "1763–1789 12 (rev. ed. 2005)" with no `, at` inserted because the
    // tail-regex only allowed `(YYYY)`.
    const book = cit(
        "B1f",
        "Middlekauff",
        "Glorious Cause",
        "The Glorious Cause: The American Revolution, 1763–1789",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "12";
    book.label = "page";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Robert Middlekauff, The Glorious Cause: The American Revolution, 1763–1789 12 (rev. ed. 2005)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Robert Middlekauff, The Glorious Cause: The American Revolution, 1763–1789, at 12 (rev. ed. 2005)"
    );
}

{
    // Editor parenthetical: "(Sarah Smith ed., 2010)".
    const book = cit(
        "B1g",
        "Jones",
        "Title 1900",
        "Some Title 1900",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "45";
    book.label = "page";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Mary Jones, Some Title 1900 45 (Sarah Smith ed., 2010)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Mary Jones, Some Title 1900, at 45 (Sarah Smith ed., 2010)"
    );
}

{
    // Regression: pincite "403-07" must get ", at" even when the CSL style
    // renders the range separator as an en-dash. In RTF the en-dash is the
    // control sequence \uc0\u8211{}; plainish decodes it so the action
    // check sees an en-dash while escapedLocator had a plain hyphen.
    const book = cit(
        "BA_endash",
        "Jones",
        "Short",
        "Some Title Ending in 1900",
        undefined, undefined,
        { type: "book" }
    );
    book.locator = "403-07";
    book.label = "page";
    const run = buildRun({ 1: citation(1, [book]) });
    const rtfWithEndash = "Mary Jones, Some Title Ending in 1900 403\\uc0\\u8211{}07 (2006)";
    assert.strictEqual(
        BCF.features.bookAt.rewrite({
            codeJson: { citationItems: [book] },
            run,
            text: rtfWithEndash,
            rtf: BCF.rtf
        }),
        "Mary Jones, Some Title Ending in 1900, at 403\\uc0\\u8211{}07 (2006)"
    );
    // Hyphen form (CSL style preserves hyphen) also works.
    assert.strictEqual(
        BCF.features.bookAt.rewrite({
            codeJson: { citationItems: [book] },
            run,
            text: "Mary Jones, Some Title Ending in 1900 403-07 (2006)",
            rtf: BCF.rtf
        }),
        "Mary Jones, Some Title Ending in 1900, at 403-07 (2006)"
    );
}

{
    // Regression: a page-plus-note pincite ("94 n.30", Rule 3.2(b)) must still
    // get ", at" — the locator isn't a bare page/range, so book-at must accept
    // it once it merely opens on a digit rather than requiring the whole
    // string to be numeric.
    const book = cit(
        "B1h",
        "Currie",
        "Currie",
        "The Constitution in the Supreme Court: The First Hundred Years, 1789–1888",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "94 n.30";
    book.label = "page";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "David P. Currie, The Constitution in the Supreme Court: The First Hundred " +
            "Years, 1789–1888 94 n.30 (1992)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "David P. Currie, The Constitution in the Supreme Court: The First Hundred " +
            "Years, 1789–1888, at 94 n.30 (1992)"
    );
}

{
    const book = cit(
        "B2",
        "Epps",
        "Title 2",
        "Title 2",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "45";
    const run = buildRun({ 1: citation(1, [book]) });
    const text = "Dan Epps, {\\i{}Title 2}, at 45";
    assert.strictEqual(BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

{
    const book = cit(
        "B3",
        "Epps",
        "Title Two",
        "Title Two",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "45";
    const run = buildRun({ 1: citation(1, [book]) });
    const text = "Dan Epps, {\\i{}Title Two}, 45";
    assert.strictEqual(BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

{
    // Regression: when a book has a short title that doesn't end in a
    // numeral but the long-form title does, the rendered first-cite still
    // ends in "<title-numeral> <locator>" and book-at must rewrite.
    const book = cit(
        "B4",
        "Stites",
        "Stites",
        "Private Interest and Public Gain: The Dartmouth College Case, 1819",
        undefined,
        undefined,
        { type: "book" }
    );
    book.locator = "78";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Francis N. Stites, Private Interest and Public Gain: The Dartmouth College Case, 1819 78",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Francis N. Stites, Private Interest and Public Gain: The Dartmouth College Case, 1819, at 78"
    );
}

// ---------------------------------------------------------------------------
// id-suppress: manual "Break id." correction.
// ---------------------------------------------------------------------------

// RTF escape citeproc-js emits for the U+200B sentinel, and the raw character
// the dialog stores in the cite's prefix.
const NOID_RTF = "\\uc0\\u8203{}";
const NOID = String.fromCharCode(0x200B);

{
    // Secondary source: wrong "Id." -> "Author, supra note N, at <loc>".
    // The flag rides on the prefix; the escaped sentinel rides at the head of
    // the rendered RTF. Both must be gone from the output.
    const a = cit("IDsupra", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const aFlag = cit("IDsupra", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    aFlag.prefix = NOID;
    aFlag.locator = "526-27";
    const b = cit("IDsupraB", "Brown", "Other", "Other Piece",
        undefined, undefined, { type: "article-journal" });
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(2, [b]),
        3: citation(3, [aFlag])
    });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "See id. at 526-27",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See Kerr, {\\i{}supra} note 1, at 526-27");

    // Idempotency: feeding the output back through is a no-op even though the
    // sentinel still rides on the prefix.
    assert.strictEqual(BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: out,
        rtf: BCF.rtf
    }), out);
}

{
    // The synthesized supra author carries the curly apostrophe citeproc uses
    // in the first cite, so "O’Connor, supra note 1" matches note 1's author.
    const a = cit("IDapos", "O'Connor", "Federalism", "Our Judicial Federalism",
        undefined, undefined, { type: "article-journal" });
    const aFlag = cit("IDapos", "O'Connor", "Federalism", "Our Judicial Federalism",
        undefined, undefined, { type: "article-journal" });
    aFlag.prefix = NOID;
    aFlag.locator = "3";
    const b = cit("IDaposB", "Brown", "Other", "Other Piece",
        undefined, undefined, { type: "article-journal" });
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(2, [b]),
        3: citation(3, [aFlag])
    });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "id. at 3",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "O\\uc0\\u8217{}Connor, {\\i{}supra} note 1, at 3"
    );
}

{
    // Authorless secondary source whose title carries an italicized case
    // name: the title-based supra flips the case name to roman inside the
    // italic title instead of flattening it.
    const a = cit("IDital", undefined, "The <i>Erie</i> Doctrine",
        "The <i>Erie</i> Doctrine Revisited",
        undefined, [], { type: "article-journal" });
    const aFlag = cit("IDital", undefined, "The <i>Erie</i> Doctrine",
        "The <i>Erie</i> Doctrine Revisited",
        undefined, [], { type: "article-journal" });
    aFlag.prefix = NOID;
    aFlag.locator = "99";
    const run = buildRun({
        1: citation(1, [a]),
        2: citation(3, [aFlag])
    });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "See id. at 99",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "See {\\i{}The {\\i0{}Erie} Doctrine}, {\\i{}supra} note 1, at 99"
    );
}

{
    // Same input WITHOUT the flag: untouched.
    const a = cit("IDsupra2", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const run = buildRun({ 1: citation(1, [a]), 2: citation(2, [a]) });
    const text = "See id. at 33";
    assert.strictEqual(BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text,
        rtf: BCF.rtf
    }), text);
}

{
    // Composition: id-suppress output feeds hereinafter, which injects the
    // short title before "supra note" when the work is ambiguous.
    const a = cit("IDcomp", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const a2 = cit("IDcompB", "Kerr", "History", "A Curious History",
        undefined, undefined, { type: "article-journal" });
    const run = eligibleRun({ 1: citation(1, [a, a2]) }, [a, a2]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "See Kerr, supra note 1, at 526-27",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See Kerr, {\\i{}Theory}, supra note 1, at 526-27");
}

{
    // Case WITH a Short Title: "Id." -> "<i>Iqbal</i>, 556 U.S. at 678".
    const c = cit("IDcase", null, "Iqbal", "Ashcroft v. Iqbal", undefined, [],
        { type: "legal_case", volume: "556", "container-title": "U.S." });
    const cFlag = cit("IDcase", null, "Iqbal", "Ashcroft v. Iqbal", undefined, [],
        { type: "legal_case", volume: "556", "container-title": "U.S." });
    cFlag.prefix = NOID;
    cFlag.locator = "678";
    const run = buildRun({ 1: citation(1, [c]), 2: citation(2, [cFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [cFlag] },
        run,
        text: NOID_RTF + "See id. at 678",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See {\\i{}Iqbal}, 556 U.S. at 678");
}

{
    // Case WITHOUT a Short Title: falls back to the full Case Name (italic).
    const cFlag = cit("IDcase2", null, undefined, "Ashcroft v. Iqbal", undefined, [],
        { type: "legal_case", volume: "556", "container-title": "U.S." });
    cFlag.prefix = NOID;
    cFlag.locator = "678";
    const run = buildRun({ 1: citation(1, [cFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [cFlag] },
        run,
        text: NOID_RTF + "Id. at 678",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}Ashcroft v. Iqbal}, 556 U.S. at 678");
}

{
    // Case missing Reporter Volume: can't build a reporter cite -> leave the
    // text (sentinel stripped) and skip.
    const cFlag = cit("IDcase3", null, "Iqbal", "Ashcroft v. Iqbal", undefined, [],
        { type: "legal_case", "container-title": "U.S." });
    cFlag.prefix = NOID;
    cFlag.locator = "678";
    const run = buildRun({ 1: citation(1, [cFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [cFlag] },
        run,
        text: NOID_RTF + "See id. at 678",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See id. at 678");
}

{
    // Statute (deferred type): leave the text, strip the sentinel.
    const sFlag = cit("IDstat", null, "Short", "Some Act", undefined, [],
        { type: "legislation" });
    sFlag.prefix = NOID;
    const run = buildRun({ 1: citation(1, [sFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [sFlag] },
        run,
        text: NOID_RTF + "See id. at 5",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See id. at 5");
}

{
    // Flagged but renders the long form (it's the first real cite): nothing to
    // suppress; strip the sentinel and leave the long form intact.
    const aFlag = cit("IDfirst", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    aFlag.prefix = NOID;
    const run = buildRun({ 1: citation(1, [aFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "Orin S. Kerr, An Equilibrium Theory, 125 Harv. L. Rev. 476 (2011)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Orin S. Kerr, An Equilibrium Theory, 125 Harv. L. Rev. 476 (2011)"
    );
}

{
    // Sentinel-strip robustness: raw character form and the RTF-escape form.
    assert.strictEqual(BCF.cite.stripNoId(NOID + "See id."), "See id.");
    assert.strictEqual(BCF.cite.stripNoId(NOID_RTF + "See id."), "See id.");
    assert.strictEqual(BCF.cite.hasNoId(NOID + "See"), true);
    assert.strictEqual(BCF.cite.hasNoId("See"), false);
}

{
    // Regression: citeproc italicizes "Id." per Bluebook ("{\\i{}Id.}"). The
    // rewrite must close that italic group so the short form renders roman, not
    // leave it open and italicize the whole cite. (No signal here.)
    const a = cit("IDital", "Merrill", "Common Law", "The Common Law Powers",
        undefined, undefined, { type: "chapter" });
    const aFlag = cit("IDital", "Merrill", "Common Law", "The Common Law Powers",
        undefined, undefined, { type: "chapter" });
    aFlag.prefix = NOID;
    const run = buildRun({ 1: citation(1, [a]), 2: citation(2, [aFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "{\\i{}Id.}",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}}Merrill, {\\i{}supra} note 1");
}

{
    // Italic signal + italic "Id." in one group ("{\\i{}See id.} at 5"): the
    // signal stays italic (group closed after it), the short form roman.
    const a = cit("IDital2", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const aFlag = cit("IDital2", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    aFlag.prefix = NOID;
    const run = buildRun({ 1: citation(1, [a]), 2: citation(2, [aFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "{\\i{}See id.} at 5",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}See }Kerr, {\\i{}supra} note 1, at 5");
}

{
    // Signature fallback: the earlier cite (note 2) and the flagged repeat
    // (note 12) are the same source but resolve to DIFFERENT item keys
    // (duplicate library item / URI variance). The URI map would make note 12
    // point at itself; the author+title signature recovers the real target,
    // note 2.
    const early = cit("URI_A", "Merrill", "Common Law", "The Common Law Powers",
        undefined, undefined, { type: "chapter" });
    const flagged = cit("URI_B", "Merrill", "Common Law", "The Common Law Powers",
        undefined, undefined, { type: "chapter" });
    flagged.prefix = NOID;
    const run = buildRun({ 1: citation(2, [early]), 2: citation(12, [flagged]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [flagged], properties: { noteIndex: 12 } },
        run,
        text: NOID_RTF + "{\\i{}Id.}",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}}Merrill, {\\i{}supra} note 2");
}

{
    // Self/forward guard: the earliest known appearance is this very note (the
    // prior same-source cite is invisible to Zotero, or this is the first cite).
    // We can't form a valid supra, so leave the "Id." (sentinel stripped).
    const flagged = cit("URI_SELF", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    flagged.prefix = NOID;
    const run = buildRun({ 1: citation(5, [flagged]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [flagged], properties: { noteIndex: 5 } },
        run,
        text: NOID_RTF + "{\\i{}Id.} at 9",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}Id.} at 9");
}

{
    // Suffix preservation: everything after the "Id. [at <loc>]" span — e.g.
    // a user-typed explanatory parenthetical — survives the rewrite.
    const a = cit("IDsfx", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const aFlag = cit("IDsfx", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    aFlag.prefix = NOID;
    const run = buildRun({ 1: citation(1, [a]), 2: citation(2, [aFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "See id. at 5 (discussing X)",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "See Kerr, {\\i{}supra} note 1, at 5 (discussing X)");

    // Idempotency even when the kept suffix itself contains "id.": the
    // supra-note guard recognizes the rewritten form and no-ops.
    const rewritten = "See Kerr, {\\i{}supra} note 1, at 5 (discussing id.)";
    assert.strictEqual(BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: rewritten,
        rtf: BCF.rtf
    }), rewritten);
}

{
    // Multi-pincite scrape: "Id. at 12, 15" keeps both pages, with no stray
    // trailing punctuation captured into the locator.
    const a = cit("IDmp", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const aFlag = cit("IDmp", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    aFlag.prefix = NOID;
    const run = buildRun({ 1: citation(1, [a]), 2: citation(2, [aFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [aFlag] },
        run,
        text: NOID_RTF + "Id. at 12, 15",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Kerr, {\\i{}supra} note 1, at 12, 15");
}

{
    // Case rewrite keeps the suffix, and an "id." inside that suffix doesn't
    // retrigger on a later pass (the "<Vol> <Reporter>" guard catches it).
    const c = cit("IDcsfx", null, "Iqbal", "Ashcroft v. Iqbal", undefined, [],
        { type: "legal_case", volume: "556", "container-title": "U.S." });
    const cFlag = cit("IDcsfx", null, "Iqbal", "Ashcroft v. Iqbal", undefined, [],
        { type: "legal_case", volume: "556", "container-title": "U.S." });
    cFlag.prefix = NOID;
    cFlag.locator = "678";
    const run = buildRun({ 1: citation(1, [c]), 2: citation(2, [cFlag]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [cFlag] },
        run,
        text: NOID_RTF + "Id. at 678 (overruling id.)",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}Iqbal}, 556 U.S. at 678 (overruling id.)");
    assert.strictEqual(BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [cFlag] },
        run,
        text: out,
        rtf: BCF.rtf
    }), out);
}

{
    // Authorless secondary source (e.g. a student note): cited by title, so
    // the synthesized short form is "<i>Short Title</i>, supra note N" — the
    // same shape the style itself renders for its ordinary supra cites.
    const early = cit("NoAuth", null, "Promise", "Originalism's Promise",
        undefined, [], { type: "article-journal" });
    const flagged = cit("NoAuth", null, "Promise", "Originalism's Promise",
        undefined, [], { type: "article-journal" });
    flagged.prefix = NOID;
    flagged.locator = "30";
    const run = buildRun({ 1: citation(2, [early]), 2: citation(12, [flagged]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [flagged], properties: { noteIndex: 12 } },
        run,
        text: NOID_RTF + "Id. at 30",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "{\\i{}Promise}, {\\i{}supra} note 2, at 30");
}

{
    // Never "supra note 0": when note numbering is unavailable (noteIndex 0,
    // e.g. an in-text document), leave the "Id." (sentinel stripped).
    const early = cit("Note0", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    const flagged = cit("Note0", "Kerr", "Theory", "An Equilibrium Theory",
        undefined, undefined, { type: "article-journal" });
    flagged.prefix = NOID;
    const run = buildRun({ 1: citation(0, [early]), 2: citation(0, [flagged]) });
    const out = BCF.features.idSuppress.rewrite({
        codeJson: { citationItems: [flagged], properties: { noteIndex: 0 } },
        run,
        text: NOID_RTF + "Id. at 9",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Id. at 9");
}

{
    // repairGroups: closes groups left open, drops unmatched closers, leaves
    // escaped braces alone.
    assert.strictEqual(BCF.rtf.repairGroups("{\\i{}abc"), "{\\i{}abc}");
    assert.strictEqual(BCF.rtf.repairGroups("abc}"), "abc");
    assert.strictEqual(BCF.rtf.repairGroups("a\\}b\\{c"), "a\\}b\\{c");
    assert.strictEqual(BCF.rtf.repairGroups("{\\i{}a}b"), "{\\i{}a}b");
}

{
    // book-at with the comma inside the italic group ("{\i{}Title 2,} 45"):
    // the splice must not eat the closing brace. repairGroups keeps the RTF
    // well-formed (at worst the italic span grows — never corrupt output).
    const book = cit("B5", "Epps", "Title 2", "Title 2",
        undefined, undefined, { type: "book" });
    book.locator = "45";
    const run = buildRun({ 1: citation(1, [book]) });
    const out = BCF.features.bookAt.rewrite({
        codeJson: { citationItems: [book] },
        run,
        text: "Dan Epps, {\\i{}Title 2,} 45",
        rtf: BCF.rtf
    });
    assert.strictEqual(out, "Dan Epps, {\\i{}Title 2, at 45}");
}

{
    // Rule 4.2(b) placement: the [hereinafter ...] bracket lands before the
    // cite's explanatory-parenthetical suffix, not after it.
    const a = cit("SfxA", "Epps", "Checks", "Checks and Balances");
    const b = cit("SfxB", "Epps", "Asymmetry", "Adversarial Asymmetry");
    a.suffix = "(discussing X)";
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Dan Epps, Checks and Balances (discussing X)",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Dan Epps, Checks and Balances [hereinafter Epps, {\\i{}Checks}] (discussing X)"
    );
}

{
    // Rule 4.2(b) placement: when the rendered citation ends with a URL,
    // the bracket goes before the URL (not after), even if the cite also has a
    // suffix that appears between the date parenthetical and the URL.
    const a = cit("UrlA", "Bellia", "Erie", "Erie and the Constitution");
    const b = cit("UrlB", "Bellia", "Asymmetry", "Adversarial Asymmetry");
    a.suffix = "(manuscript at 71)";
    const run = eligibleRun({
        1: citation(1, [a]),
        2: citation(1, [b])
    }, [a, b]);
    const out = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [a] },
        run,
        text: "Bellia, Erie (forthcoming 2026) (manuscript at 71), https://example.com/paper",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out,
        "Bellia, Erie (forthcoming 2026) (manuscript at 71) [hereinafter Bellia, {\\i{}Erie}], https://example.com/paper"
    );
    // Also works with no suffix — just a URL at the tail.
    const c = cit("UrlC", "Clark", "Erie", "Erie and the Constitution");
    const d = cit("UrlD", "Clark", "Other", "Other Work");
    const run2 = eligibleRun({
        1: citation(1, [c]),
        2: citation(1, [d])
    }, [c, d]);
    const out2 = BCF.features.hereinafter.rewrite({
        codeJson: { citationItems: [c] },
        run: run2,
        text: "Clark, Erie (2024), https://example.com/paper",
        rtf: BCF.rtf
    });
    assert.strictEqual(
        out2,
        "Clark, Erie (2024) [hereinafter Clark, {\\i{}Erie}], https://example.com/paper"
    );
}

{
    // Authorless works still land in the first-note map (id-suppress needs a
    // supra target even though they can't join the author-ambiguity buckets).
    const noAuth = cit("NAmap", null, "Promise", "Originalism's Promise",
        undefined, [], { type: "article-journal" });
    const run = buildRun({ 1: citation(3, [noAuth]) });
    assert.strictEqual(run.itemFirstNotes.get(BCF.cite.itemKey(noAuth)), 3);
    assert.strictEqual(run.itemCounts.get(BCF.cite.itemKey(noAuth)), 1);
}

{
    // earlierNote: numbered beats unnumbered (0) regardless of order; among
    // numbered the smaller wins; both unnumbered keeps the unknown.
    const en = BCF.run.earlierNote;
    assert.strictEqual(en(undefined, 0), 0);
    assert.strictEqual(en(undefined, 4), 4);
    assert.strictEqual(en(0, 4), 4);
    assert.strictEqual(en(4, 0), 4);
    assert.strictEqual(en(7, 4), 4);
    assert.strictEqual(en(4, 7), 4);
    assert.strictEqual(en(0, 0), 0);
    assert.strictEqual(en(0, undefined), 0);
}

{
    // A body-text cite (noteIndex 0) of a source must not hide its first
    // NUMBERED note: firstNoteFor -> 4, so id-suppress can still emit
    // "supra note 4". Both the key map and the signature map (duplicate
    // library item with a different key) must follow the same rule.
    const body = cit("NZa", "Zero", "Body", "Cited in the Body First",
        undefined, undefined, { type: "article-journal" });
    const dup = cit("NZb", "Zero", "Body", "Cited in the Body First",
        undefined, undefined, { type: "article-journal" });   // same signature
    const run = buildRun({
        0: citation(0, [body]),      // epigraph / body text: unnumbered
        1: citation(4, [body]),
        2: citation(7, [dup])
    });
    assert.strictEqual(run.itemFirstNotes.get(BCF.cite.itemKey(body)), 4);
    assert.strictEqual(run.itemFirstNotes.get(BCF.cite.itemKey(dup)), 7);
    assert.strictEqual(BCF.run.firstNoteFor(run, body, body.itemData), 4);
    assert.strictEqual(BCF.run.firstNoteFor(run, dup, dup.itemData), 4);

    // Numbered first, unnumbered later: unchanged answer.
    const run2 = buildRun({ 0: citation(4, [body]), 1: citation(0, [body]) });
    assert.strictEqual(BCF.run.firstNoteFor(run2, body, body.itemData), 4);

    // Never numbered: stays 0 so id-suppress keeps refusing "supra note 0".
    const run3 = buildRun({ 0: citation(0, [body]), 1: citation(0, [body]) });
    assert.strictEqual(BCF.run.firstNoteFor(run3, body, body.itemData), 0);
}

{
    // parseFieldCode is string-aware: a brace inside a citation prefix/suffix
    // (JSON does NOT escape literal braces) must not fool the boundary scanner.
    // Unmatched closer in a suffix: a naive depth counter stops early and
    // JSON.parse fails; the string-aware scanner skips it.
    const withCloser = 'ADDIN ZOTERO_ITEM CSL_CITATION ' +
        JSON.stringify({ citationItems: [{ id: 1, suffix: "see } foo" }] }) +
        ' RAW';
    const parsedCloser = BCF.cite.parseFieldCode(withCloser);
    assert(parsedCloser && parsedCloser.citationItems.length === 1);
    assert.strictEqual(parsedCloser.citationItems[0].suffix, "see } foo");

    // Unmatched opener in a prefix: a naive counter never returns to depth 0
    // inside the object and runs past the real close brace.
    const withOpener = 'ADDIN ZOTERO_ITEM CSL_CITATION ' +
        JSON.stringify({ citationItems: [{ id: 2, prefix: "see { foo" }] });
    const parsedOpener = BCF.cite.parseFieldCode(withOpener);
    assert(parsedOpener && parsedOpener.citationItems.length === 1);
    assert.strictEqual(parsedOpener.citationItems[0].prefix, "see { foo");

    // An escaped quote inside a string must not be mistaken for the string's
    // closing quote.
    const withQuote = 'ADDIN ZOTERO_ITEM CSL_CITATION ' +
        JSON.stringify({ citationItems: [{ id: 3, prefix: 'a "}" b' }] });
    const parsedQuote = BCF.cite.parseFieldCode(withQuote);
    assert.strictEqual(parsedQuote.citationItems[0].prefix, 'a "}" b');
}

{
    // itemKey handles the array uris (preferred), the array uri fallback, and
    // a singular string uri — the last of which a naive [0] index would
    // collapse to its first character.
    assert.strictEqual(
        BCF.cite.itemKey({ uris: ["http://z/items/A"] }), "http://z/items/A");
    assert.strictEqual(
        BCF.cite.itemKey({ uri: ["http://z/items/B"] }), "http://z/items/B");
    assert.strictEqual(
        BCF.cite.itemKey({ uri: "http://z/items/C" }), "http://z/items/C");
    assert.strictEqual(BCF.cite.itemKey({ id: 7 }), "id:7");
    assert.strictEqual(BCF.cite.itemKey(null), "");
}

(async function () {
    {
        const journal = cit(
            "PJ1",
            "Smith",
            "Journal Piece",
            "Journal Piece",
            undefined,
            undefined,
            { type: "article-journal", volume: "2024" }
        );
        const session = {
            outputFormat: "rtf",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        const out = await runPatch(
            session,
            session.citationsByIndex[1],
            "John Smith, Journal Piece, 2024 Yale L.J. 55 (2024)"
        );
        assert.strictEqual(out, "John Smith, Journal Piece, 2024 Yale L.J. 55");
    }

    {
        const book = cit(
            "PB1",
            "Jones",
            "History of 1868",
            "History of 1868",
            undefined,
            undefined,
            { type: "book" }
        );
        book.locator = "45";
        book.label = "page";
        const session = {
            outputFormat: "rtf",
            citationsByIndex: { 1: citation(1, [book]) }
        };
        const out = await runPatch(
            session,
            session.citationsByIndex[1],
            "Mary Jones, History of 1868 45 (2006)"
        );
        assert.strictEqual(out, "Mary Jones, History of 1868, at 45 (2006)");
    }

    {
        const journal = cit(
            "PJ2",
            "Taylor",
            "Another Journal Piece",
            "Another Journal Piece",
            undefined,
            undefined,
            { type: "article-journal", volume: "2023" }
        );
        const session = {
            outputFormat: "rtf",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        session.citationsByIndex[1].text =
            "Alex Taylor, Another Journal Piece, 2023 Harv. L. Rev. 10 (2023)";
        BCF.patch._prepareCitationTexts(session);
        assert.strictEqual(
            session.citationsByIndex[1].text,
            "Alex Taylor, Another Journal Piece, 2023 Harv. L. Rev. 10"
        );
    }

    {
        // Issue 2: book-at must still rewrite ", at" when the cite is *also*
        // hereinafter-eligible. Before the registry reorder, hereinafter ran
        // first, appended "[hereinafter ...]" to the end of the segment, and
        // book-at's $-anchored regex silently no-opped.
        const a = cit(
            "BAH1", "Taslitz", "Reconstructing",
            "Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868",
            undefined, undefined, { type: "book" }
        );
        a.locator = "59";
        a.label = "page";
        const b = cit(
            "BAH2", "Taslitz", "Treatise", "A Treatise on Search & Seizure",
            undefined, undefined, { type: "book" }
        );
        const session = {
            outputFormat: "rtf",
            citationsByIndex: {
                1: citation(1, [a]),
                2: citation(1, [b]),
                3: citation(2, [a]),
                4: citation(3, [b])
            }
        };
        const out = await runPatch(
            session,
            session.citationsByIndex[1],
            "Andrew E. Taslitz, Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868 59 (2006)"
        );
        assert.strictEqual(
            out,
            "Andrew E. Taslitz, Reconstructing the Fourth Amendment: A History of Search & Seizure, 1789-1868, at 59 (2006) " +
                "[hereinafter {\\scaps Taslitz}, {\\scaps Reconstructing}]"
        );
    }

    {
        // Output-format gate on the prewrite pass: HTML (Google Docs) and
        // plain-text sessions must pass through untouched — the chain emits
        // RTF fragments.
        const journal = cit(
            "HG1", "Smith", "Gate Piece", "Gate Piece",
            undefined, undefined, { type: "article-journal", volume: "2024" }
        );
        const RAW = "John Smith, Gate Piece, 2024 Yale L.J. 55 (2024)";
        const s = {
            outputFormat: "html",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        s.citationsByIndex[1].text = RAW;
        BCF.patch._prepareCitationTexts(s);
        assert.strictEqual(s.citationsByIndex[1].text, RAW);
    }

    {
        // While _updateDocument's prewrite pass is active, the setText hook
        // short-circuits (the cluster text was already rewritten upstream).
        // Delayed citations and other writes outside _updateDocument (no flag)
        // still get the full chain.
        const journal = cit(
            "PA1", "Smith", "Active Piece", "Active Piece",
            undefined, undefined, { type: "article-journal", volume: "2024" }
        );
        const RAW = "John Smith, Active Piece, 2024 Yale L.J. 55 (2024)";
        const session = {
            outputFormat: "rtf",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        session.__bcfPrewriteActive = true;
        assert.strictEqual(
            await runPatch(session, session.citationsByIndex[1], RAW), RAW);
        session.__bcfPrewriteActive = false;
        assert.strictEqual(
            await runPatch(session, session.citationsByIndex[1], RAW),
            "John Smith, Active Piece, 2024 Yale L.J. 55");
    }

    {
        // Style gate: the Epps Bluebook styles are HARD-WIRED (always allowed);
        // the styleID pref lists extra styles; the allStyles pref disables the
        // gate. Reuse journal-volume-year (strips a trailing "(YYYY)" when the
        // volume is itself that year) as an observable rewrite to gate on.
        const MAIN = "https://danepps.github.io/bluebook/BluebookDSEStyle.csl";
        const EXPERIMENTAL = "https://danepps.github.io/bluebook/BluebookDSEStyle-Experimental.csl";
        const TRADITIONAL = "http://www.zotero.org/styles/bluebook-law-review";
        const APA = "http://www.zotero.org/styles/apa";
        const PREF_EXTRAS = "extensions.bluebook-citations-fixer.styleID";
        const PREF_ALL = "extensions.bluebook-citations-fixer.allStyles";

        function journalSession(styleID) {
            const journal = cit(
                "SG1", "Lopez", "Gate Piece", "Gate Piece",
                undefined, undefined, { type: "article-journal", volume: "2024" }
            );
            const session = {
                outputFormat: "rtf",
                citationsByIndex: { 1: citation(1, [journal]) }
            };
            if (styleID !== undefined) session.data = { style: { styleID } };
            session.citationsByIndex[1].text =
                "Maria Lopez, Gate Piece, 2024 Yale L.J. 5 (2024)";
            return session;
        }
        const GATED = "Maria Lopez, Gate Piece, 2024 Yale L.J. 5";       // (2024) stripped
        const RAW = "Maria Lopez, Gate Piece, 2024 Yale L.J. 5 (2024)";  // untouched

        // (a) Built-in styles always pass, with NO pref configuration at all.
        withPrefs({}, () => {
            for (const id of [MAIN, EXPERIMENTAL]) {
                const s = journalSession(id);
                BCF.patch._prepareCitationTexts(s);
                assert.strictEqual(s.citationsByIndex[1].text, GATED);
            }
        });

        // (b) Any other style is blocked by default...
        withPrefs({}, () => {
            const s = journalSession(APA);
            BCF.patch._prepareCitationTexts(s);
            assert.strictEqual(s.citationsByIndex[1].text, RAW);
        });

        // (c) ...unless listed in the extras pref (e.g. the traditional
        // Bluebook Law Review checkbox) — any separator works...
        for (const extras of [TRADITIONAL, TRADITIONAL + ", " + APA, APA + ";" + TRADITIONAL]) {
            withPrefs({ [PREF_EXTRAS]: extras }, () => {
                const s = journalSession(TRADITIONAL);
                BCF.patch._prepareCitationTexts(s);
                assert.strictEqual(s.citationsByIndex[1].text, GATED);
            });
        }

        // (d) ...or allStyles is on (gate disabled).
        withPrefs({ [PREF_ALL]: true }, () => {
            const s = journalSession(APA);
            BCF.patch._prepareCitationTexts(s);
            assert.strictEqual(s.citationsByIndex[1].text, GATED);
        });

        // (e) Style unreadable -> fail open (rewrite), never silently dark.
        withPrefs({}, () => {
            const s = journalSession(undefined); // no session.data.style
            BCF.patch._prepareCitationTexts(s);
            assert.strictEqual(s.citationsByIndex[1].text, GATED);
        });

        // Direct predicate checks, including the fallback styleID locations
        // and the legacy "(none)" sentinel (filtered out of extras; built-ins
        // unaffected).
        withPrefs({ [PREF_EXTRAS]: TRADITIONAL }, () => {
            assert(BCF.patch._styleAllowed({ data: { style: { styleID: MAIN } } }));
            assert(BCF.patch._styleAllowed({ data: { style: { styleID: TRADITIONAL } } }));
            assert(!BCF.patch._styleAllowed({ data: { style: { styleID: APA } } }));
            assert(BCF.patch._styleAllowed({}));                 // unknown -> fail open
            assert(BCF.patch._styleAllowed({ styleID: MAIN }));  // session.styleID fallback
        });
        withPrefs({ [PREF_EXTRAS]: "(none)" }, () => {
            assert(BCF.patch._styleAllowed({ data: { style: { styleID: MAIN } } }));
            assert(!BCF.patch._styleAllowed({ data: { style: { styleID: "(none)" } } }));
            assert(!BCF.patch._styleAllowed({ data: { style: { styleID: APA } } }));
        });
    }

    {
        // Output-format gate now fails CLOSED: a missing or unknown
        // outputFormat skips the chain on both paths — injecting RTF
        // fragments into an unidentified format would corrupt the document,
        // which is worse than the plugin going dark.
        const journal = cit(
            "FC1", "Smith", "Closed Piece", "Closed Piece",
            undefined, undefined, { type: "article-journal", volume: "2024" }
        );
        const RAW = "John Smith, Closed Piece, 2024 Yale L.J. 55 (2024)";

        const noFmt = { citationsByIndex: { 1: citation(1, [journal]) } };
        noFmt.citationsByIndex[1].text = RAW;
        assert.strictEqual(BCF.patch._prepareCitationTexts(noFmt), false);
        assert.strictEqual(noFmt.citationsByIndex[1].text, RAW);

        const weird = { outputFormat: "weird", citationsByIndex: { 1: citation(1, [journal]) } };
        weird.citationsByIndex[1].text = RAW;
        assert.strictEqual(BCF.patch._prepareCitationTexts(weird), false);
        assert.strictEqual(weird.citationsByIndex[1].text, RAW);

        // Per-field path skips a format-less session too.
        const s = { citationsByIndex: { 1: citation(1, [journal]) } };
        assert.strictEqual(await runPatch(s, s.citationsByIndex[1], RAW), RAW);

        // Happy path reports success — this is what arms the setText
        // short-circuit flag in the _updateDocument wrapper.
        const ok = { outputFormat: "rtf", citationsByIndex: { 1: citation(1, [journal]) } };
        ok.citationsByIndex[1].text = RAW;
        assert.strictEqual(BCF.patch._prepareCitationTexts(ok), true);
    }

    {
        // patch.run requires an ACTIVE command. In current Zotero,
        // execCommand's cleanup clears only currentDoc/currentWindow —
        // currentSession persists after the command ends — so a truthy
        // currentSession without currentDoc is stale state and must pass
        // through untouched.
        const journal = cit(
            "AS1", "Smith", "Stale Piece", "Stale Piece",
            undefined, undefined, { type: "article-journal", volume: "2024" }
        );
        const RAW = "John Smith, Stale Piece, 2024 Yale L.J. 55 (2024)";
        const session = {
            outputFormat: "rtf",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        const field = {
            async getCode() {
                return "ADDIN ZOTERO_ITEM CSL_CITATION " +
                    JSON.stringify(session.citationsByIndex[1]);
            }
        };
        Zotero.Integration.currentSession = session;
        Zotero.Integration.currentDoc = false;
        try {
            assert.strictEqual(await BCF.patch.run(field, RAW), RAW);
        } finally {
            Zotero.Integration.currentSession = null;
        }
    }

    {
        // ---- 2026-12-03 review fixes ----

        // book-at: the title numeral must be a whole number in the rendered
        // text. An article titled "... Rule 11" starting on page 111 renders
        // "111, 125"; the "11" must not match the tail of "111".
        const art = {
            id: "RV1", uris: ["http://zotero.org/users/local/items/RV1"],
            locator: "125", label: "page",
            itemData: { type: "article-journal", author: [{ family: "Roe" }],
                title: "Rethinking Rule 11", volume: "100", page: "111" }
        };
        const ART = "Jane Roe, {\\i{}Rethinking Rule 11}, 100 Harv. L. Rev. 111, 125 (1990)";
        assert.strictEqual(
            BCF.features.bookAt.rewriteText(ART, { citationItems: [art] }, null), ART);
        // ...while the real collision still gets ", at".
        const bk = {
            id: "RV2", uris: ["http://zotero.org/users/local/items/RV2"],
            locator: "45", label: "page",
            itemData: { type: "book", author: [{ family: "Roe" }], title: "Rule 11" }
        };
        assert.strictEqual(
            BCF.features.bookAt.rewriteText(
                "Jane Roe, {\\scaps Rule 11} 45 (1990)", { citationItems: [bk] }, null),
            "Jane Roe, {\\scaps Rule 11}, at 45 (1990)");

        // id-suppress: the pincite comes from the rendered "Id. at ..." (en
        // dash kept), a page-plus-note pincite is not duplicated, and a
        // non-page locator label is left as rendered.
        const src = (pos, extra) => Object.assign({
            id: "RV3", uris: ["http://zotero.org/users/local/items/RV3"], position: pos,
            itemData: { type: "article-journal", author: [{ family: "Doe" }],
                title: "Long Title", "title-short": "Short" }
        }, extra || {});
        const flagged = (extra) => src(2, Object.assign({ prefix: BCF.NOID_SENTINEL }, extra));
        const idRun = buildRun({
            1: citation(1, [src(0)]),
            2: citation(5, [flagged({ locator: "526-27", label: "page" })])
        });
        assert.strictEqual(
            BCF.features.idSuppress.rewriteText(
                "{\\i{}Id.} at 526\\uc0\\u8211{}27.",
                citation(5, [flagged({ locator: "526-27", label: "page" })]), idRun),
            "{\\i{}}Doe, {\\i{}supra} note 1, at 526\\uc0\\u8211{}27.");
        assert.strictEqual(
            BCF.features.idSuppress.rewriteText(
                "{\\i{}Id.} at 94 n.30.",
                citation(5, [flagged({ locator: "94 n.30", label: "page" })]), idRun),
            "{\\i{}}Doe, {\\i{}supra} note 1, at 94 n.30.");
        assert.strictEqual(
            BCF.features.idSuppress.rewriteText(
                "{\\i{}Id.} \\uc0\\u167{} 5.",
                citation(5, [flagged({ locator: "5", label: "section" })]), idRun),
            "{\\i{}Id.} \\uc0\\u167{} 5.");

        // setText path: Zotero's Field.getCode() returns only the JSON, with
        // no "CSL_CITATION" marker. It must still be recognized as a citation.
        const jv = {
            id: "RV4", uris: ["http://zotero.org/users/local/items/RV4"],
            itemData: { type: "article-journal", author: [{ family: "Poe" }],
                title: "A Piece", volume: "2010" }
        };
        const jvCit = { citationItems: [jv], properties: { noteIndex: 1 } };
        const jvSession = () => ({ citationsByIndex: { 1: jvCit }, outputFormat: "rtf" });
        const RAWJ = "Ann Poe, {\\i{}A Piece}, 2010 Wis. L. Rev. 1 (2010)";
        const OUTJ = "Ann Poe, {\\i{}A Piece}, 2010 Wis. L. Rev. 1";
        {
            const s = jvSession();
            Zotero.Integration.currentSession = s;
            Zotero.Integration.currentDoc = true;
            try {
                assert.strictEqual(await BCF.patch.run(
                    { getCode() { return JSON.stringify(jvCit); } }, RAWJ), OUTJ);
                // A bibliography field's JSON has no citationItems: untouched.
                assert.strictEqual(await BCF.patch.run(
                    { getCode() { return JSON.stringify({ uncited: [], custom: [] }); } }, RAWJ), RAWJ);
            } finally {
                Zotero.Integration.currentSession = null;
                Zotero.Integration.currentDoc = false;
            }
        }

        // Lifecycle, against stand-ins shaped like Zotero's classes:
        // CitationField inherits setText from Field, and writeDelayedCitation
        // calls setText BEFORE the field code exists.
        const saved = {
            Field: Zotero.Integration.Field,
            CitationField: Zotero.Integration.CitationField,
            Session: Zotero.Integration.Session
        };
        class Field {
            getCode() { return "{}"; }
            async setText(t) { this.written = t; return true; }
        }
        class CitationField extends Field {}
        function Session() {}
        Session.prototype.writeDelayedCitation = async function (field, cit_) {
            await field.setText("\\uldash{" + cit_.text + "}");
        };
        Session.prototype._updateDocument = async function () {};
        Session.prototype.updateDocument = async function () {};
        Object.assign(Zotero.Integration, { Field, CitationField, Session });
        const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
        const diagWas = BCF.diag.enabled;
        try {
            // A dead 1.3.3 wrapper left as an OWN setText on the subclass.
            CitationField.prototype.setText = function (text) {
                var field = this;
                return Promise.resolve()
                    .then(function () { return BCF.patch.run(field, text); })
                    .then(function () { throw new TypeError("stale wrapper ran"); });
            };
            BCF.patch.install();
            assert(!hasOwn(CitationField.prototype, "setText"), "stale wrapper removed on install");

            // Delayed citation: rewritten from the live citation object, with
            // the delayed-styling wrapper kept around the result.
            const s = new Session();
            Object.assign(s, jvSession());
            Zotero.Integration.currentSession = s;
            Zotero.Integration.currentDoc = true;
            const f = new CitationField();
            const live = Object.assign({ field: f, text: RAWJ }, jvCit);
            await s.writeDelayedCitation(f, live);
            assert.strictEqual(f.written, "\\uldash{" + OUTJ + "}");
            assert.strictEqual(s.__bcfDelayedCitation, null);
            // Diag off: nothing was instrumented.
            assert(!hasOwn(CitationField.prototype, "setText"));

            // Diag on: instrumentation wraps the inherited method, and
            // uninstall removes it instead of pinning a copy on the subclass.
            BCF.diag.enabled = true;
            await s.writeDelayedCitation(f, live);
            assert(hasOwn(CitationField.prototype, "setText"));
            BCF.patch.uninstall();
            assert(!hasOwn(CitationField.prototype, "setText"), "instrumentation removed on uninstall");
            const g = new CitationField();
            await g.setText("plain");
            assert.strictEqual(g.written, "plain");
        } finally {
            BCF.diag.enabled = diagWas;
            try { BCF.patch.uninstall(); } catch (_) {}
            Zotero.Integration.currentSession = null;
            Zotero.Integration.currentDoc = false;
            Object.assign(Zotero.Integration, saved);
        }
    }

    {
        // Lifecycle: install on fully stubbed Integration seams, then verify
        // (a) the prewrite short-circuit flag arms only when the prepare pass
        // succeeds, and (b) uninstall restores only methods still holding OUR
        // wrapper — an overwrapping third-party patch is left in place.
        const Integration = Zotero.Integration;
        const savedField = Integration.Field;
        const savedSession = Integration.Session;
        const savedExec = Integration.execCommand;

        const origSetText = function (t) { return "orig:" + t; };
        const origExec = async function () { return "exec"; };
        let flagSeen = null;
        const origUpdate = async function () { return "update"; };
        const origDelayed = async function () { return "delayed"; };
        const origInternal = async function () {
            flagSeen = this.__bcfPrewriteActive;
            return "internal";
        };

        Integration.Field = function () {};
        Integration.Field.prototype.setText = origSetText;
        Integration.Session = function () {};
        Integration.Session.prototype.updateDocument = origUpdate;
        Integration.Session.prototype.writeDelayedCitation = origDelayed;
        Integration.Session.prototype._updateDocument = origInternal;
        Integration.execCommand = origExec;

        BCF.patch.install();
        assert.strictEqual(BCF.patch._needsInstall(), false);
        assert.notStrictEqual(Integration.Field.prototype.setText, origSetText);

        const journal = cit(
            "LC1", "Smith", "Life Piece", "Life Piece",
            undefined, undefined, { type: "article-journal", volume: "2024" }
        );

        // (a) success arms the flag (and the wrapper's finally clears it)...
        const okSession = {
            outputFormat: "rtf",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        okSession.citationsByIndex[1].text = "x";
        assert.strictEqual(
            await Integration.Session.prototype._updateDocument.call(okSession),
            "internal");
        assert.strictEqual(flagSeen, true);
        assert.strictEqual(okSession.__bcfPrewriteActive, false);

        // ...a gated skip leaves it off...
        flagSeen = null;
        const htmlSession = {
            outputFormat: "html",
            citationsByIndex: { 1: citation(1, [journal]) }
        };
        await Integration.Session.prototype._updateDocument.call(htmlSession);
        assert(!flagSeen);

        // ...and a prepare-pass crash leaves it off without breaking the
        // document update.
        flagSeen = null;
        const savedPrepare = BCF.patch._prepareCitationTexts;
        BCF.patch._prepareCitationTexts = function () { throw new Error("boom"); };
        try {
            assert.strictEqual(
                await Integration.Session.prototype._updateDocument.call(okSession),
                "internal");
        } finally {
            BCF.patch._prepareCitationTexts = savedPrepare;
        }
        assert(!flagSeen);

        // (b) a third-party wrapper installed on top of ours survives
        // uninstall; everything still holding our wrapper is restored.
        const foreign = function () {};
        Integration.Field.prototype.setText = foreign;
        BCF.patch.uninstall();
        assert.strictEqual(Integration.Field.prototype.setText, foreign);
        assert.strictEqual(Integration.execCommand, origExec);
        assert.strictEqual(Integration.Session.prototype.updateDocument, origUpdate);
        assert.strictEqual(Integration.Session.prototype.writeDelayedCitation, origDelayed);
        assert.strictEqual(Integration.Session.prototype._updateDocument, origInternal);

        Integration.Field = savedField;
        Integration.Session = savedSession;
        Integration.execCommand = savedExec;
    }

    // -----------------------------------------------------------------------
    // style-sync: keep the installed Epps Bluebook styles current.
    // -----------------------------------------------------------------------

    // The two hard-wired built-ins; style-sync must source them from
    // BCF.patch.BUILTIN_STYLE_IDS and nowhere else.
    const SS_IDS = BCF.styleSync.styleIDs();
    const SS_MAIN = SS_IDS[0];
    const SS_EXP = SS_IDS[1];
    const SS_LOCAL = "2026-05-31T00:00:00+00:00";
    const SS_NEWER = "2026-06-15T00:00:00+00:00";
    const SS_OLDER = "2025-01-02T00:00:00+00:00";
    const SS_NOW = 1750000000000;

    // Minimal CSL document: the <id> and <updated> elements are all the
    // checker reads before validation.
    const cslDoc = (id, updated) =>
        `<?xml version="1.0"?><style xmlns="http://purl.org/net/xbiblio/csl"><info><id>${id}</id><title>${id}</title>` +
        `<updated>${updated}</updated></info></style>`;

    // Both built-ins installed, carrying the same local <updated>.
    const installedAt = (updated) => {
        const styles = {};
        SS_IDS.forEach((id) => { styles[id] = { styleID: id, updated }; });
        return styles;
    };

    // Stub deps recording every call. Anything not supplied falls back to a
    // benign default; BCF.styleSync._mergeDeps only replaces functions, so the
    // real Zotero-touching implementations are never reached here.
    function syncDeps(o) {
        o = o || {};
        const calls = { getStyle: [], fetch: [], validate: [], install: [] };
        const deps = {
            getInstalledStyles: () => Object.values(o.styles || {}).filter(Boolean),
            installTargets: () => [],
            withStyleChange: async (task, current) => {
                while (deps.commandActive()) {
                    await deps.commandPromise();
                    if (!current()) return undefined;
                }
                return task();
            },
            now: () => (o.now !== undefined ? o.now : SS_NOW),
            getStyle: async (id) => {
                calls.getStyle.push(id);
                return (o.styles && Object.prototype.hasOwnProperty.call(o.styles, id))
                    ? o.styles[id] : null;
            },
            fetch: async (id) => {
                calls.fetch.push(id);
                if (o.onFetch) await o.onFetch(id);
                if (o.fetchError) throw new Error("network down");
                return typeof o.csl === "function" ? o.csl(id)
                    : (o.csl !== undefined ? o.csl : cslDoc(id, SS_NEWER));
            },
            validate: async (text) => {
                calls.validate.push(text);
                if (o.onValidate) await o.onValidate(text);
                if (o.validateError) throw new Error("invalid CSL");
            },
            commandActive: () => !!o.commandActive,
            commandPromise: () => (o.commandPromise ? o.commandPromise() : Promise.resolve()).finally(() => { o.commandActive = false; }),
            install: async (id, text) => {
                calls.install.push([id, text]);
                if (o.onInstall) o.onInstall(id, text);
                if (o.installError) throw new Error("install failed");
                // A real install rewrites the style file, so a later getStyle()
                // sees the fetched <updated>. `afterInstall` overrides that to
                // simulate a silent no-op / vanished / unreadable style.
                if (o.styles) {
                    if (o.afterInstall) {
                        o.styles[id] = o.afterInstall(id, text);
                    } else {
                        const m = /<updated>\s*([^<]*?)\s*<\/updated>/.exec(text);
                        o.styles[id] = { updated: m ? m[1] : undefined };
                    }
                }
            }
        };
        return { deps, calls };
    }

    {
        // parseUpdated: both RFC3339 offset forms (the published styles use
        // "+00:00"), surrounding whitespace, and every unusable input.
        assert.strictEqual(
            BCF.styleSync.parseUpdated(cslDoc(SS_MAIN, "2026-05-31T00:00:00Z")),
            Date.parse("2026-05-31T00:00:00Z"));
        assert.strictEqual(
            BCF.styleSync.parseUpdated(cslDoc(SS_MAIN, "2026-05-31T00:00:00+00:00")),
            Date.parse("2026-05-31T00:00:00Z"));
        assert.strictEqual(
            BCF.styleSync.parseUpdated(cslDoc(SS_MAIN, "\n  2026-05-31T00:00:00Z  \n")),
            Date.parse("2026-05-31T00:00:00Z"));
        assert.strictEqual(BCF.styleSync.parseUpdated("<style><info></info></style>"), null);
        assert.strictEqual(BCF.styleSync.parseUpdated("<updated>not a date</updated>"), null);
        assert.strictEqual(BCF.styleSync.parseUpdated(null), null);
        assert.strictEqual(BCF.styleSync.parseUpdated(undefined), null);
        assert.strictEqual(BCF.styleSync.parseUpdated(42), null);

        // parseStyleID reads the first <id> element, trimmed.
        assert.strictEqual(BCF.styleSync.parseStyleID(cslDoc(SS_MAIN, SS_LOCAL)), SS_MAIN);
        assert.strictEqual(BCF.styleSync.parseStyleID("<style/>"), null);
        assert.strictEqual(BCF.styleSync.parseStyleID(null), null);

        // localUpdated: parseable -> ms; anything else -> null (never install
        // on an indeterminate comparison).
        assert.strictEqual(BCF.styleSync.localUpdated({ updated: SS_LOCAL }),
            Date.parse(SS_LOCAL));
        assert.strictEqual(BCF.styleSync.localUpdated({ updated: "garbage" }), null);
        assert.strictEqual(BCF.styleSync.localUpdated({}), null);
        assert.strictEqual(BCF.styleSync.localUpdated(null), null);

        // Zotero strips the positive timezone offset and replaces T with a
        // space in Style.updated. Read the actual CSL, not this display value.
        for (const stamp of ["2026-09-12T13:53:44+00:00", "2026-09-12T13:53:44+05:30",
            "2026-01-12T13:53:44Z", "2026-09-12T13:53:44-04:00"]) {
            const style = { updated: "2026-09-12 13:53:44",
                getXML: () => cslDoc(SS_MAIN, stamp) };
            assert.strictEqual(BCF.styleSync.localUpdated(style), Date.parse(stamp));
        }
        assert.strictEqual(BCF.styleSync.localUpdated({ updated: "2026-09-12 13:53:44" }), null);
        assert.strictEqual(BCF.styleSync.localUpdated({ updated: SS_LOCAL, getXML: () => "<style/>" }), null);
        assert.strictEqual(BCF.styleSync.localUpdated({ updated: SS_LOCAL,
            getXML() { throw new Error("file unavailable"); } }), null);
    }

    {
        // Opening Settings reads installed revisions without checking the
        // network, installing styles, or stamping the last-check preference.
        const styles = installedAt(SS_LOCAL);
        styles[SS_MAIN] = { getXML: () => cslDoc(SS_MAIN, "2026-09-12T14:14:28+00:00") };
        delete styles[SS_EXP];
        const { deps, calls } = syncDeps({ styles });
        const versions = await BCF.styleSync.installedVersions(deps);
        assert.strictEqual(versions[0].status, "installed");
        assert.strictEqual(versions[0].updated, Date.parse("2026-09-12T14:14:28Z"));
        assert.strictEqual(versions[1].status, "not-installed");
        assert.strictEqual(versions[1].updated, null);
        assert.strictEqual(calls.fetch.length + calls.validate.length + calls.install.length, 0);
        deps.getStyle = async id => {
            if (id === SS_MAIN) throw new Error("lookup unavailable");
            return { getXML: () => "<style/>" };
        };
        const unavailable = await BCF.styleSync.installedVersions(deps);
        assert.strictEqual(unavailable[0].status, "unavailable");
        assert.strictEqual(unavailable[1].status, "installed");
        assert.strictEqual(unavailable[1].updated, null);
    }

    {
        // Real incident: a successful install was reported unverified because
        // 13:53 UTC became 18:53 UTC in America/Chicago. It must verify once,
        // then report up-to-date without another install on the next check.
        const stamp = "2026-09-12T13:53:44+00:00";
        const styles = installedAt(SS_LOCAL);
        for (const id of SS_IDS) styles[id].getXML = () => cslDoc(id, SS_LOCAL);
        const { deps, calls } = syncDeps({ styles, csl: id => cslDoc(id, stamp),
            afterInstall: (_id, text) => ({ updated: "2026-09-12 13:53:44", getXML: () => text }) });
        const result = await BCF.styleSync.check(deps);
        assert.strictEqual(result.counts.updated, 2);
        assert.strictEqual(result.counts.unverified, 0);
        assert.strictEqual((await BCF.styleSync.check(deps)).counts.upToDate, 2);
        assert.strictEqual(calls.install.length, 2);
        // An update within the former five-hour error window must not be skipped.
        const newer = Date.parse("2026-09-12T14:00:00Z");
        assert(BCF.styleSync.isRemoteNewer(newer, BCF.styleSync.localUpdated(styles[SS_MAIN])));
    }

    {
        // isRemoteNewer is STRICTLY newer: equal must not reinstall (Zotero
        // rewrites the file on install, so >= would loop forever).
        const older = Date.parse(SS_OLDER);
        const local = Date.parse(SS_LOCAL);
        const newer = Date.parse(SS_NEWER);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(newer, local), true);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(local, local), false);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(older, local), false);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(null, local), false);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(newer, null), false);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(NaN, local), false);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(newer, NaN), false);
        assert.strictEqual(BCF.styleSync.isRemoteNewer(Infinity, local), false);
    }

    {
        // Remote strictly newer: both styles install, and the bytes installed
        // are byte-identical to the bytes fetched and validated (no second
        // download can slip different content in).
        const fetched = {};
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            csl: (id) => {
                const text = cslDoc(id, SS_NEWER);
                fetched[id] = text;
                return text;
            }
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.updated, 2);
        assert.strictEqual(calls.install.length, 2);
        calls.install.forEach(([id, text]) => {
            assert.strictEqual(text, fetched[id]);
            assert(calls.validate.indexOf(text) !== -1);
        });
        assert.strictEqual(BCF.styleSync.summaryLabel(res), "Updated 2 styles");
    }

    {
        // Post-install verification: install() resolving is not success. If the
        // re-read style still carries the OLD <updated> (silent no-op), the
        // result is "unverified", never "updated", and the label says so.
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            afterInstall: () => ({ updated: SS_LOCAL })
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(calls.install.length, 2);
        assert.strictEqual(res.counts.updated, 0);
        assert.strictEqual(res.counts.unverified, 2);
        assert.strictEqual(res.counts.failed, 0);
        res.results.forEach((r) => {
            assert.strictEqual(r.status, "unverified");
            assert.strictEqual(r.installed, Date.parse(SS_LOCAL));
            assert.strictEqual(r.remote, Date.parse(SS_NEWER));
        });
        assert.strictEqual(BCF.styleSync.summaryLabel(res),
            "2 styles installed but not verified");
    }

    {
        // Style gone after install (getStyle -> null) and style present with an
        // unparseable <updated>: both unverified, not failed.
        for (const after of [() => null, () => ({ updated: "garbage" })]) {
            const { deps } = syncDeps({ styles: installedAt(SS_LOCAL), afterInstall: after });
            const res = await BCF.styleSync.check(deps);
            assert.strictEqual(res.counts.unverified, 2);
            assert.strictEqual(res.counts.updated, 0);
            res.results.forEach((r) => assert.strictEqual(r.installed, null));
        }
    }

    {
        // Post-install re-read THROWING is still "unverified" (the install may
        // well have succeeded) — and one good + one unverified reports both.
        let installs = 0;
        const base = syncDeps({ styles: installedAt(SS_LOCAL) });
        const origGet = base.deps.getStyle;
        base.deps.getStyle = async (id) => {
            // Second style: blow up only on the re-read after its install.
            if (id === SS_EXP && installs === 2) throw new Error("styles offline");
            return origGet(id);
        };
        const origInstall = base.deps.install;
        base.deps.install = async (id, text) => { installs++; return origInstall(id, text); };
        const res = await BCF.styleSync.check(base.deps);
        assert.strictEqual(res.counts.updated, 1);
        assert.strictEqual(res.counts.unverified, 1);
        assert.strictEqual(BCF.styleSync.summaryLabel(res),
            "Updated 1 style; 1 style installed but not verified");
    }

    {
        // Remote equal -> no install (strictly newer only).
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            csl: (id) => cslDoc(id, SS_LOCAL)
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.upToDate, 2);
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(BCF.styleSync.summaryLabel(res), "Up to date");
    }

    {
        // Remote older -> no install.
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            csl: (id) => cslDoc(id, SS_OLDER)
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.upToDate, 2);
        assert.strictEqual(calls.install.length, 0);
    }

    {
        // Style not installed -> never auto-installed, and no network round
        // trip wasted on it.
        const { deps, calls } = syncDeps({ styles: {} });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.notInstalled, 2);
        assert.strictEqual(calls.fetch.length, 0);
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(BCF.styleSync.summaryLabel(res),
            "Epps Bluebook styles not installed");
    }

    {
        // Network failure: check() RESOLVES (never rejects), nothing installs,
        // the local style is untouched, and the label says so honestly.
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            fetchError: true
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.failed, 2);
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(BCF.styleSync.summaryLabel(res), "2 checks failed");
    }

    {
        // Wrong remote <id> (redirect, mispublished file) -> failed, no
        // install: those bytes are not the style we asked for.
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            csl: () => cslDoc("http://www.zotero.org/styles/apa", SS_NEWER)
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.failed, 2);
        assert.strictEqual(calls.validate.length, 0);
        assert.strictEqual(calls.install.length, 0);
    }

    {
        // Validation rejection -> failed, install never called.
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            validateError: true
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.failed, 2);
        assert.strictEqual(calls.validate.length, 2);
        assert.strictEqual(calls.install.length, 0);
    }

    {
        // Malformed remote (no parseable <updated>) -> skipped, not failed:
        // bad metadata and a dead network are operationally different.
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            csl: (id) => cslDoc(id, "")
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.skipped, 2);
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(BCF.styleSync.summaryLabel(res),
            "2 styles skipped: invalid metadata");
    }

    {
        // Unreadable local <updated> -> skipped BEFORE any fetch.
        const styles = {};
        styles[SS_MAIN] = { styleID: SS_MAIN, updated: "garbage" };
        styles[SS_EXP] = { styleID: SS_EXP };
        const { deps, calls } = syncDeps({ styles });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.skipped, 2);
        assert.strictEqual(calls.fetch.length, 0);
        assert.strictEqual(calls.install.length, 0);
    }

    {
        // Mixed results: one update plus one failure must disclose BOTH — a
        // partial failure can never hide behind an "Updated…" label.
        const styles = installedAt(SS_LOCAL);
        const { deps, calls } = syncDeps({
            styles,
            csl: (id) => {
                if (id === SS_EXP) throw new Error("404");
                return cslDoc(id, SS_NEWER);
            }
        });
        const res = await BCF.styleSync.check(deps);
        assert.strictEqual(res.counts.updated, 1);
        assert.strictEqual(res.counts.failed, 1);
        assert.strictEqual(calls.install.length, 1);
        assert.strictEqual(BCF.styleSync.summaryLabel(res),
            "Updated 1 style; 1 check failed");

        // Remaining label shapes, from synthesized counts.
        const label = (counts) => BCF.styleSync.summaryLabel({ counts });
        assert.strictEqual(label({ updated: 1 }), "Updated 1 style");
        assert.strictEqual(label({ updated: 1, skipped: 1 }),
            "Updated 1 style; 1 style skipped: invalid metadata");
        assert.strictEqual(label({ skipped: 1 }), "1 style skipped: invalid metadata");
        assert.strictEqual(label({ upToDate: 1, notInstalled: 1 }), "Up to date");
        assert.strictEqual(label({ failed: 1, upToDate: 1 }), "1 check failed");
        assert.strictEqual(label({}), "Nothing to check");
        assert.strictEqual(BCF.styleSync.summaryLabel(null), "Check failed");
    }

    {
        // shouldCheck: 24h throttle, clock-rollback guard, enable pref.
        const P_EN = BCF.styleSync.PREF_ENABLED;
        const P_LC = BCF.styleSync.PREF_LAST_CHECK;
        const HOUR = 60 * 60 * 1000;
        // Unset prefs -> defaults (enabled, never checked) -> due.
        withPrefs({}, () => assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), true));
        withPrefs({ [P_LC]: "0" }, () =>
            assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), true));
        withPrefs({ [P_LC]: String(SS_NOW - HOUR) }, () =>
            assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), false));
        withPrefs({ [P_LC]: String(SS_NOW - 25 * HOUR) }, () =>
            assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), true));
        // Clock rolled back / junk future value must not disable sync forever.
        withPrefs({ [P_LC]: String(SS_NOW + 100 * HOUR) }, () =>
            assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), true));
        // Disabled beats staleness.
        withPrefs({ [P_EN]: false, [P_LC]: String(SS_NOW - 25 * HOUR) }, () =>
            assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), false));
        withPrefs({ [P_EN]: true, [P_LC]: String(SS_NOW - 25 * HOUR) }, () =>
            assert.strictEqual(BCF.styleSync.shouldCheck(SS_NOW), true));
    }

    {
        // lastCheck is stamped as a STRING ms epoch when a run finishes —
        // after a successful run AND after a failed one, so a dead network
        // can't turn the startup path into an every-launch fetch. The manual
        // button also ignores the enable pref: check() never reads it.
        const P_LC = BCF.styleSync.PREF_LAST_CHECK;
        await withPrefsAsync({ [BCF.styleSync.PREF_ENABLED]: false }, async (writes) => {
            const ok = syncDeps({ styles: installedAt(SS_LOCAL), now: SS_NOW });
            const res = await BCF.styleSync.check(ok.deps);
            assert.strictEqual(res.counts.updated, 2);
            assert.deepStrictEqual(writes[writes.length - 1], [P_LC, String(SS_NOW)]);
            assert.strictEqual(typeof writes[writes.length - 1][1], "string");

            const bad = syncDeps({
                styles: installedAt(SS_LOCAL),
                fetchError: true,
                now: SS_NOW + 1000
            });
            const res2 = await BCF.styleSync.check(bad.deps);
            assert.strictEqual(res2.counts.failed, 2);
            assert.deepStrictEqual(writes[writes.length - 1], [P_LC, String(SS_NOW + 1000)]);
        });
    }

    {
        // Reentrancy: the startup timer firing while the pane button is
        // mid-check must share the one run, not double-fetch.
        let release;
        const gate = new Promise((r) => { release = r; });
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            csl: (id) => cslDoc(id, SS_LOCAL),
            onFetch: () => gate
        });
        const p1 = BCF.styleSync.check(deps);
        const p2 = BCF.styleSync.check(deps);
        assert.strictEqual(p1, p2);
        release();
        await p1;
        assert.strictEqual(calls.fetch.length, 2);   // one per style, not four
        // A call after the run settles starts a fresh one.
        const p3 = BCF.styleSync.check(deps);
        assert.notStrictEqual(p3, p1);
        await p3;
        assert.strictEqual(calls.fetch.length, 4);
    }

    {
        // Generation token: cancel() (shutdown) during a pending fetch stops
        // the run before it can install anything.
        let release, entered;
        const gate = new Promise((r) => { release = r; });
        const started = new Promise((r) => { entered = r; });
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            onFetch: () => { entered(); return gate; }
        });
        const p = BCF.styleSync.check(deps);
        await started;                // the first fetch is in flight
        BCF.styleSync.cancel();
        release();
        const res = await p;
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(res.counts.updated, 0);
        assert.strictEqual(res.counts.cancelled, 2);
        assert.strictEqual(calls.fetch.length, 1);   // 2nd style aborts earlier
    }

    {
        // ...and cancel() after validation but before installation likewise
        // prevents the install (a timer cancel alone could not).
        let release, entered;
        const gate = new Promise((r) => { release = r; });
        const started = new Promise((r) => { entered = r; });
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            onValidate: () => { entered(); return gate; }
        });
        const p = BCF.styleSync.check(deps);
        await started;
        BCF.styleSync.cancel();
        release();
        const res = await p;
        assert.strictEqual(calls.validate.length, 1);
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(res.counts.cancelled, 2);
    }

    {
        // An active integration command must finish before we install:
        // Styles.install -> reinit -> resetSessionStyles rebuilds every open
        // session's engine, which mid-refresh would swap it underfoot.
        let release, entered;
        const gate = new Promise((r) => { release = r; });
        const started = new Promise((r) => { entered = r; });
        let commandDone = false;
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            commandActive: true,
            commandPromise: () => { entered(); return gate.then(() => { commandDone = true; }); },
            onInstall: () => { assert.strictEqual(commandDone, true); }
        });
        const p = BCF.styleSync.check(deps);
        await started;
        assert.strictEqual(calls.install.length, 0);   // still waiting
        release();
        const res = await p;
        assert.strictEqual(res.counts.updated, 2);
        assert.strictEqual(calls.install.length, 2);
    }

    {
        // A generation bump DURING that wait still prevents the install.
        let release, entered;
        const gate = new Promise((r) => { release = r; });
        const started = new Promise((r) => { entered = r; });
        const { deps, calls } = syncDeps({
            styles: installedAt(SS_LOCAL),
            commandActive: true,
            commandPromise: () => { entered(); return gate; }
        });
        const p = BCF.styleSync.check(deps);
        await started;
        BCF.styleSync.cancel();
        release();
        const res = await p;
        assert.strictEqual(calls.install.length, 0);
        assert.strictEqual(res.counts.cancelled, 2);
    }

    {
        // ---- 1.3.5: parentheticals after the year, and "; " inside them ----
        const jr = (id, vol) => ({
            id, uris: ["http://zotero.org/users/local/items/" + id],
            itemData: { type: "article-journal", author: [{ family: id }], title: "T", volume: vol }
        });
        const one = { citationItems: [jr("PY1", "2010")] };
        const strip = (s) => BCF.features.journalVolumeYear.rewriteText(s, one, null);
        // The duplicate year goes even when an explanatory parenthetical follows.
        assert.strictEqual(
            strip("Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (2010) (noting X)"),
            "Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (noting X)");
        // ...including several, and one nested level.
        assert.strictEqual(
            strip("Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (2010) (quoting Roe (1973)) (emphasis added)"),
            "Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (quoting Roe (1973)) (emphasis added)");
        // A year that is not the cite's last non-parenthetical element stays.
        assert.strictEqual(
            strip("Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (2010), reprinted in X"),
            "Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (2010), reprinted in X");
        // Statutes: same, and only the year the title ends in.
        const st = { citationItems: [{
            id: "PY2", uris: ["http://zotero.org/users/local/items/PY2"],
            itemData: { type: "legislation", title: "Fair Sentencing Act of 2010" }
        }] };
        assert.strictEqual(
            BCF.features.statuteYear.rewriteText(
                "Fair Sentencing Act of 2010, Pub. L. No. 111-220 (2010) (reducing the disparity)", st, null),
            "Fair Sentencing Act of 2010, Pub. L. No. 111-220 (reducing the disparity)");
        assert.strictEqual(
            BCF.features.statuteYear.rewriteText(
                "Fair Sentencing Act of 2010, 21 U.S.C. \\uc0\\u167{} 841 (2018) (as amended)", st, null),
            "Fair Sentencing Act of 2010, 21 U.S.C. \\uc0\\u167{} 841 (2018) (as amended)");

        // A "; " inside a parenthetical is not the cite delimiter.
        const two = "A (2010) (noting X; arguing Y); B (2011)";
        const segs = BCF.rtf.segments(two, 2);
        assert(segs);
        assert.strictEqual(segs[0].text, "A (2010) (noting X; arguing Y)");
        assert.strictEqual(segs[1].text, "B (2011)");
        // Unbalanced parentheses fall back to the plain split.
        const lop = BCF.rtf.segments("Part 1) of A; B", 2);
        assert(lop);
        assert.strictEqual(lop[1].text, "B");
        const lop2 = BCF.rtf.segments("A (unclosed; B", 2);
        assert(lop2);
        assert.strictEqual(lop2[0].text, "A (unclosed");
        // Still null when no reading gives the expected count.
        assert.strictEqual(BCF.rtf.segments("A; B; C", 2), null);
        // End to end: both sources in the cluster are rewritten.
        assert.strictEqual(
            BCF.features.journalVolumeYear.rewriteText(
                "Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (2010) (noting X; arguing Y); " +
                "Roe, {\\i{}T}, 2011 Wis. L. Rev. 5 (2011)",
                { citationItems: [jr("PY1", "2010"), jr("PY3", "2011")] }, null),
            "Poe, {\\i{}T}, 2010 Wis. L. Rev. 1 (noting X; arguing Y); " +
            "Roe, {\\i{}T}, 2011 Wis. L. Rev. 5");
    }

    console.log("bluebook-citations-fixer node tests passed");
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
