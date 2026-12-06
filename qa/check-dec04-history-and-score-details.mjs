import assert from "node:assert/strict";
import fs from "node:fs";
import { session } from "./check-inspection-llm-selection.mjs";

const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const pickup = "vehicle-inspection-pickup-delivery";
const inspection = "vehicle-inspection-phone-followup";
const monthly = "service-12month-visit-promotion";

function open(scenario, mode = "rule-only", variant = 1) {
  const run = session(scenario, async (request) => {
    if (mode === "unavailable") throw Error("offline");
    const expectedAction = /トヨペット/.test(request.text) ? "inspection_pickup_choice"
      : /今お話している|ご希望の日とか/.test(request.text) ? "inspection_contact" : "";
    const candidate = request.candidates.find(({ action }) => action === expectedAction);
    if (!candidate) return { id: "rule" };
    const topic = candidate.action === "inspection_contact" ? "contact" : "waiting";
    const answerTarget = run.run(`inspectionLastQuestionClause(${JSON.stringify(request.text)})`);
    return { id: candidate.id, kind: "question", topic, evidence: answerTarget, answerTarget };
  });
  run.run(app.slice(app.indexOf("function addMessage("), app.indexOf("function renderConversation(")));
  run.run(`renderConversation = () => {}; startSpeechInputAfterCustomer = () => {};
    interactionDelayMs = () => 0; finishRoleplay = () => { state.ended = true; };
    state.variantSeed = ${variant};`);
  if (mode === "rule-only") run.run("window.ROLEPLAY_INTENT_ASSIST.enabled = () => false;");
  return run;
}

function reply(run, id) {
  const actual = run.run("state.transcript.at(-1)");
  assert.equal(actual.audioId, id, actual.text);
  assert.equal(actual.text, run.run(`audioIndex.get(${JSON.stringify(id)}).text`));
  assert.ok(fs.existsSync(new URL(`../${run.run(`audioPath(${JSON.stringify(id)})`)}`, import.meta.url)));
  assert.ok(!actual.emergencyAudio);
}

