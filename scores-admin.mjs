import { onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import {
  collection, getDocFromServer, getDocsFromServer, limit, orderBy, query, serverTimestamp, setDoc, writeBatch
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { scoreRequest } from "./score-api.mjs";
import { buildScoreView, isStaffCode } from "./score-data.mjs";
import { ADMIN_EMAIL, archiveRef, auth, boardRef, db, provider, verifiedGoogleEmail } from "./score-firebase.mjs";

const elements = Object.fromEntries([
  "loginPanel", "login", "logout", "status", "management", "publish", "adminStatus",
  "archiveForm", "archiveFiles", "archiveOpenForm", "archiveCode", "archiveStatus"
].map(id => [id, document.getElementById(id)]));

let generation = 0;
let userIsAdmin = false;
let archiveUrl = null;

function clearArchive() {
  if (archiveUrl) URL.revokeObjectURL(archiveUrl);
  archiveUrl = null;
  elements.archiveStatus.replaceChildren();
}

async function refreshIdentity(user) {
  const token = ++generation;
  userIsAdmin = false;
  clearArchive();
  elements.adminStatus.textContent = "";
  elements.loginPanel.hidden = Boolean(user);
  elements.logout.hidden = !user;
  elements.management.hidden = true;
  elements.status.textContent = "";
  if (!user) return;
  try {
    const email = await verifiedGoogleEmail(user);
    if (token !== generation) return;
    userIsAdmin = email === ADMIN_EMAIL;
    elements.management.hidden = !userIsAdmin;
    if (!userIsAdmin) elements.status.textContent = "成績管理は管理者のGoogleアカウントで開いてください。";
  } catch {
    if (token === generation) elements.status.textContent = "管理者権限を確認できませんでした。";
  }
}

class InputError extends Error {}

async function adminAction(button, status, perform) {
  const user = auth.currentUser;
  if (!userIsAdmin || !user) return;
  button.disabled = true;
  status.textContent = "処理中…";
  try {
    const result = await perform(user);
    if (auth.currentUser === user) {
      if (typeof result === "string") status.textContent = result;
      else status.replaceChildren(result);
    }
  } catch (error) {
    if (auth.currentUser !== user) return;
    status.textContent = error instanceof InputError ? error.message
      : "操作を完了できませんでした。接続を確認して再度お試しください。";
  } finally {
    button.disabled = false;
  }
}

async function publishScores(user) {
  const history = await getDocsFromServer(query(collection(db, "roleplayResults"), orderBy("createdAt", "desc"), limit(500)));
  // Reverse the database order so equal completion times stay oldest-first.
  const records = history.docs.map(item => item.data()).reverse();
  const {board, profiles} = buildScoreView(records, null, crypto.randomUUID());
  await scoreRequest("publish", {board, profiles:Object.fromEntries(profiles)}, await user.getIdToken());
  const total = board.scenarios.reduce((sum, scenario) => sum + scenario.attempts, 0);
  const message = "ランキングと個人票を更新しました（採点 " + total + "回、個人票 " + profiles.size + "人分）。";
  try {
    await setDoc(boardRef, {...board, publishedAt:serverTimestamp()});
  } catch {
    return message + " ランキングの予備データを更新できませんでした。";
  }
  return message;
}

function encodePdf(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

async function uploadPastReports(files) {
  const seen = new Set();
  const batch = writeBatch(db);
  let total = 0;
  for (const file of files) {
    const code = file.name.match(/^個人票_([0-9]{6})\.pdf$/i)?.[1];
    if (!isStaffCode(code) || seen.has(code)) throw new InputError("「個人票_社員コード.pdf」を1人につき1枚選択してください。");
    if (file.size < 8 || file.size > 600000) throw new InputError("各PDFの上限は600KBです。");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new InputError("PDFとして開けるファイルを選択してください。");
    const pdf = encodePdf(bytes);
    total += pdf.length;
    if (total > 8000000 || files.length > 20) throw new InputError("一度に登録できるのは20件までです。分けて登録してください。");
    seen.add(code);
    batch.set(archiveRef(code), {pdf, uploadedAt: serverTimestamp()});
  }
  if (!seen.size) throw new InputError("PDFを選択してください。");
  await batch.commit();
  elements.archiveForm.reset();
  return seen.size + "人分の前回の成績表を登録しました。";
}
async function openArchive(user) {
  const code = elements.archiveCode.value.trim();
  if (!isStaffCode(code)) throw new InputError("6桁の社員コードを入力してください。");
  const archived = await getDocFromServer(archiveRef(code));
  if (auth.currentUser !== user) return "";
  if (!archived.exists()) return "この社員コードで保管されたPDFはありません。";
  const file = Uint8Array.from(atob(archived.data().pdf), character => character.charCodeAt(0));
  archiveUrl = URL.createObjectURL(new Blob([file], {type:"application/pdf"}));
  const link = document.createElement("a");
  link.href = archiveUrl;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "保管済みPDFを表示・印刷 ↗";
  return link;
}

elements.login.addEventListener("click", async () => {
  elements.login.disabled = true;
  try {
    await signInWithPopup(auth, provider);
  } catch {
    elements.status.textContent = "Googleログインを完了できませんでした。もう一度お試しください。";
  } finally {
    elements.login.disabled = false;
  }
});
elements.logout.addEventListener("click", () => signOut(auth).catch(() => {
  elements.status.textContent = "ログアウトできませんでした。";
}));
elements.publish.addEventListener("click", () => adminAction(elements.publish, elements.adminStatus, publishScores));
elements.archiveForm.addEventListener("submit", event => {
  event.preventDefault();
  clearArchive();
  void adminAction(event.submitter, elements.archiveStatus, () => uploadPastReports([...elements.archiveFiles.files]));
});
elements.archiveOpenForm.addEventListener("submit", event => {
  event.preventDefault();
  clearArchive();
  void adminAction(event.submitter, elements.archiveStatus, openArchive);
});
window.addEventListener("pagehide", clearArchive);
onAuthStateChanged(auth, refreshIdentity);
