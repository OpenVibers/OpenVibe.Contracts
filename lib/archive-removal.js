'use strict';
/**
 * The rule of the archive removal request that JSON Schema cannot say, because it is about the
 * value and not about its shape: the note, which Chat keeps trimmed and at most five hundred
 * characters long. Chat counts the characters of a string the way JavaScript does, so an emoji is
 * two of them and a note of five hundred emoji is more than five hundred characters to it.
 * It lives here beside the schema it completes, the way the username rules live in usernames.js
 * and the streaming rules in streaming.js.
 */
const NOTE_LIMIT = 500;
// The schema caps the raw field (including padding) so a padded note cannot exhaust a validator.
// JSON Schema's maxLength counts code points, so this cap counts them too: a padded note of 250
// emoji is the same note to the library as to the published schema.
const NOTE_RAW_LIMIT = 4096;

/** The code points of a string, stopping once it is past the limit. */
function codePoints(text, limit) {
    let n = 0;
    for (const _ of text) { if (++n > limit) break; }
    return n;
}

/** The note as Chat keeps it: the null bytes out, the edges trimmed, five hundred characters at most. */
function cleanNote(note) {
    if (note == null || note === '') return { ok: true, value: null };
    if (typeof note !== 'string') return { ok: false };
    if (note.length > NOTE_RAW_LIMIT && codePoints(note, NOTE_RAW_LIMIT) > NOTE_RAW_LIMIT) return { ok: false };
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
    if (value.note != null && !cleanNote(value.note).ok) {
        return { path: '/note', message: 'must keep at most ' + NOTE_LIMIT + ' characters once trimmed' };
    }
    return null;
}

module.exports = { cleanNote, checkRemoval };
