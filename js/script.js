/**
 * OB-DPR Main Vanilla JavaScript (ES6+)
 * Handles sticky navbar, mobile hamburger menu, smooth scroll, Intersection Observer
 * scroll reveal, modals, gallery lightbox, contact form, Firebase Auth/Firestore,
 * and the Editable Layered SVG Studio (DOMPurify + Nano Banana 3).
 */

import DOMPurify from 'dompurify';
import {
  SVG_TEMPLATES,
  WHATSAPP_CONFIG,
  buildWhatsAppUrl,
  prepareLayerProjectPayload,
  toggleBookmarkList,
  validateContactForm,
  wrapGalleryIndex,
} from './modules/coreLogic.js';
import {
  archiveUserInquiry,
  createLayerProject,
  createUserInquiry,
  deleteLayerProject,
  deleteUserInquiry,
  ensureUserProfile,
  listLayerProjects,
  listUserInquiries,
  logOutUser,
  saveUserBookmarks,
  signInWithGoogle,
  subscribeAuthState,
} from './modules/firebaseService.js';

// ============================================================================
// EDITABLE PLACEHOLDER DATA REGISTRY (FEATURE & PROGRAM DETAILS, GALLERY)
// ============================================================================

const FEATURE_DETAILS = {
  'feature-01': {
    meta: 'Layanan 01 · OB-DPR',
    title: '[FEATURE 01]',
    body: '[TULIS PENJELASAN LENGKAP LAYANAN ATAU FITUR 01 OB-DPR DI SINI. BAGIAN INI DAPAT DIUBAH DENGAN PROSEDUR, MANFAAT, DAN RUANG LINGKUP RESMI.]',
  },
  'feature-02': {
    meta: 'Layanan 02 · OB-DPR',
    title: '[FEATURE 02]',
    body: '[TULIS PENJELASAN LENGKAP LAYANAN ATAU FITUR 02 OB-DPR DI SINI. BAGIAN INI DAPAT DIUBAH DENGAN PROSEDUR, MANFAAT, DAN RUANG LINGKUP RESMI.]',
  },
  'feature-03': {
    meta: 'Layanan 03 · OB-DPR',
    title: '[FEATURE 03]',
    body: '[TULIS PENJELASAN LENGKAP LAYANAN ATAU FITUR 03 OB-DPR DI SINI. BAGIAN INI DAPAT DIUBAH DENGAN PROSEDUR, MANFAAT, DAN RUANG LINGKUP RESMI.]',
  },
  'feature-04': {
    meta: 'Layanan 04 · OB-DPR',
    title: '[FEATURE 04]',
    body: '[TULIS PENJELASAN LENGKAP LAYANAN ATAU FITUR 04 OB-DPR DI SINI. BAGIAN INI DAPAT DIUBAH DENGAN PROSEDUR, MANFAAT, DAN RUANG LINGKUP RESMI.]',
  },
};

const PROGRAM_DETAILS = {
  'program-01': {
    meta: '[KATEGORI: KEGIATAN] · [TANGGAL 01]',
    title: '[JUDUL PROGRAM ATAU KEGIATAN 01 OB-DPR]',
    body: '[TULIS ARTIKEL LENGKAP, AGENDA, ATAU PENGUMUMAN KEGIATAN 01 OB-DPR DI SINI. KONTEN INI SIAP DIGANTI DENGAN INFORMASI RESMI.]',
  },
  'program-02': {
    meta: '[KATEGORI: PROGRAM] · [TANGGAL 02]',
    title: '[JUDUL PROGRAM ATAU KEGIATAN 02 OB-DPR]',
    body: '[TULIS ARTIKEL LENGKAP, AGENDA, ATAU PENGUMUMAN PROGRAM 02 OB-DPR DI SINI. KONTEN INI SIAP DIGANTI DENGAN INFORMASI RESMI.]',
  },
  'program-03': {
    meta: '[KATEGORI: INFORMASI] · [TANGGAL 03]',
    title: '[JUDUL PROGRAM ATAU KEGIATAN 03 OB-DPR]',
    body: '[TULIS ARTIKEL LENGKAP, AGENDA, ATAU PENGUMUMAN INFORMASI 03 OB-DPR DI SINI. KONTEN INI SIAP DIGANTI DENGAN INFORMASI RESMI.]',
  },
};

