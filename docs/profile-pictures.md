# Public profile-picture references

Network is the publication authority. A record is available only while its current
profile picture is in the public feed and the owner has not opted out of Pics.
Migration is restricted to existing public feed records; an avatar by itself is
not publication permission.

| Route | Authentication | Response |
| --- | --- | --- |
| GET /api/v1/profile-pictures?by=usr_… | Public | network.profile-picture-list@1, newest 40, optional public subject filter |
| GET /api/v1/profile-pictures/med_… | Public | network.profile-picture@1, or 404 when not public/available |
| DELETE /api/v1/profile-pictures/med_… | Owner session or current admin/global_mod session | Withdraw from Network feed and Pics; `{ok:true}` |
| GET /api/profile/avatar/sharing | Person's session | network.profile-picture-sharing@1 |
| PUT /api/profile/avatar/sharing | Person's session | Same shape, boolean `share` required |

No service token gains a new right. MediaHub forwards an existing person's session
for withdrawal and follows. Community accepts browser `network/avatar` references
only after checking the uncached current Network feed item. All writes retain the
services' existing same-site/session checks.

The Media URL identifies the existing object; Pics must not upload a copy. The
Community ref is preserved exactly, including historical numeric IDs. The Media
view ref is `network:avatar:<ref.id>`. Do not replace it with a Pics key. New avatar
changes use the Media object ID to keep distinct pictures' interactions separate.
`subject` is the already-public subject used for following; no extra profile data
is exposed. Public visibility does not grant permission for reference-image use.

Network removes the public reference on avatar/privacy/account-state changes,
opt-out, deletion, owner/staff removal or an unavailable/taken-down Media object.
Readers must not cache the projection or retain a second publication flag.
Turning sharing back on cannot restore an old withdrawn picture.
If Media cannot confirm availability, reads fail closed with 503; clients must
show an unavailable state rather than an empty gallery or a cached picture.

Release this contract library before the Shared release and consumer pin round;
deploy Community, then MediaHub, then Network. No versions are bumped in the
feature PRs.
