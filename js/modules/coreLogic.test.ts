import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUEPRINT_LIMITS,
  SVG_TEMPLATES,
  WHATSAPP_CONFIG,
  buildWhatsAppUrl,
  generateSafeDocId,
  prepareLayerProjectPayload,
  reorderArrayItem,
  toggleBookmarkList,
  validateContactForm,
  wrapGalleryIndex,
} from './coreLogic.js';

test('validateContactForm rejects empty or malformed fields and accepts valid input', () => {
  const empty = validateContactForm({
    senderName: '',
    senderEmail: 'not-an-email',
    subject: 'A',
    message: 'Pendek',
  });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.senderName);
  assert.ok(empty.errors.senderEmail);
  assert.ok(empty.errors.subject);
  assert.ok(empty.errors.message);

  const valid = validateContactForm({
    senderName: 'Rina Pratama',
    senderEmail: 'rina@ob-dpr.example',
    subject: 'Permintaan Informasi Program',
    message: 'Halo tim OB-DPR, saya ingin menanyakan jadwal kegiatan resmi berikutnya.',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.sanitized.senderName, 'Rina Pratama');
});

test('wrapGalleryIndex cycles cleanly forward and backward', () => {
  assert.equal(wrapGalleryIndex(0, -1, 6), 5);
  assert.equal(wrapGalleryIndex(5, 1, 6), 0);
  assert.equal(wrapGalleryIndex(2, 1, 6), 3);
  assert.equal(wrapGalleryIndex(0, 1, 0), 0);
});

test('toggleBookmarkList adds, removes, and enforces blueprint max 10 limit', () => {
  const added = toggleBookmarkList([], 'program-01');
  assert.deepEqual(added, ['program-01']);

  const removed = toggleBookmarkList(added, 'program-01');
  assert.deepEqual(removed, []);

  const full = Array.from({ length: BLUEPRINT_LIMITS.bookmarkedProgramsMax }, (_, i) => `p-${i}`);
  const capped = toggleBookmarkList(full, 'program-extra');
  assert.equal(capped.length, BLUEPRINT_LIMITS.bookmarkedProgramsMax);
  assert.equal(capped.includes('program-extra'), false);
});

test('reorderArrayItem moves items safely without mutating source array', () => {
  const original = ['bg', 'shapes', 'text'];
  assert.deepEqual(reorderArrayItem(original, 2, -1), ['bg', 'text', 'shapes']);
  assert.deepEqual(reorderArrayItem(original, 0, 1), ['shapes', 'bg', 'text']);
  assert.deepEqual(reorderArrayItem(original, 0, -1), ['bg', 'shapes', 'text']);
  assert.deepEqual(original, ['bg', 'shapes', 'text']);
});

test('prepareLayerProjectPayload validates bounds and generates blueprint-safe doc IDs', () => {
  const bad = prepareLayerProjectPayload({
    title: '',
    svgMarkup: 'not-svg',
    layerCount: 2,
    source: 'template',
  });
  assert.equal(bad.valid, false);

  const good = prepareLayerProjectPayload({
    title: 'Emblem Mint OB-DPR',
    prompt: 'Emblem resmi',
    svgMarkup: SVG_TEMPLATES.emblem.svg,
    layerCount: 4,
    source: 'ai',
  });
  assert.equal(good.valid, true);
  assert.equal(good.payload?.source, 'ai');

  const id = generateSafeDocId('svg');
  assert.match(id, BLUEPRINT_LIMITS.idPattern);
});

test('built-in OB-DPR SVG templates contain editable <g> layers and <text> nodes', () => {
  for (const key of ['emblem', 'banner', 'infographic'] as const) {
    const tpl = SVG_TEMPLATES[key];
    assert.ok(tpl.svg.includes('<svg'), `${key} missing <svg`);
    assert.ok(tpl.svg.includes('<g '), `${key} missing <g> layers`);
    assert.ok(tpl.svg.includes('<text '), `${key} missing editable <text>`);
  }
});

test('buildWhatsAppUrl normalizes Indonesian numbers and encodes optional messages', () => {
  assert.equal(
    buildWhatsAppUrl('+62 812-3456-7890', 'Halo OB-DPR!'),
    'https://wa.me/6281234567890?text=Halo%20OB-DPR!'
  );
  assert.equal(
    buildWhatsAppUrl('081234567890', ''),
    'https://wa.me/6281234567890'
  );
  assert.equal(
    buildWhatsAppUrl('', 'Tanya layanan'),
    `https://wa.me/${WHATSAPP_CONFIG.phoneNumber}?text=Tanya%20layanan`
  );
});

