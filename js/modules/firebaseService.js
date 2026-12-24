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
import { BLUEPRINT_LIMITS, generateSafeDocId } from './coreLogic.js';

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