const GALLERY_ITEMS = [
  {
    src: '/src/assets/images/ob_dpr_hero_visual_1797768249964.jpg',
    alt: 'Dokumentasi 01 — Ruang atrium modern OB-DPR',
    title: '[JUDUL DOKUMENTASI 01]',
    desc: '[KETERANGAN SINGKAT DOKUMENTASI KEGIATAN 01 OB-DPR]',
  },
  {
    src: '/src/assets/images/ob_dpr_about_visual_1797768251321.jpg',
    alt: 'Dokumentasi 02 — Ruang rapat kolaboratif OB-DPR',
    title: '[JUDUL DOKUMENTASI 02]',
    desc: '[KETERANGAN SINGKAT DOKUMENTASI KEGIATAN 02 OB-DPR]',
  },
  {
    src: '/src/assets/images/ob_dpr_program_01_1797768252709.jpg',
    alt: 'Dokumentasi 03 — Forum seminar OB-DPR',
    title: '[JUDUL DOKUMENTASI 03]',
    desc: '[KETERANGAN SINGKAT DOKUMENTASI KEGIATAN 03 OB-DPR]',
  },
  {
    src: '/src/assets/images/ob_dpr_program_02_1797768254010.jpg',
    alt: 'Dokumentasi 04 — Sesi riset dan perumusan OB-DPR',
    title: '[JUDUL DOKUMENTASI 04]',
    desc: '[KETERANGAN SINGKAT DOKUMENTASI KEGIATAN 04 OB-DPR]',
  },
  {
    src: '/src/assets/images/ob_dpr_program_03_1797768252825.jpg',
    alt: 'Dokumentasi 05 — Lingkungan plaza hijau OB-DPR',
    title: '[JUDUL DOKUMENTASI 05]',
    desc: '[KETERANGAN SINGKAT DOKUMENTASI KEGIATAN 05 OB-DPR]',
  },
  {
    src: '/src/assets/images/ob_dpr_gallery_06_1797768255319.jpg',
    alt: 'Dokumentasi 06 — Galeri lobi utama OB-DPR',
    title: '[JUDUL DOKUMENTASI 06]',
    desc: '[KETERANGAN SINGKAT DOKUMENTASI KEGIATAN 06 OB-DPR]',
  },
];

// ============================================================================
// APPLICATION STATE
// ============================================================================

const LOCAL_BOOKMARKS_KEY = 'ob_dpr_local_bookmarks';

const state = {
  currentUser: null,
  bookmarks: loadLocalBookmarks(),
  lightboxIndex: 0,
  lastFocusedElement: null,
  activeTemplateKey: 'emblem',
  activeSource: 'template',
  activePrompt: SVG_TEMPLATES.emblem.prompt,
  selectedLayerIndex: 0,
  savedProjects: [],
  userInquiries: [],
};

function loadLocalBookmarks() {
  try {
    const raw = window.localStorage.getItem(LOCAL_BOOKMARKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalBookmarks(list) {
  try {
    window.localStorage.setItem(LOCAL_BOOKMARKS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

// ============================================================================
// 1. STICKY NAVBAR, SCROLLSPY, HAMBURGER MENU & BACK-TO-TOP
// ============================================================================

function initNavigation() {
  const header = document.getElementById('siteHeader');
  const mainNav = document.getElementById('mainNav');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const backToTopBtn = document.getElementById('backToTopBtn');
  const navLinks = Array.from(document.querySelectorAll('.main-nav .nav-link'));
  const sectionIds = ['home', 'about', 'services', 'program', 'gallery', 'contact'];
  const sections = sectionIds
    .map((id) => document.getElementById(id))
    .filter((el) => el !== null);

  function setMenuOpen(isOpen) {
    if (!mainNav || !hamburgerBtn) return;
    mainNav.classList.toggle('is-open', isOpen);
    hamburgerBtn.classList.toggle('is-active', isOpen);
    hamburgerBtn.setAttribute('aria-expanded', String(isOpen));
    hamburgerBtn.setAttribute(
      'aria-label',
      isOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi',
    );
  }

  hamburgerBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = mainNav?.classList.contains('is-open');
    setMenuOpen(!isOpen);
  });

  // Close mobile menu when any link or mobile CTA is clicked
  mainNav?.addEventListener('click', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('a')) {
      setMenuOpen(false);
    }
  });

  // Close mobile menu on outside click
  document.addEventListener('click', (event) => {
    if (!mainNav?.classList.contains('is-open')) return;
    const target = event.target;
    if (
      target instanceof Node &&
      !mainNav.contains(target) &&
      !hamburgerBtn?.contains(target)
    ) {
      setMenuOpen(false);
    }
  });

  // Close mobile menu on Escape key
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mainNav?.classList.contains('is-open')) {
      setMenuOpen(false);
      hamburgerBtn?.focus();
    }
  });

  // Scroll listener for sticky shadow, back-to-top, and active nav highlight
  function handleScroll() {
    const scrollY = window.scrollY || window.pageYOffset;
    header?.classList.toggle('is-scrolled', scrollY > 18);
    if (backToTopBtn) {
      backToTopBtn.hidden = scrollY < 380;
    }

    let currentId = 'home';
    for (const sec of sections) {
      const top = sec.offsetTop - 130;
      if (scrollY >= top) {
        currentId = sec.id;
      }
    }
    for (const link of navLinks) {
      const href = link.getAttribute('href');
      link.classList.toggle('is-active', href === `#${currentId}`);
    }
  }

  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();

  backToTopBtn?.addEventListener('click', () => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
}

// ============================================================================
// 2. INTERSECTION OBSERVER SCROLL REVEAL
// ============================================================================

function initScrollReveal() {
  const elements = Array.from(document.querySelectorAll('.reveal'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries, obs) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -30px 0px' },
  );

  elements.forEach((el) => observer.observe(el));
}

// ============================================================================
// 3. FEATURE & PROGRAM DETAIL MODAL + PROGRAM FILTERS & BOOKMARKS
// ============================================================================

