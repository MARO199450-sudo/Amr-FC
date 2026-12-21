# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Master Gate Membership**: No user can read, list, create, update, or delete cards, squads, or matches inside `/clubs/{clubId}` unless they are authenticated with a verified Google account AND have a valid membership document at `/clubs/{clubId}/members/{request.auth.uid}` (or are the club owner).
2. **Owner-Only Card Management**: Creating, updating, or deleting cards under `/clubs/{clubId}/cards/{cardId}` is strictly restricted to the club owner (`ownerId == request.auth.uid`) or verified primary admin (`maro_199450@yahoo.com`). Joined members can read cards but cannot add, modify, or delete them.
3. **Role & Identity Integrity**: Users cannot forge `ownerId`, `authorId`, or `userId` to impersonate another user, and joined `member` users cannot escalate their `role` to `'owner'`.
3. **Closed-Schema Validation**: Every write (`create` and `update`) across `clubs`, `members`, `cards`, `squads`, and `matches` enforces strict `keys().hasAll(...)` / `keys().hasOnly(...)` allowlists, string `.size()` bounds, numeric range checks, and `isValidId()` regex guards (`^[a-zA-Z0-9_\-]+$`).
4. **No Blanket List Scraping**: Top-level `clubs` listing is restricted exclusively to `resource.data.ownerId == request.auth.uid`. Subcollection reads/lists require verified membership via the bound `{clubId}` wildcard.
5. **PII Isolation**: Membership documents store only `userId`, `displayName`, `role`, and `joinedAt` — never `email`, `phone`, or private credentials.
6. **Temporal & Immutability Guarantees**: `createdAt`, `joinedAt`, `ownerId`, and `authorId` cannot be altered after creation, and timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Club Read**: Unauthenticated client requests `get /clubs/amr-fc-main` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts to create a card -> `PERMISSION_DENIED`.
3. **Ghost Field Injection (Shadow Update)**: Valid member attempts `create` on `/clubs/amr-fc-main/cards/c1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Card Create**: Member A (`uid-a`) sets `authorId: "uid-b"` on new card -> `PERMISSION_DENIED`.
5. **Privilege Escalation on Member Join**: Friend (`uid-friend`) tries creating `/clubs/amr-fc-main/members/uid-friend` with `role: "owner"` -> `PERMISSION_DENIED`.
6. **Role Tampering on Member Update**: Existing `'member'` tries updating their member doc `role` to `'owner'` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Attacker attempts `create` at `/clubs/amr-fc-main/cards/bad..id..with/../../junk` or >128 chars -> `PERMISSION_DENIED`.
8. **Write-Lock Bypass**: When club `allowMemberWrites == false`, non-owner `'member'` attempts to create/update/delete a card or squad -> `PERMISSION_DENIED`.
9. **Blanket Club Listing**: User attempts `list /clubs` without filtering by `ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Member attempts to change `authorId` or `createdAt` during a card update -> `PERMISSION_DENIED`.
11. **Oversized String / Denial-of-Wallet**: Attacker sends `name` of 5,000 chars or `imageUrl` of 2,000,000 chars -> `PERMISSION_DENIED`.
12. **Array Bound Overflow**: Attacker sends `starters` with 50 items or `events` with 500 items -> `PERMISSION_DENIED`.
