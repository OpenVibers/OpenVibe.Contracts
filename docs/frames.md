# Media frame evidence and timeline previews (planned)

One frame derivation serves Live, archived recordings, uploaded video, clips and eligible still images. It uses [the canonical Media timeline](media-timeline.md) and object policy even when the object came from another product. This contract is not a deployed API. The existing relative-offset `object.frames` recipe and current-picture endpoints remain unchanged.

## First-party previews

A timeline snapshot may include `frames` (`media.frames-preview@1`). Missing means this response does not include the feature. `pending` and `unavailable` are status only; never emit an asset URL, URL template, fabricated image, or empty success that looks ready. An authorized pending GET can coalesce a bounded idempotent derivation and return `Retry-After` with `Cache-Control: no-store`. An unsupported or owner-disabled derivation does not imply that the Media object is unavailable. Ready is this shape:

```json
{
  "status": "ready",
  "max_distance_ms": 10000,
  "sheets": [{
    "url": "/v1/frames/med_01K9WC28KB3AXPVD0C9W3E7Y6F/assets/s000.webp",
    "from_ms": 0, "to_ms": 12000,
    "cols": 10, "rows": 1, "tile_w": 160, "tile_h": 90,
    "tiles": [{"index": 0, "at_ms": 0}, {"index": 1, "at_ms": 4800}, {"index": 2, "at_ms": 6100}]
  }],
  "recent": [{"at_ms": 11900, "url": "/v1/frames/med_01K9WC28KB3AXPVD0C9W3E7Y6F/assets/f27.webp"}],
  "frame_url_template": "/v1/frames/med_01K9WC28KB3AXPVD0C9W3E7Y6F/image?at_ms={at_ms}"
}
```

- All elapsed positions are nonnegative safe integer milliseconds, scoped to the canonical `med_…` object. A live broadcast and its finalized recording preserve one timeline identity; clips have their own object and elapsed zero. Optional frame UTC `at` requires verified anchors under D14; never infer it from the object creation time. A still image may have one sample at zero without a fabricated video duration; audio offers no visual previews unless it has real picture evidence under policy.
- Sheets are bounded same-origin image atlases; each covers a half-open `[from_ms,to_ms)` inside authorized contiguous media, without crossing a gap or ingest epoch. Sheet layout is zero-based row-major: `x=(index % cols) * tile_w`, `y=floor(index/cols) * tile_h`. Indices are unique and inside the grid; each uncropped timestamp is actual elapsed media within the sheet and appears in chronological order. No uniform `every_s`: adaptive sampling timestamps are authoritative. Bounds, uniqueness and availability require runtime validation in addition to JSON Schema.
- `recent` describes verified recent standalone frames, ordered by increasing actual elapsed time. Each URL and the template use this exact object, not an alias, node or credentials. Current authorization still applies on every URL fetch, including bytes, redirects, workers/cache and external VTT references. Never render a prior image as current when the requested seek is unknown, in a gap or outside the distance ceiling.
- The first-party player uses the JSON immediately; it resolves the nearest actual verified tile or recent frame in the **same** authorized contiguous range and epoch, with distance no greater than server-selected `max_distance_ms` (bounded at 30,000 ms), tie earlier. Pick that limit for the emitted cadence: 10,000 ms above is illustrative, and verified 30-second static sampling can use at least 15,000 ms to cover the interior between samples. The limit never authorizes crossing a gap. Show time only if pending, in a gap, or no close frame. Use 160px sprites for scrubbing; request the 640px image through the template for pause or larger previews, not every pointer move. A limited rebuild decodes forward from the preceding keyframe; the actual frame and original target are distinct. Reject unsupported or unverifiable source time rather than clamping.
- Only outside players use `/v1/timelines/{objectId}/thumbs.vtt`; it exports the same frame samples as the JSON using elapsed cue times and WebP `#xywh=x,y,w,h`, never a second extraction. Don’t mint a VTT cue in a gap; capture UTC is not needed for elapsed VTT.

## Endpoints, SDK and agent tools

| Request | Success |
| --- | --- |
| GET `/v1/frames/{objectId}?at_ms={elapsed}` | 200 JSON `media.frames-at-result@1`, echoing requested elapsed and separately reporting actual frame |
| GET `/v1/frames/{objectId}/image?at_ms={elapsed}` | 200 image/webp, image/avif, or compatibility image/jpeg, with elapsed availability verified |
| GET `/v1/frames/{objectId}/assets/{opaqueFilename}` | 200 typed image bytes, for an authorized same-object asset |
| GET `/v1/frames/{objectId}/strip?from_ms={elapsed}&to_ms={elapsed}&limit={count}[&dedupe=1]` | 200 `media.frames-strip-result@1`, using the same `frames` metadata; with `dedupe`, near-identical frames are left out and their times listed in `skipped_ms` |
| POST `/v1/frames/{objectId}/search` | 200 `media.frames-search-result@1`; JSON `media.frames-search-request@1` |