function initModalsAndPrograms() {
  const detailModal = document.getElementById('detailModal');
  const detailCloseBtn = document.getElementById('detailCloseBtn');
  const detailDismissBtn = document.getElementById('detailDismissBtn');
  const detailContactLink = document.getElementById('detailContactLink');
  const detailMeta = document.getElementById('detailModalMeta');
  const detailTitle = document.getElementById('detailModalTitle');
  const detailBody = document.getElementById('detailModalBody');

  function openDetailModal(item) {
    if (!detailModal || !item) return;
    state.lastFocusedElement = document.activeElement;
    if (detailMeta) detailMeta.textContent = item.meta;
    if (detailTitle) detailTitle.textContent = item.title;
    if (detailBody) detailBody.textContent = item.body;
    detailModal.hidden = false;
    detailCloseBtn?.focus();
  }

  function closeDetailModal() {
    if (!detailModal || detailModal.hidden) return;
    detailModal.hidden = true;
    if (state.lastFocusedElement instanceof HTMLElement) {
      state.lastFocusedElement.focus();
    }
  }

  document.querySelectorAll('.js-open-feature').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-feature-id');
      if (id && FEATURE_DETAILS[id]) {
        openDetailModal(FEATURE_DETAILS[id]);
      }
    });
  });

  document.querySelectorAll('.js-open-program').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-program-id');
      if (id && PROGRAM_DETAILS[id]) {
        openDetailModal(PROGRAM_DETAILS[id]);
      }
    });
  });

  detailCloseBtn?.addEventListener('click', closeDetailModal);
  detailDismissBtn?.addEventListener('click', closeDetailModal);
  detailContactLink?.addEventListener('click', closeDetailModal);
  detailModal?.addEventListener('click', (event) => {
    if (event.target === detailModal) closeDetailModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && detailModal && !detailModal.hidden) {
      closeDetailModal();
    }
  });

  // Program category filtering
  const filterButtons = Array.from(document.querySelectorAll('[data-program-filter]'));
  const programCards = Array.from(document.querySelectorAll('.program-card'));

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-program-filter') || 'all';
      filterButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
      programCards.forEach((card) => {
        const category = card.getAttribute('data-category');
        card.hidden = filter !== 'all' && category !== filter;
      });
    });
  });

  // Program Bookmarks
  document.querySelectorAll('.js-bookmark-program').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const programId = btn.getAttribute('data-program-id');
      if (!programId) return;
      const nextBookmarks = toggleBookmarkList(state.bookmarks, programId);
      state.bookmarks = nextBookmarks;
      persistLocalBookmarks(nextBookmarks);
      renderBookmarkButtons();

      if (state.currentUser) {
        try {
          await saveUserBookmarks(state.currentUser.uid, nextBookmarks);
        } catch (error) {
          console.error('Failed to sync bookmarks:', error);
        }
      }
    });
  });

  renderBookmarkButtons();
}

function renderBookmarkButtons() {
  document.querySelectorAll('.js-bookmark-program').forEach((btn) => {
    const programId = btn.getAttribute('data-program-id');
    const isSaved = programId ? state.bookmarks.includes(programId) : false;
    btn.setAttribute('aria-pressed', String(isSaved));
    btn.textContent = isSaved ? 'Tersimpan' : 'Simpan';
  });

  const summaryEl = document.getElementById('authBookmarkSummary');
  if (summaryEl) {
    summaryEl.textContent = `${state.bookmarks.length} program tersimpan`;
  }
}

// ============================================================================
// 4. GALLERY LIGHTBOX (VANILLA JS)
// ============================================================================

function initGalleryLightbox() {
  const modal = document.getElementById('lightboxModal');
  const imgEl = document.getElementById('lightboxImage');
  const titleEl = document.getElementById('lightboxTitle');
  const descEl = document.getElementById('lightboxDesc');
  const counterEl = document.getElementById('lightboxCounter');
  const closeBtn = document.getElementById('lightboxCloseBtn');
  const prevBtn = document.getElementById('lightboxPrevBtn');
  const nextBtn = document.getElementById('lightboxNextBtn');

  function updateLightboxView() {
    const item = GALLERY_ITEMS[state.lightboxIndex];
    if (!item) return;
    if (imgEl instanceof HTMLImageElement) {
      imgEl.src = item.src;
      imgEl.alt = item.alt;
    }
    if (titleEl) titleEl.textContent = item.title;
    if (descEl) descEl.textContent = item.desc;
    if (counterEl) {
      counterEl.textContent = `${state.lightboxIndex + 1} / ${GALLERY_ITEMS.length}`;
    }
  }

  function openLightbox(index) {
    if (!modal) return;
    state.lastFocusedElement = document.activeElement;
    state.lightboxIndex = wrapGalleryIndex(index, 0, GALLERY_ITEMS.length);
    updateLightboxView();
    modal.hidden = false;
    closeBtn?.focus();
  }

  function closeLightbox() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (state.lastFocusedElement instanceof HTMLElement) {
      state.lastFocusedElement.focus();
    }
  }

  document.querySelectorAll('[data-gallery-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-gallery-index') || 0);
      openLightbox(idx);
    });
  });

  prevBtn?.addEventListener('click', () => {
    state.lightboxIndex = wrapGalleryIndex(state.lightboxIndex, -1, GALLERY_ITEMS.length);
    updateLightboxView();
  });

  nextBtn?.addEventListener('click', () => {
    state.lightboxIndex = wrapGalleryIndex(state.lightboxIndex, 1, GALLERY_ITEMS.length);
    updateLightboxView();
  });

  closeBtn?.addEventListener('click', closeLightbox);
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeLightbox();
  });

  document.addEventListener('keydown', (event) => {
    if (!modal || modal.hidden) return;
    if (event.key === 'Escape') {
      closeLightbox();
    } else if (event.key === 'ArrowLeft') {
      state.lightboxIndex = wrapGalleryIndex(state.lightboxIndex, -1, GALLERY_ITEMS.length);
      updateLightboxView();
    } else if (event.key === 'ArrowRight') {
      state.lightboxIndex = wrapGalleryIndex(state.lightboxIndex, 1, GALLERY_ITEMS.length);
      updateLightboxView();
    }
  });
}

