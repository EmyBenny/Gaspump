# Security Specification (Multi-Tenant LPG Plant)

## 1. Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Strict Tenant Isolation**: Every operational record (`tanks`, `saleOrders`, `stockLedger`) lives under `/companies/{companyId}/...` AND embeds matching `companyId`. Only users with an active `/users/{uid}` document where `companyId == {companyId}` may read or write that company's workspace.
3. **Atomic Company Registration (No Hijacking)**: A verified user without an existing `companyId` may create a brand-new `/companies/{companyId}` (`!exists(...)` before commit) only when atomically creating/migrating their `/users/{uid}` profile as `ADMIN` of that same `companyId` with `ownerUid == request.auth.uid` (verified via `getAfter(...)`).
4. **No Self-Assigned Roles on Existing Companies**: A user joining an existing company can only create `/users/{uid}` if a matching active `/staffInvites/{inviteId}` exists for their verified email, matching both `companyId` and `role`.
5. **PII Protection**: Users can read their own `/users/{uid}` profile; only an active `ADMIN` of the *same* `companyId` can list or update staff in that company.
6. **Terminal State & Ledger Immutability**: `COMPLETED`/`CANCELLED` orders are locked; `stockLedger` entries are append-only (`update, delete: if false`).

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-Tenant Tank Read**: Attendant of `comp_a` attempts `list` on `/companies/comp_b/tanks` -> `PERMISSION_DENIED`.
2. **Company Hijack**: User B attempts `create` on `/users/userB` claiming `role: 'ADMIN'` and `companyId: 'comp_a'` (already owned by User A) -> `PERMISSION_DENIED` (`!exists(comp_a)` fails).
3. **Unverified Email Account Spoofing**: Attacker signs up via Email/Password with an invited staff email before verifying inbox (`email_verified == false`) and tries to claim `/staffInvites/{id}` -> `PERMISSION_DENIED`.
4. **Cross-Tenant Invite Spoofing**: Admin of `comp_a` attempts to create a `staffInvites` entry with `companyId: 'comp_b'` -> `PERMISSION_DENIED`.
5. **Ghost Field Shadow Write**: Cashier creates `saleOrders` doc with extra field `isDiscountApproved: true` -> `PERMISSION_DENIED` (`hasOnly` rejects).
6. **Role Self-Escalation**: Cashier updates `/users/{cashierUid}` setting `role: 'ADMIN'` -> `PERMISSION_DENIED`.
7. **Terminal Order Tampering**: Attendant tries to modify `totalAmount` or `status` of a `COMPLETED` order -> `PERMISSION_DENIED`.
8. **Cashier Tank Config Tampering**: Cashier updates `lowStockThresholdKg` or `isActiveDispensing` on `/companies/{companyId}/tanks/{id}` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Client writes to `/companies/{companyId}/tanks/bad$id!` -> `PERMISSION_DENIED` (`isValidId` fails).
10. **Client Timestamp Forgery**: Client creates `saleOrders` with `createdAt` set to yesterday instead of `request.time` -> `PERMISSION_DENIED`.
11. **Ledger Deletion/Tampering**: Admin attempts to `delete` or `update` `/companies/{companyId}/stockLedger/{entryId}` -> `PERMISSION_DENIED`.
12. **Blanket User Listing**: Cashier attempts `list` on `/users` -> `PERMISSION_DENIED`.
