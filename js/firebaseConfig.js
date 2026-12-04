/**
 * Firebase configuration and initialization for ONROUTE using the Firebase CDN modular SDK.
 */
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDsYB3x9_eucXokO1PmGsZaNH1Fy5yV2IY",
  authDomain: "onroute-f70cd.firebaseapp.com",
  projectId: "onroute-f70cd",
  storageBucket: "onroute-f70cd.firebasestorage.app",
  messagingSenderId: "719637543514",
  appId: "1:719637543514:web:545f139e8af6b7c247f663"
};

// Initialize Firebase (reuse existing instance if already initialized)
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Expose for classic non-module scripts while preserving ES module exports
window.ONROUTE_FIREBASE = { app, auth, db, firebaseConfig };

export { app, auth, db, firebaseConfig };