// ============================================================================
// 5. STUDIO VISUAL OB-DPR — EDITABLE LAYERED SVG ENGINE (DOMPURIFY + NANO BANANA 3)
// ============================================================================

function getActiveSvgElement() {
  const stage = document.getElementById('svgStage');
  return stage ? stage.querySelector('svg') : null;
}

function getEditableLayerGroups() {
  const svg = getActiveSvgElement();
  if (!svg) return [];
  const directGroups = Array.from(svg.children).filter(
    (node) => node.tagName.toLowerCase() === 'g',
  );
  if (directGroups.length > 0) {
    return directGroups;
  }
  return Array.from(svg.querySelectorAll('g'));
}

function getLayerDisplayName(groupEl, index) {
  return (
    groupEl.getAttribute('data-layer-name') ||
    groupEl.getAttribute('inkscape:label') ||
    groupEl.getAttribute('id') ||
    `Lapisan ${index + 1}`
  );
}

function setStudioFeedback(message, type = 'neutral') {
  const el = document.getElementById('studioFeedback');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('is-error', 'is-success');
  if (type === 'error') el.classList.add('is-error');
  if (type === 'success') el.classList.add('is-success');
}

/**
 * Sanitizes SVG with DOMPurify before mounting into the live stage.
 * @param {string} rawSvg
 */
function mountSanitizedSvg(rawSvg) {
  const stage = document.getElementById('svgStage');
  if (!stage) return;

  const cleanSvg = DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true },
    ADD_ATTR: ['data-layer-name', 'viewBox', 'preserveAspectRatio'],
  });

  stage.innerHTML = cleanSvg;
  const svg = stage.querySelector('svg');
  if (svg && !svg.getAttribute('viewBox')) {
    const w = svg.getAttribute('width') || '640';
    const h = svg.getAttribute('height') || '400';
    svg.setAttribute('viewBox', `0 0 ${parseInt(w, 10) || 640} ${parseInt(h, 10) || 400}`);
  }
  state.selectedLayerIndex = 0;
  renderLayerInspector();
}

