/**
 * OB-DPR Main Vanilla JavaScript (ES6+)
 * Handles Saidwell-inspired editorial navigation, live Firestore publications feed,
 * Article Reader modal, dedicated #admin Redaksi CMS (Create/Read/Update/Delete),
 * gallery lightbox, contact form, WhatsApp Live click-to-chat, Firebase Auth,
 * and Editable Layered SVG Studio.
 */

import DOMPurify from 'dompurify';
import {
  ARTICLE_MEDIA_LIMITS,
  COVER_IMAGE_PRESETS,
  DEFAULT_SEED_ARTICLES,
  SVG_TEMPLATES,
  WHATSAPP_CONFIG,
  buildArticlePermalink,
  buildSocialShareUrls,
  buildWhatsAppUrl,
  computeCompressedDimensions,
  estimateReadingTime,
  extractMediaId,
  filterPublishedArticles,
  formatEditionDate,
  formatFileSizeLabel,
  formatIndonesianDate,
  isAdminEmail,
  isAllowedUploadMime,
  isValidCoverImageUrl,
  parseArticleHashSlug,
  pickRelatedArticles,
  prepareLayerProjectPayload,
  sanitizeMediaFileName,
  slugifyTitle,
  splitParagraphs,
  toggleBookmarkList,
  validateArticlePayload,
  validateContactForm,
  wrapGalleryIndex,
} from './modules/coreLogic.js';
import {
  archiveUserInquiry,
  createArticle,
  createLayerProject,
  createUserInquiry,
  deleteArticle,
  deleteArticleMedia,
  deleteLayerProject,
  deleteUserInquiry,
  ensureUserProfile,
  listAllArticlesForAdmin,
  listLayerProjects,
  listPublishedArticles,
  listUserInquiries,
  logOutUser,
  resolveMediaUrl,
  saveUserBookmarks,
  signInWithGoogle,
  subscribeAuthState,
  updateArticle,
  uploadArticleMedia,
} from './modules/firebaseService.js';

// ============================================================================
// GALLERY REGISTRY
// ============================================================================

const GALLERY_ITEMS = [
  {
    src: '/assets/aistudio/pinggiran_rel_d02f55c5.jpg',
    alt: 'Kereta komuter melintas di jalur rel pinggiran permukiman warga',
    title: 'Jalur Pinggiran Rel',
    desc: 'Denyut keseharian warga sekitar lintasan kereta komuter.',
  },
  {
    src: '/src/assets/images/ob_dpr_program_01_1797768252709.jpg',
    alt: 'Forum diskusi dan obrolan bersama masyarakat',
    title: 'Forum Obrolan',
    desc: 'Ruang saling mendengar dan bertukar pandangan positif.',
  },
  {
    src: '/src/assets/images/ob_dpr_program_02_1797768254010.jpg',
    alt: 'Sesi catatan dan perumusan informasi',
    title: 'Catatan Redaksi',
    desc: 'Merangkum fakta agar tetap mudah dipahami pembaca.',
  },
  {
    src: '/src/assets/images/ob_dpr_program_03_1797768252825.jpg',
    alt: 'Suasana ruang terbuka dan lingkungan hijau',
    title: 'Ruang Terbuka',
    desc: 'Obrolan santai di sela kegiatan keseharian masyarakat.',
  },
  {
    src: '/src/assets/images/ob_dpr_gallery_06_1797768255319.jpg',
    alt: 'Dokumentasi arsitektur ruang baca dan galeri',
    title: 'Arsip Visual',
    desc: 'Kumpulan dokumentasi lintas edisi OB-DPR.',
  },
];

// ============================================================================
// APPLICATION STATE
// ============================================================================

const LOCAL_BOOKMARKS_KEY = 'ob_dpr_local_bookmarks';

const state = {
  currentUser: null,
  isAdmin: false,
  bookmarks: loadLocalBookmarks(),
  lightboxIndex: 0,
  lastFocusedElement: null,
  // Public publications
  publishedArticles: [],
  publicArticlesLoaded: false,
  publicCategoryFilter: 'all',
  publicSearchQuery: '',
  activeReaderArticle: null,
  previousHashBeforeReader: '',
  defaultDocumentTitle: document.title,
  defaultMetaDescription:
    document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
  defaultOgImage: '/assets/aistudio/pinggiran_rel_d02f55c5.jpg',
  // Admin CMS
  adminArticles: [],
  adminStatusFilter: 'all',
  adminSearchQuery: '',
  slugManuallyEdited: false,
  pendingDeleteArticle: null,
  pendingUploadedMedia: null,
  editingOriginalCoverUrl: '',
  // SVG Studio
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
    // Ignore storage quota errors
  }
}

// ============================================================================
// 1. ROUTING (#admin <-> Public Site)
// ============================================================================

function syncRouteView() {
  const hash = window.location.hash;
  const isAdminRoute = hash === '#admin';
  const publicSite = document.getElementById('publicSite');
  const adminView = document.getElementById('adminView');
  const backToTopBtn = document.getElementById('backToTopBtn');
  const edgeMenuTrigger = document.getElementById('edgeMenuTrigger');
  const curtainMenu = document.getElementById('curtainMenu');

  if (publicSite) publicSite.hidden = isAdminRoute;
  if (adminView) adminView.hidden = !isAdminRoute;
  if (isAdminRoute && backToTopBtn) backToTopBtn.hidden = true;
  if (edgeMenuTrigger) edgeMenuTrigger.hidden = isAdminRoute;
  if (isAdminRoute && curtainMenu) curtainMenu.hidden = true;

  if (isAdminRoute) {
    window.scrollTo({ top: 0, behavior: 'auto' });
    renderAdminAuthState();
    if (state.isAdmin) {
      refreshAdminArticles();
    }
    return;
  }

  if (state.publicArticlesLoaded) {
    openArticleFromHash();
  }
}

function setMetaTag(selector, attrName, attrValue, content) {
  if (!content) return;
  let el = document.querySelector(selector);
  if (!(el instanceof HTMLMetaElement)) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function resolveAbsoluteAssetUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/')) return `${window.location.origin}${url}`;
  return '';
}

function syncDocumentSeoMeta({ title, description, type = 'website', imageUrl = '' } = {}) {
  const safeTitle = title || state.defaultDocumentTitle;
  const safeDescription = description || state.defaultMetaDescription;
  const absoluteImage = resolveAbsoluteAssetUrl(imageUrl) || resolveAbsoluteAssetUrl(state.defaultOgImage);
  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;

  document.title = safeTitle;
  let canonical = document.getElementById('canonicalLink');
  if (!(canonical instanceof HTMLLinkElement)) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.id = 'canonicalLink';
    document.head.appendChild(canonical);
  }
  canonical.href = canonicalUrl;

  setMetaTag('meta[name="description"]', 'name', 'description', safeDescription);
  setMetaTag('meta[property="og:type"]', 'property', 'og:type', type);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', safeTitle);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', safeDescription);
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', absoluteImage);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', safeTitle);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', safeDescription);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', absoluteImage);
}

function initSeoAndMasthead() {
  syncDocumentSeoMeta({
    title: state.defaultDocumentTitle,
    description: state.defaultMetaDescription,
    type: 'website',
    imageUrl: state.defaultOgImage,
  });
  const mastheadDate = document.getElementById('mastheadDate');
  if (mastheadDate) {
    mastheadDate.textContent = `${formatEditionDate()} · Edisi Warga`;
  }
}

function openArticleFromHash() {
  const slug = parseArticleHashSlug(window.location.hash);
  if (!slug) return;
  if (state.activeReaderArticle && state.activeReaderArticle.slug === slug) return;
  const matched = state.publishedArticles.find((art) => art.slug === slug);
  if (matched) {
    openArticleReader(matched, { syncHash: false });
  }
}

function initRouteNavigation() {
  document.querySelectorAll('[data-open-admin]').forEach((el) => {
    el.addEventListener('click', (event) => {
      event.preventDefault();
      if (window.location.hash !== '#admin') {
        window.location.hash = '#admin';
      } else {
        syncRouteView();
      }
    });
  });

  document.querySelectorAll('[data-close-admin]').forEach((el) => {
    el.addEventListener('click', (event) => {
      event.preventDefault();
      window.location.hash = '#home';
      syncRouteView();
    });
  });

  window.addEventListener('hashchange', syncRouteView);
  syncRouteView();
}

// ============================================================================
// 2. STICKY NAVBAR, SCROLLSPY, HAMBURGER MENU & BACK-TO-TOP
// ============================================================================

