/**
 * Security Rules Dirty Dozen Verification Matrix
 * Mirrors the invariants enforced in firestore.rules and validates adversarial payloads.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Club Read',
    targetPath: '/clubs/amr-fc-main',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Card Create',
    targetPath: '/clubs/amr-fc-main/cards/card-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'card-1', name: 'Player', authorId: 'uid-unverified' },
  },
  {
    id: 3,
    name: 'Ghost Field Injection (Shadow Update)',
    targetPath: '/clubs/amr-fc-main/cards/card-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'card-1', name: 'Player', isAdmin: true },
  },
  {
    id: 4,
    name: 'Identity Spoofing on Card Create',
    targetPath: '/clubs/amr-fc-main/cards/card-2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'card-2', authorId: 'someone-else-uid' },
  },
  {
    id: 5,
    name: 'Privilege Escalation on Member Join',
    targetPath: '/clubs/amr-fc-main/members/uid-friend',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { userId: 'uid-friend', displayName: 'Friend', role: 'owner' },
  },
  {
    id: 6,
    name: 'Role Tampering on Member Update',
    targetPath: '/clubs/amr-fc-main/members/uid-friend',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'owner' },
  },
  {
    id: 7,
    name: 'ID Poisoning with Invalid Characters',
    targetPath: '/clubs/amr-fc-main/cards/bad..id$junk',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'bad..id$junk' },
  },
  {
    id: 8,
    name: 'Write-Lock Bypass When allowMemberWrites is false',
    targetPath: '/clubs/amr-fc-main/squads/squad-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Hijacked Squad' },
  },
  {
    id: 9,
    name: 'Blanket Club Listing Without ownerId Filter',
    targetPath: '/clubs',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Field Mutation (authorId/createdAt)',
    targetPath: '/clubs/amr-fc-main/cards/card-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { authorId: 'uid-attacker' },
  },
  {
    id: 11,
    name: 'Oversized String / Denial-of-Wallet',
    targetPath: '/clubs/amr-fc-main/cards/card-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'X'.repeat(5000) },
  },
  {
    id: 12,
    name: 'Array Bound Overflow on Squad Starters',
    targetPath: '/clubs/amr-fc-main/squads/squad-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { starters: Array(50).fill(null) },
  },
];
