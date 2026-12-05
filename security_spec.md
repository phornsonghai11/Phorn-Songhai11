# Security Specification — XAUUSD Ledger

## Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}`, `/users/{userId}/preferences/{prefId}`, `/users/{userId}/accounts/{accountId}`, and `/users/{userId}/entries/{entryId}` is strictly private to `request.auth.uid == userId`. No cross-user reads, lists, writes, or deletes are permitted.
2. **Email Verification**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **ID Poisoning Guard**: Every `{userId}`, `{prefId}`, `{accountId}`, `{entryId}` must pass `isValidId()` (`size() >= 1 && size() <= 128 && matches('^[a-zA-Z0-9_\\-]+$')`).
4. **Relational Integrity**: Every `TradingEntry` must belong to an existing `TradingAccount` owned by the same user (`existsAfter(.../accounts/$(incoming().accountId))`), and `accountId` / `ownerId` are immutable on update.
5. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update; `createdAt` is immutable on update.
6. **Strict Schema & Size Limits**: Every document validates exact allowed keys (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and enforces explicit `.size()` bounds on all strings.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/uid1/entries/e1`.
2. Unverified email token (`email_verified: false`) writing to `/users/uid1`.
3. Cross-user read/list on `/users/uid2/entries` by `uid1`.
4. Shadow field injection (`isAdmin: true`) on `/users/uid1` create.
5. Shadow field injection (`extraHack: 1`) on `/users/uid1/entries/e1` update.
6. Identity spoofing (`ownerId: "uid2"`) inside `/users/uid1/accounts/acc1`.
7. Modifying immutable `ownerId` or `createdAt` on `/users/uid1/entries/e1` update.
8. Client-spoofed timestamp (`createdAt: Timestamp(2020-01-01)`) instead of `request.time`.
9. Oversized string (`note` > 500 chars or `setup` > 100 chars) on `TradingEntry`.
10. Invalid document ID (`id` containing `/` or > 128 chars or spaces) on `accounts` or `entries`.
11. Orphaned `TradingEntry` referencing non-existent `accountId`.
12. Invalid enum value (`category: "HACK"`, `currencyMode: "EUR"`) or negative `startingCapital` / `fee`.