function initNavigation() {
  const header = document.getElementById('siteHeader');
  const mainNav = document.getElementById('mainNav');
  const navList = document.getElementById('navList');
  const navInkIndicator = document.getElementById('navInkIndicator');
  const headerProgressBar = document.getElementById('headerProgressBar');
  const heroImage = document.querySelector('.hero-image');
  const hamburgerBtn = document.getElementById('hamburgerBtn');
  const backToTopBtn = document.getElementById('backToTopBtn');
  const navLinks = Array.from(document.querySelectorAll('.main-nav .nav-link'));
  const sectionIds = ['home', 'program', 'about', 'gallery', 'contact'];
  const sections = sectionIds
    .map((id) => document.getElementById(id))
    .filter((el) => el !== null);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hoveredNavLink = null;
  let scrollRafId = 0;

  function moveNavIndicator(targetLink) {
    if (!navInkIndicator || !navList || !(targetLink instanceof HTMLElement)) return;
    if (window.innerWidth <= 820) {
      navInkIndicator.style.opacity = '0';
      return;
    }
    const listRect = navList.getBoundingClientRect();
    const linkRect = targetLink.getBoundingClientRect();
    const left = linkRect.left - listRect.left;
    const width = Math.max(0, linkRect.width);
    navInkIndicator.style.transform = `translate3d(${left.toFixed(1)}px, 0, 0) scaleX(${width.toFixed(1)})`;
    navInkIndicator.style.opacity = width > 0 ? '1' : '0';
  }

  function syncActiveIndicator() {
    const activeLink = hoveredNavLink || navLinks.find((link) => link.classList.contains('is-active')) || navLinks[0];
    if (activeLink) moveNavIndicator(activeLink);
  }

  navLinks.forEach((link) => {
    link.addEventListener('mouseenter', () => {
      hoveredNavLink = link;
      moveNavIndicator(link);
    });
    link.addEventListener('focus', () => {
      hoveredNavLink = link;
      moveNavIndicator(link);
    });
  });

  navList?.addEventListener('mouseleave', () => {
    hoveredNavLink = null;
    syncActiveIndicator();
  });
  navList?.addEventListener('focusout', () => {
    hoveredNavLink = null;
    syncActiveIndicator();
  });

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

  mainNav?.addEventListener('click', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('a')) {
      setMenuOpen(false);
    }
  });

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

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mainNav?.classList.contains('is-open')) {
      setMenuOpen(false);
      hamburgerBtn?.focus();
    }
  });

  function updateScrollEffects() {
    scrollRafId = 0;
    if (window.location.hash === '#admin') {
      if (backToTopBtn) backToTopBtn.hidden = true;
      return;
    }
    const scrollY = window.scrollY || window.pageYOffset;
    header?.classList.toggle('is-scrolled', scrollY > 18);
    if (backToTopBtn) {
      backToTopBtn.hidden = scrollY < 380;
    }

    if (headerProgressBar) {
      const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, scrollY / scrollable));
      headerProgressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }

    if (heroImage instanceof HTMLElement && !reducedMotion && scrollY < 960) {
      const shift = Math.min(28, scrollY * 0.045);
      heroImage.style.setProperty('--hero-parallax', `${shift.toFixed(1)}px`);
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
    syncActiveIndicator();
  }

  function requestScrollUpdate() {
    if (!scrollRafId) {
      scrollRafId = window.requestAnimationFrame(updateScrollEffects);
    }
  }

  window.addEventListener('scroll', requestScrollUpdate, { passive: true });
  window.addEventListener('resize', () => {
    syncActiveIndicator();
  });
  updateScrollEffects();
  window.requestAnimationFrame(syncActiveIndicator);

  backToTopBtn?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
}

function initEditorialCursor() {
  const cursor = document.getElementById('editorialCursor');
  const ring = document.getElementById('cursorRing');
  const dot = document.getElementById('cursorDot');
  const label = document.getElementById('cursorLabel');

  if (!cursor || !ring || !dot || !label) return;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!finePointer || reducedMotion) return;

  let targetX = -100;
  let targetY = -100;
  let ringX = -100;
  let ringY = -100;
  let hasMoved = false;
  let rafId = 0;

  function renderFrame() {
    ringX += (targetX - ringX) * 0.18;
    ringY += (targetY - ringY) * 0.18;

    dot.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(1)}px, 0)`;
    ring.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0)`;

    if (Math.abs(targetX - ringX) > 0.15 || Math.abs(targetY - ringY) > 0.15) {
      rafId = window.requestAnimationFrame(renderFrame);
    } else {
      rafId = 0;
    }
  }

  function updateCursorIntent(target) {
    if (!(target instanceof Element)) return;

    const onDark = Boolean(
      target.closest(
        '.hero-section, .hero-kinetic, .manifesto-band, .split-showcase-dark, .curtain-menu, .section-forest, .section-cta, .admin-topbar, .admin-auth-card, .lightbox-dialog',
      ),
    );
    cursor.classList.toggle('is-on-dark', onDark);

    const isTextField = Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    cursor.classList.toggle('is-text', isTextField);
    if (isTextField) {
      cursor.classList.remove('has-label', 'is-interactive');
      label.textContent = '';
      return;
    }

    const readTarget = target.closest(
      '.lead-story-card, .article-card, .archive-title-btn, .reader-related-card',
    );
    if (readTarget && !target.closest('.bookmark-btn')) {
      cursor.classList.add('has-label');
      cursor.classList.remove('is-interactive');
      label.textContent = 'Baca';
      return;
    }

    if (target.closest('.gallery-item')) {
      cursor.classList.add('has-label');
      cursor.classList.remove('is-interactive');
      label.textContent = 'Lihat';
      return;
    }

    const interactive = Boolean(target.closest('a, button, [role="tab"], .photo-dropzone'));
    cursor.classList.remove('has-label');
    cursor.classList.toggle('is-interactive', interactive);
    label.textContent = '';
  }

  document.addEventListener(
    'mousemove',
    (event) => {
      if (window.innerWidth <= 820) {
        cursor.classList.remove('is-visible', 'has-label', 'is-interactive', 'is-text');
        return;
      }
      targetX = event.clientX;
      targetY = event.clientY;
      if (!hasMoved) {
        hasMoved = true;
        ringX = targetX;
        ringY = targetY;
        cursor.classList.add('is-visible');
      }
      updateCursorIntent(event.target);
      if (!rafId) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    },
    { passive: true },
  );

  window.addEventListener(
    'scroll',
    () => {
      if (!hasMoved || window.innerWidth <= 820) return;
      const under = document.elementFromPoint(targetX, targetY);
      if (under) updateCursorIntent(under);
    },
    { passive: true },
  );

  window.addEventListener('resize', () => {
    if (window.innerWidth <= 820) {
      cursor.classList.remove('is-visible', 'has-label', 'is-interactive', 'is-text', 'is-pressed');
      hasMoved = false;
    }
  });

  document.addEventListener('touchstart', () => {
    cursor.classList.remove('is-visible', 'has-label', 'is-interactive', 'is-text', 'is-pressed');
    hasMoved = false;
  }, { passive: true });

  document.addEventListener('mousedown', () => cursor.classList.add('is-pressed'));
  document.addEventListener('mouseup', () => cursor.classList.remove('is-pressed'));

  document.documentElement.addEventListener('mouseleave', () => {
    cursor.classList.remove('is-visible', 'has-label', 'is-interactive', 'is-text', 'is-pressed');
    hasMoved = false;
  });

  document.documentElement.addEventListener('mouseenter', () => {
    if (hasMoved && window.innerWidth > 820) cursor.classList.add('is-visible');
  });
}

// ============================================================================
// 3. INTERSECTION OBSERVER SCROLL REVEAL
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
    { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
  );

  elements.forEach((el) => observer.observe(el));
}

// ============================================================================
// 4. ARTICLE READER MODAL (USED BY PUBLIC SITE & ADMIN PREVIEW)
// ============================================================================

function updateReaderProgress() {
  const dialog = document.getElementById('readerDialog');
  const bar = document.getElementById('readerProgressBar');
  if (!dialog || !bar) return;
  const maxScroll = dialog.scrollHeight - dialog.clientHeight;
  const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, dialog.scrollTop / maxScroll)) : 0;
  bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
}

function renderRelatedStories(article) {
  const section = document.getElementById('readerRelatedSection');
  const list = document.getElementById('readerRelatedList');
  if (!section || !list) return;

  list.innerHTML = '';
  const related =
    window.location.hash === '#admin'
      ? []
      : pickRelatedArticles(state.publishedArticles, article, 3);

  if (related.length === 0) {
    section.hidden = true;
    return;
  }

  related.forEach((rel) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'reader-related-card';

    const meta = document.createElement('span');
    meta.className = 'reader-related-meta';
    meta.textContent = rel.category || 'Berita';

    const title = document.createElement('span');
    title.className = 'reader-related-title';
    title.textContent = rel.title || '';

    card.append(meta, title);
    card.addEventListener('click', () => openArticleReader(rel));
    list.appendChild(card);
  });

  section.hidden = false;
}

function openArticleReader(article, options = {}) {
  const modal = document.getElementById('articleReaderModal');
  const dialog = document.getElementById('readerDialog');
  const metaEl = document.getElementById('readerMeta');
  const titleEl = document.getElementById('readerTitle');
  const excerptEl = document.getElementById('readerExcerpt');
  const coverWrap = document.getElementById('readerCoverWrap');
  const coverImg = document.getElementById('readerCoverImage');
  const bodyEl = document.getElementById('readerBody');
  const closeBtn = document.getElementById('readerCloseBtn');
  const shareWa = document.getElementById('readerShareWa');
  const shareX = document.getElementById('readerShareX');
  const shareFb = document.getElementById('readerShareFb');
  const shareFeedback = document.getElementById('readerShareFeedback');

  if (!modal || !article) return;

  const isAlreadyOpen = !modal.hidden;
  if (!isAlreadyOpen) {
    state.lastFocusedElement = document.activeElement;
    state.previousHashBeforeReader = window.location.hash === '#admin' ? '#admin' : '#program';
  }
  state.activeReaderArticle = article;

  const dateText = formatIndonesianDate(article.publishedAt || article.updatedAt || article.createdAt);
  const readTime = `${article.readingTimeMinutes || estimateReadingTime(article.content)} mnt baca`;
  const author = article.authorName || 'Redaksi OB-DPR';

  if (metaEl) {
    metaEl.textContent = `${article.category || 'Berita'} · ${dateText} · ${readTime} · ${author}`;
  }
  if (titleEl) titleEl.textContent = article.title || '';
  if (excerptEl) excerptEl.textContent = article.excerpt || '';
  if (shareFeedback) shareFeedback.textContent = '';

  const permalink = buildArticlePermalink(window.location.href, article.slug || article.title || '');
  const shareUrls = buildSocialShareUrls({
    title: article.title || 'Publikasi OB-DPR',
    url: permalink,
  });
  if (shareWa instanceof HTMLAnchorElement) shareWa.href = shareUrls.whatsapp;
  if (shareX instanceof HTMLAnchorElement) shareX.href = shareUrls.x;
  if (shareFb instanceof HTMLAnchorElement) shareFb.href = shareUrls.facebook;

  if (options.syncHash !== false && window.location.hash !== '#admin' && article.slug) {
    window.history.replaceState(null, '', `#artikel/${article.slug}`);
  }
  if (article.title) {
    syncDocumentSeoMeta({
      title: `${article.title} — OB-DPR`,
      description: article.excerpt || state.defaultMetaDescription,
      type: 'article',
      imageUrl: isValidCoverImageUrl(article.coverImageUrl) ? article.coverImageUrl : '',
    });
  }

  if (coverWrap && coverImg instanceof HTMLImageElement) {
    if (article.coverImageUrl && isValidCoverImageUrl(article.coverImageUrl)) {
      coverImg.alt = article.title || 'Gambar sampul artikel OB-DPR';
      applyResolvedImage(coverImg, article.coverImageUrl, coverWrap);
    } else {
      coverWrap.hidden = true;
      coverImg.src = '';
    }
  }

  if (bodyEl) {
    bodyEl.innerHTML = '';
    const paragraphs = splitParagraphs(article.content);
    if (paragraphs.length === 0) {
      const p = document.createElement('p');
      p.textContent = article.content || '';
      bodyEl.appendChild(p);
    } else {
      paragraphs.forEach((text) => {
        const p = document.createElement('p');
        p.textContent = text;
        bodyEl.appendChild(p);
      });
    }
  }

  renderRelatedStories(article);
  updateReaderBookmarkButton();
  modal.hidden = false;
  if (dialog) {
    dialog.scrollTop = 0;
  }
  updateReaderProgress();
  closeBtn?.focus();
}

