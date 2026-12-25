/**
 * OB-DPR Pure Core Logic Module
 * Decoupled validation (synchronized verbatim with firebase-blueprint.json),
 * gallery index wrapping, SVG layer templates, and layer array manipulation.
 */

export const BLUEPRINT_LIMITS = Object.freeze({
  userIdMax: 128,
  displayNameMin: 1,
  displayNameMax: 120,
  photoUrlMax: 500,
  bookmarkedProgramsMax: 10,
  projectTitleMin: 1,
  projectTitleMax: 120,
  projectPromptMax: 500,
  svgMarkupMin: 20,
  svgMarkupMax: 200000,
  layerCountMax: 50,
  senderNameMin: 2,
  senderNameMax: 120,
  senderEmailMin: 5,
  senderEmailMax: 160,
  subjectMin: 2,
  subjectMax: 160,
  messageMin: 10,
  messageMax: 2000,
  emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  idPattern: /^[a-zA-Z0-9_-]+$/,
});

/**
 * Validates the Contact Inquiry form using exact firebase-blueprint.json rules.
 * @param {{ senderName?: string, senderEmail?: string, subject?: string, message?: string }} input
 */
export function validateContactForm(input) {
  const senderName = String(input?.senderName ?? '').trim();
  const senderEmail = String(input?.senderEmail ?? '').trim();
  const subject = String(input?.subject ?? '').trim();
  const message = String(input?.message ?? '').trim();

  const errors = {};

  if (senderName.length < BLUEPRINT_LIMITS.senderNameMin) {
    errors.senderName = 'Nama lengkap minimal 2 karakter.';
  } else if (senderName.length > BLUEPRINT_LIMITS.senderNameMax) {
    errors.senderName = `Nama lengkap maksimal ${BLUEPRINT_LIMITS.senderNameMax} karakter.`;
  }

  if (
    senderEmail.length < BLUEPRINT_LIMITS.senderEmailMin ||
    senderEmail.length > BLUEPRINT_LIMITS.senderEmailMax ||
    !BLUEPRINT_LIMITS.emailPattern.test(senderEmail)
  ) {
    errors.senderEmail = 'Masukkan alamat email yang valid.';
  }

  if (subject.length < BLUEPRINT_LIMITS.subjectMin) {
    errors.subject = 'Subjek pesan minimal 2 karakter.';
  } else if (subject.length > BLUEPRINT_LIMITS.subjectMax) {
    errors.subject = `Subjek maksimal ${BLUEPRINT_LIMITS.subjectMax} karakter.`;
  }

  if (message.length < BLUEPRINT_LIMITS.messageMin) {
    errors.message = 'Pesan minimal 10 karakter agar tim dapat menindaklanjuti.';
  } else if (message.length > BLUEPRINT_LIMITS.messageMax) {
    errors.message = `Pesan maksimal ${BLUEPRINT_LIMITS.messageMax} karakter.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      senderName: senderName.slice(0, BLUEPRINT_LIMITS.senderNameMax),
      senderEmail: senderEmail.slice(0, BLUEPRINT_LIMITS.senderEmailMax),
      subject: subject.slice(0, BLUEPRINT_LIMITS.subjectMax),
      message: message.slice(0, BLUEPRINT_LIMITS.messageMax),
    },
  };
}

/**
 * Wraps lightbox gallery navigation index cleanly in either direction.
 * @param {number} currentIndex
 * @param {number} delta
 * @param {number} total
 */
export function wrapGalleryIndex(currentIndex, delta, total) {
  if (total <= 0) return 0;
  return ((currentIndex + delta) % total + total) % total;
}

/**
 * Toggles a program ID inside a bounded bookmark array (max 10 per blueprint).
 * @param {string[]} currentBookmarks
 * @param {string} programId
 */
export function toggleBookmarkList(currentBookmarks, programId) {
  const safeList = Array.isArray(currentBookmarks) ? [...currentBookmarks] : [];
  const exists = safeList.includes(programId);
  if (exists) {
    return safeList.filter((id) => id !== programId);
  }
  if (safeList.length >= BLUEPRINT_LIMITS.bookmarkedProgramsMax) {
    return safeList;
  }
  return [...safeList, programId];
}

/**
 * Reorders an array item by moving it one step up (-1) or down (+1).
 * @template T
 * @param {T[]} items
 * @param {number} index
 * @param {-1 | 1} direction
 * @returns {T[]}
 */
export function reorderArrayItem(items, index, direction) {
  const targetIndex = index + direction;
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

/**
 * Validates and normalizes project metadata before saving to Firestore.
 * @param {{ title?: string, prompt?: string, svgMarkup?: string, layerCount?: number, source?: string }} input
 */
export function prepareLayerProjectPayload(input) {
  const title = String(input?.title ?? '').trim().slice(0, BLUEPRINT_LIMITS.projectTitleMax);
  const prompt = String(input?.prompt ?? '').trim().slice(0, BLUEPRINT_LIMITS.projectPromptMax);
  const svgMarkup = String(input?.svgMarkup ?? '').trim();
  const layerCount = Math.max(
    0,
    Math.min(BLUEPRINT_LIMITS.layerCountMax, Math.floor(Number(input?.layerCount ?? 0))),
  );
  const source = input?.source === 'ai' ? 'ai' : 'template';

  if (title.length < BLUEPRINT_LIMITS.projectTitleMin) {
    return { valid: false, error: 'Judul proyek tidak boleh kosong.' };
  }
  if (svgMarkup.length < BLUEPRINT_LIMITS.svgMarkupMin || !svgMarkup.includes('<svg')) {
    return { valid: false, error: 'Konten SVG tidak valid.' };
  }
  if (svgMarkup.length > BLUEPRINT_LIMITS.svgMarkupMax) {
    return { valid: false, error: 'Ukuran SVG melebihi batas penyimpanan 200KB.' };
  }

  return {
    valid: true,
    payload: { title, prompt, svgMarkup, layerCount, source },
  };
}

/**
 * Generates a safe Firestore document ID matching ^[a-zA-Z0-9_-]+$.
 * @param {string} prefix
 */
export function generateSafeDocId(prefix = 'doc') {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}_${Date.now()}_${rand}`;
}

/**
 * Built-in editable layered SVG templates for OB-DPR Visual Studio.
 * Each top-level <g data-layer-name="..."> can be toggled, reordered, recolored, and text-edited live.
 */
export const SVG_TEMPLATES = Object.freeze({
  emblem: {
    title: 'Emblem Identitas OB-DPR',
    prompt: 'Template emblem geometris OB-DPR bernuansa hijau mint',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400">
  <g id="layer-background" data-layer-name="Latar Belakang">
    <rect x="0" y="0" width="640" height="400" rx="24" fill="#F8FAF9" />
    <rect x="20" y="20" width="600" height="360" rx="18" fill="#FFFFFF" stroke="#DCE5E0" stroke-width="2" />
  </g>
  <g id="layer-mint-waves" data-layer-name="Aksen Geometris Mint">
    <circle cx="540" cy="86" r="110" fill="#AAF0D1" opacity="0.45" />
    <circle cx="96" cy="330" r="88" fill="#3EB489" opacity="0.16" />
    <path d="M24 312 Q180 250 350 300 T616 286 L616 380 L24 380 Z" fill="#EBF8F2" />
  </g>
  <g id="layer-emblem-mark" data-layer-name="Simbol Emblem OB-DPR">
    <rect x="76" y="114" width="128" height="128" rx="30" fill="#217D5B" />
    <path d="M110 178 C110 161 123 148 140 148 C157 148 170 161 170 178 C170 195 157 208 140 208" fill="none" stroke="#AAF0D1" stroke-width="9" stroke-linecap="round" />
    <circle cx="140" cy="178" r="15" fill="#FFFFFF" />
  </g>
  <g id="layer-typography" data-layer-name="Tipografi Utama">
    <text x="236" y="168" font-family="Poppins, sans-serif" font-size="44" font-weight="700" fill="#26332E">OB-DPR</text>
    <text x="236" y="206" font-family="Inter, sans-serif" font-size="18" font-weight="500" fill="#5A6862">Ngobrol Santai · Terpercaya &amp; Aktual</text>
    <text x="236" y="242" font-family="Inter, sans-serif" font-size="14" font-weight="600" fill="#217D5B">PORTAL RESMI · 2026</text>
  </g>
</svg>`,
  },
  banner: {
    title: 'Banner Program OB-DPR',
    prompt: 'Template banner kegiatan dan program resmi OB-DPR',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400">
  <g id="layer-banner-bg" data-layer-name="Latar Banner Hijau Mint">
    <rect x="0" y="0" width="640" height="400" rx="24" fill="#217D5B" />
  </g>
  <g id="layer-banner-shapes" data-layer-name="Bidang Arsitektur">
    <path d="M390 0 L640 0 L640 400 L310 400 Z" fill="#3EB489" opacity="0.45" />
    <circle cx="520" cy="200" r="120" fill="#AAF0D1" opacity="0.22" />
    <rect x="48" y="48" width="92" height="6" rx="3" fill="#AAF0D1" />
  </g>
  <g id="layer-banner-copy" data-layer-name="Judul &amp; Deskripsi">
    <text x="48" y="106" font-family="Inter, sans-serif" font-size="16" font-weight="600" fill="#AAF0D1">PROGRAM RESMI OB-DPR</text>
    <text x="48" y="164" font-family="Poppins, sans-serif" font-size="34" font-weight="700" fill="#FFFFFF">[JUDUL PROGRAM UTAMA]</text>
    <text x="48" y="210" font-family="Inter, sans-serif" font-size="17" fill="#EBF8F2">[Tulis deskripsi singkat jadwal atau tema kegiatan di sini]</text>
  </g>
  <g id="layer-banner-cta" data-layer-name="Elemen Informasi Tanggal">
    <rect x="48" y="276" width="236" height="52" rx="10" fill="#FFFFFF" />
    <text x="72" y="308" font-family="Poppins, sans-serif" font-size="16" font-weight="600" fill="#217D5B">[TANGGAL &amp; LOKASI]</text>
  </g>
</svg>`,
  },
  infographic: {
    title: 'Infografis Pilar OB-DPR',
    prompt: 'Template infografis tiga pilar organisasi OB-DPR',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400">
  <g id="layer-info-canvas" data-layer-name="Kanvas Infografis">
    <rect x="0" y="0" width="640" height="400" rx="24" fill="#FFFFFF" stroke="#DCE5E0" stroke-width="2" />
    <rect x="0" y="0" width="640" height="86" rx="24" fill="#EBF8F2" />
  </g>
  <g id="layer-info-header" data-layer-name="Judul Infografis">
    <text x="36" y="52" font-family="Poppins, sans-serif" font-size="24" font-weight="700" fill="#26332E">Pilar Utama OB-DPR</text>
    <text x="468" y="50" font-family="Inter, sans-serif" font-size="14" font-weight="600" fill="#217D5B">EDISI 2026</text>
  </g>
  <g id="layer-pillar-one" data-layer-name="Kartu Pilar 01">
    <rect x="36" y="120" width="176" height="232" rx="14" fill="#F8FAF9" stroke="#DCE5E0" stroke-width="1.5" />
    <circle cx="72" cy="160" r="18" fill="#3EB489" />
    <text x="64" y="166" font-family="Poppins, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">01</text>
    <text x="54" y="216" font-family="Poppins, sans-serif" font-size="17" font-weight="600" fill="#26332E">[PILAR 01]</text>
    <text x="54" y="246" font-family="Inter, sans-serif" font-size="13" fill="#5A6862">Keterangan singkat 01</text>
  </g>
  <g id="layer-pillar-two" data-layer-name="Kartu Pilar 02">
    <rect x="232" y="120" width="176" height="232" rx="14" fill="#F8FAF9" stroke="#3EB489" stroke-width="1.8" />
    <circle cx="268" cy="160" r="18" fill="#217D5B" />
    <text x="260" y="166" font-family="Poppins, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">02</text>
    <text x="250" y="216" font-family="Poppins, sans-serif" font-size="17" font-weight="600" fill="#26332E">[PILAR 02]</text>
    <text x="250" y="246" font-family="Inter, sans-serif" font-size="13" fill="#5A6862">Keterangan singkat 02</text>
  </g>
  <g id="layer-pillar-three" data-layer-name="Kartu Pilar 03">
    <rect x="428" y="120" width="176" height="232" rx="14" fill="#F8FAF9" stroke="#DCE5E0" stroke-width="1.5" />
    <circle cx="464" cy="160" r="18" fill="#AAF0D1" />
    <text x="456" y="166" font-family="Poppins, sans-serif" font-size="14" font-weight="700" fill="#26332E">03</text>
    <text x="446" y="216" font-family="Poppins, sans-serif" font-size="17" font-weight="600" fill="#26332E">[PILAR 03]</text>
    <text x="446" y="246" font-family="Inter, sans-serif" font-size="13" fill="#5A6862">Keterangan singkat 03</text>
  </g>
</svg>`,
  },
});

// ============================================================================
// WHATSAPP LIVE CONFIG (EDIT NOMOR & PESAN DEFAULT DI SINI)
// ============================================================================

export const WHATSAPP_CONFIG = Object.freeze({
  /**
   * Format internasional tanpa tanda "+" atau spasi (nomor resmi OB-DPR: +62 881-0235-39243).
   */
  phoneNumber: '62881023539243',
  defaultMessage: 'Halo OB-DPR, saya ingin bertanya mengenai informasi dan layanan OB-DPR.',
});

/**
 * Membangun URL resmi WhatsApp Click-to-Chat (https://wa.me/...).
 * Otomatis membersihkan karakter non-digit dan mengubah awalan lokal "0" menjadi kode negara "62".
 * @param {string} phoneNumber
 * @param {string} [message]
 * @returns {string}
 */
export function buildWhatsAppUrl(phoneNumber, message = '') {
  let digits = String(phoneNumber || '').replace(/\D/g, '');
  if (!digits) {
    digits = WHATSAPP_CONFIG.phoneNumber;
  }
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  }

  const baseUrl = `https://wa.me/${digits}`;
  const trimmedMessage = String(message || '').trim();
  if (!trimmedMessage) {
    return baseUrl;
  }
  return `${baseUrl}?text=${encodeURIComponent(trimmedMessage)}`;
}

// ============================================================================
// EDITORIAL PUBLICATION & ADMIN CMS LOGIC
// ============================================================================

export const ADMIN_EMAILS = Object.freeze([
  'widdiyohand91@gmail.com',
  'infokomjakartaselatan@gmail.com',
]);

export const ARTICLE_CATEGORIES = Object.freeze([
  'Berita',
  'Opini',
  'Kegiatan',
  'Informasi',
  'Komunitas',
]);

export const ARTICLE_LIMITS = Object.freeze({
  titleMin: 3,
  titleMax: 160,
  slugMin: 3,
  slugMax: 160,
  slugPattern: /^[a-z0-9-]+$/,
  excerptMin: 10,
  excerptMax: 400,
  contentMin: 20,
  contentMax: 20000,
  coverUrlMax: 500,
  authorNameMax: 120,
});

export const COVER_IMAGE_PRESETS = Object.freeze([
  {
    label: 'Foto KRL Pinggiran Rel (Utama)',
    url: '/assets/aistudio/pinggiran_rel_d02f55c5.jpg',
  },
  {
    label: 'Suasana Kolaborasi Redaksi',
    url: '/src/assets/images/ob_dpr_about_visual_1797768251321.jpg',
  },
  {
    label: 'Forum & Diskusi Warga',
    url: '/src/assets/images/ob_dpr_program_01_1797768252709.jpg',
  },
  {
    label: 'Riset & Catatan Lapangan',
    url: '/src/assets/images/ob_dpr_program_02_1797768254010.jpg',
  },
  {
    label: 'Ruang Hijau & Lingkungan',
    url: '/src/assets/images/ob_dpr_program_03_1797768252825.jpg',
  },
  {
    label: 'Galeri Arsitektur Modern',
    url: '/src/assets/images/ob_dpr_gallery_06_1797768255319.jpg',
  },
  {
    label: 'Tanpa Gambar Sampul',
    url: '',
  },
]);

/**
 * Checks whether an authenticated user email matches the verified admin allowlist.
 * Always mirrored server-side by firestore.rules isAdmin().
 * @param {string | null | undefined} email
 * @param {boolean} [emailVerified=true]
 */
export function isAdminEmail(email, emailVerified = true) {
  if (!emailVerified || typeof email !== 'string') return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

/**
 * Converts a publication title into a blueprint-safe lowercase URL slug.
 * @param {string} title
 */
export function slugifyTitle(title) {
  const base = String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, ARTICLE_LIMITS.slugMax);
  return base;
}

/**
 * Estimates reading time in minutes (1..60) from plain-text article content.
 * @param {string} text
 */
export function estimateReadingTime(text) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.ceil(words / 200);
  return Math.max(1, Math.min(60, minutes || 1));
}

export const MEDIA_REF_PREFIX = 'media:';

export const ARTICLE_MEDIA_LIMITS = Object.freeze({
  maxEdge: 1080,
  targetMaxBytes: 220000,
  maxBytes: 250000,
  maxDataUrlLen: 320000,
  maxFileSizeInputBytes: 15 * 1024 * 1024,
  allowedInputMimes: Object.freeze(['image/jpeg', 'image/png', 'image/webp']),
  fileNameMax: 160,
  mediaIdPattern: /^[a-zA-Z0-9_-]+$/,
});

/**
 * Extracts a safe mediaId from a "media:<id>" coverImageUrl reference, or returns null.
 * @param {string | null | undefined} url
 */
export function extractMediaId(url) {
  const value = String(url ?? '').trim();
  if (!value.startsWith(MEDIA_REF_PREFIX)) return null;
  const id = value.slice(MEDIA_REF_PREFIX.length);
  if (id.length < 1 || id.length > 128 || !ARTICLE_MEDIA_LIMITS.mediaIdPattern.test(id)) {
    return null;
  }
  return id;
}

/**
 * Checks whether a selected file MIME type is supported for admin photo upload.
 * @param {string | null | undefined} mimeType
 */
export function isAllowedUploadMime(mimeType) {
  return ARTICLE_MEDIA_LIMITS.allowedInputMimes.includes(String(mimeType ?? '').toLowerCase());
}

/**
 * Computes proportional resized image dimensions capped at maxEdge.
 * Never upscales images smaller than maxEdge.
 * @param {number} width
 * @param {number} height
 * @param {number} [maxEdge=1080]
 */
export function computeCompressedDimensions(width, height, maxEdge = ARTICLE_MEDIA_LIMITS.maxEdge) {
  const safeW = Math.max(1, Math.floor(Number(width) || 1));
  const safeH = Math.max(1, Math.floor(Number(height) || 1));
  const safeMax = Math.max(64, Math.floor(Number(maxEdge) || ARTICLE_MEDIA_LIMITS.maxEdge));
  const longest = Math.max(safeW, safeH);
  if (longest <= safeMax) {
    return { width: safeW, height: safeH };
  }
  const ratio = safeMax / longest;
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
  };
}

/**
 * Sanitizes an uploaded filename to a clean, bounded label for Firestore storage.
 * @param {string | null | undefined} name
 * @param {'image/jpeg' | 'image/webp'} [mimeType='image/jpeg']
 */
export function sanitizeMediaFileName(name, mimeType = 'image/jpeg') {
  const ext = mimeType === 'image/webp' ? '.webp' : '.jpg';
  const raw = String(name ?? '')
    .trim()
    .replace(/\.[^./\\]+$/, '')
    .replace(/[^a-zA-Z0-9._\-\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = (raw || 'foto-publikasi').slice(0, ARTICLE_MEDIA_LIMITS.fileNameMax - ext.length);
  return `${base}${ext}`;
}

/**
 * Formats byte size into a compact Indonesian-friendly KB/MB label.
 * @param {number} bytes
 */
export function formatFileSizeLabel(bytes) {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Checks cover image URL against the exact firestore.rules whitelist.
 * Allows empty string, safe local paths starting with "/", "https://" URLs, or "media:<id>".
 * @param {string} url
 */
export function isValidCoverImageUrl(url) {
  const value = String(url ?? '').trim();
  if (value.length > ARTICLE_LIMITS.coverUrlMax) return false;
  if (value === '') return true;
  if (value.startsWith('https://')) return true;
  if (extractMediaId(value) !== null) return true;
  return /^\/[a-zA-Z0-9_./-]+$/.test(value);
}

/**
 * Validates and normalizes an Article payload before saving to Firestore.
 * Synchronized verbatim with firebase-blueprint.json and firestore.rules.
 * @param {Record<string, unknown>} input
 */
export function validateArticlePayload(input) {
  const title = String(input?.title ?? '').trim();
  const rawSlug = String(input?.slug ?? '').trim();
  const slug = slugifyTitle(rawSlug || title);
  const category = String(input?.category ?? 'Berita').trim();
  const excerpt = String(input?.excerpt ?? '').trim();
  const content = String(input?.content ?? '').trim();
  const coverImageUrl = String(input?.coverImageUrl ?? '').trim();
  const status = input?.status === 'published' ? 'published' : 'draft';
  const featured = Boolean(input?.featured);
  const readingTimeMinutes = estimateReadingTime(content);

  const errors = {};

  if (title.length < ARTICLE_LIMITS.titleMin) {
    errors.title = `Judul berita minimal ${ARTICLE_LIMITS.titleMin} karakter.`;
  } else if (title.length > ARTICLE_LIMITS.titleMax) {
    errors.title = `Judul berita maksimal ${ARTICLE_LIMITS.titleMax} karakter.`;
  }

  if (slug.length < ARTICLE_LIMITS.slugMin || !ARTICLE_LIMITS.slugPattern.test(slug)) {
    errors.slug = 'Slug URL minimal 3 karakter (huruf kecil, angka, dan tanda hubung).';
  }

  if (!ARTICLE_CATEGORIES.includes(category)) {
    errors.category = 'Pilih kategori publikasi yang tersedia.';
  }

  if (excerpt.length < ARTICLE_LIMITS.excerptMin) {
    errors.excerpt = `Ringkasan minimal ${ARTICLE_LIMITS.excerptMin} karakter.`;
  } else if (excerpt.length > ARTICLE_LIMITS.excerptMax) {
    errors.excerpt = `Ringkasan maksimal ${ARTICLE_LIMITS.excerptMax} karakter.`;
  }

  if (content.length < ARTICLE_LIMITS.contentMin) {
    errors.content = `Isi berita minimal ${ARTICLE_LIMITS.contentMin} karakter.`;
  } else if (content.length > ARTICLE_LIMITS.contentMax) {
    errors.content = `Isi berita maksimal ${ARTICLE_LIMITS.contentMax} karakter.`;
  }

  if (!isValidCoverImageUrl(coverImageUrl)) {
    errors.coverImageUrl = 'Gunakan URL https:// yang valid atau path gambar lokal yang diawali "/".';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      title: title.slice(0, ARTICLE_LIMITS.titleMax),
      slug: slug.slice(0, ARTICLE_LIMITS.slugMax),
      category,
      excerpt: excerpt.slice(0, ARTICLE_LIMITS.excerptMax),
      content: content.slice(0, ARTICLE_LIMITS.contentMax),
      coverImageUrl: coverImageUrl.slice(0, ARTICLE_LIMITS.coverUrlMax),
      status,
      featured,
      readingTimeMinutes,
    },
  };
}

/**
 * Splits plain-text article body into clean paragraphs separated by blank lines.
 * Used for safe DOM rendering without innerHTML.
 * @param {string} content
 */
export function splitParagraphs(content) {
  return String(content || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Formats a Firestore Timestamp, Date, or epoch ms into concise Indonesian date text.
 * @param {any} value
 */
export function formatIndonesianDate(value) {
  if (!value) return 'Baru saja';
  let date = null;
  if (typeof value?.toDate === 'function') {
    date = value.toDate();
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number' || typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof value?.seconds === 'number') {
    date = new Date(value.seconds * 1000);
  }
  if (!date) return 'Baru saja';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

/**
 * Explicit admin-only starter articles (NEVER auto-seeded on mount).
 */
export const DEFAULT_SEED_ARTICLES = Object.freeze([
  {
    title: 'Dari Pinggiran Rel, Cerita Warga Layak Didengar dengan Utuh',
    slug: 'dari-pinggiran-rel-cerita-warga-layak-didengar',
    category: 'Opini',
    excerpt:
      'Setiap pagi bunyi kereta komuter menjadi penanda ritme kehidupan warga sekitar rel. OB-DPR hadir merawat obrolan santai yang tetap jernih dan bisa dipercaya.',
    content:
      'Setiap pagi sebelum matahari benar-benar tinggi, aktivitas di sepanjang pinggiran rel sudah bergerak cepat. Pedagang sarapan menata lapak, pekerja mengejar jadwal komuter, dan warga saling bertukar kabar singkat di sudut gang.\n\nBagi kami di OB-DPR (Obrolan Banser Daerah Pinggiran Rel), kabar kecil dari keseharian masyarakat punya nilai besar ketika disampaikan dengan cara yang jujur, tenang, dan mudah dipahami.\n\nRuang media tidak harus selalu kaku atau penuh sensasi. Justru dari obrolan santai yang berpegang pada fakta, kepercayaan pembaca tumbuh dan ruang komunikasi positif bisa terus terjaga.',
    coverImageUrl: '/assets/aistudio/pinggiran_rel_d02f55c5.jpg',
    status: 'published',
    featured: true,
  },
  {
    title: 'Panduan Singkat Berbagi Informasi yang Terpercaya di Lingkungan Warga',
    slug: 'panduan-berbagi-informasi-terpercaya-di-lingkungan-warga',
    category: 'Informasi',
    excerpt:
      'Sebelum meneruskan pesan di grup warga, ada tiga kebiasaan sederhana yang membantu mencegah salah paham dan kabar simpang siur.',
    content:
      'Di era pesan instan, satu kabar bisa menyebar ke puluhan grup dalam hitungan menit. Sayangnya, tidak semua informasi yang lewat sudah diperiksa konteks dan waktunya.\n\nPertama, periksa sumber asal dan tanggal kejadian agar kabar lama tidak disalahpahami sebagai peristiwa hari ini. Kedua, baca isi pesan secara utuh sebelum membagikan, bukan hanya judulnya saja.\n\nKetiga, bila menyangkut fasilitas umum atau kegiatan warga, konfirmasi langsung melalui kanal resmi atau pengurus setempat. Redaksi OB-DPR selalu terbuka menerima pertanyaan dan verifikasi ringan lewat WhatsApp Live.',
    coverImageUrl: '/src/assets/images/ob_dpr_program_01_1797768252709.jpg',
    status: 'published',
    featured: false,
  },
  {
    title: 'Menjaga Kebersamaan Lewat Obrolan Rutin dan Ruang Diskusi Terbuka',
    slug: 'menjaga-kebersamaan-lewat-obrolan-rutin-dan-diskusi',
    category: 'Komunitas',
    excerpt:
      'Catatan ringan tentang bagaimana komunikasi yang santai dan saling mendengar mempererat hubungan antarwarga lintas usia.',
    content:
      'Tidak semua persoalan lingkungan perlu diselesaikan dengan rapat resmi yang panjang. Banyak gagasan sederhana justru lahir saat warga duduk bersama, saling mendengar tanpa terburu-buru menyimpulkan.\n\nOB-DPR berupaya menjadi jembatan kecil yang merangkum cerita, kegiatan, dan aspirasi keseharian tersebut ke dalam tulisan ringan yang enak dibaca di sela waktu istirahat.\n\nJika Anda memiliki cerita inspiratif, jadwal kegiatan positif, atau isu lingkungan sekitar yang patut diangkat, kirimkan langsung melalui formulir kontak atau WhatsApp Live redaksi kami.',
    coverImageUrl: '/src/assets/images/ob_dpr_program_03_1797768252825.jpg',
    status: 'published',
    featured: false,
  },
]);

// ============================================================================
// EDITORIAL READER UTILITIES (SEARCH, PERMALINK, SHARE, RELATED, MASTHEAD)
// ============================================================================

export const ARTICLE_HASH_PREFIX = '#artikel/';

/**
 * Filters published articles by category ('all', 'saved', or category name) and free-text query.
 * @param {Array<Record<string, any>>} articles
 * @param {{ category?: string, query?: string, bookmarkedIds?: string[] }} options
 */
export function filterPublishedArticles(articles, options = {}) {
  const list = Array.isArray(articles) ? articles : [];
  const category = String(options.category ?? 'all').trim();
  const queryText = String(options.query ?? '').trim().toLowerCase();
  const savedSet = new Set(Array.isArray(options.bookmarkedIds) ? options.bookmarkedIds : []);

  return list.filter((art) => {
    if (!art || typeof art !== 'object') return false;
    const categoryOk =
      category === 'all'
        ? true
        : category === 'saved'
          ? savedSet.has(art.id)
          : art.category === category;
    if (!categoryOk) return false;
    if (!queryText) return true;
    const haystack = [art.title, art.excerpt, art.category, art.authorName]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(queryText);
  });
}

/**
 * Parses a URL hash like "#artikel/obrolan-pagi" and returns the sanitized slug or null.
 * @param {string | null | undefined} hash
 */
export function parseArticleHashSlug(hash) {
  const raw = String(hash ?? '').trim();
  if (!raw.startsWith(ARTICLE_HASH_PREFIX)) return null;
  const slug = raw.slice(ARTICLE_HASH_PREFIX.length).split('?')[0].trim().toLowerCase();
  if (slug.length < ARTICLE_LIMITS.slugMin || !ARTICLE_LIMITS.slugPattern.test(slug)) {
    return null;
  }
  return slug;
}

/**
 * Builds a clean shareable permalink URL for an article using #artikel/<slug>.
 * @param {string} baseUrl
 * @param {string} slug
 */
export function buildArticlePermalink(baseUrl, slug) {
  const cleanBase = String(baseUrl ?? '').split('#')[0].split('?')[0].trim();
  const cleanSlug = slugifyTitle(slug);
  if (!cleanSlug) return cleanBase;
  return `${cleanBase}${ARTICLE_HASH_PREFIX}${cleanSlug}`;
}

/**
 * Builds real, zero-popup share URLs for WhatsApp, X (Twitter), and Facebook.
 * @param {{ title: string, url: string }} input
 */
export function buildSocialShareUrls(input) {
  const title = String(input?.title ?? '').trim() || 'Publikasi OB-DPR';
  const url = String(input?.url ?? '').trim();
  const waText = url ? `${title}\n\nBaca selengkapnya di OB-DPR: ${url}` : title;
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(waText)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  };
}

/**
 * Picks up to maxCount related articles, prioritizing matching category first.
 * @param {Array<Record<string, any>>} allArticles
 * @param {Record<string, any> | null} currentArticle
 * @param {number} [maxCount=3]
 */
export function pickRelatedArticles(allArticles, currentArticle, maxCount = 3) {
  if (!Array.isArray(allArticles) || !currentArticle) return [];
  const cap = Math.max(0, Math.floor(maxCount));
  const others = allArticles.filter((a) => a && a.id !== currentArticle.id);
  const sameCategory = others.filter((a) => a.category === currentArticle.category);
  const differentCategory = others.filter((a) => a.category !== currentArticle.category);
  return [...sameCategory, ...differentCategory].slice(0, cap);
}

/**
 * Formats the real current date for the editorial masthead in Indonesian.
 * @param {Date} [date=new Date()]
 */
export function formatEditionDate(date = new Date()) {
  const target = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  try {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(target);
  } catch {
    return target.toDateString();
  }
}



