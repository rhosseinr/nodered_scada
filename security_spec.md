# Security Specification — Node-RED Studio RBAC

## Data Invariants
1. **Default Deny**: All paths not explicitly matched deny read and write.
2. **No Self-Assigned Privilege Escalation**: A non-admin user creating `/users/{uid}` must have `role == 'viewer'`. Users cannot modify their own `role`.
3. **Verified Identity**: All reads/writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **Bootstrapped Admin**: `rhosseinr.h@gmail.com` (only when `email_verified == true`) OR any UID present in `/admins/{uid}` is treated as an admin.
5. **PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/info` and readable/writable only by `isOwner(userId) || isAdmin()`.
6. **Role-Gated Flows**:
   - `viewer`: Can read/list flows (requires a valid `/users/{uid}` membership doc). Cannot create, update, or delete flows.
   - `editor`: Can create flows (`ownerId == uid`), update flows (`ownerId` & `createdAt` immutable, `updatedBy == uid`), and delete flows they own.
   - `admin`: Can create, update, and delete any flow, list all users, change user roles, and manage `/admins/{uid}`.
7. **Role-Gated Dashboards**:
   - `viewer`: Can read/list dashboards (requires a valid `/users/{uid}` membership doc). Cannot create, update, or delete dashboards.
   - `editor`: Can create dashboards (`ownerId == uid`), update dashboards (`ownerId` & `createdAt` immutable, `updatedBy == uid`), and delete dashboards they own.
   - `admin`: Can create, update, and delete any dashboard.
8. **Strict Keys & Sizes**: Every entity enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, `isValidId()` on doc IDs, `.size()` bounds on every string/list, and `request.time` for timestamps.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read of `/flows` or `/dashboards`** -> DENIED (`request.auth == null`).
2. **Unverified admin email spoof** (`email: 'rhosseinr.h@gmail.com'`, `email_verified: false`) writing `/users/other` -> DENIED.
3. **Self-assigned admin on signup**: New user creates `/users/{ownUid}` with `{ role: 'admin' }` -> DENIED.
4. **Self-assigned editor on signup**: New user creates `/users/{ownUid}` with `{ role: 'editor' }` -> DENIED.
5. **Role escalation via update**: `viewer` updates `/users/{ownUid}` with `{ role: 'admin', updatedAt: serverTimestamp() }` -> DENIED.
6. **Shadow ghost field**: Creating `/users/{ownUid}` or `/dashboards/d-1` with extra key `{ isVerified: true }` -> DENIED.
7. **PII snooping**: Non-admin user tries `get` on `/users/{otherUid}/private/info` -> DENIED.
8. **User directory scraping**: Non-admin user tries `list` on `/users` -> DENIED.
9. **Viewer mutating flows or dashboards**: `viewer` tries `create` or `update` on `/flows/flow-1` or `/dashboards/dash-1` -> DENIED.
10. **Owner spoofing on create**: `editor` creates `/flows/flow-x` or `/dashboards/dash-x` with `ownerId: 'someone-else'` -> DENIED.
11. **Immutable owner tampering**: `editor` updates `/flows/flow-1` or `/dashboards/dash-1` changing `ownerId` or `createdAt` -> DENIED.
12. **Resource poisoning**: Creating `/flows/<200-char-invalid-id>`, `label` > 120 chars, `nodes.size() > 100`, or `/dashboards/d-1` with `widgetIds.size() > 50` or non-string first element -> DENIED.
