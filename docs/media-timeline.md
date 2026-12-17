# Media timeline v1 (planned)

This document is the integration contract, not evidence of a deployed API. Runtime, SDK and MCP are separate deliverables. Before marking the HTTP capabilities active, teach the generated Media OpenAPI to represent the HLS and WebVTT response content types rather than advertising those as JSON or empty responses. Existing Media clip/VOD APIs and clip events are unchanged.

## HTTP and identifiers

| Method and path | Response |
| --- | --- |
| GET `/v1/timelines/{streamId}` | 200 JSON, `media.timeline@1` |
| GET `/v1/timelines/{streamId}/hls.m3u8` | 200 `application/vnd.apple.mpegurl` |
| GET `/v1/timelines/{streamId}/thumbnails.vtt` | 200 `text/vtt` when available; sprite URLs are discovered from the cues |
| POST `/v1/clips` | 202 JSON, `media.timeline-clip-result@1`; body `media.timeline-clip-request@1`; `Location: /v1/clips/{clipId}` |
| GET `/v1/clips/{clipId}` | 200 JSON, `media.timeline-clip-result@1`, for an authorized timeline-created clip |

These are the requested wire paths; if the Media gateway also mounts `/api/v1`, route both prefixes to the same implementation and security policy. `streamId` is a positive decimal, safe-integer Live stream ID; the JSON `stream` is the same number. **V1 addresses the Live tenant only.** Resolve the tenant before lookup, never globally search Media's app-scoped stream IDs, and do not switch tenant using a header or body field. Each endpoint separately enforces the stream's established visibility, recording policy and caller authority, including thumbnail sprites, redirect targets, child playlists, initialization files and parts. Missing or inaccessible streams return the same 404. Verified existing streams without an enabled timeline may return `timeline.unavailable` (503); do not manufacture a timeline using request receipt time.

## Snapshot invariants

- Every instant is RFC 3339 UTC with uppercase `Z` and zero to three fractional digits. Compare parsed UTC instants, not raw strings. Playback anchors come from a calibrated source capture clock plus media timestamps. A server observation of the first committed media sample may anchor an epoch to synchronized host UTC only when its observed-media alignment and latency uncertainty are verified for that use; it is not proof of the original capture time. Historical media without enough evidence must not be placed or clipped at invented UTC precision. Do not substitute file mtime, request time or an assumed restart offset.
- `revision` is a positive monotonic per-stream revision (including across restart), independent of node/cache; peers must not publish divergent snapshots for the same revision. `snapshot_at` is when that immutable metadata snapshot was committed; do not advance it merely for a new read. A metadata cache is an index, not proof that bytes still exist; advertise only verified available coverage and invalidate when its source becomes unavailable.
- Ranges are chronological, non-overlapping half-open `[from,to)` with `from < to`. Partition the union at every change of available source set; adjacent intervals may coalesce only when source availability is identical. `sources` lists any verified interchangeable coverage for the **whole** interval (`ram`, `disk`, `archive`), not origins, credentials or physical paths. An R2 archive is a storage source, not a new timeline. Any tier can expire or become unreadable.
- `started_at` is the known canonical UTC start or null, not the first currently retained segment. `live_edge_at` is the right boundary of the last available committed interval in this snapshot, or null for no available media. It never means a preload hint or in-progress file; clients must not assume that a historical edge implies the broadcast is currently on air. Use the authoritative Live lifecycle where available; otherwise do not infer live versus ended from this snapshot. No reported media range, gap or marker extends past the commit time; a known start cannot fall after any range, gap or marker.
- Gaps are chronological, non-overlapping unavailable intervals with a known cause (`restart` denotes an actual restart gap, `unavailable` any other known missing interval). They never intersect ranges or imply availability outside listed ranges. Gap boundaries and discontinuities come from source evidence, not from cache invalidation alone. Markers have opaque stable IDs and controlled kinds, not identifying/freeform annotations; a restart marker can be inside a gap. HLS or thumbnails can independently be null until published and authorized.
- The HLS output carries accurate `EXT-X-PROGRAM-DATE-TIME` mappings, including after discontinuities, and preserves media/discontinuity sequence semantics as the window slides. Use LL-HLS/CMAF (target 1-second parts and 4-second segments); advertise blocking reload/preload/skip options only where they actually work. Index the source once; use a 4-hour default RAM horizon under a 40 GB global shared budget, with fallback to Media disk and verified archive. No real-time or availability guarantees are inferred from those targets. Generate thumbnail sprites and WebVTT at 10-second media cadence with no fabricated cues over gaps; cue offset zero is the media UTC origin corresponding to `started_at`, so withhold the VTT until that origin is verified.
- Do not publicly cache mutable playlists, access-filtered metadata or protected bytes. Long-lived immutable caching is only for public parts where revocation/takedown semantics remain enforceable; protected bytes keep existing authorization. Use the authorized edge to serve bytes; never expose node identities, credentials, disk locations or object keys in the snapshot or event payloads.