function closeArticleReader() {
  const modal = document.getElementById('articleReaderModal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  state.activeReaderArticle = null;
  syncDocumentSeoMeta({
    title: state.defaultDocumentTitle,
    description: state.defaultMetaDescription,
    type: 'website',
    imageUrl: state.defaultOgImage,
  });

  if (parseArticleHashSlug(window.location.hash)) {
    const fallback = state.previousHashBeforeReader || '#program';
    window.history.replaceState(null, '', fallback);
  }

  if (state.lastFocusedElement instanceof HTMLElement) {
    state.lastFocusedElement.focus();
  }
}

function updateReaderBookmarkButton() {
  const btn = document.getElementById('readerBookmarkBtn');
  if (!btn || !state.activeReaderArticle) return;
  const isSaved = state.bookmarks.includes(state.activeReaderArticle.id);
  btn.setAttribute('aria-pressed', String(isSaved));
  btn.textContent = isSaved ? 'Tersimpan' : 'Simpan Artikel';
}

async function handleToggleBookmark(articleId) {
  if (!articleId) return;
  const nextBookmarks = toggleBookmarkList(state.bookmarks, articleId);
  state.bookmarks = nextBookmarks;
  persistLocalBookmarks(nextBookmarks);
  renderBookmarkCounters();
  updateReaderBookmarkButton();
  renderPublicArticles();

  if (state.currentUser) {
    try {
      await saveUserBookmarks(state.currentUser.uid, nextBookmarks);
    } catch (error) {
      console.error('Failed to sync bookmarks:', error);
    }
  }
}

function renderBookmarkCounters() {
  const summaryEl = document.getElementById('authBookmarkSummary');
  if (summaryEl) {
    summaryEl.textContent = `${state.bookmarks.length} berita tersimpan`;
  }
  const savedTab = document.getElementById('savedFilterTab');
  if (savedTab) {
    savedTab.textContent =
      state.bookmarks.length > 0 ? `Tersimpan (${state.bookmarks.length})` : 'Tersimpan';
  }
}

function initArticleReaderModal() {
  const modal = document.getElementById('articleReaderModal');
  const dialog = document.getElementById('readerDialog');
  const closeBtn = document.getElementById('readerCloseBtn');
  const dismissBtn = document.getElementById('readerDismissBtn');
  const bookmarkBtn = document.getElementById('readerBookmarkBtn');
  const copyLinkBtn = document.getElementById('readerCopyLinkBtn');
  const shareFeedback = document.getElementById('readerShareFeedback');

  dialog?.addEventListener('scroll', updateReaderProgress, { passive: true });
  closeBtn?.addEventListener('click', closeArticleReader);
  dismissBtn?.addEventListener('click', closeArticleReader);
  bookmarkBtn?.addEventListener('click', () => {
    if (state.activeReaderArticle?.id) {
      handleToggleBookmark(state.activeReaderArticle.id);
    }
  });
  copyLinkBtn?.addEventListener('click', async () => {
    if (!state.activeReaderArticle) return;
    const permalink = buildArticlePermalink(
      window.location.href,
      state.activeReaderArticle.slug || state.activeReaderArticle.title || '',
    );
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(permalink);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      if (shareFeedback) shareFeedback.textContent = 'Tautan disalin!';
    } catch {
      if (shareFeedback) shareFeedback.textContent = 'Salin tautan dari bilah alamat browser.';
    }
    window.setTimeout(() => {
      if (shareFeedback) shareFeedback.textContent = '';
    }, 2600);
  });
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeArticleReader();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal && !modal.hidden) {
      closeArticleReader();
    }
  });
}

function initEditorialPolicyModal() {
  const openBtn = document.getElementById('openEditorialPolicyBtn');
  const modal = document.getElementById('editorialPolicyModal');
  const closeBtn = document.getElementById('policyCloseBtn');
  const dismissBtn = document.getElementById('policyDismissBtn');

  if (!modal) return;

  let previousFocus = null;
  function openPolicy() {
    previousFocus = document.activeElement;
    modal.hidden = false;
    closeBtn?.focus();
  }
  function closePolicy() {
    if (modal.hidden) return;
    modal.hidden = true;
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus();
    }
  }

  openBtn?.addEventListener('click', openPolicy);
  closeBtn?.addEventListener('click', closePolicy);
  dismissBtn?.addEventListener('click', closePolicy);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closePolicy();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.hidden) {
      closePolicy();
    }
  });
}

// ============================================================================
// 5. PUBLIC 3-TIER EDITORIAL PUBLICATIONS FEED
// ============================================================================

function buildMetaLine(article) {
  const p = document.createElement('p');
  p.className = 'meta-line';
  const dateText = formatIndonesianDate(article.publishedAt || article.createdAt);
  const readTime = `${article.readingTimeMinutes || estimateReadingTime(article.content)} mnt baca`;
  p.textContent = `${article.category || 'Berita'} · ${dateText} · ${readTime}`;
  return p;
}

function buildStoryActions(article) {
  const footer = document.createElement('div');
  footer.className = 'story-actions';

  const readBtn = document.createElement('button');
  readBtn.type = 'button';
  readBtn.className = 'text-action-btn';
  readBtn.textContent = 'Baca Selengkapnya →';
  readBtn.addEventListener('click', () => openArticleReader(article));

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'bookmark-btn';
  const isSaved = state.bookmarks.includes(article.id);
  saveBtn.setAttribute('aria-pressed', String(isSaved));
  saveBtn.textContent = isSaved ? 'Tersimpan' : 'Simpan';
  saveBtn.addEventListener('click', () => handleToggleBookmark(article.id));

  footer.append(readBtn, saveBtn);
  return footer;
}

