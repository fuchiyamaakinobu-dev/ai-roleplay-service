import assert from "node:assert/strict";
import fs from "node:fs";
import { session } from "./check-inspection-llm-selection.mjs";

const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const standard = "vehicle-inspection-phone-followup";
const pickup = "vehicle-inspection-pickup-delivery";
const monthly = "service-12month-visit-promotion";
const permission = [
  "ありがとうございます。では、ええ、当日。あ、まず、えっと、このまま、えっとご予約をさせていただきますが、15分程度。お時間まだよろしいでしょうか。",
  "あ、ありがとうございます。では、ええと、このままご予約をさせていただきますが。ええ、十分程度お時間よろしいでしょうか。"
];
const visit = "ありがとうございます。佐藤様、来ていただいて、ええ、代車の方をあの、乗っていただきたいんですが、ご来店の方、お願いできますか？";
const early = "ありがとうございます。では当日でございますが、ええ。ええ、ご来店いただくのはええと10時15分程度。ええ。前にお早めにご来店の方はええお願いしたいと思います。";

function open(scenario, mode) {
  const run = session(scenario, async (request) => {
    if (mode === "unavailable") throw Error("offline");
    if (mode === "selection" && permission.includes(request.text)) {
      const answerTarget = run.run(`inspectionLastQuestionClause(${JSON.stringify(request.text)})`);
      return { id: "inspection_confirmed_booking_time_customer", topic: "consent",
        kind: "question", evidence: answerTarget, answerTarget };
    }
    return { id: "rule" };
  });
  run.run(app.slice(app.indexOf("function addMessage("), app.indexOf("function renderConversation(")));
  run.run("renderConversation = () => {}; startSpeechInputAfterCustomer = () => {}; interactionDelayMs = () => 0;");
  if (mode === "rules") run.run("window.ROLEPLAY_INTENT_ASSIST.enabled = () => false;");
  return run;
}

function reply(run, id) {
  const message = run.run("state.transcript.at(-1)");
  const key = JSON.stringify(id);
  assert.equal(message.audioId, id, message.text);
  assert.equal(message.text, run.run(`audioIndex.get(${key}).text`));
  assert.ok(!message.emergencyAudio);
  const file = run.run(`audioPath(${key})`);
  assert.ok(file && fs.existsSync(new URL(`../${file}`, import.meta.url)), id);
}

for (const mode of ["rules", "held", "selection", "unavailable"]) {
  for (const [index, utterance] of permission.entries()) {
    const phone = open(standard, mode);
    phone.run(index === 0
      ? 'state.scriptStep = 9; state.proposedAppointment = {month:"8", day:"30", hour:"10", minute:0};'
      : "state.scriptStep = 5;");
    await phone.say(utterance);
    reply(phone, "inspection_confirmed_booking_time_customer");
    assert.equal(phone.run("state.proposedAppointment?.day ?? null"), index === 0 ? "30" : null);
    assert.equal(phone.run('inspectionConversationMetricAchieved("confirmed_booking_time")'), true);
  }

  const admission = open(pickup, mode);
  admission.run(`
    state.scriptStep = 5;
    state.inspectionMileageAsked = true;
    state.inspectionMileageVariant = "over60000";
    state.inspectionAppointmentCandidate = {text:"8月22日9時30分", month:"8", day:"22", hour:"9", minute:30};
  `);
  await admission.say(visit);
  reply(admission, "inspection_pickup_request_customer");
  assert.equal(admission.run("state.inspectionPickupPhase"), "reason");
  assert.equal(admission.run("state.inspectionLoanerRequested"), false);
  assert.equal(admission.run("state.inspectionAppointmentCandidate.minute"), 30);
  assert.equal(admission.run("state.proposedAppointment"), null);

  const guidance = open(monthly, mode);
  guidance.run(`
    state.currentState = "VISIT_GUIDANCE";
    state.appointmentDateConfirmed = true;
    state.appointmentTimeConfirmed = true;
    state.appointmentTime = "10時";
  `);
  await guidance.say(early);
  reply(guidance, "acceptedPickup");
  assert.equal(guidance.run("state.analyses.at(-1).explained_visit_early_arrival"), true);
  assert.equal(guidance.run("state.appointmentTime"), "10時");
  assert.equal(guidance.run("state.ended"), false);
}

const controls = open(standard, "rules");
await controls.say("このまま予約のお手続きをしますが、お車の走行距離は何キロでしょうか？");
reply(controls, "inspection_current_mileage_and_duration_customer");
const guidance = open(monthly, "rules");
for (const text of [
  "10時15分頃にご来店をお願いします。",
  "10時15分。前にご来店をお願いします。",
  "15分程度。ええ。前にお電話をいただき、ご来店ください。",
  "115分程度。ええ。前にお早めにご来店ください。",
  "15分程度。ええ。前にご来店いただく必要はありません。"
]) {
  assert.equal(guidance.run(`serviceVisitGuidance(${JSON.stringify(text)}).explained_visit_early_arrival`), false, text);
}

console.log("12月5日の会話再現: 予約手続き時間、代車説明後の来店確認、15分前案内 OK");
