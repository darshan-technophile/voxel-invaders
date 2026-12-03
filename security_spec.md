# Voxel Invaders Security Specification

## 1. Data Invariants
1. Every score submission (`scores/{scoreId}`) and named play event (`playEvents/{eventId}`) must originate from an authenticated, email-verified user whose `request.auth.uid` equals `userId` and whose timestamp equals `request.time`.
2. Global play counter (`globalStats/worldwide`) allows both guest and verified players to increment `totalPlays` by `+1` and record `lastLocation` (guests are locked to `lastPilot == 'Guest'`, cannot modify `totalScoreAccumulated` or `highestWave`, and must use `updatedAt == request.time`). Verified players can additionally update `totalScoreAccumulated` and `highestWave` monotonically (with `totalPlays` `+0` or `+1`).
3. Regional location counter (`locationStats/{locationId}`) must match `locationKey == locationId` and allows both guest and verified players to increment `plays` by `+1` (guests cannot modify `bestScore` and can only create new regions with `bestScore == 0`). Verified players can monotonically update `bestScore >= existing().bestScore`.
4. Private pilot profiles (`users/{userId}`) are strictly readable and writable only by the owning verified UID (`request.auth.uid == userId`), with immutable `userId` and `createdAt`.
5. Public `list` queries on `scores`, `globalStats`, `locationStats`, and `playEvents` enforce `resource.data.isPublic == true`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `scores/score1` -> Denied (`isVerified()`).
2. Spoofed `userId` on `scores/score2` (`userId: "other-uid"`) -> Denied (`incoming().userId == request.auth.uid`).
3. Unverified email user writing to `scores/score3` (`email_verified: false`) -> Denied (`isVerified()`).
4. Shadow field injection on `scores/score4` (`isAdmin: true` ghost key) -> Denied (`keys().hasOnly(...)`).
5. Backdated client timestamp on `scores/score5` (`createdAt: "2020-01-01"`) -> Denied (`createdAt == request.time`).
6. Guest trying to inject custom `lastPilot` or bump `totalScoreAccumulated` on `globalStats/worldwide` -> Denied (`lastPilot == 'Guest'` and `totalScoreAccumulated == existing().totalScoreAccumulated`).
7. Guest trying to inflate `locationStats/US-NYC.bestScore` -> Denied (`bestScore == existing().bestScore` unless `isVerified()`).
8. Path ID poisoning (`locationStats/invalid$id!`) -> Denied (`isValidId()`).
9. Decrementing or jumping `globalStats/worldwide.totalPlays` (`+100`) -> Denied (`totalPlays == existing().totalPlays + 1`).
10. Overwriting `locationStats/US-NYC.plays` with arbitrary value -> Denied (`plays == existing().plays + 1`).
11. Reading another user's `users/{otherUid}` document -> Denied (`request.auth.uid == userId`).
12. Unauthenticated write to `playEvents/ev1` or `users/u1` -> Denied (`isVerified()`).
