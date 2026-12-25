"use strict";

// Feature: Bluebook Rule 4.2(b) "hereinafter".
//
// When a document cites multiple works by the same author:
//   First cite: append  [hereinafter Author, <i>Short Title</i>]
//   Subsequent cite:    rewrite "Author, supra note N"
//                       to       "Author, <i>Short Title</i>, supra note N"
//
// The author names and the short title each take the typeface the companion
// style gives them in its own cites (BCF.cite.authorFont / titleFont): small
// caps for both in a book or report, roman author with an italic title for an
// article or chapter, all roman for an unpublished manuscript.
//
// Operates on the RTF string Zotero is about to write for a single cluster.
// Multi-item clusters ("A; B") are split on "; " so each hereinafter lands
// inline after its own sub-cite.
//
// Contract (see lib/patch.js):
//   rewrite(ctx) -> string | undefined
//     ctx = { session, field, codeJson, run, text, rtf }

BCF.features.hereinafter = {
    id: "hereinafter",

    rewrite: function (ctx) {
        return BCF.features.hereinafter.rewriteText(ctx.text, ctx.codeJson, ctx.run);
    },

    rewriteCitation: function (ctx) {
        if (!ctx || !ctx.citation) return ctx && ctx.text;
        return BCF.features.hereinafter.rewriteText(ctx.text, ctx.citation, ctx.run);
    },

    rewriteText: function (text, codeJson, run) {
        var items = BCF.cite.itemsOf(codeJson);
        if (!items.length) return text;

        // Decide up front whether any item in this cluster is actually
        // eligible and has a usable short title. If none, short-circuit.
        var anyWork = false;
        for (var i = 0; i < items.length; i++) {
            if (BCF.run.shouldUseHereinafter(run, items[i])) { anyWork = true; break; }
        }
        if (!anyWork) {
            BCF.diag.event("skip:hereinafter", "no eligible item in cluster");
            return text;
        }

        // Split multi-item clusters into per-subcite segments.
        var segments = BCF.rtf.segments(text, items.length);
        if (!segments) {
            BCF.diag.event("skip:hereinafter", "could not split multi-cite cluster");
            return text;
        }

        var rewrote = false;
        for (var j = 0; j < items.length; j++) {
            var item = items[j];
            if (!BCF.run.shouldUseHereinafter(run, item)) continue;
            var data = BCF.run.itemData(run, item);
            var shortTitle = BCF.cite.shortTitle(data);
            if (!shortTitle) {
                BCF.diag.event("skip:hereinafter", "no short title for " + BCF.cite.itemKey(item));
                continue;
            }

            var seg = segments[j];
            var newSeg = BCF.features.hereinafter._rewriteSegment(
                seg.text, item, data, shortTitle
            );
            if (newSeg !== null && newSeg !== seg.text) {
                seg.text = newSeg;
                rewrote = true;
            }
        }

        if (!rewrote) {
            BCF.diag.event("skip:hereinafter", "no rewrite");
            return text;
        }

        // Rejoin.
        var out = "";
        for (var k = 0; k < segments.length; k++) {
            if (k > 0) out += segments[k].sep || "; ";
            out += segments[k].text;
        }
        return out;
    },

    _rewriteSegment: function (segRtf, citItem, itemData, shortTitle) {
        // Dispatch: subsequent-cite path (by citeproc position OR text-match
        // on "supra note", since citeproc sometimes reports position=0 for
        // short-form cites) vs. first-cite path.
        var isSubsequent = BCF.cite.isSubsequentPosition(citItem) ||
            BCF.features.hereinafter._hasSupraNote(segRtf);

        if (isSubsequent) {
            return BCF.features.hereinafter._rewriteSubsequent(segRtf, itemData, shortTitle, citItem);
        }
        return BCF.features.hereinafter._rewriteFirst(segRtf, itemData, shortTitle, citItem);
    },

    // RTF fragment for the short title, in the typeface the style uses for
    // this item's title. Embedded <i>/<em> markup in the title field is
    // rendered with citeproc-style flip-flop (roman inside italics, italic
    // inside small caps or roman) rather than flattened into the surrounding
    // style.
    _titleFrag: function (itemData) {
        var segs = BCF.cite.titleSegments(BCF.cite.shortTitleRaw(itemData));
        switch (BCF.cite.titleFont(itemData)) {
            case "smallcaps": return BCF.rtf.smallCapsTitle(segs);
            case "roman": return BCF.rtf.romanTitle(segs);
            default: return BCF.rtf.italicTitle(segs);
        }
    },

    _hasSupraNote: function (rtf) {
        return /\bsupra\s+note\b/i.test(BCF.rtf.plainish(rtf));
    },

    _hasIdCite: function (rtf) {
        return /\bid\./i.test(BCF.rtf.plainish(rtf));
    },

    _rewriteFirst: function (segRtf, itemData, shortTitle, citItem) {
        var plain = BCF.rtf.plainish(segRtf);
        // Idempotency: already has "[hereinafter ...<shortTitle>...]" (loose).
        // Matches both the legacy form ("[hereinafter <ShortTitle>]") and the
        // current form ("[hereinafter Author, <ShortTitle>]") so we don't
        // double-inject when reprocessing a document.
        var rx = new RegExp(
            "\\[hereinafter\\b[^\\]]*" + BCF.cite.escapeRegex(shortTitle) + "[^\\]]*\\]",
            "i"
        );
        if (rx.test(plain)) return null;
        // Safety: never append [hereinafter] to short-form cites.
        if (/\bsupra\s+note\b/i.test(plain)) return null;
        if (BCF.features.hereinafter._hasIdCite(segRtf)) return null;

        // Inline RTF. setText wraps the whole string in {\rtf ...} if
        // needed; inline groups are fine.
        var authorPrefix = BCF.features.hereinafter._authorPrefix(itemData);
        var titleFrag = BCF.features.hereinafter._titleFrag(itemData);
        var inside = (authorPrefix ? authorPrefix + ", " : "") + titleFrag;
        var bracket = " [hereinafter " + inside + "]";

        // Rule 4.2(b) places the bracket after the citation proper (the date
        // parenthetical) but BEFORE any explanatory parenthetical. Insertion
        // priority (first match wins):
        //   1. Before the cite's own suffix, if found at the segment tail.
        //   2. Before a trailing URL (citeproc appends the item URL after the
        //      date parenthetical; the bracket belongs before it per practice).
        //   3. Appended at segment end (historical fallback).
        // Note: the suffix check uses $, so it fails when a URL follows the
        // suffix in the rendered text — the URL check then compensates.
        var suffixPlain = citItem && citItem.suffix
            ? BCF.rtf.plainish(String(citItem.suffix)).trim() : "";
        if (suffixPlain) {
            var suffixRe = new RegExp(
                "\\s*" + BCF.cite.escapeRegex(suffixPlain) + "\\s*$"
            );
            var off = BCF.rtf.findPlainOffset(segRtf, suffixRe);
            if (off >= 0) {
                return segRtf.slice(0, off) + bracket + segRtf.slice(off);
            }
        }
        var urlOff = BCF.rtf.findPlainOffset(segRtf, /[,\s]+https?:\/\/\S+\s*$/i);
        if (urlOff >= 0) {
            return segRtf.slice(0, urlOff) + bracket + segRtf.slice(urlOff);
        }
        return segRtf + bracket;
    },

    // Short-form author names, exactly as the style renders them in a supra
    // cite (its et-al-subsequent-min is 4): "A", "A & B", "A, B & C", and
    // "A et al." for four or more. "et al." is not italicized; it takes the
    // author's own typeface (Rule 15.1), inside the same small-caps group
    // when there is one.
    _authorPrefix: function (itemData) {
        var names = BCF.features.hereinafter._listNames(BCF.cite.surnames(itemData));
        if (!names) return "";
        return BCF.cite.authorFont(itemData) === "smallcaps"
            ? BCF.rtf.smallCaps(names)
            : BCF.rtf.escape(names);
    },

    _listNames: function (surnames) {
        var n = surnames.length;
        if (!n) return "";
        if (n === 1) return surnames[0];
        if (n <= 3) return surnames.slice(0, -1).join(", ") + " & " + surnames[n - 1];
        return surnames[0] + " et al.";
    },

    _rewriteSubsequent: function (segRtf, itemData, shortTitle, citItem) {
        var plain = BCF.rtf.plainish(segRtf);
        // Idempotency: short title already appears before "supra note".
        var beforeSupra = new RegExp(
            BCF.cite.escapeRegex(shortTitle) + "[^,]*,?\\s*supra\\s+note",
            "i"
        );
        if (beforeSupra.test(plain)) return null;

        var titleFrag = BCF.features.hereinafter._titleFrag(itemData);

        // Find ", supra note" in the plainish projection, insert before it
        // in the RTF at the equivalent offset.
        var needle = /,\s+supra\s+note\b/i;
        var rtfOffset = BCF.rtf.findPlainOffset(segRtf, needle);
        if (rtfOffset >= 0) {
            return segRtf.slice(0, rtfOffset) + ", " + titleFrag + segRtf.slice(rtfOffset);
        }

        // "Suppress Author" cite: citeproc drops the author entirely, so the
        // render is a bare "supra note N" (possibly behind a signal) with no
        // author comma to anchor on. Rule 4.2(b) still wants the hereinafter
        // name — inject the short title before "supra". Gated on the cite's
        // own suppress-author flag so an oddly-rendered authored cite can't
        // pick up a stray title.
        if (!citItem ||
            !(citItem["suppress-author"] || citItem.suppressAuthor)) return null;
        var range = BCF.rtf.findPlainRange(segRtf, /(^|\s)supra\s+note\b/i);
        if (!range) return null;
        var insertAt;
        if (!range.match[1]) {
            // "supra" opens the segment; insert at the very start so the
            // title lands before any formatting group wrapping "supra".
            insertAt = 0;
        } else if (/\s/.test(segRtf.charAt(range.start))) {
            // range.start is the literal whitespace before "supra"; insert
            // just after it, outside any group that wraps "supra" itself.
            insertAt = range.start + 1;
        } else {
            // The whitespace came from an RTF escape; fall back to the
            // offset of "supra" itself.
            insertAt = BCF.rtf.plainIndexToRtf(
                segRtf, range.match.index + range.match[1].length
            );
        }
        return segRtf.slice(0, insertAt) + titleFrag + ", " + segRtf.slice(insertAt);
    }
};
