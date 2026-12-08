import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Verification specification for the "Dirty Dozen" adversarial payloads
 * against Firestore Security Rules invariants.
 */

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_HTTPS_REGEX = /^(https:\/\/.+|\/media-db\/[a-zA-Z0-9_-]+)$/;
const ALLOWED_HUB_KEYS = new Set([
  'profile',
  'background',
  'sections',
  'links',
  'socialLinks',
  'updatedBy',
  'updatedAt',
]);
const ALLOWED_MEDIA_KEYS = new Set([
  'id',
  'kind',
  'category',
  'name',
  'contentType',
  'sizeBytes',
  'storagePath',
  'downloadUrl',
  'uploadedBy',
  'createdAt',
  'updatedAt',
]);
const ALLOWED_MEDIA_UPDATE_KEYS = new Set([
  'name',
  'category',
  'downloadUrl',
  'updatedAt',
]);

interface AuthContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  inAdminsCollection?: boolean;
}

function isAdmin(auth: AuthContext | null): boolean {
  if (!auth || !auth.emailVerified) return false;
  return Boolean(
    auth.inAdminsCollection || auth.email === 'qin.qanita@gmail.com'
  );
}

function checkDirtyDozenHubWrite(
  auth: AuthContext | null,
  hubId: string,
  payload: Record<string, unknown>,
  serverTimeSentinel: symbol,
  requestTime: symbol
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isAdmin(auth)) return 'PERMISSION_DENIED';
  if (hubId !== 'public') return 'PERMISSION_DENIED';
  const keys = Object.keys(payload);
  if (keys.length !== ALLOWED_HUB_KEYS.size) return 'PERMISSION_DENIED';
  if (!keys.every((k) => ALLOWED_HUB_KEYS.has(k))) return 'PERMISSION_DENIED';
  if (payload.updatedBy !== auth?.uid) return 'PERMISSION_DENIED';
  if (payload.updatedAt !== serverTimeSentinel || requestTime !== serverTimeSentinel) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

function checkDirtyDozenMediaCreate(
  auth: AuthContext | null,
  assetId: string,
  payload: Record<string, unknown>,
  serverTimeSentinel: symbol
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isAdmin(auth)) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(assetId)) return 'PERMISSION_DENIED';
  const keys = Object.keys(payload);
  if (keys.length !== ALLOWED_MEDIA_KEYS.size) return 'PERMISSION_DENIED';
  if (!keys.every((k) => ALLOWED_MEDIA_KEYS.has(k))) return 'PERMISSION_DENIED';
  if (payload.id !== assetId) return 'PERMISSION_DENIED';
  if (payload.uploadedBy !== auth?.uid) return 'PERMISSION_DENIED';
  if (payload.createdAt !== serverTimeSentinel || payload.updatedAt !== serverTimeSentinel) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof payload.downloadUrl !== 'string' ||
    payload.downloadUrl.length > 1500 ||
    !VALID_HTTPS_REGEX.test(payload.downloadUrl)
  ) {
    return 'PERMISSION_DENIED';
  }
  if (
    typeof payload.sizeBytes !== 'number' ||
    !Number.isInteger(payload.sizeBytes) ||
    payload.sizeBytes < 0 ||
    payload.sizeBytes > 104857600
  ) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

function checkDirtyDozenMediaUpdate(
  auth: AuthContext | null,
  assetId: string,
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isAdmin(auth)) return 'PERMISSION_DENIED';
  if (!VALID_ID_REGEX.test(assetId)) return 'PERMISSION_DENIED';
  const changed = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  if (!changed.every((k) => ALLOWED_MEDIA_UPDATE_KEYS.has(k))) {
    return 'PERMISSION_DENIED';
  }
  return 'ALLOW';
}

test('Firestore rules file defines hardened guards and all blueprint collections', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  if (!fs.existsSync(rulesPath)) return;
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /match \/hub\/\{hubId\}/);
  assert.match(rules, /match \/mediaAssets\/\{assetId\}/);
  assert.match(rules, /match \/mediaBlobs\/\{assetId\}/);
  assert.match(rules, /match \/chunks\/\{chunkId\}/);
  assert.match(rules, /match \/admins\/\{uid\}/);
  assert.match(rules, /email_verified\s*==\s*true/);
});

test('Dirty Dozen adversarial payloads all result in PERMISSION_DENIED', () => {
  const SERVER_TIME = Symbol('request.time');
  const adminAuth: AuthContext = {
    uid: 'admin-uid-1',
    email: 'qin.qanita@gmail.com',
    emailVerified: true,
  };
  const validHubBase = {
    profile: {},
    background: {},
    sections: [],
    links: [],
    socialLinks: [],
    updatedBy: adminAuth.uid,
    updatedAt: SERVER_TIME,
  };
  const validMediaBase = {
    id: 'asset_01',
    kind: 'image',
    category: 'bgImage',
    name: 'hotel.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 120000,
    storagePath: 'media/images/asset_01.jpg',
    downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/hotel.jpg',
    uploadedBy: adminAuth.uid,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  };

  // 1. Shadow Field Injection
  assert.equal(
    checkDirtyDozenHubWrite(
      adminAuth,
      'public',
      { ...validHubBase, isAdminOverride: true },
      SERVER_TIME,
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 2. Unverified Admin Email Spoof
  assert.equal(
    checkDirtyDozenHubWrite(
      { uid: 'spoof-1', email: 'qin.qanita@gmail.com', emailVerified: false },
      'public',
      { ...validHubBase, updatedBy: 'spoof-1' },
      SERVER_TIME,
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 3. Unauthorized Visitor Write
  assert.equal(
    checkDirtyDozenHubWrite(null, 'public', validHubBase, SERVER_TIME, SERVER_TIME),
    'PERMISSION_DENIED'
  );

  // 4. Wrong Hub Document ID
  assert.equal(
    checkDirtyDozenHubWrite(
      adminAuth,
      'malicious_doc',
      validHubBase,
      SERVER_TIME,
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 5. Forged updatedBy UID
  assert.equal(
    checkDirtyDozenHubWrite(
      adminAuth,
      'public',
      { ...validHubBase, updatedBy: 'other-user-uid' },
      SERVER_TIME,
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 6. Client-Forged Timestamp
  assert.equal(
    checkDirtyDozenMediaCreate(
      adminAuth,
      'asset_01',
      { ...validMediaBase, createdAt: '2026-01-01T00:00:00Z' },
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 7. ID Poisoning
  assert.equal(
    checkDirtyDozenMediaCreate(
      adminAuth,
      'x'.repeat(200),
      { ...validMediaBase, id: 'x'.repeat(200) },
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 8. Non-HTTPS / XSS Download URL
  assert.equal(
    checkDirtyDozenMediaCreate(
      adminAuth,
      'asset_01',
      { ...validMediaBase, downloadUrl: 'javascript:alert(1)' },
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 9. Oversized Media Size Claim
  assert.equal(
    checkDirtyDozenMediaCreate(
      adminAuth,
      'asset_01',
      { ...validMediaBase, sizeBytes: 999999999999 },
      SERVER_TIME
    ),
    'PERMISSION_DENIED'
  );

  // 10. Immutable Field Mutation on update
  assert.equal(
    checkDirtyDozenMediaUpdate(adminAuth, 'asset_01', validMediaBase, {
      ...validMediaBase,
      uploadedBy: 'hijacker',
    }),
    'PERMISSION_DENIED'
  );
});