function renderLayerInspector() {
  const layerList = document.getElementById('layerList');
  const layerCountLabel = document.getElementById('layerCountLabel');
  const activeLayerName = document.getElementById('activeLayerName');
  const colorPicker = document.getElementById('layerColorPicker');
  const textNodesList = document.getElementById('textNodesList');

  const groups = getEditableLayerGroups();
  if (state.selectedLayerIndex >= groups.length) {
    state.selectedLayerIndex = Math.max(0, groups.length - 1);
  }

  if (layerCountLabel) {
    layerCountLabel.textContent = `${groups.length} lapisan`;
  }

  if (layerList) {
    layerList.innerHTML = '';
    if (groups.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty-hint';
      li.textContent = 'Belum ada grup lapisan <g> di SVG aktif.';
      layerList.appendChild(li);
    } else {
      groups.forEach((group, index) => {
        const name = getLayerDisplayName(group, index);
        const isHidden = group.style.display === 'none' || group.getAttribute('visibility') === 'hidden';
        const isSelected = index === state.selectedLayerIndex;

        const li = document.createElement('li');
        li.className = `layer-row${isSelected ? ' is-selected' : ''}${isHidden ? ' is-hidden-layer' : ''}`;

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'layer-select-btn';
        selectBtn.textContent = `${index + 1}. ${name}`;
        selectBtn.setAttribute('aria-current', isSelected ? 'true' : 'false');
        selectBtn.addEventListener('click', () => {
          state.selectedLayerIndex = index;
          renderLayerInspector();
        });

        const controls = document.createElement('div');
        controls.className = 'layer-controls';

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'layer-mini-btn';
        toggleBtn.textContent = isHidden ? 'Tampil' : 'Sembunyi';
        toggleBtn.setAttribute('aria-pressed', String(!isHidden));
        toggleBtn.setAttribute('aria-label', `${isHidden ? 'Tampilkan' : 'Sembunyikan'} lapisan ${name}`);
        toggleBtn.addEventListener('click', () => {
          const currentlyHidden =
            group.style.display === 'none' || group.getAttribute('visibility') === 'hidden';
          group.style.display = currentlyHidden ? '' : 'none';
          group.removeAttribute('visibility');
          renderLayerInspector();
        });

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'layer-mini-btn';
        upBtn.textContent = '↑';
        upBtn.disabled = index === 0;
        upBtn.setAttribute('aria-label', `Pindahkan lapisan ${name} ke belakang`);
        upBtn.addEventListener('click', () => {
          if (index > 0 && group.parentNode) {
            group.parentNode.insertBefore(group, groups[index - 1]);
            state.selectedLayerIndex = index - 1;
            renderLayerInspector();
          }
        });

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'layer-mini-btn';
        downBtn.textContent = '↓';
        downBtn.disabled = index === groups.length - 1;
        downBtn.setAttribute('aria-label', `Pindahkan lapisan ${name} ke depan`);
        downBtn.addEventListener('click', () => {
          if (index < groups.length - 1 && group.parentNode) {
            const nextSibling = groups[index + 1].nextSibling;
            group.parentNode.insertBefore(group, nextSibling);
            state.selectedLayerIndex = index + 1;
            renderLayerInspector();
          }
        });

        controls.append(toggleBtn, upBtn, downBtn);
        li.append(selectBtn, controls);
        layerList.appendChild(li);
      });
    }
  }

  // Active layer label & color picker sync
  const activeGroup = groups[state.selectedLayerIndex] || null;
  if (activeLayerName) {
    activeLayerName.textContent = activeGroup
      ? getLayerDisplayName(activeGroup, state.selectedLayerIndex)
      : '-';
  }

  if (colorPicker instanceof HTMLInputElement && activeGroup) {
    const firstShape = activeGroup.querySelector('rect, circle, path, polygon, ellipse, text');
    const existingFill = firstShape?.getAttribute('fill');
    if (existingFill && /^#[0-9a-fA-F]{6}$/.test(existingFill)) {
      colorPicker.value = existingFill;
    }
  }

  // Live <text> copy editor for all text nodes in SVG
  if (textNodesList) {
    textNodesList.innerHTML = '';
    const svg = getActiveSvgElement();
    const textEls = svg ? Array.from(svg.querySelectorAll('text')) : [];
    if (textEls.length === 0) {
      const hint = document.createElement('p');
      hint.className = 'empty-hint';
      hint.textContent = 'Tidak ada elemen <text> pada SVG ini.';
      textNodesList.appendChild(hint);
    } else {
      textEls.forEach((textEl, idx) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'text-node-field';

        const inputId = `svgTextEdit_${idx}`;
        const label = document.createElement('label');
        label.setAttribute('for', inputId);
        label.textContent = `Teks ${idx + 1}`;

        const input = document.createElement('input');
        input.type = 'text';
        input.id = inputId;
        input.className = 'form-input';
        input.value = textEl.textContent || '';
        input.addEventListener('input', () => {
          textEl.textContent = input.value;
        });

        wrapper.append(label, input);
        textNodesList.appendChild(wrapper);
      });
    }
  }
}

function applyColorToActiveLayer(hexColor) {
  const groups = getEditableLayerGroups();
  const activeGroup = groups[state.selectedLayerIndex];
  if (!activeGroup) return;

  const elements = activeGroup.querySelectorAll('path, rect, circle, ellipse, polygon, text');
  elements.forEach((el) => {
    const fill = el.getAttribute('fill');
    const stroke = el.getAttribute('stroke');
    if (fill && fill !== 'none') {
      el.setAttribute('fill', hexColor);
    } else if (stroke && stroke !== 'none') {
      el.setAttribute('stroke', hexColor);
    } else {
      el.setAttribute('fill', hexColor);
    }
  });
}

function serializeActiveSvg() {
  const svg = getActiveSvgElement();
  if (!svg) return '';
  const serializer = new XMLSerializer();
  return serializer.serializeToString(svg);
}

