"use strict";

// CSL_CITATION / Zotero.Integration.Citation helpers.

BCF.cite = {};

// Extract the CSL_CITATION JSON from a Zotero field code (the string that comes
// out of Field.getCode()). The code looks like:
//   ADDIN ZOTERO_ITEM CSL_CITATION { ...json... }
BCF.cite.parseFieldCode = function (code) {
    if (!code) return null;
    var idx = code.indexOf("CSL_CITATION");
    if (idx === -1) return null;
    var jsonStart = code.indexOf("{", idx);
    if (jsonStart === -1) return null;
    // Track string state so braces inside a citation prefix/suffix (which JSON
    // does NOT escape, e.g. a user typing "see {foo}" or an unmatched "see }")
    // can't fool the brace counter into stopping early or running past the end.
    var depth = 0, end = -1, inStr = false, esc = false;
    for (var i = jsonStart; i < code.length; i++) {
        var ch = code.charAt(i);
        if (inStr) {
            if (esc) { esc = false; }
            else if (ch === "\\") { esc = true; }
            else if (ch === "\"") { inStr = false; }
            continue;
        }
        if (ch === "\"") inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}") {
            depth--;
            if (depth === 0) { end = i; break; }
        }
    }
    if (end === -1) return null;
    try {
        return JSON.parse(code.slice(jsonStart, end + 1));
    } catch (_) {
        return null;
    }
};

// Stable per-item key. Prefers the first Zotero URI, then the id.
BCF.cite.itemKey = function (citItem) {
    if (!citItem) return "";
    if (Array.isArray(citItem.uris) && citItem.uris.length) return citItem.uris[0];
    // `uri` is normally an array, but guard the string form too: indexing a
    // string would return its first character ("h" from an http URL) and
    // collapse unrelated items onto the same key.
    if (Array.isArray(citItem.uri) && citItem.uri.length) return citItem.uri[0];
    if (typeof citItem.uri === "string" && citItem.uri) return citItem.uri;
    if (citItem.id != null) return "id:" + citItem.id;
    return "";
};

