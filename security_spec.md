# Block Force Security Specification

## 1. Data Invariants
- Every public operator profile in `/players/{playerId}` belongs strictly to `playerId == request.auth.uid`, contains zero PII (no email/phone), and enforces bounded lengths (`name`: 2..18, `idNumber`: 8 digits).
- Every PII field (`email`) is isolated in `/playersPrivate/{playerId}` and readable/writable exclusively by its verified owner.
- Friend links in `/players/{playerId}/friends/{friendId}` cannot exist without both `/players/{playerId}` and `/players/{friendId}` existing, and cross-user friend creation requires an atomic batch transitioning the corresponding `/friendRequests/{friendId}_{playerId}` document to `accepted`.
- Friend requests in `/friendRequests/{requestId}` can only be created by `fromUid == request.auth.uid` with initial status `pending` and valid target `/players/{toUid}`, can only be read/listed by `fromUid` or `toUid`, and once `status` transitions out of `pending` to `accepted` or `declined`, the document is terminal and locked against further updates.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/players/{uid}`.
2. Spoofed `uid` or `fromUid` on create (`/players/attacker` with `uid: "victim"`).
3. Unverified email account (`email_verified == false`) attempting to write `/players/{uid}`.
4. Shadow/ghost field injection (`isAdmin: true`) on `/players/{uid}` or `/friendRequests/{id}`.
5. Reading another user's `/playersPrivate/{victimUid}` PII document.
6. Blanket listing `/friendRequests` without filtering to `fromUid == uid` or `toUid == uid`.
7. Creating `/friendRequests/{id}` with `fromUid == toUid` (self-friend) or initial `status: "accepted"`.
8. Sender updating their own sent `/friendRequests/{id}` to `status: "accepted"` on behalf of recipient.
9. Re-opening a terminal `declined` or `accepted` `/friendRequests/{id}` back to `pending`.
10. Resource poisoning with >128 char IDs or oversized 500-char `name` strings.
11. Timestamp forgery (`createdAt` or `updatedAt` != `request.time`).
12. Creating `/players/{victimUid}/friends/{attackerUid}` without an atomically accepted friend request.
