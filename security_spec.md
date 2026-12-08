# Security Specification — Grand Qin Hotel Firebase Persistence

## Phase 1: Data Invariants
1. **Singleton Public Hub (`/hub/public`)**:
   - Only document ID `public` may be read publicly via `get` (no collection `list` allowed).
   - No visitor PII (such as subscriber email lists or passcodes) may ever be written to `/hub/public`.
   - Only a verified administrator (`isAdmin()`, requiring `email_verified == true` and either `/admins/{uid}` membership or bootstrapped owner email `qin.qanita@gmail.com`) may `create` or `update` `/hub/public`.
   - `updatedBy` MUST equal `request.auth.uid`, `updatedAt` MUST equal `request.time`, and every nested map and bounded list (`sections <= 30`, `links <= 100`, `socialLinks <= 30`) must conform strictly to field-level type, key allowlist, and `.size()` invariants.
2. **Media Assets Registry (`/mediaAssets/{assetId}`)**:
   - Every document ID `{assetId}` must match `^[a-zA-Z0-9_-]+$` (`<= 128` chars) and equal `incoming().id`.
   - Only verified administrators (`isAdmin()`) may `get`, `create`, `update`, or `delete` `/mediaAssets/{assetId}`.
   - `list` queries on `/mediaAssets` must never execute `get()` or `exists()`, and must verify verified-admin identity or `resource.data.uploadedBy == request.auth.uid`.
   - `uploadedBy` and `createdAt` are immutable after creation; `downloadUrl` must start with `https://` (`<= 1500` chars); `sizeBytes` must be an integer `0 <= sizeBytes <= 104857600`.
3. **Admin Access Control (`/admins/{uid}`)**:
   - Users may only `get` their own `/admins/{uid}` document; `list`, `create`, `update`, and `delete` are strictly denied from client SDKs to prevent privilege escalation.

## Phase 0: The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on `/hub/public`**: Admin payload adds ghost key `isAdminOverride: true` -> rejected by `keys().hasOnly(...)`.
2. **Unverified Admin Email Spoof on `/hub/public`**: Caller claims `email: "qin.qanita@gmail.com"` with `email_verified: false` -> rejected by `email_verified == true`.
3. **Unauthorized Visitor Write to `/hub/public`**: Unauthenticated or non-admin user tries `setDoc` on `/hub/public` -> rejected by `isAdmin()`.
4. **Wrong Hub Document ID**: Admin tries creating `/hub/malicious_doc` -> rejected by `hubId == 'public'`.
5. **Forged `updatedBy` UID on `/hub/public`**: Admin sets `updatedBy: "other-user-uid"` -> rejected by `updatedBy == request.auth.uid`.
6. **Client-Forged Timestamp on `/mediaAssets/{id}`**: Admin sends custom `createdAt` instead of `serverTimestamp()` -> rejected by `createdAt == request.time`.
7. **ID Poisoning on `/mediaAssets/{id}`**: Path `{assetId}` is `bad/../../id` or 300-char string -> rejected by `isValidId(assetId)` and `incoming().id == assetId`.
8. **Non-HTTPS / XSS Download URL on `/mediaAssets/{id}`**: Payload uses `javascript:alert(1)` or `http://evil.com` -> rejected by `downloadUrl.matches('^https://.+$')`.
9. **Oversized Media Size Claim on `/mediaAssets/{id}`**: `sizeBytes: 999999999999` -> rejected by `sizeBytes <= 104857600`.
10. **Immutable Field Mutation on `/mediaAssets/{id}`**: Update attempts to change `uploadedBy`, `createdAt`, or `storagePath` -> rejected by `affectedKeys().hasOnly(['name', 'category', 'downloadUrl', 'updatedAt'])`.
11. **Self-Privilege Escalation on `/admins/{uid}`**: Signed-in non-admin tries to write `/admins/{myUid}` with `role: "admin"` -> rejected by `allow create, update, delete: if false`.
12. **Blanket Collection Scraping on `/hub`**: Unauthenticated caller tries `list` on `/hub` -> rejected by `allow list: if false`.