function initSvgStudio() {
  const templateBtns = Array.from(document.querySelectorAll('[data-svg-template]'));
  const resetBtn = document.getElementById('resetSvgBtn');
  const colorPicker = document.getElementById('layerColorPicker');
  const swatchBtns = Array.from(document.querySelectorAll('[data-swatch]'));
  const exportBtn = document.getElementById('exportSvgBtn');
  const saveCloudBtn = document.getElementById('saveProjectCloudBtn');
  const projectTitleInput = document.getElementById('projectTitleInput');
  const aiForm = document.getElementById('aiLayerForm');
  const aiPromptInput = document.getElementById('aiLayerPrompt');
  const aiSubmitBtn = document.getElementById('aiLayerSubmitBtn');

  function loadTemplate(key) {
    const tpl = SVG_TEMPLATES[key] || SVG_TEMPLATES.emblem;
    state.activeTemplateKey = key;
    state.activeSource = 'template';
    state.activePrompt = tpl.prompt;
    if (projectTitleInput instanceof HTMLInputElement) {
      projectTitleInput.value = tpl.title;
    }
    templateBtns.forEach((btn) =>
      btn.classList.toggle('is-active', btn.getAttribute('data-svg-template') === key),
    );
    mountSanitizedSvg(tpl.svg);
    setStudioFeedback(`Template "${tpl.title}" siap diedit.`);
  }

  templateBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-svg-template') || 'emblem';
      loadTemplate(key);
    });
  });

  resetBtn?.addEventListener('click', () => {
    loadTemplate(state.activeTemplateKey);
  });

  colorPicker?.addEventListener('input', () => {
    if (colorPicker instanceof HTMLInputElement) {
      applyColorToActiveLayer(colorPicker.value);
    }
  });

  swatchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-swatch');
      if (!hex) return;
      if (colorPicker instanceof HTMLInputElement) {
        colorPicker.value = hex;
      }
      applyColorToActiveLayer(hex);
    });
  });

  exportBtn?.addEventListener('click', () => {
    const markup = serializeActiveSvg();
    if (!markup) return;
    const rawTitle =
      projectTitleInput instanceof HTMLInputElement && projectTitleInput.value.trim()
        ? projectTitleInput.value.trim()
        : 'ob-dpr-visual';
    const fileName = `${rawTitle.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}.svg`;
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStudioFeedback(`File "${fileName}" berhasil diekspor.`, 'success');
  });

  // Save editable layered SVG to Firestore
  saveCloudBtn?.addEventListener('click', async () => {
    if (!state.currentUser) {
      setStudioFeedback('Silakan masuk dengan Google terlebih dahulu untuk menyimpan ke Cloud.', 'error');
      return;
    }

    const title = projectTitleInput instanceof HTMLInputElement ? projectTitleInput.value : '';
    const svgMarkup = serializeActiveSvg();
    const layerCount = getEditableLayerGroups().length;
    const checked = prepareLayerProjectPayload({
      title,
      prompt: state.activePrompt,
      svgMarkup,
      layerCount,
      source: state.activeSource,
    });

    if (!checked.valid || !checked.payload) {
      setStudioFeedback(checked.error || 'Proyek tidak valid.', 'error');
      return;
    }

    if (saveCloudBtn instanceof HTMLButtonElement) {
      saveCloudBtn.disabled = true;
      saveCloudBtn.textContent = 'Menyimpan...';
    }

    try {
      await createLayerProject(state.currentUser.uid, checked.payload);
      setStudioFeedback('Proyek lapisan SVG berhasil disimpan ke Firestore.', 'success');
      await refreshCloudProjects();
    } catch {
      setStudioFeedback('Gagal menyimpan proyek ke Firestore. Pastikan akun Google terverifikasi.', 'error');
    } finally {
      if (saveCloudBtn instanceof HTMLButtonElement) {
        saveCloudBtn.disabled = false;
        saveCloudBtn.textContent = 'Simpan ke Cloud';
      }
    }
  });

  // Generate Layered SVG via Nano Banana 3 server route
  aiForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const prompt = aiPromptInput instanceof HTMLInputElement ? aiPromptInput.value.trim() : '';
    if (prompt.length < 3) {
      setStudioFeedback('Masukkan deskripsi grafis minimal 3 karakter sebelum membuat lapisan AI.', 'error');
      aiPromptInput?.focus();
      return;
    }

    if (aiSubmitBtn instanceof HTMLButtonElement) {
      aiSubmitBtn.disabled = true;
      aiSubmitBtn.textContent = 'Memproses...';
    }
    setStudioFeedback('Menghasilkan lapisan SVG melalui Nano Banana 3...');

    try {
      const response = await fetch('/api/generate-layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await response.json();
      if (!response.ok || !data?.svg) {
        setStudioFeedback(
          data?.error || 'Gagal menghasilkan lapisan SVG dari server.',
          'error',
        );
        return;
      }

      state.activeSource = 'ai';
      state.activePrompt = prompt;
      if (projectTitleInput instanceof HTMLInputElement) {
        projectTitleInput.value = prompt.slice(0, 60);
      }
      mountSanitizedSvg(data.svg);
      setStudioFeedback('Lapisan SVG berhasil dibuat dan siap diedit.', 'success');
    } catch {
      setStudioFeedback('Koneksi ke layanan generator lapisan SVG gagal. Silakan coba lagi.', 'error');
    } finally {
      if (aiSubmitBtn instanceof HTMLButtonElement) {
        aiSubmitBtn.disabled = false;
        aiSubmitBtn.textContent = 'Buat Lapisan AI';
      }
    }
  });

  // Mount initial built-in OB-DPR template
  loadTemplate('emblem');
}