The object ID is not authority. Use real object tenant/namespace, visibility, owner grants, safety/review status, and source policy; unlisted visibility remains exact-link only and cannot broaden Search. No bare Live stream ID, ownerless cross-tenant lookup, URL import, or query/body override. Fail closed; missing and inaccessible look the same. If Media maintains an `/api/v1` alias, route the two prefixes through one implementation. Teach generated Media OpenAPI the binary image types before activating the planned asset bindings; it must not advertise empty or JSON bodies for native images.

Strips describe existing samples within a half-open elapsed window, maximum four hours and 60 retained tiles/frames requested (default 30). Thin deterministically; do not eagerly decode every missing sample. With the opt-in `dedupe`, compare each sampled frame with the last frame kept from the same source generation and leave out one that looks the same; list its elapsed time in `skipped_ms` (ascending), never drop the first frame, and never compare across a source change. Without `dedupe` the answer has no `skipped_ms` and keeps every sample; a pending or unavailable strip kept no frame, so its `skipped_ms` is absent or empty. Search uses the local D6 CLIP index of authorized eligible scenes/markers, not every sampled frame. Keep queries in JSON (1–400 chars, maximum 24-hour window, default 10 / max 30 hits), not URLs, logs, events or a third-party model. A cursor binds principal, object, window, query fingerprint, index revision and policy, never an authorization token; an expired cursor fails explicitly. Similarity is a model/revision-specific cosine value, not confidence. Coverage speaks only to the indexed portion of eligible authorized evidence. Do not reveal counts from private sources. Results are stable by descending similarity, then actual elapsed time and opaque ID.

`sdk.frames(objectId).at(at_ms)`, `.strip({from_ms,to_ms,limit})`, and `.search({query,from_ms,to_ms,limit,cursor})` use the canonical API. Read-only MCP `frames_now` obtains an authorized object with authoritative Live lifecycle and selects a verified sample strictly before the exclusive latest elapsed live edge, never an ended/unknown/stale feed or a different source. `frames_search` applies the same query limits and evidence authorization. Publish Media’s `/docs/frames` and `/llms.txt` links only when actually served. Not yet enabled by this contract.

## Sampling, retention and readiness

- One worker samples from the D14 source with a 5 s baseline, a 1 s minimum during scene changes or coarse chat/audio/viewer spikes, and 15–30 s on static scenes. Debounce; missing telemetry falls back to baseline. The normalized score expresses scheduling priority, not classification confidence; null denotes unobserved priority. Use only coarse reasons, never identity, raw chat/speech or private activity logs. Explicit queue, per-stream/node and disk/RAM bounds ensure shedding cannot slow ingest or viewer delivery.
- Default WebP q72 at up to 640px on longest edge, ≈20 KB target, with 160px sprites. Optional AVIF must pass compatibility and bounded-CPU checks before serving. Budget actual encoded bytes; high texture can exceed the average. Deduplicate perceptually within an epoch only; identical-looking frames on either side of a discontinuity cannot replace valid evidence for each other.
- Keep active samples under the shared D14 RAM budget. On finalization retain scenes, markers, clips, thumbnails and one representative per minute where media remains authorized/verified. Evict other images; cold lookup may rebuild a bounded frame from the VOD/source keyframe and cache by canonical object, epoch, source generation and transform. Coalesce rebuilds and honor revocation at byte reads. Never use a failed or ACL-denied rebuild to signal that a hidden object exists.
- Asset references contain only relative, same-origin canonical object paths and opaque names. Public immutable caching is permitted only where policy and takedown stay enforceable; protected assets and metadata must not use a shared cache. On demotion, account deletion or takedown, revoke access across sprites, old cache, saved derivatives and retained embeddings. No replay via cold rebuild.
- Use problem responses: invalid integer/window or cursor syntax 400 `frames.invalid_request`; stale cursor 409 `frames.cursor_stale`; authorized verified gap/no nearby frame 404 `frames.not_available`; authorized confirmed backing VOD gone and no retained frame 410 `frames.vod_gone`; queue/quota 429 `frames.busy` with Retry-After; transient verification/storage/index outage 503 `frames.unavailable`. Empty search can return 200 with actual coverage, not a fabricated hit. Read-time pending and disabled states are distinct from gone.
- `media.frame.scene@1` is Media’s internal post-commit notification, keyed to the canonical object and actual elapsed sample, with optional independently verified UTC. Neither raw signals nor index payloads, URLs, hashes, embeddings, queries or user identity belong in the event. Authorized consumers deduplicate by envelope event ID and resolve evidence again through object-authenticated reads.

Reuse Media’s verified fragment/ranged archive and keyframe code, not legacy black fallback or offset clamps. For runtime PRs record CPU/stream, RAM/hour/Mbps, live-edge lag, seek first-frame and origin requests/viewer before and after, plus frame byte sizes, sampler drops, encode cost and cold/warm rebuild/search latency. These metrics are not applicable to this schema-only draft. Separate offline codec measurements do not prove live adaptive sampling, storage, viewer delivery or privacy.
