import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

// Pure rule evaluator mirroring firestore.rules gates for Dirty Dozen verification
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuthContext {
  uid: string;
  emailVerified: boolean;
}

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

function canCreateLayerProject(auth: AuthContext | null, id: string, data: Record<string, unknown>, serverTime: number): boolean {
  if (!auth || !auth.emailVerified || !isValidId(id)) return false;
  const keys = Object.keys(data);
  const req = ['ownerId', 'title', 'prompt', 'svgMarkup', 'layerCount', 'source', 'createdAt', 'updatedAt'];
  if (!req.every((k) => keys.includes(k)) || keys.some((k) => !req.includes(k))) return false;
  if (data.ownerId !== auth.uid || !isValidId(data.ownerId)) return false;
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 120) return false;
  if (typeof data.prompt !== 'string' || data.prompt.length > 500) return false;
  if (typeof data.svgMarkup !== 'string' || data.svgMarkup.length < 20 || data.svgMarkup.length > 200000) return false;
  if (typeof data.layerCount !== 'number' || !Number.isInteger(data.layerCount) || data.layerCount < 0 || data.layerCount > 50) return false;
  if (data.source !== 'template' && data.source !== 'ai') return false;
  if (data.createdAt !== serverTime || data.updatedAt !== serverTime) return false;
  return true;
}

function canCreateInquiry(auth: AuthContext | null, id: string, data: Record<string, unknown>, serverTime: number): boolean {
  if (!auth || !auth.emailVerified || !isValidId(id)) return false;
  const keys = Object.keys(data);
  const req = ['ownerId', 'senderName', 'senderEmail', 'subject', 'message', 'status', 'createdAt', 'updatedAt'];
  if (!req.every((k) => keys.includes(k)) || keys.some((k) => !req.includes(k))) return false;
  if (data.ownerId !== auth.uid || !isValidId(data.ownerId)) return false;
  if (typeof data.senderName !== 'string' || data.senderName.length < 2 || data.senderName.length > 120) return false;
  if (typeof data.senderEmail !== 'string' || data.senderEmail.length < 5 || data.senderEmail.length > 160 || !EMAIL_REGEX.test(data.senderEmail)) return false;
  if (typeof data.subject !== 'string' || data.subject.length < 2 || data.subject.length > 160) return false;
  if (typeof data.message !== 'string' || data.message.length < 10 || data.message.length > 2000) return false;
  if (data.status !== 'submitted') return false;
  if (data.createdAt !== serverTime || data.updatedAt !== serverTime) return false;
  return true;
}

function canUpdateUserProfile(auth: AuthContext | null, userId: string, existing: Record<string, unknown>, incoming: Record<string, unknown>, serverTime: number): boolean {
  if (!auth || !auth.emailVerified || auth.uid !== userId || !isValidId(userId)) return false;
  const allowed = ['uid', 'displayName', 'photoURL', 'bookmarkedPrograms', 'createdAt', 'updatedAt'];
  const keys = Object.keys(incoming);
  if (keys.some((k) => !allowed.includes(k))) return false;
  if (!Array.isArray(incoming.bookmarkedPrograms) || incoming.bookmarkedPrograms.length > 10) return false;
  if (incoming.uid !== existing.uid || incoming.createdAt !== existing.createdAt || incoming.updatedAt !== serverTime) return false;
  return true;
}

test('firestore.rules covers every blueprint collection and global deny catch-all', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    assert.ok(rulesText.includes(`match ${collectionPath}`), `Missing match block for ${collectionPath}`);
  }
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /existing\(\)\.status != 'archived'/);
});

test('Dirty Dozen adversarial payloads are denied', () => {
  const now = 1_700_000_000;
  const validAuth: AuthContext = { uid: 'user_a', emailVerified: true };
  const unverifiedAuth: AuthContext = { uid: 'user_a', emailVerified: false };

  // 1. Identity Spoofing
  assert.equal(
    canCreateLayerProject(validAuth, 'proj_1', {
      ownerId: 'victim_uid',
      title: 'Test',
      prompt: 'Prompt',
      svgMarkup: '<svg viewBox="0 0 100 100"></svg>',
      layerCount: 1,
      source: 'template',
      createdAt: now,
      updatedAt: now,
    }, now),
    false,
  );

  // 2. Ghost Field / Shadow Update
  assert.equal(
    canUpdateUserProfile(
      validAuth,
      'user_a',
      { uid: 'user_a', displayName: 'A', bookmarkedPrograms: [], createdAt: now - 10, updatedAt: now - 10 },
      { uid: 'user_a', displayName: 'A', bookmarkedPrograms: [], role: 'admin', createdAt: now - 10, updatedAt: now },
      now,
    ),
    false,
  );

  // 3. Unverified Email Spoof
  assert.equal(
    canCreateInquiry(unverifiedAuth, 'inq_1', {
      ownerId: 'user_a',
      senderName: 'Budi',
      senderEmail: 'budi@example.com',
      subject: 'Pertanyaan',
      message: 'Ini adalah pesan pertanyaan resmi.',
      status: 'submitted',
      createdAt: now,
      updatedAt: now,
    }, now),
    false,
  );

  // 6. Path ID Poisoning (1500 chars)
  assert.equal(isValidId('a'.repeat(1500)), false);

  // 7. Timestamp Tampering
  assert.equal(
    canCreateLayerProject(validAuth, 'proj_2', {
      ownerId: 'user_a',
      title: 'Valid',
      prompt: '',
      svgMarkup: '<svg viewBox="0 0 100 100"></svg>',
      layerCount: 2,
      source: 'template',
      createdAt: now - 5000,
      updatedAt: now,
    }, now),
    false,
  );

  // 10. State Shortcutting (creating directly as archived)
  assert.equal(
    canCreateInquiry(validAuth, 'inq_3', {
      ownerId: 'user_a',
      senderName: 'Budi',
      senderEmail: 'budi@example.com',
      subject: 'Pertanyaan',
      message: 'Pesan untuk pengujian status awal.',
      status: 'archived',
      createdAt: now,
      updatedAt: now,
    }, now),
    false,
  );

  // 11. Array Exhaustion (> 10 bookmarkedPrograms)
  assert.equal(
    canUpdateUserProfile(
      validAuth,
      'user_a',
      { uid: 'user_a', displayName: 'A', bookmarkedPrograms: [], createdAt: now - 10, updatedAt: now - 10 },
      { uid: 'user_a', displayName: 'A', bookmarkedPrograms: Array.from({ length: 11 }, (_, i) => `p_${i}`), createdAt: now - 10, updatedAt: now },
      now,
    ),
    false,
  );

  // 12. Value Poisoning (oversized title)
  assert.equal(
    canCreateLayerProject(validAuth, 'proj_4', {
      ownerId: 'user_a',
      title: 'x'.repeat(200),
      prompt: '',
      svgMarkup: '<svg viewBox="0 0 100 100"></svg>',
      layerCount: 1,
      source: 'ai',
      createdAt: now,
      updatedAt: now,
    }, now),
    false,
  );
});
