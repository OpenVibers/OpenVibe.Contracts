# Media timeline v1 (planned)

This document is the integration contract, not evidence of a deployed API. Runtime, SDK and MCP are separate deliverables. Before marking the HTTP capabilities active, teach the generated Media OpenAPI to represent the HLS and WebVTT response content types rather than advertising those as JSON or empty responses. Existing Media clip/VOD APIs and clip events are unchanged.

## HTTP and identifiers

| Method and path | Response |
| --- | --- |
| GET `/v1/timelines/{objectId}` | 200 JSON, `media.timeline@1` |
| GET `/v1/timelines/{objectId}/hls.m3u8` | 200 `application/vnd.apple.mpegurl` |
| GET `/v1/timelines/{objectId}/thumbs.vtt` | 200 `text/vtt` when available; sprite URLs are discovered from the cues |
| GET `/v1/timelines/{objectId}/signals` | 200 JSON, `media.timeline-signals@1`; query `media.timeline-signals-query@1` |
| POST `/v1/clips` | 202 JSON, `media.timeline-clip-result@1`; body `media.timeline-clip-request@1`; `Location: /v1/clips/{clipObjectId}` |
| GET `/v1/clips/{clipObjectId}` | 200 JSON, `media.timeline-clip-result@1`, for an authorized timeline-created clip |

These are the canonical wire paths. If Media also exposes `/api/v1`, both prefixes use the same routes and access checks. `objectId` is the existing canonical Media object ID (`med_…`), never a numeric or product-specific identifier. Live resolves a channel/stream through its own authorized discovery and returns the ID of the one recording object, stable from first verified media through reconnects, finalization and archive. VODs, clips, uploads and eligible attachments use their own canonical objects. A legacy ID must resolve through the owner's existing policy to an actual Media object; never guess it or borrow another product's namespace.

Every request loads the real object and checks its current visibility, safety/review status, tenant and namespace grants, owner policy and applicable source/clip authorization. This applies independently to a snapshot, playlist, segment, init, index, sprite, and any redirect. An object ID is not authority. Missing/inaccessible resources look the same (404). Owner-disabled, unsupported or not-yet-processed steps do not imply that the whole object is unavailable. The derivation service schedules independent recipes by source type, content generation and owner policy, not product. Audio can have a timeline and markers without visual thumbnails. Images can have frame derivations without an invented video duration. Recordings, user uploads and backfills use the same recipe interface.

## Snapshot invariants

- Everything has an elapsed object timeline in integer milliseconds. Ranges/gaps carry `from_ms,to_ms`, markers `at_ms`, and the latest verified boundary `live_edge_ms` may be null. Preserve actual discontinuities for a growing recording; do not compress them to match an HLS player's current clock. A clip's object starts at zero and describes only its own playable window.
- UTC remains useful for a verified recording. `started_at` and `live_edge_at` are nullable; ranges/gaps may add a verified pair `from,to`, and markers a verified `at`. UTC uses RFC 3339 uppercase `Z` at optional millisecond precision. A generic upload can have complete elapsed coverage and null/no UTC. The upload/creation time, file mtime and request time are not capture timestamps; do not fabricate anchors or HLS program date time. Where evidence permits, emit `EXT-X-PROGRAM-DATE-TIME` from the calibrated source and media PTS, including across discontinuities.
- `revision` is monotonic per object across processes and storage nodes. `snapshot_at` is the UTC commit time of this revision, not a playback clock or request time. Do not advertise bytes based on an index alone: a RAM, disk or archive tier can disappear and must invalidate availability. The upper edge is the exclusive boundary of committed playable media, not a preload hint or evidence that a stream is currently live.
- Ranges and gaps are sorted, nonoverlapping half-open intervals. Split at a change in verified interchangeable sources (`ram`, `disk`, `archive`); gaps state `restart` or `unavailable` and never overlap ranges or imply future availability. An R2 copy is a tier, not an identity. A restart marker can be inside a gap. Playback assets and thumbnails can independently be absent or unauthorized.
- Growing video targets 1-second CMAF parts and 4-second segments with one encoded source; advertise LL-HLS reload/preload/skip only when actually implemented. Use a 4-hour default RAM horizon under a shared 40 GB cap, durable disk and verified archive fallback. Retention/admission must never block ingest. Publish thumbnails from the same verified frames, not a second extraction just for hover.
- `thumbnails.vtt_url` is an export for outside players. Cue times are elapsed object time, with no invented images in confirmed gaps, and each cue points to one WebP sprite URL plus `#xywh=x,y,w,h`. A verified legacy miss may queue a bounded idempotent derivation and return 202 with `Retry-After` and `Cache-Control: no-store`. API JSON preview details are part of the D15 frames follow-up. No durable unbounded work on GET, no VTT dependency for the first-party player.
- Do not publicly cache access-filtered metadata, protected bytes or mutable manifests. Only explicitly public immutable output may be shared at the edge, with effective revocation/takedown. Never expose storage keys, physical paths, node names, credentials or upstream bearer tokens.