function renderSavedProjects() {
  const container = document.getElementById('savedProjectsList');
  const countEl = document.getElementById('savedProjectsCount');
  if (!container) return;

  if (countEl) {
    countEl.textContent = String(state.savedProjects.length);
  }

  container.innerHTML = '';
  if (!state.currentUser) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = 'Masuk dengan Google untuk menyimpan dan memuat proyek lapisan SVG Anda.';
    container.appendChild(p);
    return;
  }

  if (state.savedProjects.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = 'Belum ada proyek tersimpan di akun Anda.';
    container.appendChild(p);
    return;
  }

  state.savedProjects.forEach((proj) => {
    const row = document.createElement('div');
    row.className = 'saved-item-row';

    const info = document.createElement('div');
    info.className = 'saved-item-info';

    const title = document.createElement('span');
    title.className = 'saved-item-title';
    title.textContent = proj.title || 'Proyek Tanpa Judul';

    const meta = document.createElement('span');
    meta.className = 'saved-item-meta';
    meta.textContent = `${proj.layerCount ?? 0} lapisan · ${proj.source === 'ai' ? 'AI' : 'Template'}`;

    info.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'layer-controls';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'layer-mini-btn';
    loadBtn.textContent = 'Muat';
    loadBtn.setAttribute('aria-label', `Muat proyek ${proj.title}`);
    loadBtn.addEventListener('click', () => {
      const titleInput = document.getElementById('projectTitleInput');
      if (titleInput instanceof HTMLInputElement) {
        titleInput.value = proj.title || '';
      }
      state.activeSource = proj.source === 'ai' ? 'ai' : 'template';
      state.activePrompt = proj.prompt || '';
      mountSanitizedSvg(proj.svgMarkup || '');
      setStudioFeedback(`Proyek "${proj.title}" dimuat dari Firestore.`, 'success');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'layer-mini-btn';
    delBtn.textContent = 'Hapus';
    delBtn.setAttribute('aria-label', `Hapus proyek ${proj.title}`);
    delBtn.addEventListener('click', async () => {
      try {
        await deleteLayerProject(proj.id);
        await refreshCloudProjects();
        setStudioFeedback(`Proyek "${proj.title}" dihapus.`, 'success');
      } catch {
        setStudioFeedback('Gagal menghapus proyek.', 'error');
      }
    });

    actions.append(loadBtn, delBtn);
    row.append(info, actions);
    container.appendChild(row);
  });
}

async function refreshCloudProjects() {
  if (!state.currentUser) {
    state.savedProjects = [];
    renderSavedProjects();
    return;
  }
  try {
    state.savedProjects = await listLayerProjects(state.currentUser.uid);
    renderSavedProjects();
  } catch (error) {
    console.error('Failed to list projects:', error);
  }
}

// ============================================================================
// 6. CONTACT FORM & OWNER-SCOPED INQUIRY HISTORY
// ============================================================================

function initContactForm() {
  const form = document.getElementById('contactForm');
  const statusEl = document.getElementById('contactFormStatus');
  const submitBtn = document.getElementById('contactSubmitBtn');

  const fields = {
    senderName: {
      input: document.getElementById('contactName'),
      error: document.getElementById('errorSenderName'),
    },
    senderEmail: {
      input: document.getElementById('contactEmail'),
      error: document.getElementById('errorSenderEmail'),
    },
    subject: {
      input: document.getElementById('contactSubject'),
      error: document.getElementById('errorSubject'),
    },
    message: {
      input: document.getElementById('contactMessage'),
      error: document.getElementById('errorMessage'),
    },
  };

  function setStatus(msg, type = 'neutral') {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.remove('is-success', 'is-error');
    if (type === 'success') statusEl.classList.add('is-success');
    if (type === 'error') statusEl.classList.add('is-error');
  }

  function clearErrors() {
    Object.values(fields).forEach(({ input, error }) => {
      if (input) input.setAttribute('aria-invalid', 'false');
      if (error) error.textContent = '';
    });
  }

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors();
    setStatus('');

    const payload = {
      senderName: fields.senderName.input instanceof HTMLInputElement ? fields.senderName.input.value : '',
      senderEmail: fields.senderEmail.input instanceof HTMLInputElement ? fields.senderEmail.input.value : '',
      subject: fields.subject.input instanceof HTMLInputElement ? fields.subject.input.value : '',
      message: fields.message.input instanceof HTMLTextAreaElement ? fields.message.input.value : '',
    };

    const result = validateContactForm(payload);
    if (!result.valid) {
      let firstInvalid = null;
      for (const [key, msg] of Object.entries(result.errors)) {
        const pair = fields[key];
        if (pair?.input) {
          pair.input.setAttribute('aria-invalid', 'true');
          if (!firstInvalid) firstInvalid = pair.input;
        }
        if (pair?.error) {
          pair.error.textContent = msg;
        }
      }
      firstInvalid?.focus();
      setStatus('Periksa kembali kolom formulir yang masih perlu dilengkapi.', 'error');
      return;
    }

    if (submitBtn instanceof HTMLButtonElement) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Mengirim...';
    }

    try {
      if (state.currentUser) {
        await createUserInquiry(state.currentUser.uid, result.sanitized);
        await refreshUserInquiries();
        setStatus(
          'Pesan Anda berhasil dikirim dan tercatat di riwayat akun Firebase Anda.',
          'success',
        );
      } else {
        setStatus(
          `Terima kasih, ${result.sanitized.senderName}. Pesan Anda telah tervalidasi dan diterima. Masuk dengan Google untuk mengarsipkan riwayat pesan secara cloud.`,
          'success',
        );
      }
      if (form instanceof HTMLFormElement) {
        form.reset();
      }
    } catch {
      setStatus('Gagal menyimpan pesan ke server. Silakan coba beberapa saat lagi.', 'error');
    } finally {
      if (submitBtn instanceof HTMLButtonElement) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Kirim Pesan';
      }
    }
  });
}

