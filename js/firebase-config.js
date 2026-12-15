// Google login + sync between devices, and phone push reminders.
// Both stay switched OFF while these are null — the app then works exactly as before (progress on this device only).
// Step-by-step setup (all free): docs/FIREBASE_SETUP.md

// From Firebase console → Project settings (gear icon) → General → "Your apps" → Web app → "SDK setup and configuration" → Config.
// Paste the object here, for example:
// export const firebaseConfig = {
//   apiKey: "AIza…", authDomain: "your-project.firebaseapp.com", projectId: "your-project",
//   storageBucket: "your-project.firebasestorage.app", messagingSenderId: "123…", appId: "1:123…:web:abc…"
// };
// (These values are not secret: every web app that uses Firebase shows them. Your data is protected by firestore.rules.)
export const firebaseConfig = null;

// Public VAPID key for phone notifications. Make it with:  python tools/make_vapid_keys.py
// Put the PUBLIC key here (a long text starting with "B…") and the PRIVATE key in the GitHub secret VAPID_PRIVATE_KEY.
export const vapidPublicKey = null;