function renderPublicArticles() {
  const container = document.getElementById('publicArticlesContainer');
  if (!container) return;

  container.innerHTML = '';

  const filtered = filterPublishedArticles(state.publishedArticles, {
    category: state.publicCategoryFilter,
    query: state.publicSearchQuery,
    bookmarkedIds: state.bookmarks,
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'editorial-empty-state';

    const title = document.createElement('p');
    title.className = 'empty-title';
    const desc = document.createElement('p');
    desc.className = 'empty-desc';

    if (state.publishedArticles.length === 0) {
      title.textContent = 'Belum ada publikasi yang diterbitkan';
      desc.textContent =
        'Masuk ke halaman Admin Redaksi untuk mulai menulis dan menerbitkan berita pertama OB-DPR.';
    } else if (state.publicCategoryFilter === 'saved' && !state.publicSearchQuery.trim()) {
      title.textContent = 'Belum ada artikel tersimpan';
      desc.textContent = 'Tekan tombol "Simpan" pada berita pilihan Anda agar mudah dibaca kembali nanti.';
    } else if (state.publicSearchQuery.trim()) {
      title.textContent = `Tidak ada hasil untuk "${state.publicSearchQuery.trim()}"`;
      desc.textContent = 'Coba gunakan kata kunci lain atau pilih tab "Semua" untuk melihat seluruh publikasi.';
    } else {
      title.textContent = `Belum ada tulisan pada kategori ${state.publicCategoryFilter}`;
      desc.textContent = 'Coba pilih kategori lain atau tampilkan semua publikasi.';
    }

    empty.append(title, desc);

    if (state.publishedArticles.length === 0) {
      const link = document.createElement('a');
      link.href = '#admin';
      link.className = 'btn btn-forest';
      link.textContent = 'Buka Admin Redaksi';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        window.location.hash = '#admin';
      });
      empty.appendChild(link);
    }

    container.appendChild(empty);
    return;
  }

  // Tier 1: Lead Story
  const lead = filtered[0];
  const leadCard = document.createElement('article');
  leadCard.className = 'lead-story-card';

  if (lead.coverImageUrl && isValidCoverImageUrl(lead.coverImageUrl)) {
    const media = document.createElement('div');
    media.className = 'lead-story-media';
    const img = document.createElement('img');
    img.alt = lead.title || 'Berita utama OB-DPR';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    media.appendChild(img);
    leadCard.appendChild(media);
    applyResolvedImage(img, lead.coverImageUrl, media);
  }

  const leadBody = document.createElement('div');
  leadBody.className = 'lead-story-body';
  const leadMeta = buildMetaLine(lead);
  const leadTitle = document.createElement('h3');
  leadTitle.className = 'lead-story-title';
  leadTitle.textContent = lead.title || '';
  const leadExcerpt = document.createElement('p');
  leadExcerpt.className = 'lead-story-excerpt';
  leadExcerpt.textContent = lead.excerpt || '';
  leadBody.append(leadMeta, leadTitle, leadExcerpt, buildStoryActions(lead));
  leadCard.appendChild(leadBody);
  container.appendChild(leadCard);

  // Tier 2: Secondary Grid (up to 3 items)
  const secondary = filtered.slice(1, 4);
  if (secondary.length > 0) {
    const grid = document.createElement('div');
    grid.className = 'articles-secondary-grid';

    secondary.forEach((art) => {
      const card = document.createElement('article');
      card.className = 'article-card';

      if (art.coverImageUrl && isValidCoverImageUrl(art.coverImageUrl)) {
        const media = document.createElement('div');
        media.className = 'article-card-media';
        const img = document.createElement('img');
        img.alt = art.title || 'Ilustrasi publikasi OB-DPR';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        media.appendChild(img);
        card.appendChild(media);
        applyResolvedImage(img, art.coverImageUrl, media);
      }

      const body = document.createElement('div');
      body.className = 'article-card-body';
      const title = document.createElement('h3');
      title.className = 'article-card-title';
      title.textContent = art.title || '';
      const excerpt = document.createElement('p');
      excerpt.className = 'article-card-excerpt';
      excerpt.textContent = art.excerpt || '';
      body.append(buildMetaLine(art), title, excerpt, buildStoryActions(art));
      card.appendChild(body);
      grid.appendChild(card);
    });

    container.appendChild(grid);
  }

  // Tier 3: Compact Archive List
  const archive = filtered.slice(4);
  if (archive.length > 0) {
    const archiveWrap = document.createElement('div');
    const heading = document.createElement('p');
    heading.className = 'archive-heading';
    heading.textContent = 'Arsip Publikasi Lainnya';
    const list = document.createElement('div');
    list.className = 'articles-archive-list';

    archive.forEach((art, idx) => {
      const row = document.createElement('div');
      row.className = 'archive-row';

      const num = document.createElement('span');
      num.className = 'archive-index';
      num.textContent = String(idx + 5).padStart(2, '0');

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'archive-title-btn';
      titleBtn.textContent = art.title || '';
      titleBtn.addEventListener('click', () => openArticleReader(art));

      row.append(num, titleBtn, buildMetaLine(art));
      list.appendChild(row);
    });

    archiveWrap.append(heading, list);
    container.appendChild(archiveWrap);
  }
}

async function refreshPublicArticles() {
  try {
    state.publishedArticles = await listPublishedArticles(20);
  } catch (error) {
    console.error('Failed to load published articles:', error);
    state.publishedArticles = [];
  } finally {
    state.publicArticlesLoaded = true;
    renderPublicArticles();
    openArticleFromHash();
  }
}

function initPublicArticleFilters() {
  const filterBtns = Array.from(document.querySelectorAll('[data-article-filter]'));
  const searchInput = document.getElementById('publicSearchInput');

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-article-filter') || 'all';
      state.publicCategoryFilter = next;
      filterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      renderPublicArticles();
    });
  });

  searchInput?.addEventListener('input', () => {
    if (searchInput instanceof HTMLInputElement) {
      state.publicSearchQuery = searchInput.value;
      renderPublicArticles();
    }
  });
}

// ============================================================================
// 6. ADMIN CMS (#admin) — LOGIN, CREATE, READ, UPDATE, DELETE
// ============================================================================

function setAdminFeedback(targetId, message, type = 'neutral') {
  const el = document.getElementById(targetId);
  if (!el) return;
  el.textContent = message;
  el.classList.remove('is-success', 'is-error');
  if (type === 'success') el.classList.add('is-success');
  if (type === 'error') el.classList.add('is-error');
}

function renderAdminAuthState() {
  const loginState = document.getElementById('adminLoginState');
  const deniedState = document.getElementById('adminDeniedState');
  const dashboardState = document.getElementById('adminDashboardState');
  const topbarUser = document.getElementById('adminTopbarUser');
  const userEmailEl = document.getElementById('adminUserEmail');
  const deniedEmailEl = document.getElementById('adminDeniedEmail');
  const avatarEl = document.getElementById('adminAvatar');

  if (!state.currentUser) {
    if (loginState) loginState.hidden = false;
    if (deniedState) deniedState.hidden = true;
    if (dashboardState) dashboardState.hidden = true;
    if (topbarUser) topbarUser.hidden = true;
    return;
  }

  if (topbarUser) topbarUser.hidden = false;
  if (userEmailEl) userEmailEl.textContent = state.currentUser.email || '';
  if (avatarEl instanceof HTMLImageElement && state.currentUser.photoURL) {
    avatarEl.src = state.currentUser.photoURL;
  }

  if (state.isAdmin) {
    if (loginState) loginState.hidden = true;
    if (deniedState) deniedState.hidden = true;
    if (dashboardState) dashboardState.hidden = false;
  } else {
    if (loginState) loginState.hidden = true;
    if (deniedState) deniedState.hidden = false;
    if (dashboardState) dashboardState.hidden = true;
    if (deniedEmailEl) deniedEmailEl.textContent = state.currentUser.email || '-';
  }
}

// ============================================================================
// MEDIA RESOLUTION & CLIENT-SIDE COMPRESSION HELPERS
// ============================================================================

/**
 * Safely assigns an <img> src from either a direct URL/path or a "media:<id>" Firestore ref.
 * Uses a request token so stale async resolutions never overwrite newer images.
 * @param {HTMLImageElement} imgEl
 * @param {string} coverRef
 * @param {HTMLElement | null} [wrapperEl=null]
 */
function applyResolvedImage(imgEl, coverRef, wrapperEl = null) {
  const token = `${Date.now()}_${Math.random()}`;
  imgEl.dataset.mediaToken = token;

  if (!coverRef || !isValidCoverImageUrl(coverRef)) {
    imgEl.removeAttribute('src');
    if (wrapperEl) wrapperEl.hidden = true;
    return;
  }

  if (!extractMediaId(coverRef)) {
    imgEl.src = coverRef;
    if (wrapperEl) wrapperEl.hidden = false;
    return;
  }

  if (wrapperEl) wrapperEl.hidden = false;
  resolveMediaUrl(coverRef).then((resolved) => {
    if (imgEl.dataset.mediaToken !== token) return;
    if (resolved) {
      imgEl.src = resolved;
      if (wrapperEl) wrapperEl.hidden = false;
    } else {
      imgEl.removeAttribute('src');
      if (wrapperEl) wrapperEl.hidden = true;
    }
  });
}

