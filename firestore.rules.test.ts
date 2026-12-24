// Payload-first security test cases documenting the Dirty Dozen rejections expected on Firestore rules.
export interface SecurityTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    name: '01_unauthenticated_profile_write',
    operation: 'create',
    path: '/players/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth is null',
  },
  {
    name: '02_identity_spoofing_uid',
    operation: 'create',
    path: '/players/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().uid does not match request.auth.uid',
  },
  {
    name: '03_unverified_email_write',
    operation: 'create',
    path: '/players/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth.token.email_verified is false',
  },
  {
    name: '04_shadow_field_injection',
    operation: 'create',
    path: '/players/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'keys().hasOnly(...) rejects unknown shadow fields like isAdmin',
  },
  {
    name: '05_pii_cross_user_read',
    operation: 'get',
    path: '/playersPrivate/userB',
    expected: 'PERMISSION_DENIED',
    reason: 'playersPrivate restricts get strictly to owner',
  },
  {
    name: '06_blanket_friend_requests_list',
    operation: 'list',
    path: '/friendRequests',
    expected: 'PERMISSION_DENIED',
    reason: 'list enforces resource.data.fromUid == uid || resource.data.toUid == uid',
  },
  {
    name: '07_self_friend_request',
    operation: 'create',
    path: '/friendRequests/userA_userA',
    expected: 'PERMISSION_DENIED',
    reason: 'fromUid must not equal toUid and status must start pending',
  },
  {
    name: '08_sender_accepts_own_request',
    operation: 'update',
    path: '/friendRequests/userA_userB',
    expected: 'PERMISSION_DENIED',
    reason: 'only toUid may transition status from pending',
  },
  {
    name: '09_reopen_terminal_request',
    operation: 'update',
    path: '/friendRequests/userA_userB',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().status != pending locks terminal requests',
  },
  {
    name: '10_oversized_name_or_id_poisoning',
    operation: 'create',
    path: '/players/' + 'x'.repeat(200),
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces <= 128 chars and regex; name <= 18 chars',
  },
  {
    name: '11_timestamp_forgery',
    operation: 'update',
    path: '/players/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'updatedAt must equal request.time',
  },
  {
    name: '12_orphan_cross_user_friend_write',
    operation: 'create',
    path: '/players/userB/friends/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'requires atomic accepted friendRequest via getAfter',
  },
];
