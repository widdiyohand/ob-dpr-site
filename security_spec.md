# OB-DPR Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Identity Binding**: Every document in `/users/{userId}` must have `uid == userId == request.auth.uid`. Every document in `/layerProjects/{projectId}` and `/inquiries/{inquiryId}` must have `ownerId == request.auth.uid` on creation and immutable `ownerId` on update.
2. **Verified Authentication**: All read/write operations require a signed-in user with `request.auth.token.email_verified == true`. Unauthenticated requests are denied by the global catch-all rule.
3. **Strict Schema & No Ghost Fields**: Every entity is validated by a dedicated `isValid*` helper checking `keys().hasAll(...)` and `keys().hasOnly(...)`, exact types, and blueprint string/integer/array bounds.
4. **Temporal Integrity & Immutability**: `createdAt == request.time` on create and `incoming().createdAt == existing().createdAt` on update; `updatedAt == request.time` on both create and update.
5. **PII Isolation**: Contact inquiries containing `senderEmail` are strictly readable and listable only by their `ownerId`. User profiles are single-document `get`-only by their owner (no `list`).
6. **Terminal State Locking**: Contact inquiries start with `status == 'submitted'` and may transition only to `status == 'archived'`. Once `archived`, no further updates are permitted.
7. **Path Variable Hardening**: Single-document operations (`get`, `create`, `update`, `delete`) enforce `isValidId(...)` (`<= 128` chars, `^[a-zA-Z0-9_-]+$`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Identity Spoofing (LayerProject)**: Create `/layerProjects/proj_1` with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
2. **Ghost Field / Shadow Update (UserProfile)**: Create or update `/users/attacker_uid` adding `"role": "admin"` or `"isVerified": true`.
3. **Unverified Email Spoof**: Write `/inquiries/inq_1` with `email_verified: false` in auth token.
4. **PII Blanket Read**: Authenticated `"user_b"` attempts `get` on `/inquiries/inq_owned_by_user_a`.
5. **Unbounded List Scrape**: Authenticated `"user_b"` attempts `list` on `/layerProjects` without matching `ownerId == request.auth.uid`.
6. **Path ID Poisoning**: Create `/layerProjects/` with a 1,500-character document ID containing special characters.
7. **Timestamp Tampering (Create)**: Create `/layerProjects/proj_2` with client-forged `createdAt` not equal to `request.time`.
8. **Immortal Field Mutation (Update)**: Update `/layerProjects/proj_1` attempting to mutate `ownerId` or `createdAt`.
9. **Terminal State Bypass**: Update `/inquiries/inq_archived` where `existing().status == 'archived'` back to `'submitted'`.
10. **State Shortcutting (Create)**: Create `/inquiries/inq_3` directly with `status: 'archived'` instead of `'submitted'`.
11. **Array Exhaustion (UserProfile)**: Update `/users/user_a` with `bookmarkedPrograms` array containing 11 items (exceeds `<= 10` limit).
12. **Value Poisoning (LayerProject)**: Update whitelisted `title` key with a 500-character string or non-string boolean value.
