"use strict";

// Feature: manual "break id." correction.
//
// Bluebook "Id." is only valid when the *immediately preceding* citation is the
// same source. When a user has a hand-typed citation (invisible to Zotero /
// citeproc) sitting between two Zotero cites of the same source, citeproc treats
// the two Zotero cites as consecutive and wrongly renders the second as "Id.".
//
// The citation dialog lets the user flag such a cite (a sentinel stored at the
// head of the cite's `prefix` — see BCF.NOID_SENTINEL). This feature detects the
// flag, lets citeproc emit its (wrong) "Id." downstream, then rewrites that
// finished RTF into the correct short form for the source type:
//
//   case             -> "<Short>, <Vol> <Reporter> at <loc>"  (short name italic)
//   unreported case  -> "<Short>, <Vol> <Reporter> <Page>, at <loc>", or
//                        "<Short>, slip op. at <loc>" with no reporter
//   everything else  -> "<Author>, supra note N, at <loc>"
//                        (hereinafter then injects the short title when ambiguous)
//                        — books, articles, reports, webpages, blog posts,
//                        working papers, theses, generic items, ...: every
//                        type the style itself short-cites with supra. A
//                        book's volume precedes the author; podcasts use the
//                        show name; films, interviews and letters the title.
//
// Out of scope (detected, sentinel stripped, original text left intact + diag):
//   - a flagged cite that renders no "Id." (it's the document's first cite, so
//     citeproc already produced the long form — nothing to point back to);
//   - reported cases missing Reporter / Reporter Volume;
//   - statutes, bills, regulations, treaties and patents (no supra).
//
// Runs FIRST in the chain so the rest (especially hereinafter) sees the
// corrected short form. Idempotent: once rewritten the segment no longer shows
// "Id.", so a later pass strips the (still-present) sentinel and no-ops.
//
// Contract (see lib/patch.js):
//   rewrite(ctx)         -> string | undefined   (Field.setText path)
//   rewriteCitation(ctx) -> string | undefined   (Session._updateDocument path)

