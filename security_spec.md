# Security Specification & Hardened Rules Plan

## 1. Data Invariants
1. **Admin Exclusivity on Missions**: Only verified admins (`haquemozammel130@gmail.com` with `email_verified == true`, or listed in `/admins/{uid}`) may create, edit, pause, or delete documents in `/missions/{missionId}`. Non-admin users can ONLY read missions where `isActive == true`.
2. **Hidden Admin Access**: Regular players cannot list `/players` or `/admins`, and cannot see or modify draft/inactive missions.
3. **Player Wallet & Identity Integrity**: A player can only read and write their own `/players/{uid}` document. Initial creation caps welcome balance (`coins <= 100`, `freePasses <= 3`, `wins == 0`, `missionsCompleted == 0`) and contains no PII.
4. **Room & Entry Consistency**: A room `/rooms/{roomId}` must have a valid `roomCode` (`^[A-Z0-9-]{4,20}$`), `participantUids.size() <= 4`, and `hostUid == request.auth.uid` on creation. Once `status == 'finished'`, no non-admin updates are permitted.
5. **Sub-collection Master Gate**: `/rooms/{roomId}/entries/{entryId}` requires the parent `/rooms/{roomId}` document to exist, `uid == request.auth.uid`, and `joinedAt == request.time`.
6. **USDT Balance & Transaction Integrity**: Regular users can never increase `usdCents` on `/players/{uid}`; only verified admins may approve `/walletTransactions/{txId}` deposits or refund rejected withdrawals. All `deposit` and `withdraw` creations start strictly in `status: 'pending'` with `uid == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Mission Create**: Non-admin user attempts `create` on `/missions/m1`.
2. **Non-Admin Mission Toggle**: Regular signed-in user attempts `update` on `/missions/m1` to change `rewardCoins` to `999999`.
3. **Unverified Admin Email Spoof**: User with `email: 'haquemozammel130@gmail.com'` and `email_verified: false` attempts `create` on `/missions/m2`.
4. **Shadow Field Injection on Mission**: Admin or user sends `isSuperAdmin: true` ghost field on `/missions/m1` (`hasOnly` rejects).
5. **Inactive Mission Scraping**: Non-admin queries `/missions` without `where('isActive', '==', true)`.
6. **ID Poisoning**: Attacker attempts `create` on `/rooms/invalid$id*with#chars` or 500-char doc ID.
7. **Self-Granted Mega Balance on Signup**: New user attempts `create` on `/players/{uid}` with `coins: 999999` or `usdCents: 10000`.
8. **Cross-Player Wallet Tampering**: User A attempts `get` or `update` on `/players/{userB}` or `/walletTransactions/{txOfB}`.
9. **Self-Credited USD Deposit**: Player attempts `update` on `/players/{uid}` increasing `usdCents` directly or creating `/walletTransactions/{tx}` with `status: 'approved'` for `type: 'deposit'`.
10. **Terminal State Bypass**: User or Admin attempts `update` on `/rooms/r1` or `/walletTransactions/{tx}` after terminal completion (`finished` / `approved` / `rejected`).
11. **Timestamp Forgery**: User attempts `create` on `/rooms/r1` or `/walletTransactions/{tx}` with backdated `createdAt`.
12. **Orphaned Room Entry**: User attempts `create` on `/rooms/nonexistent_room/entries/e1` where parent room does not exist.
