import { initializeApp } from "firebase/app";
import { initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import {firestoreReadMeter} from './firestoreReadMeter';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDc1jISa-wDqV7Rg-84MRbbswHC-EkUuqI",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "test-octopus-5b254.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "test-octopus-5b254",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "test-octopus-5b254.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "433348736212",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:433348736212:web:4a25a3e54a070d0e2b7741"
};

const app = initializeApp(firebaseConfig);
// SDKが検索結果と再開位置を保持し、再読込時も追加・変更・削除を同期する。
// IndexedDBのない環境ではメモリキャッシュへ戻す。
export const db = initializeFirestore(app, {
  localCache: typeof indexedDB === 'undefined' ? memoryLocalCache() : persistentLocalCache({tabManager:persistentMultipleTabManager()}),
});
export const auth = getAuth(app);
onAuthStateChanged(auth,user=>firestoreReadMeter.setActor(user?.uid||''));