// Convert straight apostrophes (U+0027, what a user typically types into
// Zotero) to the typographic marks citeproc emits, so text we inject agrees
// with the surrounding citeproc-rendered text. citeproc-js runs every string
// blob through its flip-flop parser, which turns an apostrophe that isn't part
// of a matched quote pair into U+2019 and a matched pair into U+2018/U+2019
// (see CSL.Util.FlipFlopper._apostropheForce in citeproc.js). Already-curly
// input is untouched, so this is idempotent.
//
// Known divergence: a title *opening* with an apostrophe that is not a quote
// ("’Tis the Season") comes out as U+2018 here but U+2019 from citeproc.
BCF.cite.smartApostrophes = function (s) {
    if (s == null) return "";
    s = String(s);
    // 1. Between word characters: possessives, contractions, and names
    //    ("O'Connor", "don't"). Never a quote mark.
    s = s.replace(/(\w)'(\w)/g, "$1\u2019$2");
    // 2. Opening single quote: string start, or after whitespace / an opening
    //    bracket, with a non-space following.
    s = s.replace(/(^|[\s(\[{])'(?=\S)/g, "$1\u2018");
    // 3. Anything left is a closing quote or a word-final possessive ("the
    //    Regents' powers") — both render as U+2019.
    s = s.replace(/'/g, "\u2019");
    return s;
};

// Personal-name variant. Names get no quote-pair treatment: a leading
// apostrophe is a name particle ("'t Hooft"), not an opening quote, and
// citeproc renders every apostrophe in a name as U+2019.
BCF.cite.smartNameApostrophes = function (s) {
    if (s == null) return "";
    return String(s).replace(/'/g, "\u2019");
};

// Author surnames (or literal/name fallbacks) from an itemData object.
// Apostrophes are normalized to the curly form citeproc renders, so an
// injected "O’Connor, supra note 4" matches the author as the first cite
// spelled it, and two spellings of one name share an ambiguity bucket.
// Empty for types the style never cites by author (BCF.cite.citesAuthor), so
// everything built on this treats those items as authorless.
BCF.cite.surnames = function (itemData) {
    return BCF.cite.citesAuthor(itemData) ? BCF.cite.shortNames(itemData, "author") : [];
};

// Short names in any CSL name variable ("author", "host"), whether or not the
// style cites it. Zotero splits a lowercase particle off the family name
// ("van" + "Gogh"); the style's short form keeps it ("van Gogh").
BCF.cite.shortNames = function (itemData, name) {
    var names = BCF.cite._nameList(itemData, name);
    var out = [];
    for (var i = 0; i < names.length; i++) {
        var a = names[i] || {};
        var s = a.family || a.literal || a.name || "";
        var particle = a.family && a["non-dropping-particle"];
        if (particle) s = particle + (/['\u2019-]$/.test(particle) ? "" : " ") + s;
        if (s) out.push(BCF.cite.smartNameApostrophes(s));
    }
    return out;
};

// Name variable as a list of name objects, falling back to Extra lines
// ("host: Epps || Daniel", one per name) as citeproc does.
BCF.cite._nameList = function (itemData, name) {
    if (!itemData) return [];
    var own = itemData[name];
    if (Array.isArray(own) && own.length) return own;
    return BCF.cite._extraValues(itemData, name).map(function (v) {
        var parts = v.split(/\s*\|\|\s*/);
        return parts.length > 1 ? { family: parts[0], given: parts[1] } : { literal: v };
    });
};

// False for the types the style never cites by author, even when one is set:
// it leads with the title (or, for bills and patents, the number) instead.
// Mirrors the type lists in the style's <citation> layout; change them together.
BCF.cite.NO_AUTHOR_TYPES = [
    "bill", "interview", "motion_picture", "patent", "personal_communication"
];
BCF.cite.citesAuthor = function (itemData) {
    return BCF.cite.NO_AUTHOR_TYPES.indexOf(BCF.cite.itemType(itemData)) === -1;
};

// Concatenated lowercased surnames. Two items with the same authorKey are
// treated as potentially ambiguous. Empty string if the style cites no author.
BCF.cite.authorKey = function (itemData) {
    var ss = BCF.cite.surnames(itemData);
    if (!ss.length) return "";
    return ss.join("|").toLowerCase();
};

BCF.cite.normalizeTitleMarkup = function (s) {
    // Match citeproc's smart-quotes pass so injected short titles agree with
    // the rendered first cite.
    return BCF.cite.smartApostrophes(BCF.cite._stripMarkup(s));
};

// Tags removed and entities decoded; apostrophes untouched.
BCF.cite._stripMarkup = function (s) {
    if (s == null) return "";
    s = String(s);
    s = s.replace(/<\/?(?:i|em|b|strong|sub|sup|span)[^>]*>/gi, "");
    s = s.replace(/<[^>]+>/g, "");
    s = s.replace(/&amp;/gi, "&");
    s = s.replace(/&lt;/gi, "<");
    s = s.replace(/&gt;/gi, ">");
    s = s.replace(/&quot;/gi, "\"");
    s = s.replace(/&#39;/gi, "'");
    s = s.replace(/&nbsp;/gi, " ");
    return s;
};

// Like normalizeTitleMarkup, but preserves <i>/<em> boundaries: returns an
// array of { text, italic } segments (all other markup stripped, entities
// decoded, apostrophes smart-quoted). Feed the result to
// BCF.rtf.italicTitle / smallCapsTitle / romanTitle so a title containing an
// italicized word (e.g. a case name) renders with citeproc-style flip-flop
// instead of being flattened into one uniform style. Concatenating the
// segments' text matches normalizeTitleMarkup's output, so plain-projection
// idempotency checks built on shortTitle keep working.
BCF.cite.titleSegments = function (s) {
    if (s == null) return [];
    var parts = String(s).split(/(<\/?(?:i|em)\b[^>]*>)/i);
    var out = [];
    var depth = 0;
    for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (/^<(?:i|em)\b/i.test(p)) { depth++; continue; }
        if (/^<\/(?:i|em)\b/i.test(p)) { if (depth > 0) depth--; continue; }
        var text = BCF.cite._stripMarkup(p);
        if (!text) continue;
        var italic = depth > 0;
        var last = out[out.length - 1];
        if (last && last.italic === italic) last.text += text;
        else out.push({ text: text, italic: italic });
    }
    // Smart-quote the title as a whole: segment by segment, the apostrophe in
    // "<i>Erie</i>'s" would open its segment and come out as a left quote. The
    // conversion is one character for one, so the segments can be cut back out.
    var whole = BCF.cite.smartApostrophes(out.map(function (g) { return g.text; }).join(""));
    var at = 0;
    out.forEach(function (g) {
        g.text = whole.slice(at, at += g.text.length);
    });
    return out;
};

// Short title to inject. Prefers `title-short`; falls back to full title.
BCF.cite.shortTitle = function (itemData) {
    if (!itemData) return "";
    return BCF.cite.normalizeTitleMarkup(itemData["title-short"] || itemData.title || "");
};

// Raw short title with markup intact (same field preference as shortTitle).
// Use with titleSegments when rendering; shortTitle stays the plain
// projection for matching and diagnostics.
BCF.cite.shortTitleRaw = function (itemData) {
    if (!itemData) return "";
    return String(itemData["title-short"] || itemData.title || "");
};

// Full title as rendered in a first-cite. Prefers `title`; falls back to
// `title-short`. Use this whenever you need the form CSL emits in long-form
// citations (e.g. "ends in a numeral?" predicates that operate on the
// rendered cluster) — `shortTitle` would lie when the user has a
// `title-short` that doesn't preserve the numeral tail.
BCF.cite.fullTitle = function (itemData) {
    if (!itemData) return "";
    return BCF.cite.normalizeTitleMarkup(itemData.title || itemData["title-short"] || "");
};

// CSL type. A "type: regulation" line in Extra overrides the item's own type,
// as it does in citeproc (Zotero has no regulation item type).
BCF.cite.itemType = function (itemData) {
    if (!itemData) return "";
    var extra = BCF.cite._extraValues(itemData, "type")[0];
    if (extra && /^[a-z][a-z_-]*$/.test(extra)) return extra;
    return String(itemData.type || itemData.itemType || "").toLowerCase();
};

// Values given for a CSL variable by "name: value" lines (or "{:name: value}")
// in `note`. Zotero hands Extra-field variables over in `note` and citeproc
// parses them out at render time, so the companion style sees
// `status: forthcoming` from Extra even though itemData has no `status`.
BCF.cite._extraValues = function (itemData, name) {
    var out = [];
    if (!itemData || !itemData.note) return out;
    var key = BCF.cite.escapeRegex(name).replace(/-/g, "[-_ ]");
    var re = new RegExp("(?:^|\\n|\\{:)[ \\t]*" + key + "[ \\t]*:[ \\t]*([^\\s}][^\\n}]*)", "gi");
    var m;
    while ((m = re.exec(String(itemData.note)))) out.push(m[1].trim());
    return out;
};

// Value of a text variable, from its own field or else from Extra; "" if unset.
BCF.cite.variable = function (itemData, name) {
    if (!itemData) return "";
    var own = itemData[name] != null ? String(itemData[name]).trim() : "";
    return own || BCF.cite._extraValues(itemData, name)[0] || "";
};

BCF.cite.hasVariable = function (itemData, name) {
    return BCF.cite.variable(itemData, name) !== "";
};

// form="short" of a container or series title: the "-short" variable when set
// (for a container, Zotero's Journal Abbr too), else the full one. Markup kept.
BCF.cite.shortVariable = function (itemData, name) {
    return BCF.cite.variable(itemData, name + "-short") ||
        (name === "container-title" && BCF.cite.variable(itemData, "journalAbbreviation")) ||
        BCF.cite.variable(itemData, name);
};

// Volume as citeproc prints it: a numeric range takes an en dash ("2\u20133").
BCF.cite.volume = function (itemData) {
    return BCF.cite.variable(itemData, "volume")
        .replace(/(\d[A-Za-z]?|\b[IVXLC]+)-(?=\d|[IVXLC]+\b)/g, "$1\u2013");
};

// First page of the item's page range (citeproc's page-first).
BCF.cite.firstPage = function (itemData) {
    return BCF.cite.variable(itemData, "page-first") ||
        BCF.cite.variable(itemData, "page").split(/\s*(?:&|, |-|\u2013)\s*/)[0];
};

// Typefaces for injected author names and titles. These mirror the companion
// CSL style (danepps/bluebook, BluebookDSEStyle.csl: the `author` /
// `author-short` macros and the title rendering in `source`), so text we
// inject matches what citeproc renders for the same item. Change them only
// together with the style. Author and title are classified separately: a
// podcast has a small-caps show name but an italic episode title.
//
// Returns "smallcaps" or "roman".
BCF.cite.authorFont = function (itemData) {
    switch (BCF.cite.itemType(itemData)) {
        case "book":
        case "graphic":
        case "motion_picture":
        case "report":
        case "song":
        case "broadcast":
            return "smallcaps";
        default:
            return "roman";
    }
};

// Returns "smallcaps", "roman", or "italic".
BCF.cite.titleFont = function (itemData) {
    switch (BCF.cite.itemType(itemData)) {
        case "book":
        case "graphic":
        case "motion_picture":
        case "report":
            return "smallcaps";
        case "manuscript":
        case "thesis":
        case "document":
        case "interview":
        case "personal_communication":
        case "speech":
            return "roman";
        case "article":
            // Forthcoming preprints (status) and numbered working papers take
            // an italic title; a bare preprint is an unpublished manuscript.
            return BCF.cite.hasVariable(itemData, "status") ||
                BCF.cite.hasVariable(itemData, "number") ||
                BCF.cite.hasVariable(itemData, "collection-number")
                ? "italic" : "roman";
        default:
            return "italic";
    }
};

BCF.cite.isJournalArticleLike = function (itemData) {
    var t = BCF.cite.itemType(itemData);
    return t === "article-journal" ||
        t === "article-magazine" ||
        t === "article-newspaper";
};

BCF.cite.titleEndsInNumeral = function (itemData) {
    // Operates on the long-form (first-cite) title because that's what CSL
    // renders into the cluster text book-at then rewrites.
    var title = BCF.cite.fullTitle(itemData);
    return /\d\s*$/.test(title);
};

BCF.cite.hasFourDigitVolume = function (itemData) {
    if (!itemData || itemData.volume == null) return false;
    return /^\d{4}$/.test(String(itemData.volume).trim());
};

BCF.cite.isStatute = function (itemData) {
    return BCF.cite.itemType(itemData) === "legislation";
};

// If the (long-form) title ends in a four-digit year-like numeral (e.g.
// "...Act of 2010"), return that year as a string; otherwise null. Operates on
// the long-form title because that's what CSL renders into the cluster text the
// statute-year feature then rewrites. Returning the captured year (not a bool)
// lets the feature suppress the trailing "(YYYY)" only when it matches.
BCF.cite.titleTrailingYear = function (itemData) {
    var title = BCF.cite.fullTitle(itemData);
    var m = /(?:^|\D)(\d{4})\s*$/.exec(title);
    return m ? m[1] : null;
};

// citeproc position: 0=first, 1=subsequent, 2=ibid, 3=ibid-with-locator.
// Undefined falls back to 0.
BCF.cite.POSITION_FIRST = 0;
BCF.cite.isSubsequentPosition = function (citItem) {
    var p = citItem && citItem.position;
    return p !== undefined && p !== null && p !== BCF.cite.POSITION_FIRST;
};

// Extract the citation items array from either a raw CSL_CITATION JSON (from
// the field code) or a live Zotero.Integration.Citation object on the session.
BCF.cite.itemsOf = function (citOrJson) {
    if (!citOrJson) return [];
    if (Array.isArray(citOrJson.citationItems)) return citOrJson.citationItems;
    return [];
};

// Pull the citationID out of whatever we were given.
BCF.cite.idOf = function (citOrJson) {
    if (!citOrJson) return "";
    return citOrJson.citationID || (citOrJson.properties && citOrJson.properties.citationID) || "";
};

// Best-effort note index extraction from a live citation/session object.
BCF.cite.noteIndexOf = function (citOrJson) {
    if (!citOrJson) return 0;
    var p = citOrJson.properties || {};
    var v = citOrJson.noteIndex != null ? citOrJson.noteIndex
        : (p.noteIndex != null ? p.noteIndex
        : (p.noteIndexAtInsertion != null ? p.noteIndexAtInsertion : 0));
    v = Number(v);
    return isNaN(v) ? 0 : v;
};

// Regex-escape helper.
BCF.cite.escapeRegex = function (s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// "Break id." sentinel. The citation-dialog checkbox stores this character at
// the head of a cite's `prefix` to flag "do not let this render as Id." (used
// when a hand-typed citation citeproc can't see intervenes between two Zotero
// cites of the same source). `prefix` round-trips reliably in the field code,
// so the flag persists across Refresh. U+200B (ZERO WIDTH SPACE) is used so the
// flag is invisible in the prefix box and the citation bubble even if a strip
// step is ever missed — a Private-Use-Area char would render as a visible
// .notdef box. It is category Cf (not whitespace), so Zotero won't trim it. The
// id-suppress feature detects it on the citationItem and strips it from the
// rendered RTF so it never reaches the document.
BCF.NOID_CP = 0x200B;
BCF.NOID_SENTINEL = String.fromCharCode(BCF.NOID_CP);

// True when a citationItem's prefix carries the sentinel.
BCF.cite.hasNoId = function (prefix) {
    return typeof prefix === "string" && prefix.indexOf(BCF.NOID_SENTINEL) !== -1;
};

// Remove every form of the sentinel from an RTF (or plain) string: the raw
// character, and citeproc-js's RTF escape for it (\uc0\uNNNN{}). Idempotent.
BCF.cite.stripNoId = function (rtf) {
    if (rtf == null) return rtf;
    var s = String(rtf);
    if (s.indexOf(BCF.NOID_SENTINEL) !== -1) {
        s = s.split(BCF.NOID_SENTINEL).join("");
    }
    var cp = BCF.NOID_CP;
    // citeproc-js RTF escape for a non-ASCII char (see lib/rtf.js escape()).
    s = s.replace(new RegExp("\\\\uc0\\\\u" + cp + "\\{\\}", "g"), "");
    // Defensive: a bare \uNNNN with optional trailing space / empty group.
    s = s.replace(new RegExp("\\\\u" + cp + "\\b\\s?(?:\\{\\})?", "g"), "");
    return s;
};
