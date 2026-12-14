# Security Specification & Payload TDD

## 1. Data Invariants
1. Every document inside `/users/{userId}` and its subcollections belongs exclusively to `userId` (`ownerId == userId == request.auth.uid`).
2. Users must have a verified email (`request.auth.token.email_verified == true`) for all cloud inventory reads and writes.
3. Users cannot escalate their role (`role` on `/users/{userId}` is strictly `'owner'`, immutable on update).
4. Stock quantities (`currentStock`, `minimumStock`, `maximumStock`, `purchasePrice`, `newStock`) must never be negative (`>= 0`).
5. Document IDs must match `^[a-zA-Z0-9_\-]+$` and stay within 128 characters.
6. Client-supplied timestamps cannot spoof Firestore audit timestamps (`createdAt == request.time`, `updatedAt == request.time`).
7. Creating a `StockTransaction` requires the referenced `Material` document to exist in `/users/{userId}/materials/{materialId}` (`existsAfter` / `exists` consistency).
8. Creating or updating a `CraftsmanProject` requires the referenced `Craftsman` document to exist (`existsAfter`), and creating or updating a `CraftsmanMaterialLog` requires both the referenced `Craftsman` and `CraftsmanProject` to exist (`existsAfter`) with strictly positive quantities and non-negative unit/total costs.

## 2. Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get(/users/USER_A/materials/MAT-0001)` -> Denied (`userId != request.auth.uid`).
2. **Cross-Tenant Write**: User B attempts `create(/users/USER_A/materials/MAT-0099)` -> Denied.
3. **Owner Spoofing**: User A creates material under `/users/USER_A/materials/MAT-0099` with `ownerId: "USER_B"` -> Denied (`data.ownerId == request.auth.uid`).
4. **Role Escalation**: User A creates or updates `/users/USER_A` with `role: "admin"` -> Denied (`role == 'owner'`).
5. **Shadow Field Injection**: User A creates a material with an extra ghost key `isVerifiedAdmin: true` -> Denied (`hasOnly(...)`).
6. **Unverified Email Write**: User A with `email_verified: false` writes to `/users/USER_A/materials/MAT-0001` -> Denied.
7. **Negative Stock Manipulation**: User A writes `currentStock: -5` -> Denied (`currentStock >= 0`).
8. **ID Poisoning**: User A creates document with 500-char ID or `/` characters -> Denied (`isValidId`).
9. **Immutable Owner Tampering**: User A updates material changing `ownerId` or `createdAt` -> Denied.
10. **Client Timestamp Spoofing**: User A submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> Denied.
11. **Orphaned Transaction**: User A creates a transaction referencing a non-existent `materialId: "MAT-DOES-NOT-EXIST"` -> Denied (`exists` check).
12. **Blanket Collection Scrape**: Unauthenticated or non-owner runs `list` on `/users/USER_A/transactions` -> Denied.
