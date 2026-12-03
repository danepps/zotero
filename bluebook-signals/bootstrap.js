"use strict";

const XUL_NS = 'http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul';

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

function getPref(branch, prefName) {
    switch (branch.getPrefType(prefName)) {
        case 0:   return undefined;
        case 32:  return branch.getStringPref(prefName);
        case 64:  return branch.getIntPref(prefName);
        case 128: return branch.getBoolPref(prefName);
    }
}

function setDefaultPref(prefName, prefValue) {
    var defaultBranch = Services.prefs.getDefaultBranch(null);
    switch (typeof prefValue) {
        case "string":  defaultBranch.setStringPref(prefName, prefValue); break;
        case "number":  defaultBranch.setIntPref(prefName, prefValue);    break;
        case "boolean": defaultBranch.setBoolPref(prefName, prefValue);   break;
    }
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

function italicize(str) {
    if (str.slice(-1) === ',') {
        return '<i>' + str.slice(0, -1) + '</i>' + str.slice(-1);
    }
    return '<i>' + str + '</i>';
}

// Menu labels can't be styled: on macOS the popup is drawn as a native menu,
// which ignores CSS. So preview the italics with Unicode Mathematical
// Sans-Serif Italic letters (U+1D608 A, U+1D622 a; contiguous, no holes) --
// the plain Mathematical Italic block is a serif design. Display only --
// the inserted text is still plain letters wrapped in <i>.
function italicLabel(str) {
    return Array.from(str, function (ch) {
        var c = ch.charCodeAt(0);
        if (c >= 65 && c <= 90)  return String.fromCodePoint(0x1D608 + c - 65);
        if (c >= 97 && c <= 122) return String.fromCodePoint(0x1D622 + c - 97);
        return ch;
    }).join('');
}

// ---------------------------------------------------------------------------
// Inject signals popup into citation dialog
// ---------------------------------------------------------------------------

function injectUI(doc) {
    if (doc.getElementById('bluebook-signals-popup')) return;

    // A hand-edited pref that isn't a JSON array of strings would otherwise
    // throw here and leave Ctrl+S dead with no explanation; fall back to the
    // shipped default list.
    var branch  = Services.prefs.getBranch('extensions.bluebook-signals.');
    var signals;
    try {
        signals = JSON.parse(getPref(branch, 'signals'));
    } catch (e) {
        signals = null;
    }
    if (!Array.isArray(signals)) {
        try {
            signals = JSON.parse(Services.prefs.getDefaultBranch('extensions.bluebook-signals.')
                .getStringPref('signals'));
        } catch (e) {
            signals = [];
        }
        try {
            Components.utils.reportError(
                'bluebook-signals: the extensions.bluebook-signals.signals pref is not a JSON list; using the defaults');
        } catch (e) {}
    }
    signals = signals.filter(function (s) { return typeof s === 'string' && s; });

    // Use a native XUL menupopup — renders above all CSS stacking contexts,
    // cannot be clipped by parent XUL panels, and participates in the XUL
    // popup chain so clicking a menuitem doesn't collapse the itemDetails panel.
    var popup = doc.createElementNS(XUL_NS, 'menupopup');
    popup.id = 'bluebook-signals-popup';

    function insertSignal(value) {
        var prefixField = doc.getElementById('prefix');
        if (!prefixField) return;
        var selStart = prefixField.selectionStart;
        var selEnd   = prefixField.selectionEnd;
        var val      = prefixField.value;
        var before   = val.slice(0, selStart);
        var after    = val.slice(selEnd);
        var gap      = before.length ? ' ' : '';
        prefixField.value = (before + gap + value + ' ' + after).replace(/\s+/g, ' ');
        var newPos = (before + gap + value + ' ').length;
        prefixField.setSelectionRange(newPos, newPos);
        // Dispatch native input event so React/Zotero registers the change
        prefixField.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
        prefixField.focus();
    }

    function addItem(label, insertValue) {
        var item = doc.createElementNS(XUL_NS, 'menuitem');
        item.setAttribute('label', italicLabel(label));
        item.addEventListener('command', function () {
            insertSignal(insertValue);
        });
        popup.appendChild(item);
    }

    // Capitalized first, then lowercase
    signals.forEach(function (signal) {
        var cap = signal.slice(0, 1).toUpperCase() + signal.slice(1);
        addItem(cap, italicize(cap));
    });
    signals.forEach(function (signal) {
        addItem(signal, italicize(signal));
    });

    // Attach to div#popups so it's in the right XUL popup context
    var popupsEl = doc.getElementById('popups') || doc.body;
    popupsEl.appendChild(popup);

    // Ctrl+S on the prefix field opens the menu anchored to that field
    doc.addEventListener('keydown', function (event) {
        // event.key is "S" with Caps Lock or Shift held.
        if (event.ctrlKey && (event.key === 's' || event.key === 'S')) {
            var target = event.target || event.srcElement;
            if (target && target.id === 'prefix') {
                event.preventDefault();
                event.stopPropagation();
                popup.openPopup(target, 'after_start', 0, 0, false, false);
            }
        }
    }, true);
}

// ---------------------------------------------------------------------------
// Window watcher
// ---------------------------------------------------------------------------

var windowWatcher = {
    observe: function (subject, topic) {
        if (topic !== 'domwindowopened') return;
        var win = subject;
        win.addEventListener('DOMContentLoaded', function onLoad(event) {
            win.removeEventListener('DOMContentLoaded', onLoad);
            var doc  = event.target;
            var root = doc.documentElement;
            if (!root) return;
            if (root.id === 'citation-dialog') {
                injectUI(doc);
            }
        });
    }
};

// ---------------------------------------------------------------------------
// Bootstrap entry points
// ---------------------------------------------------------------------------

function startup({ id, version, rootURI }, reason) {
    Services.scriptloader.loadSubScript(
        rootURI + 'chrome/content/defaultprefs.js',
        { pref: setDefaultPref }
    );
    Services.ww.registerNotification(windowWatcher);
}

function shutdown(data, reason) {
    Services.ww.unregisterNotification(windowWatcher);
}

function install(data, reason) {}
function uninstall(data, reason) {}
