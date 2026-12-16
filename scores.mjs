import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import {
  collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, getFirestore,
  limit, orderBy, query, runTransaction, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

import { buildScoreView, isStaffCode, SCENARIOS } from "./score-data.mjs";
import { periodLabel, renderPersonal, renderPrint, renderRanking } from "./score-view.mjs";

const app = initializeApp({
  apiKey: "AIzaSyDZje28Atsfcmr0ifqlG-l2BAa3i5hjLF0",
  authDomain: "ai-roleplay-editor.firebaseapp.com",
  projectId: "ai-roleplay-editor",
  storageBucket: "ai-roleplay-editor.firebasestorage.app",
  messagingSenderId: "814410694902",
  appId: "1:814410694902:web:b8b6cc60bd2c5674feecd7"
});
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
const ADMIN_EMAIL = "fuchiyama.akinobu@gmail.com";
const byId = id => document.getElementById(id);
const boardRef = doc(db, "roleplayScoreBoard", "current");
const access = collection(db, "roleplayScoreAccess");
const profileRef = code => doc(db, "roleplayScoreProfiles", code);
const archiveRef = code => doc(db, "roleplayScorePrintouts", code);
const dateTime = new Intl.DateTimeFormat("ja-JP", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo"});
const elements = Object.fromEntries([
  "loginPanel", "login", "logout", "status", "dashboard", "scenario", "period", "refresh",
  "ranking", "personalStatus", "report", "print", "pastPrint", "printSheet", "management",
  "accessForm", "roster", "publish", "adminPreviewArea", "adminPreview", "archiveForm", "archiveFiles", "adminStatus"
].map(id => [id, byId(id)]));

let generation = 0;
let userIsAdmin = false;
let employeeCode = null;
let currentBoard = null;
let activeProfile = null;
let roster = [];
let archivedLink = null;
let archivedUrl = null;
let selectedProfileCode = null;

function clearArchiveLink() {
  if (archivedUrl) URL.revokeObjectURL(archivedUrl);
  archivedLink?.remove();
  archivedLink = null;
  archivedUrl = null;
}

function status(message) {
  elements.status.textContent = message;
}

function errorMessage(error, fallback) {
  if (error?.code === "permission-denied") return "この操作を行う権限を確認できません。";
  return error instanceof InputError ? error.message : fallback;
}

class InputError extends Error {}

function option(label, value) {
  const field = document.createElement("option");
  field.textContent = label;
  field.value = value;
  return field;
}

elements.scenario.replaceChildren(...SCENARIOS.map(scenario => option(scenario.name, scenario.key)));

function visibleReport() {
  const scenario = elements.scenario.value;
  return {
    board: currentBoard?.scenarios.find(entry => entry.key === scenario),
    attempt: activeProfile?.scenarios.find(entry => entry.key === scenario)
  };
}

function paint() {
  const {board, attempt} = visibleReport();
  elements.report.replaceChildren();
  elements.printSheet.replaceChildren();
  elements.print.hidden = !attempt?.attempts;
  elements.pastPrint.hidden = !employeeCode || Boolean(archivedLink);
  if (board) {
    renderRanking(elements.ranking, board, activeProfile?.label);
  } else {
    elements.ranking.textContent = "ランキングの更新をお待ちください。";
  }
  elements.period.textContent = currentBoard
    ? periodLabel(currentBoard) + "  ｜  更新 " + dateTime.format(currentBoard.publishedAt.toDate())
    : "成績はまだ反映されていません。";

  if (!employeeCode) {
    elements.personalStatus.textContent = "管理者設定で確認する個人票を選択してください。";
  } else if (!attempt || !board) {
    elements.personalStatus.textContent = "管理者が成績を反映すると個人票を確認できます。";
  } else if (!attempt.attempts) {
    elements.personalStatus.textContent = "このシナリオの採点結果はまだありません。";
  } else {
    elements.personalStatus.textContent = "社員コード " + employeeCode + "  ｜  " + SCENARIOS.find(entry => entry.key === attempt.key).name;
    renderPersonal(elements.report, attempt, board);
  }
}

async function loadRoster() {
  const current = await getDocsFromServer(access);
  return current.docs.map(item => ({ email: item.id, ...item.data() }))
    .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode) || a.email.localeCompare(b.email));
}

function paintRoster() {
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
  elements.adminPreviewArea.hidden = !roster.length;
  elements.adminPreview.replaceChildren(option("スタッフを選ぶ", ""),
    ...roster.map(entry => option(entry.employeeCode, entry.employeeCode)));
  elements.adminPreview.value = employeeCode || "";
}

