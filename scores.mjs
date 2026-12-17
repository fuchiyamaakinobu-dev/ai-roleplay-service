import { isStaffCode, SCENARIOS } from "./score-data.mjs";
import { scoreRequest } from "./score-api.mjs";
import { periodLabel, renderOverview, renderPersonal, renderPrint, renderRanking } from "./score-view.mjs";

const dateTime = new Intl.DateTimeFormat("ja-JP", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo"});
const elements = Object.fromEntries([
  "scenario", "period", "refresh", "ranking", "overview", "detailForm", "employeeCode", "openDetail",
  "closeDetail", "personalStatus", "report", "print", "pastPrint", "printSheet"
].map(id => [id, document.getElementById(id)]));

let board = null;
let unlocked = null;
let requestNumber = 0;

elements.scenario.replaceChildren(...SCENARIOS.map(({name, key}) => new Option(name, key)));

function selectedScenario() {
  const key = elements.scenario.value;
  const profile = unlocked?.profile;
  return {
    team: board?.scenarios.find(entry => entry.key === key),
    personal: profile?.revision === board?.revision ? profile?.scenarios.find(entry => entry.key === key) : null
  };
}

function paint() {
  const {team, personal} = selectedScenario();
  elements.report.replaceChildren();
  elements.printSheet.replaceChildren();
  elements.print.hidden = !personal?.attempts;
  elements.pastPrint.hidden = !unlocked?.previous;
  elements.closeDetail.hidden = !unlocked;
  if (team) {
    renderRanking(elements.ranking, team, personal && unlocked.profile.label);
    renderOverview(elements.overview, team);
  } else {
    elements.ranking.textContent = "ランキングの更新をお待ちください。";
    elements.overview.textContent = "全体の集計が反映されると表示します。";
  }

  if (!unlocked) return;
  if (!personal) {
    elements.personalStatus.textContent = "公開された成績が更新されました。社員コードを入力して開き直してください。";
  } else if (!personal.attempts) {
    elements.personalStatus.textContent = "このシナリオの採点結果はまだありません。上部で別のシナリオを選べます。";
  } else {
    const scenario = SCENARIOS.find(entry => entry.key === personal.key);
    elements.personalStatus.textContent = "社員コード " + unlocked.code + "  ｜  " + scenario.name + "  ｜  " + unlocked.profile.label;
    renderPersonal(elements.report, personal, team);
  }
}

function setBoard(next) {
  if (!next || (board && Date.parse(next.publishedAt) < Date.parse(board.publishedAt))) return;
  board = next;
  elements.period.textContent = periodLabel(board) + "  ｜  更新 " + dateTime.format(new Date(board.publishedAt));
}

async function existingOverview() {
  const [{getDocFromServer}, {boardRef}] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js"),
    import("./score-firebase.mjs")
  ]);
  const stored = await getDocFromServer(boardRef);
  const data = stored.data();
  if (data?.audience !== "everyone") return null;
  return {...data, publishedAt:data.publishedAt.toDate().toISOString()};
}

async function refreshBoard() {
  elements.refresh.disabled = true;
  try {
    setBoard(await scoreRequest("overview").catch(existingOverview));
    if (!board) elements.period.textContent = "成績はまだ公開されていません。";
  } catch {
    if (!board) elements.period.textContent = "成績を読み込めませんでした。時間をおいて再読み込みしてください。";
  } finally {
    elements.refresh.disabled = false;
    paint();
  }
}

function clearPersonal() {
  unlocked = null;
  elements.personalStatus.textContent = "";
  paint();
}

function activeScenario(profile, preferLatest) {
  const key = elements.scenario.value;
  if (profile.scenarios.some(item => item.key === key && item.attempts)) return key;
  const options = profile.scenarios.filter(item => item.attempts);
  if (preferLatest) options.sort((a, b) => b.recent.at(-1).date.localeCompare(a.recent.at(-1).date));
  return options[0]?.key;
}

async function openPersonal(code, chooseScenario) {
  const token = ++requestNumber;
  clearPersonal();
  elements.openDetail.disabled = true;
  elements.personalStatus.textContent = "成績を読み込んでいます…";
  try {
    const result = await scoreRequest("lookup", {code});
    if (token !== requestNumber) return;
    setBoard(result.board);
    if (chooseScenario) elements.scenario.value = activeScenario(result.profile, true) ?? elements.scenario.value;
    unlocked = {code, profile:result.profile, previous:result.previous};
    paint();
  } catch (error) {
    if (token !== requestNumber) return;
    const messages = {
      no_scores:"この社員コードの採点結果は見つかりませんでした。入力したコードを確認してください。",
      scores_pending:"個人の成績は、管理者が最新の集計を反映すると表示されます。",
      rate_limited:"検索回数が上限に達しました。1分ほど待ってからお試しください。"
    };
    elements.personalStatus.textContent = messages[error?.code]
      ?? "成績を読み込めませんでした。時間をおいて再度お試しください。";
  } finally {
    if (token === requestNumber) elements.openDetail.disabled = false;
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
  if (before && unlocked === before && before.profile.revision !== board?.revision) {
    await openPersonal(before.code, false);
  }
});
elements.closeDetail.addEventListener("click", () => {
  requestNumber += 1;
  clearPersonal();
  elements.detailForm.reset();
  elements.employeeCode.focus();
});
elements.print.addEventListener("click", () => {
  const {personal, team} = selectedScenario();
  if (!unlocked || !personal?.attempts || !team) return;
  renderPrint(elements.printSheet, unlocked.code, unlocked.profile, board, team.key);
  window.print();
});
elements.pastPrint.addEventListener("click", () => {
  const previous = unlocked?.previous;
  if (!previous) return;
  const scenario = activeScenario(previous.profile, true);
  if (!scenario) return;
  renderPrint(elements.printSheet, unlocked.code, previous.profile, previous.board, scenario);
  window.print();
});
void refreshBoard();
