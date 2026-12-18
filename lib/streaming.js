'use strict';

// Rules which compare runtime values are not expressible in portable JSON Schema.
// This validates declarations only: it never checks access, advertises bytes, or makes a request.
const error = (path, message) => ({ path, message });

function endpoint(path, value) {
    try {
        if (value.trim() !== value) return error(path, 'must not contain surrounding whitespace');
        const url = new URL(value);
        const authority = value.split('://')[1].split('/')[0];
        // Normalize the authority through HTTPS too; WHATWG gives non-browser schemes an opaque host.
        // This catches invalid DNS/IP literals and ports with the same rules for ingest and playback.
        const host = new URL('https://' + authority);
        const name = host.hostname;
        const validName = name.startsWith('[') || (name.length <= 253 && name.replace(/\.$/, '').split('.').every(
            label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)));
        if (!validName ||
            url.username || url.password || url.search || url.hash || host.port === '0') {
            return error(path, 'must be an absolute endpoint with a valid host and port, without credentials, query, or fragment');
        }
    } catch {
        return error(path, 'must be an absolute endpoint with a valid host and port, without credentials, query, or fragment');
    }
    return null;
}

function checkStreaming(id, value) {
    if (id === 'streaming.capabilities') {
        for (const [i, ingest] of value.ingest.entries()) {
            if (ingest.url != null) {
                const invalid = endpoint('/ingest/' + i + '/url', ingest.url);
                if (invalid) return invalid;
            }
        }
    } else if (id === 'streaming.part') {
        if (value.ended_at && Date.parse(value.ended_at) <= Date.parse(value.started_at)) {
            return error('/ended_at', 'must be later than started_at');
        }
        if (value.end_reason && !value.ended_at) return error('/end_reason', 'requires ended_at');
        const seen = new Set();
        for (const [i, track] of value.tracks.entries()) {
            const path = '/tracks/' + i;
            if (seen.has(track.track_id)) return error(path + '/track_id', 'must be unique within the part');
            seen.add(track.track_id);
        }
    } else if (id === 'streaming.offer') {
        for (const [i, offer] of value.offers.entries()) {
            const path = '/offers/' + i;
            const invalid = endpoint(path + '/url', offer.url);
            if (invalid) return invalid;
            let previousEnd = -1;
            for (const [j, range] of (offer.seek_ranges || []).entries()) {
                const rangePath = path + '/seek_ranges/' + j;
                if (range.to_ms <= range.from_ms) return error(rangePath, 'must be an ordered nonempty half-open range');
                if (range.from_ms < previousEnd) return error(rangePath, 'must follow previous ranges without overlap');
                previousEnd = range.to_ms;
            }
        }
    }
    return null;
}

module.exports = { checkStreaming };
