import { onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import {
  collection, deleteDoc, doc, getDocsFromServer, limit, orderBy, query,
  runTransaction, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { buildScoreView, isStaffCode } from "./score-data.mjs";
import { access, ADMIN_EMAIL, archiveRef, auth, boardRef, db, profileRef, provider, verifiedGoogleEmail } from "./score-firebase.mjs";

const elements = Object.fromEntries([
  "loginPanel", "login", "logout", "status", "management",
  "accessForm", "roster", "publish", "archiveForm", "archiveFiles", "adminStatus"
].map(id => [id, document.getElementById(id)]));
let generation = 0;
let userIsAdmin = false;

function status(message) {
  elements.status.textContent = message;
}

function errorMessage(error, fallback) {
  if (error?.code === "permission-denied") return "この操作を行う権限を確認できません。";
  return error instanceof InputError ? error.message : fallback;
}

class InputError extends Error {}

async function loadRoster() {
  const current = await getDocsFromServer(access);
  return current.docs.map(item => ({ email: item.id, ...item.data() }))
    .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode) || a.email.localeCompare(b.email));
}

function paintRoster(roster) {
  elements.roster.replaceChildren(...roster.map(({email, employeeCode: code}) => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = code + "　" + email;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "解除";
    button.setAttribute("aria-label", code + "の閲覧登録を解除");
    button.addEventListener("click", () => adminAction(button, async () => {
      if (!window.confirm(code + " の閲覧登録を解除しますか？")) return "登録を保持しました。";
      await deleteDoc(doc(access, email));
      await refresh();
      return "閲覧登録を解除しました。";
    }));
    item.append(label, button);
    return item;
  }));
  if (!roster.length) elements.roster.textContent = "登録されたスタッフはまだいません。";
}

async function refresh() {
  const token = ++generation;
  const user = auth.currentUser;
  userIsAdmin = false;
  elements.loginPanel.hidden = Boolean(user);
  elements.logout.hidden = !user;
  elements.management.hidden = true;
  elements.roster.replaceChildren();
  status("");
  if (!user) return;
  status("管理者権限を確認しています…");
  try {
    const email = await verifiedGoogleEmail(user);
    if (token !== generation) return;
    if (email !== ADMIN_EMAIL) {
      status("成績管理は管理者のGoogleアカウントで開いてください。");
      return;
    }
    const accounts = await loadRoster();
    if (token !== generation) return;
    userIsAdmin = true;
    paintRoster(accounts);
    elements.management.hidden = false;
    status("");
  } catch (error) {
    if (token === generation) status(errorMessage(error, "管理画面を読み込めませんでした。"));
  }
}

async function adminAction(button, perform) {
  const user = auth.currentUser;
  if (!userIsAdmin || !user) return;
  button.disabled = true;
  elements.adminStatus.textContent = "処理中…";
  try {
    const message = await perform();
    if (auth.currentUser === user) elements.adminStatus.textContent = message;
  } catch (error) {
    if (auth.currentUser === user) elements.adminStatus.textContent =
      errorMessage(error, "更新できませんでした。接続を確認して再度お試しください。");
  } finally {
    button.disabled = false;
  }
}

async function publishScores() {
  const [history, accounts] = await Promise.all([
    getDocsFromServer(query(collection(db, "roleplayResults"), orderBy("createdAt", "desc"), limit(500))),
    loadRoster()
  ]);
  const records = history.docs.map(item => item.data());
  // Reverse the database order so equal completion times stay oldest-first.
  records.reverse();
  const revision = crypto.randomUUID();
  const {board, profiles} = buildScoreView(records, accounts.map(item => item.employeeCode), revision);
  if (profiles.size > 498) throw new InputError("1回の更新で処理できる登録スタッフ数を超えています。");
  const batch = writeBatch(db);
  batch.set(boardRef, {...board, publishedAt: serverTimestamp()});
  for (const [code, profile] of profiles) batch.set(profileRef(code), profile);
  await batch.commit();
  return "ランキングと個人票を更新しました（採点 " + board.scenarios.reduce((total, row) => total + row.attempts, 0) + "回）。";
}

function encodePdf(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}

async function uploadPastReports(files) {
  const accounts = await loadRoster();
  const codes = new Set(accounts.map(item => item.employeeCode));
  const seen = new Set();
  const batch = writeBatch(db);
  let total = 0;
  for (const file of files) {
    const code = file.name.match(/^個人票_([0-9]{6})\.pdf$/i)?.[1];
    if (!codes.has(code) || seen.has(code)) throw new InputError("登録済みスタッフの「個人票_社員コード.pdf」を1人につき1枚選択してください。");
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

elements.login.addEventListener("click", async () => {
  elements.login.disabled = true;
  try {
    await signInWithPopup(auth, provider);
  } catch {
    status("Googleログインを完了できませんでした。もう一度お試しください。");
  } finally {
    elements.login.disabled = false;
  }
});

elements.logout.addEventListener("click", () => signOut(auth).catch(() => status("ログアウトできませんでした。")));

elements.accessForm.addEventListener("submit", event => {
  event.preventDefault();
  const fields = new FormData(elements.accessForm);
  const email = String(fields.get("email")).trim().toLowerCase();
  const employeeCode = String(fields.get("code")).trim();
  adminAction(event.submitter, async () => {
    if (!isStaffCode(employeeCode) || !/^[^/@\s]+@[^/@\s]+\.[^/@\s]+$/.test(email)) {
      throw new InputError("スタッフの6桁の社員コードとGoogleメールを入力してください。");
    }
    const ref = doc(access, email);
    await runTransaction(db, async transaction => {
      const existing = await transaction.get(ref);
      if (existing.exists() && existing.data().employeeCode !== employeeCode) {
        throw new InputError("このメールは別の社員コードに登録済みです。該当する登録を解除してから追加してください。");
      }
      transaction.set(ref, {employeeCode});
    });
    elements.accessForm.reset();
    await refresh();
    return "閲覧先を登録しました。新しいスタッフの個人票は「最新の成績を反映する」で更新できます。";
  });
});
elements.publish.addEventListener("click", () => adminAction(elements.publish, publishScores));
elements.archiveForm.addEventListener("submit", event => {
  event.preventDefault();
  adminAction(event.submitter, () => uploadPastReports([...elements.archiveFiles.files]));
});

onAuthStateChanged(auth, () => {
  elements.adminStatus.textContent = "";
  refresh();
});