## Clip acceptance

```http
POST /v1/clips
Idempotency-Key: clip-request-01
Content-Type: application/json

{"stream":3222,"from":"2026-12-17T09:12:00Z","to":"2026-12-17T09:12:20Z"}
```

Require the existing service/session identity **and** authority to clip this stream. If a Bearer token is present, a bad token cannot fall back to legacy authentication. Validate both timestamps and `from < to`. Reject a span that crosses an unavailable interval or crosses an uncertified source seam, even if a fallback can provide bytes elsewhere. Resolve a clip only against verified UTC-to-media anchors, and recheck source identity, continuity and access before publishing. No silently stitched gap, replay from the wrong broadcast, or implicit public publish.

Require `Idempotency-Key` (8–200 printable non-space ASCII characters); return 400 when missing or invalid. Scope the required key to principal, Live tenant, stream and create operation. Persist a normalized request fingerprint and accepted result atomically with the job/reference; identical retries reuse the accepted result and never enqueue a second job, a changed normalized request within that scope returns 409 `idempotency.conflict`. Replay still requires current authorization. A bad date/order is 400 `timeline.invalid_window`; a valid window lacking continuous, verified coverage is 422 `timeline.window_unavailable`; transient inability to verify otherwise available media is 503 `timeline.unavailable`. Errors use the standard problem envelope.

The 202 body echoes the requested half-open `from` and `to`; `actual` is null until independently verified, otherwise it describes the effective UTC media bounds. Use the existing `media.clip@1` as the nested clip, preserving processing/ready/failed status and current access policy. 202 is not proof that the cut succeeded. Do not silently widen the requested interval for keyframe alignment; an authorized playback clip may use decoding preroll internally without exposing additional content. If verified effective bounds cannot be obtained within the request, fail the job. Follow Location for updated processing state and verified UTC bounds. It uses the nested clip’s Media numeric ID pinned to Live. Only timeline-created clips with an authorized requested window resolve there. The legacy clip APIs remain authoritative for existing playback and are unchanged; do not infer UTC from their relative offsets.

## Events, SDK and operational acceptance

`media.timeline.marker@1` and `media.timeline.range@1` are internal post-commit notifications, under Media's normal envelope (`source: media`, service actor, stream as subject, internal visibility). Route only to authorized service consumers; neither topic belongs on a public event feed. Range is a coalescible invalidation, not a per-part event, delta or storage map; publish at bounded cadence and publish material availability loss promptly. Deduplicate with envelope `event_id`; revisions can be dropped, repeated or received out of order, so use an authorized GET to reconcile instead of applying event deltas. Never copy signed URLs, user annotations or media bytes to Events. The later SDK `timeline(stream)` and MCP read-moment/create-clip bindings must enforce the same server authorization and clip idempotency.

Runtime rollout should report CPU per stream, RAM per retained hour per Mbps, live-edge lag, seek first-frame latency and origin requests per viewer before/after. All five are **not applicable to this schema-only change**.