BCF.features.idSuppress = {
    id: "id-suppress",

    rewrite: function (ctx) {
        return BCF.features.idSuppress.rewriteText(ctx.text, ctx.codeJson, ctx.run);
    },

    rewriteCitation: function (ctx) {
        if (!ctx || !ctx.citation) return ctx && ctx.text;
        return BCF.features.idSuppress.rewriteText(ctx.text, ctx.citation, ctx.run);
    },

    rewriteText: function (text, codeJson, run) {
        var items = BCF.cite.itemsOf(codeJson);
        if (!items.length) return text;

        // Cheap gate: only touch clusters that actually carry the flag. Also
        // surface any prefix carrying a non-ASCII char (diagnostic): lets us
        // confirm whether the sentinel actually reached the field code.
        var anyFlagged = false;
        for (var f = 0; f < items.length; f++) {
            var pre = items[f] && items[f].prefix;
            if (pre && /[^\x20-\x7E]/.test(pre)) {
                BCF.diag.event("id-suppress:prefix", Array.prototype.map.call(
                    String(pre), function (c) { return c.charCodeAt(0); }).join(","));
            }
            if (BCF.cite.hasNoId(pre)) anyFlagged = true;
        }
        if (!anyFlagged) return text;

        var segments = BCF.rtf.segments(text, items.length);
        if (!segments) {
            // Can't split reliably — don't risk a bad rewrite, but still strip
            // the sentinel so it never shows in the document.
            BCF.diag.event("skip:id-suppress", "could not split multi-cite cluster; stripping sentinel");
            return BCF.cite.stripNoId(text);
        }

        // Note index of this cluster (from the field-code / live citation
        // properties), used to reject self/forward `supra` references.
        var currentNote = BCF.cite.noteIndexOf(codeJson);

        var rewrote = false;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (!BCF.cite.hasNoId(item && item.prefix)) continue;

            var seg = segments[i];
            var newSeg = BCF.features.idSuppress._rewriteSegment(seg.text, item, run, currentNote);
            if (newSeg !== null && newSeg !== seg.text) {
                seg.text = newSeg;
                rewrote = true;
            }
        }

        if (!rewrote) return text;

        var out = "";
        for (var k = 0; k < segments.length; k++) {
            if (k > 0) out += segments[k].sep || "; ";
            out += segments[k].text;
        }
        return out;
    },

    // Plain-text span of the rendered "Id." short form that gets replaced:
    // "Id." plus the " at " before a pincite. The pincite itself stays in the
    // tail exactly as citeproc rendered it (en dashes, star pages, timestamps,
    // "94 n.30"), so it never has to be parsed. A cite with no locator of its
    // own only counts " at " when a page number follows, since the user may have
    // typed that text as a suffix.
    ID_SPAN_RE: /\bid\.(?:(\s+at\s+)(?=\*?\d))?/i,
    ID_SPAN_WITH_LOCATOR_RE: /\bid\.(?:(\s+at\s+)(?=\S))?/i,

    // Types that never take the supra path — see the header comment.
    NO_SUPRA_TYPES: ["legislation", "bill", "regulation", "treaty", "patent"],

    _rewriteSegment: function (segRtf, item, run, currentNote) {
        var data = BCF.run.itemData(run, item);
        var plain = BCF.rtf.plainish(segRtf);

        // No "Id." form means there is nothing to suppress — but we must still
        // strip the sentinel so it never shows. This also covers the
        // out-of-scope "flagged cite is the document's first cite" case:
        // citeproc renders the long form (no "Id."), which we leave untouched.
        if (!/\bid\./i.test(plain)) {
            BCF.diag.event("skip:id-suppress", "no id. form (first-cite or already short)");
            return BCF.cite.stripNoId(segRtf);
        }

        // Only page pincites are handled. "Id. § 5" / "Id. ¶ 12" carry their
        // own label and no "at", so the "at <page>" template would garble
        // them — leave those as rendered.
        var label = item && item.label != null ? String(item.label).trim().toLowerCase() : "";
        var hasLocator = item && item.locator != null && String(item.locator).trim() !== "";
        if (hasLocator && label && label !== "page" && label !== "page-first" &&
                label !== "page-subsequent" && label !== "locator") {
            BCF.diag.event("skip:id-suppress", "non-page locator label " + label);
            return BCF.cite.stripNoId(segRtf);
        }

        // Everything before the pincite is replaced (see ID_SPAN_RE).
        var range = BCF.rtf.findPlainRange(segRtf, hasLocator
            ? BCF.features.idSuppress.ID_SPAN_WITH_LOCATOR_RE
            : BCF.features.idSuppress.ID_SPAN_RE);
        if (!range) return BCF.cite.stripNoId(segRtf);
        var atPin = BCF.features.idSuppress._atPincite(item, plain, !!range.match[1]);

        var t = BCF.cite.itemType(data);
        var shortForm;

        if (t === "case" || t === "legal_case") {
            var source = BCF.features.idSuppress._caseSource(data, !!atPin);
            if (!source) {
                BCF.diag.event("skip:id-suppress", "case-reporter-missing " + BCF.cite.itemKey(item));
                return BCF.cite.stripNoId(segRtf);
            }
            // Short name comes from the Short Title field (title-short), else
            // the full Case Name.
            var nameFrag = BCF.features.hereinafter._titleFrag(data) + ", ";
            // Idempotency for id.-bearing suffixes: once rewritten, the
            // segment shows "<Short>, <Vol> <Reporter>" (or "<Short>, slip
            // op." / "<Short>, No. N") — don't let an "id." inside a kept
            // suffix (e.g. "(overruling id.)") trigger a second rewrite.
            var namePlain = BCF.rtf.plainish(nameFrag);
            if (source.marks.some(function (m) { return plain.indexOf(namePlain + m) !== -1; })) {
                BCF.diag.event("skip:id-suppress", "already in reporter short form");
                return BCF.cite.stripNoId(segRtf);
            }
            shortForm = nameFrag + BCF.rtf.escape(source.text) + (atPin ? source.sep + atPin : "");
        } else if (BCF.features.idSuppress.NO_SUPRA_TYPES.indexOf(t) !== -1) {
            BCF.diag.event("skip:id-suppress", "unsupported-type " + t + " " + BCF.cite.itemKey(item));
            return BCF.cite.stripNoId(segRtf);
        } else {
            // A flagged secondary source rendered as "Id." never contains
            // "supra note"; if the segment already has one, it's either the
            // proper short form or our own earlier rewrite (possibly with an
            // "id." inside a kept suffix) — leave it alone.
            if (/\bsupra\s+note\b/i.test(plain)) {
                BCF.diag.event("skip:id-suppress", "already in supra short form");
                return BCF.cite.stripNoId(segRtf);
            }
            var firstNote = BCF.run.firstNoteFor(run, item, data);
            // A `supra` must point to an EARLIER, NUMBERED note. firstNote < 1
            // means note numbering is unavailable (in-text style, or noteIndex
            // unreadable) — never emit "supra note 0".
            if (firstNote == null || firstNote < 1) {
                BCF.diag.event("skip:id-suppress", "no first-note for " + BCF.cite.itemKey(item));
                return BCF.cite.stripNoId(segRtf);
            }
            // If the earliest known appearance is this note or later (e.g. the
            // prior cite of this source is hand-typed / invisible to Zotero,
            // or this is genuinely the first cite), we can't synthesize a
            // valid target — leave the "Id." rather than emit a self-reference.
            if (currentNote > 0 && firstNote >= currentNote) {
                BCF.diag.event("skip:id-suppress",
                    "self/forward supra (first=" + firstNote + " cur=" + currentNote + ") " +
                    BCF.cite.itemKey(item));
                return BCF.cite.stripNoId(segRtf);
            }
            var lead = BCF.features.idSuppress._supraLead(data, t);
            if (lead === null) {
                BCF.diag.event("skip:id-suppress", "no author or title for " + BCF.cite.itemKey(item));
                return BCF.cite.stripNoId(segRtf);
            }
            // "supra" is italicized (Bluebook); "note N" stays roman. The
            // plainish projection still reads "supra note N", so hereinafter's
            // _hasSupraNote / _rewriteSubsequent recognize it and inject the
            // short title before it when the work is ambiguous.
            shortForm = (lead ? lead + ", " : "") +
                BCF.rtf.italic("supra") + " note " + firstNote +
                (atPin ? ", " + atPin : "");
        }

        // Replace only the "Id. [at]" span. Everything before it (any
        // introductory signal the user typed) and everything after it (the
        // pincite, and a user suffix, e.g. an explanatory parenthetical) is
        // preserved.
        // citeproc italicizes "Id." per Bluebook, so the RTF up to "Id." can end
        // inside an open group (e.g. "{\i{}" from "{\i{}Id.}"). Slicing there
        // leaves that group unclosed, which would italicize the whole rewritten
        // cite. Close any groups still open at the cut so the short form we
        // append renders roman; an introductory signal keeps its own formatting
        // because its group opened and closed before "Id.".
        var prefixRtf = BCF.features.idSuppress._closeOpenGroups(segRtf.slice(0, range.start));
        var tailRtf = segRtf.slice(range.end);

        var rebuilt = BCF.cite.stripNoId(
            BCF.rtf.repairGroups(prefixRtf + shortForm + tailRtf)
        );
        BCF.diag.event("id-suppress:rewrite", {
            type: t,
            before: plain,
            after: BCF.rtf.plainish(rebuilt)
        });
        return rebuilt;
    },

    // Append a closing brace for every RTF group still open at the end of the
    // string (escaped "\{" / "\}" don't count). Used to repair the prefix slice
    // when it cuts inside citeproc's italic wrapper around "Id.".
    _closeOpenGroups: function (rtf) {
        var depth = 0;
        for (var i = 0; i < rtf.length; i++) {
            var ch = rtf.charAt(i);
            if (ch === "\\") { i++; continue; }
            else if (ch === "{") depth++;
            else if (ch === "}") depth--;
        }
        var out = rtf;
        while (depth-- > 0) out += "}";
        return out;
    },

    // What to put between the short form and the tail: "at " when the render
    // shows a pincite after "Id. at" (the pincite itself is still in the tail),
    // "at <locator>" from the citationItem when the render shows none, "" when
    // there is no pincite or the style rendered it as "Id. (manuscript at N)"
    // (a forthcoming work): that parenthetical stays in the tail, giving the
    // style's own "supra note N (manuscript at N)".
    _atPincite: function (item, plain, renderedAt) {
        if (renderedAt) return "at ";
        if (/\bid\.\s+\(manuscript at /i.test(plain)) return "";
        var raw = item && item.locator != null ? String(item.locator).trim() : "";
        return raw ? "at " + BCF.rtf.escape(raw) : "";
    },

    // The part of a case short form after the name, as { text, sep, marks },
    // where `sep` precedes "at <pincite>" and `marks` are the beginnings that
    // show a segment was already rewritten, pincite or not. Null for a reported case with no reporter
    // or volume. A docket number (`number`) marks an unreported case, as in the
    // style's `unreported` macro. The reporter is emitted as typed (smart
    // quotes aside): Zotero's Reporter field already holds the abbreviation.
    _caseSource: function (data, hasPin) {
        var vol = BCF.cite.volume(data);
        var reporter = BCF.cite.normalizeTitleMarkup(
            BCF.cite.shortVariable(data, "container-title"));
        var page = BCF.cite.firstPage(data);
        var join = function (parts) { return parts.filter(Boolean).join(" "); };
        var docket = BCF.cite.variable(data, "number");
        if (docket) {
            if (reporter) return {
                text: join([vol, reporter, page]), sep: ", ", marks: [join([vol, reporter])]
            };
            return {
                text: hasPin ? "slip op." : "No. " + docket, sep: " ",
                marks: ["slip op.", "No. " + docket]
            };
        }
        if (!vol || !reporter) return null;
        // With no pincite the first page keeps the reporter from dangling.
        return {
            text: join([vol, reporter, hasPin ? "" : page]), sep: " ",
            marks: [join([vol, reporter])]
        };
    },

    // RTF for what the style puts before "supra": the author, or the short
    // title of an authorless work, after the volume if it is a book. Null when
    // there is neither. _authorPrefix / _titleFrag pick the typeface the style
    // uses for the item type.
    _supraLead: function (data, type) {
        var lead = BCF.features.hereinafter._authorPrefix(data);
        // The style cites a podcast by show name only; with none it renders a
        // bare "supra note N".
        if (!lead && (type === "song" || type === "broadcast")) {
            return BCF.features.idSuppress._showName(data);
        }
        if (!lead) {
            if (!BCF.cite.shortTitle(data)) return null;
            lead = BCF.features.hereinafter._titleFrag(data);
        }
        var vol = type === "book" ? BCF.cite.volume(data) : "";
        return (vol ? BCF.rtf.escape(vol) + " " : "") + lead;
    },

    // Show name of a podcast with no author: host, else container, else series.
    _showName: function (data) {
        var hosts = BCF.features.hereinafter._listNames(BCF.cite.shortNames(data, "host"));
        if (hosts) return BCF.rtf.smallCaps(hosts);
        var show = BCF.cite.shortVariable(data, "container-title") ||
            BCF.cite.shortVariable(data, "collection-title");
        return show ? BCF.rtf.smallCapsTitle(BCF.cite.titleSegments(show)) : "";
    }
};
