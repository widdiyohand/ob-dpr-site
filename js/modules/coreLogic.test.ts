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