function estimateDataUrlBytes(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

/**
 * Compresses an uploaded JPG/PNG/WebP photo in-browser using Canvas so non-technical
 * admins can pick straight from phone camera roll without worrying about file size.
 * @param {File} file
 */
async function compressImageFile(file) {
  if (!isAllowedUploadMime(file.type)) {
    throw new Error('Pilih file foto berformat JPG, PNG, atau WebP.');
  }
  if (file.size > ARTICLE_MEDIA_LIMITS.maxFileSizeInputBytes) {
    throw new Error('Ukuran file terlalu besar (maksimal 15 MB).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('File gambar tidak bisa dibaca. Coba foto lain.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const attempts = [
      { maxEdge: 1080, quality: 0.78 },
      { maxEdge: 960, quality: 0.7 },
      { maxEdge: 800, quality: 0.62 },
      { maxEdge: 680, quality: 0.56 },
    ];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');

    let chosen = null;
    for (const step of attempts) {
      const dims = computeCompressedDimensions(natW, natH, step.maxEdge);
      canvas.width = dims.width;
      canvas.height = dims.height;
      // Paint clean white background so transparent PNGs render crisply as JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.drawImage(img, 0, 0, dims.width, dims.height);

      const dataUrl = canvas.toDataURL('image/jpeg', step.quality);
      const sizeBytes = estimateDataUrlBytes(dataUrl);
      chosen = {
        dataUrl,
        mimeType: 'image/jpeg',
        width: dims.width,
        height: dims.height,
        sizeBytes,
        fileName: sanitizeMediaFileName(file.name, 'image/jpeg'),
      };
      if (
        sizeBytes <= ARTICLE_MEDIA_LIMITS.targetMaxBytes &&
        dataUrl.length <= ARTICLE_MEDIA_LIMITS.maxDataUrlLen
      ) {
        break;
      }
    }

    if (
      !chosen ||
      chosen.sizeBytes > ARTICLE_MEDIA_LIMITS.maxBytes ||
      chosen.dataUrl.length > ARTICLE_MEDIA_LIMITS.maxDataUrlLen
    ) {
      throw new Error('Foto masih terlalu berat setelah dirapikan. Coba foto dengan resolusi lebih kecil.');
    }

    return chosen;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function setPhotoStatus(message, type = 'neutral') {
  const el = document.getElementById('articlePhotoStatus');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('is-success', 'is-error');
  if (type === 'success') el.classList.add('is-success');
  if (type === 'error') el.classList.add('is-error');
}

function syncPresetThumbSelection(activeUrl) {
  document.querySelectorAll('.preset-thumb-btn').forEach((btn) => {
    const url = btn.getAttribute('data-preset-url') || '';
    const isActive = !state.pendingUploadedMedia && url === activeUrl;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
}

function updateCoverPreview() {
  const urlInput = document.getElementById('articleCoverUrl');
  const dropzone = document.getElementById('photoDropzone');
  const wrap = document.getElementById('coverPreviewWrap');
  const img = document.getElementById('articleCoverPreview');
  const meta = document.getElementById('coverPreviewMeta');
  if (!(urlInput instanceof HTMLInputElement) || !wrap || !(img instanceof HTMLImageElement)) return;

  if (state.pendingUploadedMedia) {
    img.dataset.mediaToken = 'pending-local';
    img.src = state.pendingUploadedMedia.dataUrl;
    wrap.hidden = false;
    if (dropzone) dropzone.hidden = true;
    if (meta) {
      const sizeLabel = formatFileSizeLabel(state.pendingUploadedMedia.sizeBytes);
      meta.textContent = `Siap disimpan · ${state.pendingUploadedMedia.fileName} (${sizeLabel})`;
    }
    syncPresetThumbSelection('');
    return;
  }

  const val = urlInput.value.trim();
  if (val && isValidCoverImageUrl(val)) {
    applyResolvedImage(img, val, wrap);
    if (dropzone) dropzone.hidden = true;
    if (meta) {
      const matched = COVER_IMAGE_PRESETS.find((p) => p.url === val);
      if (matched) {
        meta.textContent = `Foto bawaan: ${matched.label}`;
      } else if (extractMediaId(val)) {
        meta.textContent = 'Foto publikasi tersimpan';
      } else {
        meta.textContent = 'Foto publikasi aktif';
      }
    }
    syncPresetThumbSelection(val);
  } else {
    img.removeAttribute('src');
    wrap.hidden = true;
    if (dropzone) dropzone.hidden = false;
    syncPresetThumbSelection('');
  }
}

function clearArticleFormErrors() {
  const map = {
    articleTitle: 'errorArticleTitle',
    articleCategory: 'errorArticleCategory',
    articleSlug: 'errorArticleSlug',
    articleCoverUrl: 'errorArticleCoverUrl',
    articleExcerpt: 'errorArticleExcerpt',
    articleContent: 'errorArticleContent',
  };
  Object.entries(map).forEach(([inputId, errId]) => {
    const inp = document.getElementById(inputId);
    const err = document.getElementById(errId);
    if (inp) inp.setAttribute('aria-invalid', 'false');
    if (err) err.textContent = '';
  });
}

function updateEditorLiveCounters() {
  const excerptInput = document.getElementById('articleExcerpt');
  const excerptCounter = document.getElementById('excerptCounter');
  const contentInput = document.getElementById('articleContent');
  const readTimePreview = document.getElementById('readingTimePreview');

  if (excerptInput instanceof HTMLTextAreaElement && excerptCounter) {
    excerptCounter.textContent = `${excerptInput.value.length} / 400`;
  }
  if (contentInput instanceof HTMLTextAreaElement && readTimePreview) {
    readTimePreview.textContent = `Estimasi baca: ${estimateReadingTime(contentInput.value)} mnt`;
  }
}

function openArticleEditor(article = null) {
  const panel = document.getElementById('articleEditorPanel');
  const heading = document.getElementById('editor-heading');
  const editIdInput = document.getElementById('articleEditId');
  const titleInput = document.getElementById('articleTitle');
  const categorySelect = document.getElementById('articleCategory');
  const slugInput = document.getElementById('articleSlug');
  const statusSelect = document.getElementById('articleStatus');
  const coverUrlInput = document.getElementById('articleCoverUrl');
  const photoInput = document.getElementById('articlePhotoInput');
  const excerptInput = document.getElementById('articleExcerpt');
  const contentInput = document.getElementById('articleContent');
  const featuredInput = document.getElementById('articleFeatured');
  const saveBtn = document.getElementById('saveArticleBtn');

  if (!panel) return;
  clearArticleFormErrors();
  setPhotoStatus('');
  state.pendingUploadedMedia = null;
  if (photoInput instanceof HTMLInputElement) photoInput.value = '';
  state.slugManuallyEdited = Boolean(article);

  if (article) {
    state.editingOriginalCoverUrl = article.coverImageUrl || '';
    if (heading) heading.textContent = 'Perbarui Berita';
    if (saveBtn) saveBtn.textContent = 'Simpan Perubahan';
    if (editIdInput instanceof HTMLInputElement) editIdInput.value = article.id || '';
    if (titleInput instanceof HTMLInputElement) titleInput.value = article.title || '';
    if (categorySelect instanceof HTMLSelectElement) categorySelect.value = article.category || 'Berita';
    if (slugInput instanceof HTMLInputElement) slugInput.value = article.slug || '';
    if (statusSelect instanceof HTMLSelectElement) statusSelect.value = article.status || 'draft';
    if (coverUrlInput instanceof HTMLInputElement) coverUrlInput.value = article.coverImageUrl || '';
    if (excerptInput instanceof HTMLTextAreaElement) excerptInput.value = article.excerpt || '';
    if (contentInput instanceof HTMLTextAreaElement) contentInput.value = article.content || '';
    if (featuredInput instanceof HTMLInputElement) featuredInput.checked = Boolean(article.featured);
  } else {
    state.editingOriginalCoverUrl = '';
    if (heading) heading.textContent = 'Tulis Berita Baru';
    if (saveBtn) saveBtn.textContent = 'Simpan Publikasi';
    if (editIdInput instanceof HTMLInputElement) editIdInput.value = '';
    if (titleInput instanceof HTMLInputElement) titleInput.value = '';
    if (categorySelect instanceof HTMLSelectElement) categorySelect.value = 'Berita';
    if (slugInput instanceof HTMLInputElement) slugInput.value = '';
    if (statusSelect instanceof HTMLSelectElement) statusSelect.value = 'published';
    if (coverUrlInput instanceof HTMLInputElement) coverUrlInput.value = '';
    if (excerptInput instanceof HTMLTextAreaElement) excerptInput.value = '';
    if (contentInput instanceof HTMLTextAreaElement) contentInput.value = '';
    if (featuredInput instanceof HTMLInputElement) featuredInput.checked = false;
  }

  updateCoverPreview();
  updateEditorLiveCounters();
  panel.hidden = false;
  titleInput?.focus();
}

function closeArticleEditor() {
  const panel = document.getElementById('articleEditorPanel');
  const photoInput = document.getElementById('articlePhotoInput');
  if (panel) panel.hidden = true;
  state.pendingUploadedMedia = null;
  state.editingOriginalCoverUrl = '';
  if (photoInput instanceof HTMLInputElement) photoInput.value = '';
  setPhotoStatus('');
}

function openDeleteConfirmModal(article) {
  const modal = document.getElementById('deleteConfirmModal');
  const textEl = document.getElementById('deleteConfirmText');
  const confirmBtn = document.getElementById('confirmDeleteBtn');
  if (!modal || !article) return;
  state.pendingDeleteArticle = article;
  if (textEl) {
    textEl.textContent = `Publikasi "${article.title}" akan dihapus permanen dari situs dan basis data Firestore.`;
  }
  modal.hidden = false;
  confirmBtn?.focus();
}

function closeDeleteConfirmModal() {
  const modal = document.getElementById('deleteConfirmModal');
  if (modal) modal.hidden = true;
  state.pendingDeleteArticle = null;
}

function renderAdminArticlesList() {
  const listEl = document.getElementById('adminArticlesList');
  const totalEl = document.getElementById('statTotalArticles');
  const pubEl = document.getElementById('statPublishedArticles');
  const draftEl = document.getElementById('statDraftArticles');
  const seedBtn = document.getElementById('seedArticlesBtn');

  const totalCount = state.adminArticles.length;
  const pubCount = state.adminArticles.filter((a) => a.status === 'published').length;
  const draftCount = totalCount - pubCount;

  if (totalEl) totalEl.textContent = String(totalCount);
  if (pubEl) pubEl.textContent = String(pubCount);
  if (draftEl) draftEl.textContent = String(draftCount);
  if (seedBtn) seedBtn.hidden = totalCount > 0;

  if (!listEl) return;
  listEl.innerHTML = '';

  const q = state.adminSearchQuery.trim().toLowerCase();
  const filtered = state.adminArticles.filter((art) => {
    const statusOk = state.adminStatusFilter === 'all' || art.status === state.adminStatusFilter;
    const queryOk =
      !q ||
      (art.title || '').toLowerCase().includes(q) ||
      (art.category || '').toLowerCase().includes(q);
    return statusOk && queryOk;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'admin-empty-row';
    empty.textContent =
      totalCount === 0
        ? 'Belum ada berita tersimpan. Klik "+ Tulis Berita Baru" atau "Muat 3 Contoh Publikasi" untuk memulai.'
        : 'Tidak ada berita yang cocok dengan filter pencarian.';
    listEl.appendChild(empty);
    return;
  }

  filtered.forEach((art) => {
    const row = document.createElement('article');
    row.className = 'admin-article-row';

    const thumb = document.createElement('div');
    thumb.className = 'admin-row-thumb';
    if (art.coverImageUrl && isValidCoverImageUrl(art.coverImageUrl)) {
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      thumb.appendChild(img);
      applyResolvedImage(img, art.coverImageUrl);
    } else {
      const emptyThumb = document.createElement('div');
      emptyThumb.className = 'admin-row-thumb-empty';
      emptyThumb.textContent = 'Tanpa foto';
      thumb.appendChild(emptyThumb);
    }

    const main = document.createElement('div');
    main.className = 'admin-row-main';
    const title = document.createElement('h3');
    title.className = 'admin-row-title';
    title.textContent = art.title || '';

    const meta = document.createElement('p');
    meta.className = 'meta-line';

    const statusSpan = document.createElement('span');
    statusSpan.className = art.status === 'published' ? 'status-published' : 'status-draft';
    statusSpan.textContent = art.status === 'published' ? 'Terbit' : 'Draf';

    const sep1 = document.createElement('span');
    sep1.textContent = '·';
    const catSpan = document.createElement('span');
    catSpan.textContent = art.category || 'Berita';
    const sep2 = document.createElement('span');
    sep2.textContent = '·';
    const dateSpan = document.createElement('span');
    dateSpan.textContent = formatIndonesianDate(art.updatedAt || art.createdAt);

    meta.append(statusSpan, sep1, catSpan, sep2, dateSpan);
    if (art.featured) {
      const sep3 = document.createElement('span');
      sep3.textContent = '·';
      const featSpan = document.createElement('span');
      featSpan.textContent = 'Utama';
      meta.append(sep3, featSpan);
    }

    main.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'admin-row-actions';

    const readBtn = document.createElement('button');
    readBtn.type = 'button';
    readBtn.className = 'btn btn-outline btn-sm';
    readBtn.textContent = 'Baca';
    readBtn.addEventListener('click', () => openArticleReader(art));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-outline btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => openArticleEditor(art));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = 'Hapus';
    delBtn.addEventListener('click', () => openDeleteConfirmModal(art));

    actions.append(readBtn, editBtn, delBtn);
    row.append(thumb, main, actions);
    listEl.appendChild(row);
  });
}

async function refreshAdminArticles() {
  if (!state.isAdmin) return;
  try {
    state.adminArticles = await listAllArticlesForAdmin(50);
    renderAdminArticlesList();
  } catch (error) {
    console.error('Admin list failed:', error);
    setAdminFeedback('adminDashFeedback', 'Gagal memuat daftar berita dari Firestore.', 'error');
  }
}

function initAdminCms() {
  const signInBtn = document.getElementById('adminSignInBtn');
  const signOutBtn = document.getElementById('adminSignOutBtn');
  const switchBtn = document.getElementById('adminSwitchAccountBtn');
  const newBtn = document.getElementById('newArticleBtn');
  const seedBtn = document.getElementById('seedArticlesBtn');
  const closeEditorBtn = document.getElementById('closeEditorBtn');
  const cancelEditorBtn = document.getElementById('cancelEditorBtn');
  const form = document.getElementById('articleForm');
  const titleInput = document.getElementById('articleTitle');
  const slugInput = document.getElementById('articleSlug');
  const photoInput = document.getElementById('articlePhotoInput');
  const dropzone = document.getElementById('photoDropzone');
  const choosePhotoBtn = document.getElementById('choosePhotoBtn');
  const changePhotoBtn = document.getElementById('changePhotoBtn');
  const removePhotoBtn = document.getElementById('removePhotoBtn');
  const presetGrid = document.getElementById('presetThumbsGrid');
  const coverUrlInput = document.getElementById('articleCoverUrl');
  const excerptInput = document.getElementById('articleExcerpt');
  const contentInput = document.getElementById('articleContent');
  const searchInput = document.getElementById('adminSearchInput');
  const statusBtns = Array.from(document.querySelectorAll('[data-admin-status]'));
  const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
  const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
  const deleteModal = document.getElementById('deleteConfirmModal');

  async function handlePhotoFile(file) {
    if (!file) return;
    setPhotoStatus('Merapikan ukuran foto...');
    const errEl = document.getElementById('errorArticleCoverUrl');
    if (errEl) errEl.textContent = '';

    try {
      const compressed = await compressImageFile(file);
      state.pendingUploadedMedia = compressed;
      if (coverUrlInput instanceof HTMLInputElement) coverUrlInput.value = '';
      updateCoverPreview();
      setPhotoStatus(
        `Foto siap disimpan (${formatFileSizeLabel(compressed.sizeBytes)}). Tekan Simpan untuk mengunggah.`,
        'success',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal memproses foto. Coba gambar lain.';
      setPhotoStatus(message, 'error');
    }
  }

  function openPhotoPicker() {
    if (photoInput instanceof HTMLInputElement) {
      photoInput.value = '';
      photoInput.click();
    }
  }

  choosePhotoBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    openPhotoPicker();
  });
  changePhotoBtn?.addEventListener('click', openPhotoPicker);
  removePhotoBtn?.addEventListener('click', () => {
    state.pendingUploadedMedia = null;
    if (coverUrlInput instanceof HTMLInputElement) coverUrlInput.value = '';
    if (photoInput instanceof HTMLInputElement) photoInput.value = '';
    setPhotoStatus('Foto dihapus dari publikasi ini.');
    updateCoverPreview();
  });

  dropzone?.addEventListener('click', openPhotoPicker);
  dropzone?.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });
  dropzone?.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) handlePhotoFile(file);
  });

  photoInput?.addEventListener('change', () => {
    if (photoInput instanceof HTMLInputElement) {
      const file = photoInput.files?.[0];
      if (file) handlePhotoFile(file);
    }
  });

  // Build visual thumbnail picker from built-in OB-DPR photos (zero URL text visible)
  if (presetGrid) {
    presetGrid.innerHTML = '';
    COVER_IMAGE_PRESETS.filter((p) => Boolean(p.url)).forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-thumb-btn';
      btn.setAttribute('data-preset-url', preset.url);
      btn.setAttribute('title', preset.label);
      btn.setAttribute('aria-label', `Pilih foto bawaan: ${preset.label}`);
      btn.setAttribute('aria-pressed', 'false');

      const img = document.createElement('img');
      img.src = preset.url;
      img.alt = preset.label;
      img.loading = 'lazy';
      btn.appendChild(img);

      btn.addEventListener('click', () => {
        state.pendingUploadedMedia = null;
        if (photoInput instanceof HTMLInputElement) photoInput.value = '';
        if (coverUrlInput instanceof HTMLInputElement) coverUrlInput.value = preset.url;
        setPhotoStatus(`Memakai foto bawaan: ${preset.label}`);
        updateCoverPreview();
      });

      presetGrid.appendChild(btn);
    });
  }

  titleInput?.addEventListener('input', () => {
    if (!state.slugManuallyEdited && slugInput instanceof HTMLInputElement && titleInput instanceof HTMLInputElement) {
      slugInput.value = slugifyTitle(titleInput.value);
    }
  });

  slugInput?.addEventListener('input', () => {
    state.slugManuallyEdited = true;
  });

  excerptInput?.addEventListener('input', updateEditorLiveCounters);
  contentInput?.addEventListener('input', updateEditorLiveCounters);

  async function handleGoogleLogin() {
    setAdminFeedback('adminAuthFeedback', '');
    try {
      await signInWithGoogle();
    } catch (error) {
      const code = error && typeof error === 'object' ? error.code : '';
      if (code !== 'auth/popup-closed-by-user') {
        setAdminFeedback('adminAuthFeedback', 'Gagal masuk dengan Google. Izinkan pop-up browser lalu coba lagi.', 'error');
      }
    }
  }

  signInBtn?.addEventListener('click', handleGoogleLogin);
  switchBtn?.addEventListener('click', async () => {
    await logOutUser();
    await handleGoogleLogin();
  });
  signOutBtn?.addEventListener('click', async () => {
    await logOutUser();
    setAdminFeedback('adminAuthFeedback', 'Anda telah keluar dari akun.');
  });

  newBtn?.addEventListener('click', () => openArticleEditor(null));
  closeEditorBtn?.addEventListener('click', closeArticleEditor);
  cancelEditorBtn?.addEventListener('click', closeArticleEditor);

  statusBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adminStatusFilter = btn.getAttribute('data-admin-status') || 'all';
      statusBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderAdminArticlesList();
    });
  });

  searchInput?.addEventListener('input', () => {
    if (searchInput instanceof HTMLInputElement) {
      state.adminSearchQuery = searchInput.value;
      renderAdminArticlesList();
    }
  });

  // Explicit user-triggered starter seeding (never auto-runs on mount)
  seedBtn?.addEventListener('click', async () => {
    if (!state.isAdmin || !state.currentUser) return;
    if (seedBtn instanceof HTMLButtonElement) {
      seedBtn.disabled = true;
      seedBtn.textContent = 'Memuat...';
    }
    try {
      for (const sample of DEFAULT_SEED_ARTICLES) {
        const checked = validateArticlePayload(sample);
        if (checked.valid) {
          await createArticle(state.currentUser, checked.sanitized);
        }
      }
      await Promise.all([refreshAdminArticles(), refreshPublicArticles()]);
      setAdminFeedback('adminDashFeedback', '3 contoh publikasi OB-DPR berhasil ditambahkan.', 'success');
    } catch (error) {
      console.error('Seed failed:', error);
      setAdminFeedback('adminDashFeedback', 'Gagal memuat contoh publikasi.', 'error');
    } finally {
      if (seedBtn instanceof HTMLButtonElement) {
        seedBtn.disabled = false;
        seedBtn.textContent = 'Muat 3 Contoh Publikasi';
      }
    }
  });

  // Save (Create / Update) Article
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.isAdmin || !state.currentUser) return;

    clearArticleFormErrors();
    setAdminFeedback('adminDashFeedback', '');

    const editIdEl = document.getElementById('articleEditId');
    const editId = editIdEl instanceof HTMLInputElement ? editIdEl.value.trim() : '';

    const raw = {
      title: document.getElementById('articleTitle') instanceof HTMLInputElement ? document.getElementById('articleTitle').value : '',
      slug: document.getElementById('articleSlug') instanceof HTMLInputElement ? document.getElementById('articleSlug').value : '',
      category: document.getElementById('articleCategory') instanceof HTMLSelectElement ? document.getElementById('articleCategory').value : 'Berita',
      status: document.getElementById('articleStatus') instanceof HTMLSelectElement ? document.getElementById('articleStatus').value : 'draft',
      coverImageUrl: document.getElementById('articleCoverUrl') instanceof HTMLInputElement ? document.getElementById('articleCoverUrl').value : '',
      excerpt: document.getElementById('articleExcerpt') instanceof HTMLTextAreaElement ? document.getElementById('articleExcerpt').value : '',
      content: document.getElementById('articleContent') instanceof HTMLTextAreaElement ? document.getElementById('articleContent').value : '',
      featured: document.getElementById('articleFeatured') instanceof HTMLInputElement ? document.getElementById('articleFeatured').checked : false,
    };

    const checked = validateArticlePayload(raw);
    if (!checked.valid) {
      const errorPairs = {
        title: ['articleTitle', 'errorArticleTitle'],
        slug: ['articleSlug', 'errorArticleSlug'],
        category: ['articleCategory', 'errorArticleCategory'],
        coverImageUrl: ['articleCoverUrl', 'errorArticleCoverUrl'],
        excerpt: ['articleExcerpt', 'errorArticleExcerpt'],
        content: ['articleContent', 'errorArticleContent'],
      };
      let firstInvalid = null;
      for (const [key, msg] of Object.entries(checked.errors)) {
        const pair = errorPairs[key];
        if (!pair) continue;
        const inp = document.getElementById(pair[0]);
        const err = document.getElementById(pair[1]);
        if (inp) {
          inp.setAttribute('aria-invalid', 'true');
          if (!firstInvalid) firstInvalid = inp;
        }
        if (err) err.textContent = msg;
      }
      firstInvalid?.focus();
      setAdminFeedback('adminDashFeedback', 'Periksa kembali kolom berita yang belum valid.', 'error');
      return;
    }

    const saveBtn = document.getElementById('saveArticleBtn');
    if (saveBtn instanceof HTMLButtonElement) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
    }

    try {
      let nextCoverUrl = checked.sanitized.coverImageUrl;
      const previousMediaId = editId ? extractMediaId(state.editingOriginalCoverUrl) : null;

      if (state.pendingUploadedMedia) {
        setPhotoStatus('Mengunggah foto ke cloud...');
        nextCoverUrl = await uploadArticleMedia(state.currentUser, state.pendingUploadedMedia);
      }

      const payloadToSave = {
        ...checked.sanitized,
        coverImageUrl: nextCoverUrl,
      };

      if (editId) {
        const existing = state.adminArticles.find((a) => a.id === editId);
        await updateArticle(editId, payloadToSave, existing?.publishedAt || null);
        setAdminFeedback('adminDashFeedback', 'Berita berhasil diperbarui.', 'success');
      } else {
        await createArticle(state.currentUser, payloadToSave);
        setAdminFeedback('adminDashFeedback', 'Berita baru berhasil disimpan.', 'success');
      }

      // Non-fatal cleanup of replaced uploaded image
      const newMediaId = extractMediaId(nextCoverUrl);
      if (previousMediaId && previousMediaId !== newMediaId) {
        deleteArticleMedia(previousMediaId).catch((err) => {
          console.warn('Old media cleanup skipped:', err);
        });
      }

      closeArticleEditor();
      await Promise.all([refreshAdminArticles(), refreshPublicArticles()]);
    } catch (error) {
      console.error('Save article failed:', error);
      setAdminFeedback('adminDashFeedback', 'Gagal menyimpan berita. Pastikan Anda masuk sebagai admin terverifikasi.', 'error');
    } finally {
      if (saveBtn instanceof HTMLButtonElement) {
        saveBtn.disabled = false;
        saveBtn.textContent = editId ? 'Simpan Perubahan' : 'Simpan Publikasi';
      }
    }
  });

  // Inline Delete Confirmation Modal
  cancelDeleteBtn?.addEventListener('click', closeDeleteConfirmModal);
  deleteModal?.addEventListener('click', (event) => {
    if (event.target === deleteModal) closeDeleteConfirmModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && deleteModal && !deleteModal.hidden) {
      closeDeleteConfirmModal();
    }
  });

  confirmDeleteBtn?.addEventListener('click', async () => {
    const target = state.pendingDeleteArticle;
    if (!target || !state.isAdmin) return;
    if (confirmDeleteBtn instanceof HTMLButtonElement) {
      confirmDeleteBtn.disabled = true;
      confirmDeleteBtn.textContent = 'Menghapus...';
    }
    try {
      const oldMediaId = extractMediaId(target.coverImageUrl);
      await deleteArticle(target.id);
      if (oldMediaId) {
        deleteArticleMedia(oldMediaId).catch((err) => {
          console.warn('Media cleanup on delete skipped:', err);
        });
      }
      closeDeleteConfirmModal();
      setAdminFeedback('adminDashFeedback', `Publikasi "${target.title}" telah dihapus.`, 'success');
      await Promise.all([refreshAdminArticles(), refreshPublicArticles()]);
    } catch (error) {
      console.error('Delete article failed:', error);
      closeDeleteConfirmModal();
      setAdminFeedback('adminDashFeedback', 'Gagal menghapus publikasi.', 'error');
    } finally {
      if (confirmDeleteBtn instanceof HTMLButtonElement) {
        confirmDeleteBtn.disabled = false;
        confirmDeleteBtn.textContent = 'Ya, Hapus Permanen';
      }
    }
  });
}