## Signal tracks

`GET /v1/timelines/{objectId}/signals` answers chart-sized buckets of an object's cheap signals, so a player can draw
where people talk, where sounds start and where the markers are without loading the transcript. It reads the same
authorized snapshot and transcript as the other timeline reads and never decides access again; a private object
looks like a missing one (404), and every answer is `private, no-store`.

- Query (`media.timeline-signals-query@1`): `kinds` is a comma-separated subset of `speech`, `sound`, `markers`, each
  at most once (all three when absent). `from_ms`/`to_ms` is the half-open elapsed window (0 to the known end of the
  timeline when absent), with `to_ms` greater than `from_ms`. `bucket_ms` is at least 1000. A window is at most
  30 days and at most 600 buckets. Anything else is 400 `timeline.invalid_query`.
- Answer (`media.timeline-signals@1`): `{ object_id, revision, from_ms, to_ms, bucket_ms, tracks }`, at most one
  track per kind. Buckets `{ from_ms, to_ms, value }` come in order, never overlap and start on the `bucket_ms` grid
  from `from_ms`; each is `bucket_ms` wide except the last, which ends at `to_ms`. Speech is the covered fraction of
  the bucket (0..1), sound counts the sound events that start in it, markers count the authorized markers in it.
- No words, sound labels, marker text, URLs or identities. When the transcript is disabled, missing or unavailable,
  the speech and sound tracks are `available: false` with `reason` (`transcript_disabled`, `transcript_missing`,
  `transcript_unavailable`) and no buckets, never invented zeroes. The markers track always comes from the snapshot.
- The Node and the browser SDK clients validate this same shape; neither accepts a track the contract refuses.

## Clip acceptance

```http
POST /v1/clips
Idempotency-Key: clip-request-01
Content-Type: application/json

{"object_id":"med_01K9WC28KB3AXPVD0C9W3E7Y6F","from":"2026-12-17T09:12:00Z","to":"2026-12-17T09:12:20Z"}
```

Require the existing service/session identity **and** authority to clip this object. If a Bearer token is present, a bad token cannot fall back to legacy authentication. Accept either verified UTC `from,to` or elapsed integers `from_ms,to_ms`; reject mixed or unordered bounds. Reject a span that crosses an unavailable interval or crosses an uncertified source seam, even if a fallback can provide bytes elsewhere. For a UTC request require verified UTC-to-media anchors, and for either axis and recheck source identity, continuity and access before publishing. No silently stitched gap, replay from the wrong broadcast, or implicit public publish.

Require `Idempotency-Key` (8–200 printable non-space ASCII characters); return 400 when missing or invalid. Scope the required key to principal, tenant, canonical object and create operation. Persist a normalized request fingerprint and accepted result atomically with the job/reference; identical retries reuse the accepted result and never enqueue a second job, a changed normalized request within that scope returns 409 `idempotency.conflict`. Replay still requires current authorization. A bad date/order is 400 `timeline.invalid_window`; a valid window lacking continuous, verified coverage is 422 `timeline.window_unavailable`; transient inability to verify otherwise available media is 503 `timeline.unavailable`. Errors use the standard problem envelope.

The 202 body echoes the requested half-open pair in its original coordinate axis; `actual` is null until independently verified, otherwise it describes effective bounds in that same axis. Use the existing `media.clip@1` as the nested clip, preserving processing/ready/failed status and current access policy. 202 is not proof that the cut succeeded. Do not silently widen the requested interval for keyframe alignment; an authorized playback clip may use decoding preroll internally without exposing additional content. If verified effective bounds cannot be obtained within the request, fail the job. Follow Location for updated processing state and verified UTC bounds. The status path uses the new clip’s canonical `clip_object_id`, reserved atomically with the accepted job. Only authorized timeline-created clip objects resolve there. The legacy clip APIs remain authoritative for existing playback and are unchanged; do not infer UTC from their relative offsets.

## Events, SDK and operational acceptance

`media.timeline.marker@1` and `media.timeline.range@1` are internal post-commit notifications, under Media's normal envelope (`source: media`, service actor, canonical Media object as subject, internal visibility). Route only to authorized service consumers; neither topic belongs on a public event feed. Range is a coalescible invalidation, not a per-part event, delta or storage map; publish at bounded cadence and publish material availability loss promptly. Deduplicate with envelope `event_id`; revisions can be dropped, repeated or received out of order, so use an authorized GET to reconcile instead of applying event deltas. Never copy signed URLs, user annotations or media bytes to Events. The later SDK `timeline(objectId)` and MCP read-moment/create-clip bindings must enforce the same server authorization and clip idempotency.

Runtime rollout should report CPU per stream, RAM per retained hour per Mbps, live-edge lag, seek first-frame latency and origin requests per viewer before/after. All five are **not applicable to this schema-only change**.
