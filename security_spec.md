# Voxel Invaders Security Specification

## 1. Data Invariants
1. Every score submission (`scores/{scoreId}`) and play event (`playEvents/{eventId}`) must originate from an authenticated, email-verified user whose `request.auth.uid` equals `userId` and whose timestamp equals `request.time`.
2. Global play counter (`globalStats/worldwide`) can only increment `totalPlays` by exactly `1` per write (`incoming().totalPlays == existing().totalPlays + 1`) and cannot be decremented or reset.
3. Regional location counter (`locationStats/{locationId}`) must match `locationKey == locationId`, increment `plays` by exactly `1`, and preserve monotonic `bestScore >= existing().bestScore`.
4. Private pilot profiles (`users/{userId}`) are strictly readable and writable only by the owning UID (`request.auth.uid == userId`), with immutable `userId` and `createdAt`.
5. No unauthenticated writes are allowed on any collection; public `list` queries on `scores`, `globalStats`, `locationStats`, and `playEvents` enforce `resource.data.isPublic == true`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `scores/score1` -> Denied (`request.auth == null`).
2. Spoofed `userId` on `scores/score2` (`userId: "other-uid"`) -> Denied (`incoming().userId == request.auth.uid`).
3. Unverified email user writing to `scores/score3` (`email_verified: false`) -> Denied (`isVerified()`).
4. Shadow field injection on `scores/score4` (`isAdmin: true` ghost key) -> Denied (`keys().hasOnly(...)`).
5. Backdated client timestamp on `scores/score5` (`createdAt: "2020-01-01"`) -> Denied (`createdAt == request.time`).
6. Oversized `pilotName` (500 chars) on `scores/score6` -> Denied (`.size() <= 24`).
7. Negative or inflated score (`score: -10` or `999999999`) -> Denied (bounds check).
8. Path ID poisoning (`scores/invalid$id!`) -> Denied (`isValidId()`).
9. Decrementing or jumping `globalStats/worldwide.totalPlays` (`+100`) -> Denied (`totalPlays == existing().totalPlays + 1`).
10. Overwriting `locationStats/US-NYC.plays` with arbitrary value -> Denied (`plays == existing().plays + 1`).
11. Reading another user's `users/{otherUid}` document -> Denied (`request.auth.uid == userId`).
12. Mutating immutable `users/{uid}.createdAt` or `userId` on update -> Denied (`incoming().createdAt == existing().createdAt`).