// ============================================================================
// 7. GALLERY LIGHTBOX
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
// 8. STUDIO VISUAL OB-DPR — EDITABLE LAYERED SVG ENGINE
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
  return directGroups.length > 0 ? directGroups : Array.from(svg.querySelectorAll('g'));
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

function mountSanitizedSvg(rawSvg) {
  const stage = document.getElementById('svgStage');
  if (!stage) return;

  const cleanSvg = DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true },
    ADD_TAGS: ['image'],
    ADD_ATTR: ['data-layer-name', 'viewBox', 'preserveAspectRatio', 'href'],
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
        downBtn.addEventListener('click', () => {
          if (index < groups.length - 1 && group.parentNode) {
            group.parentNode.insertBefore(group, groups[index + 1].nextSibling);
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

  activeGroup.querySelectorAll('path, rect, circle, ellipse, polygon, text').forEach((el) => {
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
  return new XMLSerializer().serializeToString(svg);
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
    btn.addEventListener('click', () => loadTemplate(btn.getAttribute('data-svg-template') || 'emblem'));
  });

  resetBtn?.addEventListener('click', () => loadTemplate(state.activeTemplateKey));

  colorPicker?.addEventListener('input', () => {
    if (colorPicker instanceof HTMLInputElement) applyColorToActiveLayer(colorPicker.value);
  });

  swatchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-swatch');
      if (!hex) return;
      if (colorPicker instanceof HTMLInputElement) colorPicker.value = hex;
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

  saveCloudBtn?.addEventListener('click', async () => {
    if (!state.currentUser) {
      setStudioFeedback('Silakan masuk dengan Google terlebih dahulu untuk menyimpan ke Cloud.', 'error');
      return;
    }

    const title = projectTitleInput instanceof HTMLInputElement ? projectTitleInput.value : '';
    const checked = prepareLayerProjectPayload({
      title,
      prompt: state.activePrompt,
      svgMarkup: serializeActiveSvg(),
      layerCount: getEditableLayerGroups().length,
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
      setStudioFeedback('Gagal menyimpan proyek ke Firestore.', 'error');
    } finally {
      if (saveCloudBtn instanceof HTMLButtonElement) {
        saveCloudBtn.disabled = false;
        saveCloudBtn.textContent = 'Simpan Cloud';
      }
    }
  });

  aiForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const prompt = aiPromptInput instanceof HTMLInputElement ? aiPromptInput.value.trim() : '';
    if (prompt.length < 3) {
      setStudioFeedback('Masukkan deskripsi grafis minimal 3 karakter.', 'error');
      aiPromptInput?.focus();
      return;
    }

    if (aiSubmitBtn instanceof HTMLButtonElement) {
      aiSubmitBtn.disabled = true;
      aiSubmitBtn.textContent = 'Memproses...';
    }
    setStudioFeedback('Menghasilkan lapisan SVG...');

    try {
      const response = await fetch('/api/generate-layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await response.json();
      if (!response.ok || !data?.svg) {
        setStudioFeedback(data?.error || 'Gagal menghasilkan lapisan SVG.', 'error');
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
      setStudioFeedback('Koneksi ke layanan generator gagal. Silakan coba lagi.', 'error');
    } finally {
      if (aiSubmitBtn instanceof HTMLButtonElement) {
        aiSubmitBtn.disabled = false;
        aiSubmitBtn.textContent = 'Buat Lapisan AI';
      }
    }
  });

  loadTemplate('emblem');
}

function renderSavedProjects() {
  const container = document.getElementById('savedProjectsList');
  const countEl = document.getElementById('savedProjectsCount');
  if (!container) return;

  if (countEl) countEl.textContent = String(state.savedProjects.length);
  container.innerHTML = '';

  if (!state.currentUser) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = 'Masuk dengan Google untuk menyimpan proyek lapisan SVG Anda.';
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
    loadBtn.addEventListener('click', () => {
      const titleInput = document.getElementById('projectTitleInput');
      if (titleInput instanceof HTMLInputElement) titleInput.value = proj.title || '';
      state.activeSource = proj.source === 'ai' ? 'ai' : 'template';
      state.activePrompt = proj.prompt || '';
      mountSanitizedSvg(proj.svgMarkup || '');
      setStudioFeedback(`Proyek "${proj.title}" dimuat.`, 'success');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'layer-mini-btn';
    delBtn.textContent = 'Hapus';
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
// 9. CONTACT FORM & OWNER-SCOPED INQUIRY HISTORY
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
        if (pair?.error) pair.error.textContent = msg;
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
        setStatus('Pesan Anda berhasil dikirim dan tersimpan di riwayat akun Anda.', 'success');
      } else {
        setStatus(
          `Terima kasih, ${result.sanitized.senderName}. Pesan Anda telah tervalidasi. Masuk dengan Google untuk menyimpan riwayat pesan secara cloud.`,
          'success',
        );
      }
      if (form instanceof HTMLFormElement) form.reset();
    } catch {
      setStatus('Gagal menyimpan pesan. Silakan coba beberapa saat lagi.', 'error');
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

  if (countEl) countEl.textContent = String(state.userInquiries.length);
  container.innerHTML = '';

  if (!state.currentUser) {
    const p = document.createElement('p');
    p.className = 'empty-hint';
    p.textContent = 'Masuk dengan Google agar pesan yang Anda kirim tersimpan otomatis.';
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
// 10. FIREBASE AUTHENTICATION & WHATSAPP LIVE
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
    state.isAdmin = Boolean(user && isAdminEmail(user.email, user.emailVerified));

    if (signedOutBox) signedOutBox.hidden = Boolean(user);
    if (signedInBox) signedInBox.hidden = !user;

    renderAdminAuthState();

    if (user) {
      if (nameEl) nameEl.textContent = user.displayName || 'Anggota OB-DPR';
      if (avatarEl instanceof HTMLImageElement && user.photoURL) {
        avatarEl.src = user.photoURL;
      }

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
          renderBookmarkCounters();
          renderPublicArticles();
        }
      } catch (error) {
        console.error('Failed to sync profile:', error);
      }

      const tasks = [refreshCloudProjects(), refreshUserInquiries()];
      if (state.isAdmin) {
        tasks.push(refreshAdminArticles());
      }
      await Promise.all(tasks);
    } else {
      state.savedProjects = [];
      state.userInquiries = [];
      state.adminArticles = [];
      renderSavedProjects();
      renderUserInquiries();
      renderAdminArticlesList();
    }
  });
}

function initWhatsAppLive() {
  const url = buildWhatsAppUrl(WHATSAPP_CONFIG.phoneNumber, WHATSAPP_CONFIG.defaultMessage);
  document.querySelectorAll('[data-whatsapp-link]').forEach((link) => {
    if (link instanceof HTMLAnchorElement) {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
  });
}

// ============================================================================
// 11. LENCANNA-INSPIRED INTRO CURTAIN, || CURTAIN MENU & KINETIC HERO SLIDER
// ============================================================================

function initIntroCurtain() {
  const curtain = document.getElementById('introCurtain');
  if (!curtain) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    curtain.remove();
    return;
  }
  window.setTimeout(() => {
    curtain.classList.add('is-done');
    window.setTimeout(() => {
      curtain.hidden = true;
    }, 800);
  }, 620);
}

function initCurtainMenu() {
  const trigger = document.getElementById('edgeMenuTrigger');
  const menu = document.getElementById('curtainMenu');
  const closeBtn = document.getElementById('curtainCloseBtn');
  if (!trigger || !menu) return;

  let prevFocus = null;
  function setOpen(open) {
    menu.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) {
      prevFocus = document.activeElement;
      closeBtn?.focus();
    } else if (prevFocus instanceof HTMLElement) {
      prevFocus.focus();
    }
  }

  trigger.addEventListener('click', () => setOpen(true));
  closeBtn?.addEventListener('click', () => setOpen(false));
  menu.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false));
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      setOpen(false);
    }
  });
}