import {
  DEFAULT_SEED_ARTICLES,
  MEDIA_REF_PREFIX,
  computeCompressedDimensions,
  estimateReadingTime,
  extractMediaId,
  formatFileSizeLabel,
  isAdminEmail,
  isAllowedUploadMime,
  isValidCoverImageUrl,
  sanitizeMediaFileName,
  slugifyTitle,
  splitParagraphs,
  validateArticlePayload,
} from './coreLogic.js';

test('isAdminEmail only allows verified allowlisted admin email', () => {
  assert.equal(isAdminEmail('widdiyohand91@gmail.com', true), true);
  assert.equal(isAdminEmail('WIDDIYOHAND91@GMAIL.COM', true), true);
  assert.equal(isAdminEmail('widdiyohand91@gmail.com', false), false);
  assert.equal(isAdminEmail('infokomjakartaselatan@gmail.com', true), true);
  assert.equal(isAdminEmail('INFOKOMJAKARTASELATAN@GMAIL.COM', true), true);
  assert.equal(isAdminEmail('infokomjakartaselatan@gmail.com', false), false);
  assert.equal(isAdminEmail('reader@example.com', true), false);
  assert.equal(isAdminEmail(null, true), false);
});

test('slugifyTitle, estimateReadingTime, isValidCoverImageUrl, and splitParagraphs work cleanly', () => {
  assert.equal(slugifyTitle('Berita Pagi: Dari Pinggiran Rel!'), 'berita-pagi-dari-pinggiran-rel');
  assert.equal(estimateReadingTime('Satu dua tiga'), 1);
  assert.equal(estimateReadingTime(Array(420).fill('kata').join(' ')), 3);
  assert.equal(isValidCoverImageUrl(''), true);
  assert.equal(isValidCoverImageUrl('/assets/aistudio/pinggiran_rel_d02f55c5.jpg'), true);
  assert.equal(isValidCoverImageUrl('https://example.com/photo.jpg'), true);
  assert.equal(isValidCoverImageUrl(`${MEDIA_REF_PREFIX}med_1700000000_ab12cd`), true);
  assert.equal(isValidCoverImageUrl('media:invalid/path'), false);
  assert.equal(isValidCoverImageUrl('javascript:alert(1)'), false);
  assert.equal(isValidCoverImageUrl('data:image/png;base64,abc'), false);
  assert.deepEqual(splitParagraphs('Paragraf satu.\n\nParagraf dua.\n\n\nParagraf tiga.'), [
    'Paragraf satu.',
    'Paragraf dua.',
    'Paragraf tiga.',
  ]);
});

test('article media upload helpers validate MIME, dimensions, filenames, and size labels', () => {
  assert.equal(extractMediaId('media:med_123_abc'), 'med_123_abc');
  assert.equal(extractMediaId('/assets/photo.jpg'), null);
  assert.equal(extractMediaId('media:'), null);
  assert.equal(extractMediaId('media:../secret'), null);

  assert.equal(isAllowedUploadMime('image/jpeg'), true);
  assert.equal(isAllowedUploadMime('image/png'), true);
  assert.equal(isAllowedUploadMime('image/webp'), true);
  assert.equal(isAllowedUploadMime('image/svg+xml'), false);
  assert.equal(isAllowedUploadMime('application/pdf'), false);

  assert.deepEqual(computeCompressedDimensions(2000, 1000, 1080), { width: 1080, height: 540 });
  assert.deepEqual(computeCompressedDimensions(800, 600, 1080), { width: 800, height: 600 });
  assert.deepEqual(computeCompressedDimensions(1000, 2000, 1080), { width: 540, height: 1080 });

  assert.equal(sanitizeMediaFileName('Foto Kegiatan Warga 2026!.PNG', 'image/jpeg'), 'Foto-Kegiatan-Warga-2026.jpg');
  assert.equal(sanitizeMediaFileName('', 'image/webp'), 'foto-publikasi.webp');

  assert.equal(formatFileSizeLabel(850), '850 B');
  assert.equal(formatFileSizeLabel(84210), '82 KB');
  assert.equal(formatFileSizeLabel(1572864), '1.5 MB');
});