async function loadScoreView(code, token) {
  // A concurrent publication can land between the two reads. Only display matching revisions.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const [storedBoard, storedProfile] = await Promise.all([
      getDocFromServer(boardRef),
      code ? getDocFromServer(profileRef(code)) : Promise.resolve(null)
    ]);
    if (token !== generation) return;
    const board = storedBoard.data() || null;
    const profile = storedProfile?.data() || null;
    currentBoard = board;
    activeProfile = profile && board?.revision === profile.revision ? profile : null;
    if (!profile || activeProfile) break;
  }
}

async function refresh() {
  const token = ++generation;
  const user = auth.currentUser;
  currentBoard = null;
  activeProfile = null;
  clearArchiveLink();
  elements.dashboard.hidden = true;
  elements.management.hidden = true;
  elements.logout.hidden = !user;
  elements.loginPanel.hidden = Boolean(user);
  elements.ranking.replaceChildren();
  elements.report.replaceChildren();
  elements.printSheet.replaceChildren();
  elements.roster.replaceChildren();
  elements.adminPreview.replaceChildren();
  if (!user) {
    userIsAdmin = false;
    employeeCode = null;
    roster = [];
    status("");
    return;
  }
  status("成績を読み込んでいます…");
  try {
    const identity = await user.getIdTokenResult();
    if (token !== generation) return;
    if (!user.emailVerified || identity.signInProvider !== "google.com") {
      status("確認済みのGoogleアカウントでログインしてください。");
      return;
    }
    const email = user.email.toLowerCase();
    userIsAdmin = email === ADMIN_EMAIL;
    if (userIsAdmin) {
      const accounts = await loadRoster();
      if (token !== generation) return;
      roster = accounts;
      if (!roster.some(item => item.employeeCode === employeeCode)) employeeCode = null;
      paintRoster();
      elements.management.hidden = false;
    } else {
      const allowed = await getDocFromServer(doc(access, email));
      if (token !== generation) return;
      employeeCode = allowed.data()?.employeeCode ?? null;
      if (!isStaffCode(employeeCode)) {
        status("このGoogleアカウントは成績閲覧に登録されていません。管理者に登録を依頼してください。");
        return;
      }
    }
    await loadScoreView(employeeCode, token);
    if (token !== generation) return;
    if (activeProfile && employeeCode !== selectedProfileCode) {
      const recentScenario = activeProfile.scenarios.filter(entry => entry.recent.length)
        .sort((a, b) => b.recent.at(-1).date.localeCompare(a.recent.at(-1).date))[0];
      if (recentScenario) elements.scenario.value = recentScenario.key;
      selectedProfileCode = employeeCode;
    }
    paint();
    elements.dashboard.hidden = false;
    status("");
  } catch (error) {
    if (token === generation) status(errorMessage(error, "成績を読み込めませんでした。ログインし直すか、時間をおいて再度お試しください。"));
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
  await refresh();
  return "最新の成績を反映しました（採点 " + board.scenarios.reduce((total, row) => total + row.attempts, 0) + "回）。";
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
elements.refresh.addEventListener("click", refresh);
elements.scenario.addEventListener("change", paint);
elements.adminPreview.addEventListener("change", () => {
  employeeCode = elements.adminPreview.value || null;
  refresh();
});
elements.print.addEventListener("click", () => {
  if (!employeeCode || !visibleReport().attempt?.attempts) return;
  renderPrint(elements.printSheet, employeeCode, activeProfile, currentBoard, elements.scenario.value);
  window.print();
});
elements.pastPrint.addEventListener("click", async () => {
  const code = employeeCode;
  const token = generation;
  if (!code) return;
  elements.pastPrint.disabled = true;
  clearArchiveLink();
  try {
    const archived = await getDocFromServer(archiveRef(code));
    if (token !== generation) return;
    if (!archived.exists()) {
      status("前回の成績表はまだ登録されていません。");
      return;
    }
    const file = Uint8Array.from(atob(archived.data().pdf), character => character.charCodeAt(0));
    archivedUrl = URL.createObjectURL(new Blob([file], {type: "application/pdf"}));
    archivedLink = document.createElement("a");
    archivedLink.href = archivedUrl;
    archivedLink.className = "button";
    archivedLink.target = "_blank";
    archivedLink.rel = "noopener";
    archivedLink.textContent = "前回のPDFを表示・印刷 ↗";
    elements.pastPrint.after(archivedLink);
    elements.pastPrint.hidden = true;
    archivedLink.focus();
    status("");
  } catch (error) {
    if (token === generation) status(errorMessage(error, "前回の成績表を開けませんでした。"));
  } finally {
    elements.pastPrint.disabled = false;
  }
});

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
window.addEventListener("pagehide", clearArchiveLink);
onAuthStateChanged(auth, () => {
  employeeCode = null;
  selectedProfileCode = null;
  elements.adminStatus.textContent = "";
  refresh();
});
