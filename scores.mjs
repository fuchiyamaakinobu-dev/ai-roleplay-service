import { onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { doc, getDocFromServer } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { isStaffCode, SCENARIOS } from "./score-data.mjs";
import { access, ADMIN_EMAIL, archiveRef, auth, boardRef, profileRef, provider, verifiedGoogleEmail } from "./score-firebase.mjs";
import { periodLabel, renderOverview, renderPersonal, renderPrint, renderRanking } from "./score-view.mjs";

const dateTime = new Intl.DateTimeFormat("ja-JP", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo"});
const elements = Object.fromEntries([
  "scenario", "period", "refresh", "ranking", "overview", "detailForm", "employeeCode", "openDetail",
  "logout", "personalStatus", "archiveStatus", "report", "print", "pastPrint", "printSheet"
].map(id => [id, document.getElementById(id)]));

let board = null;
let boardRequest = null;
let personalRequest = 0;
let unlocked = null;
let archiveLink = null;
let archiveUrl = null;

elements.scenario.replaceChildren(...SCENARIOS.map(({name, key}) => new Option(name, key)));

function selectedScenario() {
  const key = elements.scenario.value;
  return {
    team: board?.scenarios.find(entry => entry.key === key),
    personal: unlocked?.profile?.revision === board?.revision
      ? unlocked?.profile?.scenarios.find(entry => entry.key === key) : null
  };
}

function paint() {
  const {team, personal} = selectedScenario();
  elements.report.replaceChildren();
  elements.printSheet.replaceChildren();
  elements.print.hidden = !personal?.attempts || !team;
  elements.pastPrint.hidden = !unlocked || Boolean(archiveLink);
  if (team) {
    renderRanking(elements.ranking, team, personal && unlocked.profile.label);
    renderOverview(elements.overview, team);
  } else {
    elements.ranking.textContent = "ランキングの更新をお待ちください。";
    elements.overview.textContent = "全体の集計が反映されると表示します。";
  }
  if (!unlocked) return;
  if (!personal || !team) {
    elements.personalStatus.textContent = "個人の集計が反映されると、詳細を確認できます。";
  } else if (!personal.attempts) {
    elements.personalStatus.textContent = "このシナリオの採点結果はまだありません。上部で別のシナリオを選べます。";
  } else {
    const scenario = SCENARIOS.find(entry => entry.key === personal.key);
    elements.personalStatus.textContent = "社員コード " + unlocked.code + "  ｜  " + scenario.name + "  ｜  " + unlocked.profile.label;
    renderPersonal(elements.report, personal, team);
  }
}

function refreshBoard() {
  if (boardRequest) return boardRequest;
  elements.refresh.disabled = true;
  boardRequest = getDocFromServer(boardRef).then(snapshot => {
    const data = snapshot.data();
    board = data?.audience === "everyone" ? data : null;
    elements.period.textContent = board
      ? periodLabel(board) + "  ｜  更新 " + dateTime.format(board.publishedAt.toDate())
      : "成績はまだ公開されていません。";
    paint();
  }).catch(error => {
    elements.period.textContent = error?.code === "permission-denied" && !board
      ? "成績はまだ公開されていません。"
      : "成績を読み込めませんでした。時間をおいて再読み込みしてください。";
    paint();
  }).finally(() => {
    boardRequest = null;
    elements.refresh.disabled = false;
  });
  return boardRequest;
}

function clearArchiveLink() {
  if (archiveUrl) URL.revokeObjectURL(archiveUrl);
  archiveLink?.remove();
  archiveLink = null;
  archiveUrl = null;
}

function clearPersonal() {
  unlocked = null;
  clearArchiveLink();
  elements.personalStatus.textContent = "";
  elements.archiveStatus.textContent = "";
  elements.pastPrint.disabled = false;
  paint();
}

async function synchronizedProfile(code) {
  for (let round = 0; round < 2; round += 1) {
    const [snapshot] = await Promise.all([getDocFromServer(profileRef(code)), refreshBoard()]);
    const profile = snapshot.data();
    if (!profile || !board) return null;
    if (profile.revision === board.revision) return profile;
  }
  return null;
}

async function openPersonal(code, chooseScenario) {
  const token = ++personalRequest;
  clearPersonal();
  elements.openDetail.disabled = true;
  elements.personalStatus.textContent = "本人確認と成績の読み込みを行っています…";
  try {
    const user = auth.currentUser ?? (await signInWithPopup(auth, provider)).user;
    const isCurrent = () => token === personalRequest && auth.currentUser?.uid === user.uid;
    const email = await verifiedGoogleEmail(user);
    if (!isCurrent()) return;
    if (!email) {
      elements.personalStatus.textContent = "登録済みのGoogleアカウントでログインしてください。";
      return;
    }
    if (email !== ADMIN_EMAIL) {
      const account = await getDocFromServer(doc(access, email));
      if (!isCurrent()) return;
      if (account.data()?.employeeCode !== code) {
        elements.personalStatus.textContent = "社員コードと登録済みのGoogleアカウントの組み合わせを確認してください。";
        return;
      }
    }

    const profile = await synchronizedProfile(code);
    if (!isCurrent()) return;
    if (chooseScenario && profile && !profile.scenarios.some(item => item.key === elements.scenario.value && item.attempts)) {
      const recent = profile.scenarios.filter(item => item.recent.length)
        .sort((a, b) => b.recent.at(-1).date.localeCompare(a.recent.at(-1).date))[0];
      if (recent) elements.scenario.value = recent.key;
    }
    unlocked = {code, profile, uid: user.uid};
    paint();
  } catch (error) {
    if (token !== personalRequest) return;
    elements.personalStatus.textContent = error?.code === "permission-denied"
      ? "この個人票の閲覧権限を確認できませんでした。"
      : "本人確認または読み込みを完了できませんでした。もう一度お試しください。";
  } finally {
    if (token === personalRequest) elements.openDetail.disabled = false;
  }
}

elements.detailForm.addEventListener("submit", event => {
  event.preventDefault();
  if (elements.openDetail.disabled) return;
  const code = elements.employeeCode.value.normalize("NFKC").trim();
  if (!isStaffCode(code)) {
    clearPersonal();
    elements.personalStatus.textContent = "ご自身の6桁の社員コードを入力してください。";
    return;
  }
  elements.employeeCode.value = code;
  void openPersonal(code, true);
});

elements.scenario.addEventListener("change", paint);
elements.refresh.addEventListener("click", async () => {
  const before = unlocked;
  await refreshBoard();
  if (before && unlocked === before && before.profile?.revision !== board?.revision) {
    await openPersonal(before.code, false);
  }
});
elements.logout.addEventListener("click", async () => {
  personalRequest += 1;
  clearPersonal();
  elements.detailForm.reset();
  elements.openDetail.disabled = true;
  try {
    await signOut(auth);
  } catch {
    elements.personalStatus.textContent = "ログアウトできませんでした。";
  } finally {
    elements.openDetail.disabled = false;
  }
});
elements.print.addEventListener("click", () => {
  const {personal, team} = selectedScenario();
  if (!unlocked || !personal?.attempts || !team) return;
  renderPrint(elements.printSheet, unlocked.code, unlocked.profile, board, team.key);
  window.print();
});
elements.pastPrint.addEventListener("click", async () => {
  const access = unlocked;
  if (!access) return;
  elements.pastPrint.disabled = true;
  try {
    const archived = await getDocFromServer(archiveRef(access.code));
    if (unlocked !== access) return;
    if (!archived.exists()) {
      elements.archiveStatus.textContent = "前回の成績表はまだ登録されていません。";
      return;
    }
    const file = Uint8Array.from(atob(archived.data().pdf), character => character.charCodeAt(0));
    archiveUrl = URL.createObjectURL(new Blob([file], {type: "application/pdf"}));
    archiveLink = document.createElement("a");
    archiveLink.href = archiveUrl;
    archiveLink.className = "button";
    archiveLink.target = "_blank";
    archiveLink.rel = "noopener";
    archiveLink.textContent = "前回のPDFを表示・印刷 ↗";
    elements.pastPrint.after(archiveLink);
    elements.pastPrint.hidden = true;
    archiveLink.focus();
    elements.archiveStatus.textContent = "";
  } catch {
    if (unlocked === access) elements.archiveStatus.textContent = "前回の成績表を開けませんでした。";
  } finally {
    if (unlocked === access) elements.pastPrint.disabled = false;
  }
});

window.addEventListener("pagehide", () => {
  clearArchiveLink();
  if (unlocked) elements.pastPrint.hidden = false;
});
onAuthStateChanged(auth, user => {
  elements.logout.hidden = !user;
  if (unlocked && unlocked.uid !== user?.uid) {
    personalRequest += 1;
    clearPersonal();
    elements.detailForm.reset();
  }
  if (!personalRequest) elements.openDetail.disabled = false;
});
void refreshBoard();
