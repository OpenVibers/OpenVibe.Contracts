'use strict';
/**
 * The two rules of the archive removal request that JSON Schema cannot say, because they are about
 * the value and not about its shape:
 *   - the note, which Chat keeps trimmed and at most five hundred characters long. Chat counts the
 *     characters of a string the way JavaScript does, so an emoji is two of them and a note of
 *     five hundred emoji is more than five hundred characters to it;
 *   - the id in a ref, which has to be a message that can exist: never zero, and never beyond the
 *     largest integer a number holds exactly.
 * They live here beside the schema they complete, the way the username rules live in usernames.js
 * and the streaming rules in streaming.js.
 */
const REF = /^([crl])([0-9]{1,16})$/i;
const NOTE_LIMIT = 500;

// The largest integer a number holds exactly: the ids above it lose a digit on the way.
const MAX_ID = Number.MAX_SAFE_INTEGER;

/** The ref as Chat's server/archive/removal.js keeps it: the prefix in lower case, the id without leading zeros. */
function canonicalRef(value) {
    const m = REF.exec(String(value == null ? '' : value).trim());
    if (!m) return null;
    const digits = m[2].replace(/^0+(?=\d)/, '');
    if (digits === '0') return null;
    const id = Number(digits);
    if (!Number.isSafeInteger(id) || id < 1 || id > MAX_ID) return null;
    return { ref: m[1].toLowerCase() + digits, id };
}

/** The note as Chat keeps it: the null bytes out, the edges trimmed, five hundred characters at most. */
function cleanNote(note) {
    if (note == null || note === '') return { ok: true, value: null };
    if (typeof note !== 'string') return { ok: false };
    const text = note.replace(/\u0000/g, '').trim();
    if (text.length > NOTE_LIMIT) return { ok: false };
    return { ok: true, value: text || null };
}

/**
 * Called only AFTER validating the typed, non-null input, the way checkFields is.
 * Returns { path, message } when the value breaks a rule the schema cannot carry.
 */
function checkRemoval(id, value) {
    if (id !== 'chat.archive-removal-request') return null;
    if (value.ref != null && !canonicalRef(value.ref)) {
        return { path: '/ref', message: 'must name a message that can exist: c, r or l and a positive id' };
    }
    if (value.note != null && !cleanNote(value.note).ok) {
        return { path: '/note', message: 'must keep at most ' + NOTE_LIMIT + ' characters once trimmed' };
    }
    return null;
}

module.exports = { canonicalRef, cleanNote, checkRemoval };
