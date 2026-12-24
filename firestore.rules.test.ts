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

const SLUG_REGEX = /^[a-z0-9-]+$/;
const ALLOWED_ARTICLE_CATEGORIES = ['Berita', 'Opini', 'Kegiatan', 'Informasi', 'Komunitas'];

const ADMIN_EMAILS = ['widdiyohand91@gmail.com', 'infokomjakartaselatan@gmail.com'];

function isAdminAuth(auth: (AuthContext & { email?: string }) | null): boolean {
  return Boolean(auth && auth.emailVerified && auth.email && ADMIN_EMAILS.includes(auth.email));
}

function isValidCoverUrl(url: unknown): boolean {
  if (typeof url !== 'string' || url.length > 500) return false;
  if (url === '') return true;
  if (url.startsWith('https://')) return true;
  if (/^media:[a-zA-Z0-9_-]+$/.test(url)) return true;
  return /^\/[a-zA-Z0-9_./-]+$/.test(url);
}

function canReadArticle(auth: (AuthContext & { email?: string }) | null, data: Record<string, unknown>): boolean {
  return data.status === 'published' || isAdminAuth(auth);
}

function canCreateArticle(
  auth: (AuthContext & { email?: string }) | null,
  id: string,
  data: Record<string, unknown>,
  serverTime: number,
): boolean {
  if (!isAdminAuth(auth) || !auth || !isValidId(id)) return false;
  const req = [
    'authorId', 'authorName', 'title', 'slug', 'category', 'excerpt', 'content',
    'coverImageUrl', 'status', 'featured', 'readingTimeMinutes',
    'publishedAt', 'createdAt', 'updatedAt',
  ];
  const keys = Object.keys(data);
  if (!req.every((k) => keys.includes(k)) || keys.some((k) => !req.includes(k))) return false;
  if (data.authorId !== auth.uid || !isValidId(data.authorId)) return false;
  if (typeof data.authorName !== 'string' || data.authorName.length < 1 || data.authorName.length > 120) return false;
  if (typeof data.title !== 'string' || data.title.length < 3 || data.title.length > 160) return false;
  if (typeof data.slug !== 'string' || data.slug.length < 3 || data.slug.length > 160 || !SLUG_REGEX.test(data.slug)) return false;
  if (!ALLOWED_ARTICLE_CATEGORIES.includes(String(data.category))) return false;
  if (typeof data.excerpt !== 'string' || data.excerpt.length < 10 || data.excerpt.length > 400) return false;
  if (typeof data.content !== 'string' || data.content.length < 20 || data.content.length > 20000) return false;
  if (!isValidCoverUrl(data.coverImageUrl)) return false;
  if (data.status !== 'draft' && data.status !== 'published') return false;
  if (typeof data.featured !== 'boolean') return false;
  if (typeof data.readingTimeMinutes !== 'number' || !Number.isInteger(data.readingTimeMinutes) || data.readingTimeMinutes < 1 || data.readingTimeMinutes > 60) return false;
  if (data.publishedAt !== serverTime || data.createdAt !== serverTime || data.updatedAt !== serverTime) return false;
  return true;
}