test('validateArticlePayload validates all starter seed articles cleanly', () => {
  const invalid = validateArticlePayload({
    title: 'A',
    category: 'Rahasia',
    excerpt: 'Pendek',
    content: 'Terlalu singkat',
    coverImageUrl: 'javascript:alert(1)',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.category);
  assert.ok(invalid.errors.excerpt);
  assert.ok(invalid.errors.content);
  assert.ok(invalid.errors.coverImageUrl);

  for (const sample of DEFAULT_SEED_ARTICLES) {
    const check = validateArticlePayload(sample);
    assert.equal(check.valid, true, `Seed article failed validation: ${sample.title} ${JSON.stringify(check.errors)}`);
  }
});

import {
  buildArticlePermalink,
  buildSocialShareUrls,
  filterPublishedArticles,
  formatEditionDate,
  parseArticleHashSlug,
  pickRelatedArticles,
} from './coreLogic.js';

test('filterPublishedArticles filters by category, saved bookmarks, and search query', () => {
  const sample = [
    { id: 'a1', title: 'Kabar Pagi Pinggiran Rel', category: 'Berita', excerpt: 'Situasi lintasan.', authorName: 'Redaksi' },
    { id: 'a2', title: 'Obrolan Warga Sore Hari', category: 'Komunitas', excerpt: 'Diskusi santai RT 01.', authorName: 'Banser' },
    { id: 'a3', title: 'Catatan Ruang Publik', category: 'Opini', excerpt: 'Menjaga komunikasi positif.', authorName: 'Redaksi' },
  ];

  assert.equal(filterPublishedArticles(sample, { category: 'all' }).length, 3);
  assert.deepEqual(
    filterPublishedArticles(sample, { category: 'Komunitas' }).map((x) => x.id),
    ['a2'],
  );
  assert.deepEqual(
    filterPublishedArticles(sample, { category: 'saved', bookmarkedIds: ['a1', 'a3'] }).map((x) => x.id),
    ['a1', 'a3'],
  );
  assert.deepEqual(
    filterPublishedArticles(sample, { query: 'pinggiran' }).map((x) => x.id),
    ['a1'],
  );
  assert.deepEqual(
    filterPublishedArticles(sample, { category: 'saved', query: 'komunikasi', bookmarkedIds: ['a1', 'a3'] }).map((x) => x.id),
    ['a3'],
  );
});

test('parseArticleHashSlug, buildArticlePermalink, and buildSocialShareUrls produce safe URLs', () => {
  assert.equal(parseArticleHashSlug('#artikel/kabar-pagi-kalibata'), 'kabar-pagi-kalibata');
  assert.equal(parseArticleHashSlug('#artikel/bad/path'), null);
  assert.equal(parseArticleHashSlug('#admin'), null);
  assert.equal(
    buildArticlePermalink('https://ob-dpr.web.app/#program', 'Kabar Pagi: Kalibata!'),
    'https://ob-dpr.web.app/#artikel/kabar-pagi-kalibata',
  );

  const share = buildSocialShareUrls({
    title: 'Kabar Pagi Kalibata',
    url: 'https://ob-dpr.web.app/#artikel/kabar-pagi-kalibata',
  });
  assert.ok(share.whatsapp.startsWith('https://wa.me/?text='));
  assert.ok(share.x.startsWith('https://twitter.com/intent/tweet?text='));
  assert.ok(share.facebook.startsWith('https://www.facebook.com/sharer/sharer.php?u='));
});

test('pickRelatedArticles prioritizes same category and formatEditionDate outputs Indonesian date', () => {
  const articles = [
    { id: '1', category: 'Berita', title: 'A' },
    { id: '2', category: 'Opini', title: 'B' },
    { id: '3', category: 'Berita', title: 'C' },
    { id: '4', category: 'Komunitas', title: 'D' },
    { id: '5', category: 'Berita', title: 'E' },
  ];
  const related = pickRelatedArticles(articles, articles[0], 3);
  assert.deepEqual(
    related.map((x) => x.id),
    ['3', '5', '2'],
  );

  const label = formatEditionDate(new Date('2026-08-17T08:00:00Z'));
  assert.ok(label.length > 5);
  assert.ok(label.includes('2026'));
});