function renderUserInquiries() {
  const container = document.getElementById('inquiryHistoryList');
  const countEl = document.getElementById('inquiryCountLabel');
  if (!container) return;

  if (countEl) {
    countEl.textContent = String(state.userInquiries.length);
  }

  container.innerHTML = '';
  if (!state.currentUser) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = 'Masuk dengan Google agar pesan yang Anda kirim tersimpan otomatis di akun Anda.';
    container.appendChild(p);
    return;
  }

  if (state.userInquiries.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = 'Belum ada pesan yang dikirim dari akun Anda.';
    container.appendChild(p);
    return;
  }

  state.userInquiries.forEach((inq) => {
    const row = document.createElement('div');
    row.className = 'saved-item-row';

    const info = document.createElement('div');
    info.className = 'saved-item-info';

    const title = document.createElement('span');
    title.className = 'saved-item-title';
    title.textContent = inq.subject || 'Pesan';

    const meta = document.createElement('span');
    meta.className = 'saved-item-meta';
    meta.textContent = `Status: ${inq.status === 'archived' ? 'Diarsipkan' : 'Terkirim'}`;

    info.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'layer-controls';

    if (inq.status !== 'archived') {
      const archiveBtn = document.createElement('button');
      archiveBtn.type = 'button';
      archiveBtn.className = 'layer-mini-btn';
      archiveBtn.textContent = 'Arsipkan';
      archiveBtn.setAttribute('aria-label', `Arsipkan pesan ${inq.subject}`);
      archiveBtn.addEventListener('click', async () => {
        try {
          await archiveUserInquiry(inq.id);
          await refreshUserInquiries();
        } catch (error) {
          console.error('Failed to archive inquiry:', error);
        }
      });
      actions.appendChild(archiveBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'layer-mini-btn';
    delBtn.textContent = 'Hapus';
    delBtn.setAttribute('aria-label', `Hapus pesan ${inq.subject}`);
    delBtn.addEventListener('click', async () => {
      try {
        await deleteUserInquiry(inq.id);
        await refreshUserInquiries();
      } catch (error) {
        console.error('Failed to delete inquiry:', error);
      }
    });

    actions.appendChild(delBtn);
    row.append(info, actions);
    container.appendChild(row);
  });
}

async function refreshUserInquiries() {
  if (!state.currentUser) {
    state.userInquiries = [];
    renderUserInquiries();
    return;
  }
  try {
    state.userInquiries = await listUserInquiries(state.currentUser.uid);
    renderUserInquiries();
  } catch (error) {
    console.error('Failed to list inquiries:', error);
  }
}

// ============================================================================
// 7. FIREBASE AUTHENTICATION LIFECYCLE
// ============================================================================

function initFirebaseAuth() {
  const signInBtn = document.getElementById('googleSignInBtn');
  const signOutBtn = document.getElementById('googleSignOutBtn');
  const signedOutBox = document.getElementById('authSignedOut');
  const signedInBox = document.getElementById('authSignedIn');
  const avatarEl = document.getElementById('authAvatar');
  const nameEl = document.getElementById('authUserName');

  signInBtn?.addEventListener('click', async () => {
    try {
      await signInWithGoogle();
    } catch (error) {
      const code = error && typeof error === 'object' ? error.code : '';
      if (code !== 'auth/popup-closed-by-user') {
        setStudioFeedback('Gagal masuk dengan Google. Pastikan pop-up browser diizinkan.', 'error');
      }
    }
  });

  signOutBtn?.addEventListener('click', async () => {
    try {
      await logOutUser();
      setStudioFeedback('Anda telah keluar dari akun Google.');
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  });

  subscribeAuthState(async (user) => {
    state.currentUser = user;
    if (signedOutBox) signedOutBox.hidden = Boolean(user);
    if (signedInBox) signedInBox.hidden = !user;

    if (user) {
      if (nameEl) nameEl.textContent = user.displayName || 'Anggota OB-DPR';
      if (avatarEl instanceof HTMLImageElement && user.photoURL) {
        avatarEl.src = user.photoURL;
      }

      // Pre-fill contact name & email for convenience without forcing values
      const emailInput = document.getElementById('contactEmail');
      const nameInput = document.getElementById('contactName');
      if (emailInput instanceof HTMLInputElement && !emailInput.value && user.email) {
        emailInput.value = user.email;
      }
      if (nameInput instanceof HTMLInputElement && !nameInput.value && user.displayName) {
        nameInput.value = user.displayName;
      }

      try {
        const profile = await ensureUserProfile(user);
        if (profile && Array.isArray(profile.bookmarkedPrograms)) {
          state.bookmarks = profile.bookmarkedPrograms;
          persistLocalBookmarks(state.bookmarks);
          renderBookmarkButtons();
        }
      } catch (error) {
        console.error('Failed to sync profile:', error);
      }

      await Promise.all([refreshCloudProjects(), refreshUserInquiries()]);
    } else {
      state.savedProjects = [];
      state.userInquiries = [];
      renderSavedProjects();
      renderUserInquiries();
    }
  });
}

// ============================================================================
// WHATSAPP LIVE LINKS (DIRECT CLICK-TO-CHAT)
// ============================================================================

function initWhatsAppLive() {
  const url = buildWhatsAppUrl(WHATSAPP_CONFIG.phoneNumber, WHATSAPP_CONFIG.defaultMessage);
  const links = document.querySelectorAll('[data-whatsapp-link]');
  links.forEach((link) => {
    if (link instanceof HTMLAnchorElement) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  });
}

// ============================================================================
// BOOTSTRAP
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  const yearEl = document.getElementById('currentYear');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  initNavigation();
  initScrollReveal();
  initModalsAndPrograms();
  initGalleryLightbox();
  initSvgStudio();
  initContactForm();
  initWhatsAppLive();
  initFirebaseAuth();
});
