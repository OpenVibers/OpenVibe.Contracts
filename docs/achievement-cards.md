# Achievement cards and shared discussions

A public first-party Quest completion carries `feed.achievement@1`: its title, badge picture, quest link and advertised rewards. `feed.item@1.achievements` is optional. Quest's existing award/retry machinery remains responsible for awarding rewards; card wording is not proof that an optional OpenCoins payment succeeded.

`quest.completed@1` is emitted through Quest's SDK outbox in the completion transaction. Network and Chat consume it through their existing signed Events inboxes. The group key is `<person subject>~<UTC epoch hour>`. Network persists one `quest:achievement` feed row and Chat one Global announcement for that key. Additional completions append to that group without replacing its ID. Duplicate deliveries append nothing. Global remains limited to one line per person and hour.

Community owns the sole discussion ref `{service: "quest", type: "achievement", id: groupKey}`. It checks Network's public feed item before resolving it. Feed, Quest detail/group pages, Community's comment page and Around OpenVibe forum, and Global Chat all render Shared's card and resolve that ref. The existing forum/comment mirror handles replies in both directions. Likes are the existing `item` section reaction.

`community.achievement.changed@1` contains only the ref, never reply text. Shared refreshes Community's canonical counts and comments through Network's existing frame API; `quest.completed` grows open cards without discarding a draft or the expanded list. Reconnects refresh current state. Network consumes the existing `community.comment.created` event to upsert the owner's ordinary notification, grouped per achievement and reply hour; self-replies do not notify and Events inbox deduplication prevents delivery replay from notifying twice.

## Other existing activity cards

Network's `server/feed/card.js` uses the same Shared presentation for Games levels (`games.progress.summary` / `games.skill.leveled`), Play achievement unlocks (`games:achievement`), and Inventory item publications. These use their existing `games:level`, `games:achievement` and `inventory:item` references for Community threads, live counts/likes and owner notifications, with public visibility checked through Network. Their existing public title, description, image and destination are retained; absent reward values are not invented. Quest badge polling backfills the richer hourly groups for recent active people. Older Quest deployments or failed group lookups keep individual badge fallback cards.

## Release order and permissions

1. Release OpenVibe.Contracts first. Refresh the Events registry from it: Quest may publish `quest.completed`; Network and Chat subscribe to it; Network subscribes to existing `community.comment.created`; Community may publish `community.achievement.changed`.
2. Release OpenVibe.Shared. Pin these released libraries in the consumers in a separate pin round; this change deliberately does not bump or pin library versions.
3. Deploy Community and Network with the released libraries, including Network's additive `feed_items.achievements` migration. They must be ready before Quest starts publishing.
4. Deploy Quest and Chat, including Chat's additive unique hourly-group column/index. Existing badges backfill through the normal feed collector.

There are no new OAuth scopes or service-principal grants. The Events publisher/subscriber declarations above are the new cross-service permissions. Browser traffic uses existing public Events streams and Network frame comment routes. No new comment store or notification system is introduced.

## Verification

Each repository has a named achievement test. Consumer tests were run with a temporary Node resolver selecting these unreleased Contracts/Shared worktrees; tracked package versions and lockfiles are unchanged. Shared's real-Chrome test covers 390/1280 px in dark/light, expansion, inline replies, likes, live growth and retained drafts. The service tests cover transactional outbox rollback/replay, durable groups, reply/forum identity, refresh events, notification bursts and hourly Chat limits. Full suites run in each PR's verify pipeline after the library pin round.
