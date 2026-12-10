"use client";

import { getAnalytics, isSupported, logEvent } from "firebase/analytics";
import { initializeApp, type FirebaseApp, getApps, getApp } from "firebase/app";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";

/**
 * Configuration Firebase de l'application KORA.
 * Les valeurs proviennent des variables d'environnement avec les valeurs du projet
 * "kora-ec976" en repli, afin que l'authentification fonctionne immédiatement.
 */
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "AIzaSyDudkxotYPJ4b2LgN8jddjKFhlx0vX8Sng",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "kora-ec976.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "kora-ec976",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "kora-ec976.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "777037402042",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "1:777037402042:web:1ce3d0b9ddbe3f1b069783",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? "G-FS1FMHGLHP",
};

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;

/** Instance Firebase unique (initialisation paresseuse, sûre côté serveur). */
export function getFirebaseApp(): FirebaseApp {
  if (appInstance) return appInstance;
  appInstance = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  authInstance = getAuth(getFirebaseApp());
  return authInstance;
}

/** Analytics Google (optionnel) : ne jamais faire planter l'application. */
export function initFirebaseAnalytics(): void {
  if (typeof window === "undefined") return;
  void isSupported()
    .then((supported) => {
      if (!supported) return;
      const analytics = getAnalytics(getFirebaseApp());
      logEvent(analytics, "page_view");
    })
    .catch(() => {
      // Analytics indisponible (blocage navigateur, mode privé) : sans impact.
    });
}

export function trackKoraEvent(name: string, params?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  void isSupported()
    .then((supported) => {
      if (!supported) return;
      logEvent(getAnalytics(getFirebaseApp()), name, params);
    })
    .catch(() => undefined);
}

/** Résultat d'une opération d'authentification Firebase côté client. */
export type SocialAuthResult = {
  idToken: string;
  email: string;
  displayName: string;
  photoURL: string | null;
};

function toResult(user: User): SocialAuthResult {
  return {
    idToken: "",
    email: user.email ?? "",
    displayName: user.displayName ?? "",
    photoURL: user.photoURL ?? null,
  };
}

/** Connexion / inscription avec Google (fenêtre popup Firebase). */
export async function signInWithGoogle(): Promise<{ idToken: string; email: string; displayName: string; photoURL: string | null }> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const credential = await signInWithPopup(auth, provider);
  const idToken = await credential.user.getIdToken();
  const result = toResult(credential.user);
  return { ...result, idToken };
}

/** Inscription avec Firebase e-mail / mot de passe. */
export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<{ idToken: string; email: string; displayName: string; photoURL: string | null }> {
  const auth = getFirebaseAuth();
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  const idToken = await credential.user.getIdToken();
  const result = toResult(credential.user);
  return { ...result, idToken };
}

/** Connexion avec Firebase e-mail / mot de passe. */
export async function signInWithEmail(
  email: string,
  password: string,
): Promise<{ idToken: string; email: string; displayName: string; photoURL: string | null }> {
  const auth = getFirebaseAuth();
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const idToken = await credential.user.getIdToken();
  const result = toResult(credential.user);
  return { ...result, idToken };
}

/** Déconnexion Firebase (l'app garde sa propre session côté serveur). */
export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // Déjà déconnecté.
  }
}

export function watchFirebaseAuth(callback: (user: User | null) => void): () => void {
  try {
    return onAuthStateChanged(getFirebaseAuth(), callback);
  } catch {
    return () => undefined;
  }
}
