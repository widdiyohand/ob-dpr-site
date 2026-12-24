import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ARTICLE_MEDIA_LIMITS,
  BLUEPRINT_LIMITS,
  MEDIA_REF_PREFIX,
  extractMediaId,
  generateSafeDocId,
  sanitizeMediaFileName,
} from './coreLogic.js';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

/**
 * Structured Firestore error wrapper conforming to FirestoreErrorInfo.
 * @param {unknown} error
 * @param {string} operationType
 * @param {string | null} path
 * @returns {never}
 */
export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

export function subscribeAuthState(callback) {
  return onAuthStateChanged(auth, (user) => {
    callback(user);
  });
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function logOutUser() {
  return signOut(auth);
}

/**
 * Ensures the authenticated user's profile exists in /users/{uid} and returns it.
 * @param {import('firebase/auth').User} user
 */
export async function ensureUserProfile(user) {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || 'Anggota OB-DPR')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.displayNameMax);
  const photoURL = (user.photoURL || '').slice(0, BLUEPRINT_LIMITS.photoUrlMax);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        bookmarkedPrograms: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return { uid: user.uid, displayName, photoURL, bookmarkedPrograms: [] };
    }
    const data = snap.data();
    return {
      uid: data.uid,
      displayName: data.displayName || displayName,
      photoURL: data.photoURL || photoURL,
      bookmarkedPrograms: Array.isArray(data.bookmarkedPrograms) ? data.bookmarkedPrograms : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Updates bookmarkedPrograms array on /users/{uid} via the allowed action branch.
 * @param {string} uid
 * @param {string[]} bookmarkedPrograms
 */
export async function saveUserBookmarks(uid, bookmarkedPrograms) {
  const path = `users/${uid}`;
  const safeBookmarks = bookmarkedPrograms
    .filter((id) => typeof id === 'string' && id.length >= 1 && id.length <= 64)
    .slice(0, BLUEPRINT_LIMITS.bookmarkedProgramsMax);
  try {
    await updateDoc(doc(db, 'users', uid), {
      bookmarkedPrograms: safeBookmarks,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetches signed-in user's saved layered SVG projects (bounded limit).
 * @param {string} uid
 */
export async function listLayerProjects(uid) {
  const path = 'layerProjects';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(12),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Saves a sanitized editable layered SVG project to /layerProjects/{projectId}.
 * @param {string} uid
 * @param {{ title: string, prompt: string, svgMarkup: string, layerCount: number, source: 'template' | 'ai' }} payload
 */
export async function createLayerProject(uid, payload) {
  const projectId = generateSafeDocId('svg');
  const path = `layerProjects/${projectId}`;
  try {
    await setDoc(doc(db, 'layerProjects', projectId), {
      ownerId: uid,
      title: payload.title.slice(0, BLUEPRINT_LIMITS.projectTitleMax),
      prompt: payload.prompt.slice(0, BLUEPRINT_LIMITS.projectPromptMax),
      svgMarkup: payload.svgMarkup.slice(0, BLUEPRINT_LIMITS.svgMarkupMax),
      layerCount: payload.layerCount,
      source: payload.source === 'ai' ? 'ai' : 'template',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return projectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Deletes an owner-scoped layered SVG project.
 * @param {string} projectId
 */
export async function deleteLayerProject(projectId) {
  const path = `layerProjects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'layerProjects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Lists owner-scoped contact inquiries (bounded limit).
 * @param {string} uid
 */
export async function listUserInquiries(uid) {
  const path = 'inquiries';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(15),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Creates a validated ContactInquiry document in /inquiries/{inquiryId}.
 * @param {string} uid
 * @param {{ senderName: string, senderEmail: string, subject: string, message: string }} payload
 */
export async function createUserInquiry(uid, payload) {
  const inquiryId = generateSafeDocId('inq');
  const path = `inquiries/${inquiryId}`;
  try {
    await setDoc(doc(db, 'inquiries', inquiryId), {
      ownerId: uid,
      senderName: payload.senderName.slice(0, BLUEPRINT_LIMITS.senderNameMax),
      senderEmail: payload.senderEmail.slice(0, BLUEPRINT_LIMITS.senderEmailMax),
      subject: payload.subject.slice(0, BLUEPRINT_LIMITS.subjectMax),
      message: payload.message.slice(0, BLUEPRINT_LIMITS.messageMax),
      status: 'submitted',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return inquiryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Transitions a ContactInquiry from 'submitted' to terminal state 'archived'.
 * @param {string} inquiryId
 */
export async function archiveUserInquiry(inquiryId) {
  const path = `inquiries/${inquiryId}`;
  try {
    await updateDoc(doc(db, 'inquiries', inquiryId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Deletes an owner-scoped ContactInquiry document.
 * @param {string} inquiryId
 */
export async function deleteUserInquiry(inquiryId) {
  const path = `inquiries/${inquiryId}`;
  try {
    await deleteDoc(doc(db, 'inquiries', inquiryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// EDITORIAL ARTICLES CRUD (/articles/{articleId})
// ============================================================================

function toTimestampMs(val) {
  if (!val) return 0;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.seconds === 'number') return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  return 0;
}

/**
 * Fetches publicly readable published articles (bounded limit, client-sorted to avoid composite index).
 * @param {number} [maxCount=20]
 */
export async function listPublishedArticles(maxCount = 20) {
  const path = 'articles';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'published'),
      limit(Math.min(50, Math.max(1, maxCount))),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        if (Boolean(b.featured) !== Boolean(a.featured)) return b.featured ? 1 : -1;
        return toTimestampMs(b.publishedAt || b.createdAt) - toTimestampMs(a.publishedAt || a.createdAt);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Admin-only listing of all articles including drafts.
 * @param {number} [maxCount=50]
 */
export async function listAllArticlesForAdmin(maxCount = 50) {
  const path = 'articles';
  try {
    const q = query(
      collection(db, path),
      limit(Math.min(100, Math.max(1, maxCount))),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Admin-only article creation.
 * @param {import('firebase/auth').User} user
 * @param {Record<string, any>} data
 */
export async function createArticle(user, data) {
  const articleId = generateSafeDocId('art');
  const path = `articles/${articleId}`;
  const authorName = (user.displayName || 'Redaksi OB-DPR').trim().slice(0, 120);
  try {
    await setDoc(doc(db, 'articles', articleId), {
      authorId: user.uid,
      authorName,
      title: data.title,
      slug: data.slug,
      category: data.category,
      excerpt: data.excerpt,
      content: data.content,
      coverImageUrl: data.coverImageUrl || '',
      status: data.status === 'published' ? 'published' : 'draft',
      featured: Boolean(data.featured),
      readingTimeMinutes: Math.max(1, Math.min(60, Math.floor(Number(data.readingTimeMinutes || 1)))),
      publishedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return articleId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Admin-only article update preserving immutable authorId & createdAt.
 * @param {string} articleId
 * @param {Record<string, any>} data
 * @param {any} [existingPublishedAt]
 */
export async function updateArticle(articleId, data, existingPublishedAt = null) {
  const path = `articles/${articleId}`;
  try {
    const nextPublishedAt =
      data.status === 'published' && !existingPublishedAt
        ? serverTimestamp()
        : existingPublishedAt || serverTimestamp();

    await updateDoc(doc(db, 'articles', articleId), {
      title: data.title,
      slug: data.slug,
      category: data.category,
      excerpt: data.excerpt,
      content: data.content,
      coverImageUrl: data.coverImageUrl || '',
      status: data.status === 'published' ? 'published' : 'draft',
      featured: Boolean(data.featured),
      readingTimeMinutes: Math.max(1, Math.min(60, Math.floor(Number(data.readingTimeMinutes || 1)))),
      publishedAt: nextPublishedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Admin-only article deletion.
 * @param {string} articleId
 */
export async function deleteArticle(articleId) {
  const path = `articles/${articleId}`;
  try {
    await deleteDoc(doc(db, 'articles', articleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// ARTICLE MEDIA STORAGE (/articleMedia/{mediaId}) — COMPRESSED RASTER PHOTOS
// ============================================================================

const mediaCache = new Map();
const mediaInFlight = new Map();

/**
 * Admin-only upload of a compressed JPEG/WebP image into /articleMedia/{mediaId}.
 * Returns the compact "media:<mediaId>" reference to store in Article.coverImageUrl.
 * @param {import('firebase/auth').User} user
 * @param {{ dataUrl: string, mimeType: 'image/jpeg' | 'image/webp', width: number, height: number, sizeBytes: number, fileName: string }} media
 */
export async function uploadArticleMedia(user, media) {
  const mediaId = generateSafeDocId('med');
  const path = `articleMedia/${mediaId}`;
  const mimeType = media.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const fileName = sanitizeMediaFileName(media.fileName, mimeType);
  const width = Math.max(1, Math.min(2000, Math.round(Number(media.width) || 1)));
  const height = Math.max(1, Math.min(2000, Math.round(Number(media.height) || 1)));
  const sizeBytes = Math.max(1, Math.min(ARTICLE_MEDIA_LIMITS.maxBytes, Math.round(Number(media.sizeBytes) || 1)));

  try {
    await setDoc(doc(db, 'articleMedia', mediaId), {
      ownerId: user.uid,
      mimeType,
      dataUrl: media.dataUrl,
      width,
      height,
      sizeBytes,
      fileName,
      createdAt: serverTimestamp(),
    });
    const refStr = `${MEDIA_REF_PREFIX}${mediaId}`;
    mediaCache.set(mediaId, media.dataUrl);
    return refStr;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Resolves a coverImageUrl ("media:<id>", local path, or https URL) to a renderable image src.
 * Uses an in-memory Map cache so repeat card/modal renders avoid extra Firestore reads.
 * @param {string | null | undefined} coverImageUrl
 */
export async function resolveMediaUrl(coverImageUrl) {
  const value = String(coverImageUrl ?? '').trim();
  if (!value) return '';
  const mediaId = extractMediaId(value);
  if (!mediaId) return value;

  if (mediaCache.has(mediaId)) {
    return mediaCache.get(mediaId);
  }
  if (mediaInFlight.has(mediaId)) {
    return mediaInFlight.get(mediaId);
  }

  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'articleMedia', mediaId));
      if (!snap.exists()) {
        mediaCache.set(mediaId, '');
        return '';
      }
      const dataUrl = typeof snap.data()?.dataUrl === 'string' ? snap.data().dataUrl : '';
      const isSafeRaster = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
      const result = isSafeRaster ? dataUrl : '';
      mediaCache.set(mediaId, result);
      return result;
    } catch (error) {
      console.error('Failed to resolve article media:', mediaId, error);
      return '';
    } finally {
      mediaInFlight.delete(mediaId);
    }
  })();

  mediaInFlight.set(mediaId, promise);
  return promise;
}

/**
 * Admin-only cleanup of an unused /articleMedia/{mediaId} document.
 * @param {string} mediaId
 */
export async function deleteArticleMedia(mediaId) {
  if (!mediaId || !ARTICLE_MEDIA_LIMITS.mediaIdPattern.test(mediaId)) return;
  const path = `articleMedia/${mediaId}`;
  try {
    await deleteDoc(doc(db, 'articleMedia', mediaId));
    mediaCache.delete(mediaId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