test('Article RBAC, draft privacy, email spoofing, and cover URL validation', () => {
  const now = 1_700_000_000;
  const admin = { uid: 'admin_uid', email: 'widdiyohand91@gmail.com', emailVerified: true };
  const spoofAdmin = { uid: 'spoof_uid', email: 'widdiyohand91@gmail.com', emailVerified: false };
  const reader = { uid: 'reader_uid', email: 'reader@example.com', emailVerified: true };

  const baseArticle = {
    authorId: 'admin_uid',
    authorName: 'Redaksi OB-DPR',
    title: 'Obrolan Pagi dari Pinggiran Rel',
    slug: 'obrolan-pagi-dari-pinggiran-rel',
    category: 'Berita',
    excerpt: 'Ringkasan cerita warga pagi ini seputar aktivitas rel dan transportasi.',
    content: 'Isi lengkap berita warga yang ditulis secara santai, terpercaya, dan aktual untuk semua kalangan.',
    coverImageUrl: '/assets/aistudio/pinggiran_rel_d02f55c5.jpg',
    status: 'published',
    featured: true,
    readingTimeMinutes: 2,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const adminTwo = { uid: 'admin_two_uid', email: 'infokomjakartaselatan@gmail.com', emailVerified: true };
  const spoofAdminTwo = { uid: 'spoof_two_uid', email: 'infokomjakartaselatan@gmail.com', emailVerified: false };

  assert.equal(canCreateArticle(admin, 'art_1', baseArticle, now), true);
  assert.equal(canCreateArticle(adminTwo, 'art_5', { ...baseArticle, authorId: 'admin_two_uid' }, now), true);
  assert.equal(canCreateArticle(spoofAdminTwo, 'art_5', { ...baseArticle, authorId: 'spoof_two_uid' }, now), false);
  assert.equal(canCreateArticle(reader, 'art_1', { ...baseArticle, authorId: 'reader_uid' }, now), false);
  assert.equal(canCreateArticle(spoofAdmin, 'art_1', { ...baseArticle, authorId: 'spoof_uid' }, now), false);
  assert.equal(canCreateArticle(admin, 'art_2', { ...baseArticle, coverImageUrl: 'javascript:alert(1)' }, now), false);
  assert.equal(canCreateArticle(admin, 'art_3', { ...baseArticle, coverImageUrl: 'data:image/png;base64,abc' }, now), false);
  assert.equal(canCreateArticle(admin, 'art_6', { ...baseArticle, coverImageUrl: 'media:med_1700000000_abcd1234' }, now), true);
  assert.equal(canCreateArticle(admin, 'art_7', { ...baseArticle, coverImageUrl: 'media:bad/path' }, now), false);
  assert.equal(canCreateArticle(admin, 'art_4', { ...baseArticle, slug: 'UPPERCASE INVALID!' }, now), false);
  assert.equal(canReadArticle(null, { status: 'published' }), true);
  assert.equal(canReadArticle(null, { status: 'draft' }), false);
  assert.equal(canReadArticle(reader, { status: 'draft' }), false);
  assert.equal(canReadArticle(spoofAdmin, { status: 'draft' }), false);
  assert.equal(canReadArticle(spoofAdminTwo, { status: 'draft' }), false);
  assert.equal(canReadArticle(admin, { status: 'draft' }), true);
  assert.equal(canReadArticle(adminTwo, { status: 'draft' }), true);
  assert.match(rulesText, /'widdiyohand91@gmail\.com'/);
  assert.match(rulesText, /'infokomjakartaselatan@gmail\.com'/);
});

const MEDIA_DATA_URL_REGEX = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

function canCreateArticleMedia(
  auth: (AuthContext & { email?: string }) | null,
  id: string,
  data: Record<string, unknown>,
  serverTime: number,
): boolean {
  if (!isAdminAuth(auth) || !auth || !isValidId(id)) return false;
  const req = ['ownerId', 'mimeType', 'dataUrl', 'width', 'height', 'sizeBytes', 'fileName', 'createdAt'];
  const keys = Object.keys(data);
  if (!req.every((k) => keys.includes(k)) || keys.some((k) => !req.includes(k))) return false;
  if (data.ownerId !== auth.uid || !isValidId(data.ownerId)) return false;
  if (data.mimeType !== 'image/jpeg' && data.mimeType !== 'image/webp') return false;
  if (typeof data.dataUrl !== 'string' || data.dataUrl.length < 100 || data.dataUrl.length > 320000) return false;
  if (!MEDIA_DATA_URL_REGEX.test(data.dataUrl)) return false;
  if (typeof data.width !== 'number' || !Number.isInteger(data.width) || data.width < 1 || data.width > 2000) return false;
  if (typeof data.height !== 'number' || !Number.isInteger(data.height) || data.height < 1 || data.height > 2000) return false;
  if (typeof data.sizeBytes !== 'number' || !Number.isInteger(data.sizeBytes) || data.sizeBytes < 1 || data.sizeBytes > 250000) return false;
  if (typeof data.fileName !== 'string' || data.fileName.length < 1 || data.fileName.length > 160) return false;
  if (data.createdAt !== serverTime) return false;
  return true;
}

test('ArticleMedia enforces admin write, raster-only dataUrl, size caps, and immutable no-list policy', () => {
  const now = 1_700_000_000;
  const admin = { uid: 'admin_uid', email: 'widdiyohand91@gmail.com', emailVerified: true };
  const adminTwo = { uid: 'admin_two_uid', email: 'infokomjakartaselatan@gmail.com', emailVerified: true };
  const spoofAdmin = { uid: 'spoof_uid', email: 'infokomjakartaselatan@gmail.com', emailVerified: false };
  const reader = { uid: 'reader_uid', email: 'reader@example.com', emailVerified: true };

  const validDataUrl = `data:image/jpeg;base64,${'A'.repeat(120)}`;
  const validMedia = {
    ownerId: 'admin_uid',
    mimeType: 'image/jpeg',
    dataUrl: validDataUrl,
    width: 1080,
    height: 720,
    sizeBytes: 84210,
    fileName: 'kegiatan-warga.jpg',
    createdAt: now,
  };

  assert.equal(canCreateArticleMedia(admin, 'med_1', validMedia, now), true);
  assert.equal(canCreateArticleMedia(adminTwo, 'med_2', { ...validMedia, ownerId: 'admin_two_uid', mimeType: 'image/webp', dataUrl: `data:image/webp;base64,${'B'.repeat(120)}` }, now), true);
  assert.equal(canCreateArticleMedia(reader, 'med_3', { ...validMedia, ownerId: 'reader_uid' }, now), false);
  assert.equal(canCreateArticleMedia(spoofAdmin, 'med_4', { ...validMedia, ownerId: 'spoof_uid' }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_5', { ...validMedia, ownerId: 'someone_else' }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_6', { ...validMedia, mimeType: 'image/svg+xml', dataUrl: `data:image/svg+xml;base64,${'A'.repeat(120)}` }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_7', { ...validMedia, dataUrl: 'data:image/jpeg;base64,<script>alert(1)</script>' + 'A'.repeat(120) }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_8', { ...validMedia, dataUrl: `data:image/jpeg;base64,${'A'.repeat(320001)}` }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_9', { ...validMedia, sizeBytes: 260000 }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_10', { ...validMedia, createdAt: now - 10 }, now), false);
  assert.equal(canCreateArticleMedia(admin, 'med_11', { ...validMedia, extra: 'ghost' }, now), false);
  assert.match(rulesText, /match \/articleMedia\/\{mediaId\}[\s\S]*?allow list: if false;[\s\S]*?allow update: if false;/);
});


