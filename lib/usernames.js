'use strict';
// ASCII before lowercasing: Unicode case folding can turn other codepoints into valid ASCII.
// These are syntax/transport limits, NOT a claim or grandfathering decision. Network owns those.
const NAME = /^[a-zA-Z0-9_]+$/;
const DEFAULTS = Object.freeze({ min_length: 3, max_length: 24 });
function normalizeUsername(input, policy = DEFAULTS) {
    const { min_length: min, max_length: max } = policy || {};
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 3 || max < min || max > 24) return null;
    return typeof input === 'string' && input.length >= min && input.length <= max && NAME.test(input)
        ? input.toLowerCase() : null;
}

function displayUsername(username, preferred) {
    return typeof username === 'string' && NAME.test(username) && typeof preferred === 'string' &&
        NAME.test(preferred) && preferred.toLowerCase() === username.toLowerCase() ? preferred : username;
}

// JSON Schema's 'pattern' constrains the spelling of both fields but cannot compare them.
// Called only AFTER validating the typed, non-null input. Keep the older projection/event
// contracts compatible with existing publishers during a rolling upgrade.
function checkFields(id, value) {
    if (id === 'network.username.changed' || id === 'network.username-status' || id === 'network.username-resolution') {
        if (value.display_name.toLowerCase() !== (id === 'network.username-resolution' ? value.current : value.username)) {
            return { path: '/display_name', message: 'must differ from the canonical username in case only' };
        }
    }
    if (id === 'network.username-policy' || id === 'network.username-status') {
        const policy = id === 'network.username-policy' ? value : value.policy;
        if (policy.min_length > policy.max_length) return { path: '/min_length', message: 'cannot exceed max_length' };
    }
    return null;
}
module.exports = { normalizeUsername, displayUsername, checkFields };