function renderSplitHeadline(headingEl, lines, animate) {
  if (!headingEl) return;
  const fullText = lines.map((item) => item.text).join(' ');
  headingEl.setAttribute('aria-label', fullText);
  headingEl.classList.remove('is-animating');
  headingEl.textContent = '';

  let charIndex = 0;
  lines.forEach((lineObj) => {
    const lineSpan = document.createElement('span');
    lineSpan.className = 'hero-line';
    const contentHost = lineObj.em ? document.createElement('em') : lineSpan;

    const words = lineObj.text.split(' ');
    words.forEach((word, wIdx) => {
      const wordWrap = document.createElement('span');
      wordWrap.style.display = 'inline-block';
      wordWrap.style.whiteSpace = 'nowrap';

      for (const ch of word) {
        const mask = document.createElement('span');
        mask.className = 'hero-char-mask';
        mask.setAttribute('aria-hidden', 'true');

        const glyph = document.createElement('span');
        glyph.className = 'hero-char-glyph';
        glyph.style.setProperty('--char-i', String(charIndex));
        if (!animate) {
          glyph.style.transform = 'none';
          glyph.style.opacity = '1';
        }
        glyph.textContent = ch;
        mask.appendChild(glyph);
        wordWrap.appendChild(mask);
        charIndex += 1;
      }

      contentHost.appendChild(wordWrap);
      if (wIdx < words.length - 1) {
        contentHost.appendChild(document.createTextNode(' '));
      }
    });

    if (lineObj.em) {
      lineSpan.appendChild(contentHost);
    }
    headingEl.appendChild(lineSpan);
  });

  if (animate) {
    // Force reflow so staggered CSS character wave restarts cleanly
    void headingEl.offsetWidth;
    headingEl.classList.add('is-animating');
  }
}