for (const mode of ["rule-only", "selection", "unavailable"]) {
  const afternoon = open(monthly, mode);
  afternoon.run(`state.currentState = "VISIT_PROPOSAL"; state.pickupReason = "work"; state.currentObjection = "work";
    state.pickupRequested = true; state.serviceTimeExplained = true;
    state.transcript.push({ role: "customer", text: audioIndex.get("objectionWork03").text, audioId: "objectionWork03" });`);
  await afternoon.say("土日の夕方でもよろしいでしょうか？");
  assert.equal(afternoon.run("state.currentState"), "ALTERNATIVE_PROPOSAL");
  await afternoon.say("12月の5日土曜日の午前中10時ぐらいはいかがでしょうか？");
  reply(afternoon, "objectionWork03");
  assert.equal(afternoon.run("state.appointmentTimeConfirmed"), false);
  assert.equal(afternoon.run("state.appointmentTime"), null);
  afternoon.run('state.currentState = "APPOINTMENT_CONFIRMATION";');
  await afternoon.say("午前10時しか空いておりませんが、いかがでしょうか？");
  reply(afternoon, "objectionWork03");
  await afternoon.say("午前中10時か午後4時はいかがでしょうか？");
  reply(afternoon, "appointmentLaterTime");
  assert.equal(afternoon.run("state.appointmentTime"), "16時");
  assert.equal(afternoon.run("state.currentState"), "VISIT_GUIDANCE");

  const unclear = open(monthly, mode);
  unclear.run('state.currentState = "ALTERNATIVE_PROPOSAL"; state.pickupRequested = true;');
  await unclear.say("今週の。ええと5日の土曜日。十字が開いておりますが、いかがでしょうか？");
  reply(unclear, "appointmentTimeRepeat");
  assert.equal(unclear.run("state.appointmentTimeConfirmed"), false);
  await unclear.say("午前中の10時空いております");
  reply(unclear, "appointmentSingleTime");
  assert.equal(unclear.run("state.appointmentTime"), "10時");

  const store = open(pickup, mode);
  store.run('state.inspectionPickupActive = true; state.inspectionPickupReason = "distance"; state.inspectionPickupPhase = "proposal";');
  await store.say("近くに。トヨペット本店とあるのですが、そちらの方へのご入庫は可能でしょうか？");
  reply(store, "inspection_pickup_visit_agreement");
  assert.equal(store.run("state.inspectionPickupOutcome"), "visit");
  assert.equal(store.run("inspectionVisitStoreSelection().name"), "トヨペット本店");

  const unnamed = open(pickup, mode, 3);
  unnamed.run('state.inspectionPickupActive = true; state.inspectionPickupReason = "distance"; state.inspectionPickupPhase = "proposal";');
  await unnamed.say("近くの店舗へのご来店はいかがでしょうか？");
  reply(unnamed, "inspection_nearby_store_question_customer");
  await unnamed.say("トヨペット本店というところが一番近いと思います。");
  reply(unnamed, "inspection_pickup_still_requested");
  assert.equal(unnamed.run("state.inspectionPickupOutcome"), "pickup");
  assert.equal(unnamed.run("inspectionUnansweredQuestions().some(item => item.key === 'store')"), false);

  for (const question of [
    "9月の30日に車検回り帯を迎えるのですが。お酒のお日にちご都合ございますでしょうか。",
    "8月1日以降できますが、佐藤様ご希望の日とかございますか？"
  ]) {
    const dates = open(pickup, mode);
    dates.run("state.scriptStep = 5;");
    await dates.say(question);
    reply(dates, "inspection_day_preference_answer");
    assert.equal(dates.run('inspectionConversationMetricAchieved("asked_availability")'), true);
  }

  const candidate = open(pickup, mode);
  candidate.run("state.scriptStep = 5;");
  await candidate.say("8月29日はいかがでしょうか？");
  reply(candidate, "inspection_appointment_time_missing_retry");
  await candidate.say("はい、お時間9時30分から開いております。");
  reply(candidate, "inspection_appointment_single_time_customer");
  assert.equal(candidate.run("state.inspectionAppointmentCandidate.minute"), 30);
  assert.equal(candidate.run("state.proposedAppointment"), null);

  const contact = open(pickup, mode);
  contact.run('state.proposedAppointment = { month: "9", day: "12", hour: "9", minute: 30 };');
  await contact.say("3日前にですね、車検のええ確認のお電話をさせていただきたいんですが、この今お話しているお電話でよろしかったですか？");
  reply(contact, "inspection_confirmed_reminder_contact_customer");
  assert.equal(contact.run('inspectionConversationMetricAchieved("confirmed_reminder_contact")'), true);
  assert.equal(contact.run('scoreRoleplay().scoreDetails.missedItems.some(item => item.key === "confirmed_reminder_contact")'), false);
}

const contactOnly = open(inspection);
await contactOnly.say("今お話ししているお電話でよろしかったですか？");
reply(contactOnly, "inspection_confirmed_reminder_contact_customer");
assert.equal(contactOnly.run('inspectionConversationMetricAchieved("confirmed_reminder_contact")'), false);

function score(run) {
  const result = JSON.parse(run.run("JSON.stringify(scoreRoleplay())"));
  const { earnedPoints, applicablePoints, baseScore, rawScore, penalties, missedItems, bonus } = result.scoreDetails;
  assert.equal(earnedPoints + missedItems.reduce((sum, item) => sum + item.points, 0), applicablePoints);
  assert.equal(baseScore, Math.round(100 * earnedPoints / applicablePoints));
  assert.equal(rawScore, baseScore + (bonus?.points || 0) - penalties.reduce((sum, item) => sum + item.points, 0));
  assert.equal(result.score, Math.max(0, Math.min(100, rawScore)));
  return result;
}

