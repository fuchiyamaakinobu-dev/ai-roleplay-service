import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { collection, doc, getFirestore } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyDZje28Atsfcmr0ifqlG-l2BAa3i5hjLF0",
  authDomain: "ai-roleplay-editor.firebaseapp.com",
  projectId: "ai-roleplay-editor",
  storageBucket: "ai-roleplay-editor.firebasestorage.app",
  messagingSenderId: "814410694902",
  appId: "1:814410694902:web:b8b6cc60bd2c5674feecd7"
});
export const auth = getAuth(app);
export const db = getFirestore(app);
export const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
export const ADMIN_EMAIL = "fuchiyama.akinobu@gmail.com";
export const boardRef = doc(db, "roleplayScoreBoard", "current");
export const access = collection(db, "roleplayScoreAccess");
export const profileRef = code => doc(db, "roleplayScoreProfiles", code);
export const archiveRef = code => doc(db, "roleplayScorePrintouts", code);

export async function verifiedGoogleEmail(user) {
  if (!user?.emailVerified || !user.email) return null;
  const identity = await user.getIdTokenResult();
  return identity.signInProvider === "google.com" ? user.email.toLowerCase() : null;
}