function initKineticTextScroll() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;

  const driftTrack = document.querySelector('[data-scroll-drift]');
  const numerals = Array.from(document.querySelectorAll('.split-numeral'));
  if (!driftTrack && numerals.length === 0) return;

  let rafId = 0;

  function update() {
    rafId = 0;
    const vh = window.innerHeight || 900;

    if (driftTrack) {
      const rect = driftTrack.getBoundingClientRect();
      if (rect.bottom > -100 && rect.top < vh + 100) {
        const progress = (vh - rect.top) / (vh + rect.height);
        const shift = Math.round((0.5 - progress) * 280 - 90);
        driftTrack.style.setProperty('--drift-x', `${shift}px`);
      }
    }

    if (window.innerWidth > 900) {
      numerals.forEach((num) => {
        const row = num.parentElement;
        if (!row) return;
        const rect = row.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < vh) {
          const progress = (vh * 0.5 - (rect.top + rect.height * 0.5)) / vh;
          const shiftY = Math.round(progress * 38);
          num.style.setProperty('--num-shift', `${shiftY}px`);
        }
      });
    }
  }

  function onScroll() {
    if (!rafId) {
      rafId = window.requestAnimationFrame(update);
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
}

function initHeroSlider() {
  const slides = Array.from(document.querySelectorAll('[data-hero-slide]'));
  const headingEl = document.getElementById('hero-heading');
  const counterEl = document.getElementById('heroSlideCounter');
  const captionEl = document.getElementById('heroSlideCaption');
  const progressBar = document.getElementById('heroSlideProgressBar');
  const prevBtn = document.getElementById('heroPrevBtn');
  const nextBtn = document.getElementById('heroNextBtn');
  const heroSection = document.getElementById('home');

  if (slides.length === 0) return;

  const slideHeadlines = [
    [
      { text: 'Ngobrol Santai,', em: false },
      { text: 'Informasi Tetap', em: false },
      { text: 'Terpercaya & Aktual', em: true },
    ],
    [
      { text: 'Dari Pinggiran,', em: false },
      { text: 'Untuk Semua', em: false },
      { text: 'Kalangan Warga', em: true },
    ],
    [
      { text: 'Mendengar, Berbagi', em: false },
      { text: '& Menyampaikan', em: false },
      { text: 'Kabar Bermakna', em: true },
    ],
  ];

  const captions = [
    'OB-DPR adalah Obrolan Banser Daerah Pinggiran Rel, obrolan ringan tentang keseharian masyarakat yang terpercaya dan aktual.',
    'Menyajikan informasi kehidupan sosial, diskusi warga, dan cerita lingkungan dengan bahasa yang santai dan mudah dipahami.',
    'Ruang mendengar, berbagi, dan merawat komunikasi positif dari pinggiran untuk semua kalangan.',
  ];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let activeIndex = 0;
  let timerId = 0;
  let isPaused = false;

  function restartProgress() {
    if (!progressBar) return;
    progressBar.classList.remove('is-running');
    void progressBar.offsetWidth;
    if (!reducedMotion && !isPaused) {
      progressBar.classList.add('is-running');
    }
  }

  function showSlide(nextIdx) {
    activeIndex = (nextIdx + slides.length) % slides.length;
    slides.forEach((slide, idx) => {
      slide.classList.toggle('is-active', idx === activeIndex);
    });
    renderSplitHeadline(
      headingEl,
      slideHeadlines[activeIndex] || slideHeadlines[0],
      !reducedMotion,
    );
    if (counterEl) {
      counterEl.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    }
    if (captionEl) {
      captionEl.classList.remove('is-caption-entering');
      captionEl.textContent = captions[activeIndex] || captions[0];
      if (!reducedMotion) {
        void captionEl.offsetWidth;
        captionEl.classList.add('is-caption-entering');
      }
    }
    restartProgress();
  }

  function scheduleNext() {
    window.clearInterval(timerId);
    if (reducedMotion || isPaused) return;
    timerId = window.setInterval(() => {
      if (window.location.hash !== '#admin') {
        showSlide(activeIndex + 1);
      }
    }, 6500);
  }

  prevBtn?.addEventListener('click', () => {
    showSlide(activeIndex - 1);
    scheduleNext();
  });
  nextBtn?.addEventListener('click', () => {
    showSlide(activeIndex + 1);
    scheduleNext();
  });
  heroSection?.addEventListener('mouseenter', () => {
    isPaused = true;
    window.clearInterval(timerId);
    progressBar?.classList.remove('is-running');
  });
  heroSection?.addEventListener('mouseleave', () => {
    isPaused = false;
    restartProgress();
    scheduleNext();
  });

  showSlide(0);
  scheduleNext();
}

// ============================================================================
// BOOTSTRAP
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  const yearEl = document.getElementById('currentYear');
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  initIntroCurtain();
  initSeoAndMasthead();
  renderBookmarkCounters();
  initNavigation();
  initCurtainMenu();
  initHeroSlider();
  initKineticTextScroll();
  initEditorialCursor();
  initRouteNavigation();
  initScrollReveal();
  initArticleReaderModal();
  initEditorialPolicyModal();
  initPublicArticleFilters();
  initAdminCms();
  initGalleryLightbox();
  initSvgStudio();
  initContactForm();
  initWhatsAppLive();
  initFirebaseAuth();
  refreshPublicArticles();
});