const check = open(pickup);
check.run(`state.analyses = [{ confirmed_identity: true, introduced_self: true, asked_availability: true }];
  state.transcript.push({ role: "staff", text: "当日は任意保険の保険証券もお持ちください。補償内容を確認させていただきます。" });
  inspectionUnansweredQuestions = () => [{ label: "予定終了時刻" }, { label: "持参物" }];
  state.analyses.push({ scripted: true, blocked: true, stepKey: "explained_available_period" });`);
const checkResult = score(check);
const inspectionDetails = checkResult.scoreDetails;
assert.equal(checkResult.score, 0);
assert.deepEqual(inspectionDetails.penalties.map(item => item.points), [20, 5, 4]);
assert.match(inspectionDetails.penalties.at(-1).detail, /予定終了時刻・持参物/);
assert.equal(inspectionDetails.bonus.points, 2);
assert.equal(inspectionDetails.missedItems.find(item => item.key === "recapped_appointment").points, 5);
assert.ok(!inspectionDetails.missedItems.some(item => item.key.startsWith("pickup_")));
check.run("renderResults(scoreRoleplay());");
assert.equal(check.run("els.scoreDetails.hidden"), false);
assert.match(check.run("els.scorePenalties.innerHTML"), /−5点<\/strong> ガラス・灯火類の損傷を確認していません/);
assert.match(check.run("els.scoreMissedItems.innerHTML"), /配点 5点<\/strong>.*予約復唱/);
assert.match(check.run("els.scoreCalculation.textContent"), /100点換算.*＋ 2点.*− 29点.*→ 0点/);
check.run("resetResults();");
assert.equal(check.run("els.scoreDetails.hidden"), true);

const capped = open(inspection);
capped.run('state.analyses = Array.from({length: 12}, () => ({ scripted: true, blocked: true, stepKey: "explained_available_period" }));');
assert.equal(score(capped).scoreDetails.penalties.find(item => item.label === "案内不足・質問への未回答").points, 20);

const reconfirm = open(monthly);
for (const phrase of ["15分ほど前に。ご来店いただけると助かります。", "15分ぐらい前にええ、来店いただければと思います。"]) {
  assert.equal(reconfirm.run(`serviceVisitGuidance(${JSON.stringify(phrase)}).explained_visit_early_arrival`), true);
}
assert.equal(reconfirm.run('serviceVisitGuidance("15分ほど前に。ご来店いただく必要はありません。").explained_visit_early_arrival'), false);
reconfirm.run(`state.pickupReason = "work"; state.currentState = "VISIT_GUIDANCE"; state.serviceRequestAsked = true;
  state.serviceTimeNeedsReconfirmation = true;
  state.analyses.push({ proposed_weekend: true, pressured_customer: true });`);
const serviceDetails = score(reconfirm).scoreDetails;
assert.deepEqual(serviceDetails.penalties.map(item => item.points), [10]);
assert.match(serviceDetails.missedItems.find(item => item.label === "その他ご用命・気になる点").detail, /^お車で気になる点を確認/);
assert.match(serviceDetails.missedItems.find(item => item.label === "作業時間を説明した").detail, /再案内/);
assert.ok(serviceDetails.missedItems.some(item => item.label === "15分前の来店案内"));
assert.ok(!serviceDetails.missedItems.some(item => item.label === "他店舗などを提案した"));
reconfirm.run("renderResults(scoreRoleplay());");
assert.match(reconfirm.run("els.scorePenalties.innerHTML"), /−10点<\/strong> 来店を強く迫る表現/);
reconfirm.run(`state.serviceTimeNeedsReconfirmation = false; state.vehicleConcernAsked = true;
  state.analyses = [Object.fromEntries(scenario.scoring.map(({key}) => [key, true]))];
  renderResults(scoreRoleplay());`);
assert.equal(score(reconfirm).score, 100);
assert.match(reconfirm.run("els.scorePenalties.innerHTML"), /追加減点はありません/);
assert.match(reconfirm.run("els.scoreMissedItems.innerHTML"), /未達項目はありません/);

console.log("12月2〜3日の履歴再現・返答音声・減点理由と配点・得点計算・明細表示 OK");
