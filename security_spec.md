# JOY & BITHI — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Admin Authority Isolation**: Only bootstrapped verified owner emails (`joykhanjoy22369@gmail.com`, `asjoy22369@gmail.com`) or UIDs registered in `/admins/{uid}` by an existing admin can mutate catalog, categories, banners, coupons, delivery zones, settings, or order statuses.
2. **Payment & Order Integrity**: Orders created by customers or guests MUST initialize with `status: "Order Placed"` and `paymentVerified: false`. Only admins can mark `paymentVerified: true` or transition orders past `"Order Placed"`.
3. **Atomic Tracking Split**: Every order creation MUST atomically write a PII-free `/orderTracking/{trackingLookupId}` document (`existsAfter`) so public tracking requires knowledge of both `orderNumber` and `mobile` without exposing `/orders` PII to `list` queries.
4. **PII Isolation**: Customer phone numbers, emails, and saved addresses in `/users/{uid}/private/info` and `/orders/{orderId}` are strictly readable only by `isOwner(uid)` or `isAdmin()`.
5. **Verified Purchase Reviews**: A review can only be created when the referenced `/orders/{orderId}` belongs to `request.auth.uid` and has `status == "Delivered"`.
6. **Immutable Audit Trail**: `/auditLogs/{logId}` entries can only be created by admins with `createdAt == request.time` and can never be updated or deleted.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Customer writes `/admins/{theirUid}` with `{ role: "owner" }`.
2. **Unverified Admin Email Spoof**: Request with matching email where `request.auth.token.email_verified == false` attempts to write `/products/p1`.
3. **Price / Payment Forgery on Order Create**: Guest creates `/orders/ord1` with `paymentVerified: true` and `paymentStatus: "Paid"`.
4. **Order Status Shortcut**: Customer creates `/orders/ord1` with `status: "Delivered"`.
5. **Orphaned Order (Missing Tracking Split)**: Guest creates `/orders/ord1` without atomically creating `/orderTracking/{trackingLookupId}`.
6. **Customer Order Tampering**: Signed-in user updates their own `/orders/ord1` to change `totalAmount` or `status`.
7. **PII Scraping via List Query**: Unauthenticated or non-admin user runs `list` on `/orders` or `/users/{otherUid}/private/info`.
8. **Shadow Field Injection on Profile**: Signed-in user updates `/users/{uid}` with an extra ghost field `{ isAdmin: true }`.
9. **Unverified Review Spam**: Signed-in user creates `/reviews/r1` referencing an unowned or non-delivered `orderId`.
10. **ID Poisoning**: Attacker creates `/orders/<1500-char-id>` or `/products/bad$id`.
11. **Timestamp Forgery**: Admin or user creates a record with a backdated `createdAt` instead of `request.time`.
12. **Audit Log Erasure**: Even an admin attempts to `update` or `delete` `/auditLogs/{logId}`.
