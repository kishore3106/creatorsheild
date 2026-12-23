# CreatorShield Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`videos`, `blockchainRecords`, `matches`, `monitoringJobs`, `platformScans`, `reports`, `notifications`) belongs strictly to the verified Firebase Auth user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Subcollection documents cannot be created unless the parent `/users/{userId}` document exists (`exists(/databases/$(database)/documents/users/$(userId))`) and `incoming().ownerId == request.auth.uid`.
3. Every `allow list` query enforces `resource.data.ownerId == request.auth.uid` on the document itself without calling `get()` or `exists()`.
4. `createdAt` is strictly validated against `request.time` on `create` and remains immutable on `update`; `updatedAt` equals `request.time` on `create` and `update`.
5. Terminal states (`Confirmed Match` on `matches`, `Confirmed` on `blockchainRecords`, and immutable `reports` / `platformScans`) cannot be overwritten.
6. Every string and array field enforces strict length/size bounds (`isValidId` regex + maxLength) and strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/users/uid1/videos/vid1` (`request.auth == null`).
2. **Unverified email write** (`request.auth.token.email_verified == false`) on `/users/uid1`.
3. **Cross-tenant read/list** (`request.auth.uid == 'uid2'` reading `/users/uid1/videos`).
4. **Identity spoofing on create** (`ownerId: 'uid2'` while `request.auth.uid == 'uid1'`).
5. **Shadow field injection on create** (adding `{ isAdmin: true }` or `{ role: 'superadmin' }` to `/users/uid1`).
6. **Shadow update on existing document** (updating `{ ownerId: 'uid2' }` or `{ sha256Hash: 'abc' }` on `/users/uid1/videos/vid1`).
7. **ID poisoning** (creating `/users/uid1/videos/../../../etc/passwd` or 1.5KB doc ID).
8. **Timestamp forgery** (setting `createdAt` to a past timestamp instead of `request.time`).
9. **Terminal state mutation** (changing `detectionStatus` after `Confirmed Match` was already locked).
10. **Immutable report tampering** (updating `/users/uid1/reports/rep1`).
11. **Oversized array / resource exhaustion** (sending > 10 `connectedPlatforms` or > 32 `perceptualHashes`).
12. **Blanket list without owner filter** (querying `/users/uid1/videos` without `ownerId == request.auth.uid` or as another UID).
