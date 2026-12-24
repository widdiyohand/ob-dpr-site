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
    <text x="236" y="206" font-family="Inter, sans-serif" font-size="18" font-weight="500" fill="#5A6862">[TULIS TAGLINE IDENTITAS OB-DPR]</text>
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

