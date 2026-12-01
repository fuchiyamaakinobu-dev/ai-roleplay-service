import assert from "node:assert/strict";
import fs from "node:fs";
import { session } from "./check-inspection-llm-selection.mjs";

const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const pickup = "vehicle-inspection-pickup-delivery";
const monthly = "service-12month-visit-promotion";

function open(scenario, mode) {
  const run = session(scenario, async request => {
    if (mode === "error") throw Error("offline");
    if (mode === "selection") {
      const id = request.candidates.find(candidate =>
        ["inspection_return_confirmation", "inspection_pickup_choice", "inspection_work"].includes(candidate.action))?.id;
      if (id) {
        const answerTarget = run.run("inspectionLastQuestionClause(" + JSON.stringify(request.text) + ")");
        const topic = request.candidates.find(candidate => candidate.id === id).action;
        return {id, kind:"question", topic:topic === "inspection_return_confirmation" ? "return_confirmation" : topic === "inspection_work" ? "work" : "waiting", evidence:answerTarget, answerTarget};
      }
    }
    return { id: "rule" };
  });
  run.run(app.slice(app.indexOf("function addMessage("), app.indexOf("function renderConversation(")));
  run.run("renderConversation = () => {}; startSpeechInputAfterCustomer = () => {}; interactionDelayMs = () => 0; finishRoleplay = () => { state.ended = true; };");
  if (mode === "off") run.run("window.ROLEPLAY_INTENT_ASSIST.enabled = () => false;");
  return run;
}

function reply(run, id) {
  assert.equal(run.run("state.transcript.at(-1).audioId"), id, run.run("state.transcript.at(-1).text"));
  const audioId = JSON.stringify(id);
  assert.equal(run.run("state.transcript.at(-1).text"), run.run("audioIndex.get(" + audioId + ").text"));
  assert.ok(fs.existsSync(new URL("../" + run.run("audioPath(" + audioId + ")"), import.meta.url)), id);
  assert.equal(run.run("Boolean(state.transcript.at(-1).emergencyAudio)"), false);
}

for (const mode of ["off", "held", "error", "selection"]) {
  const later = open(monthly, mode);
  later.run('state.currentState="VISIT_PROPOSAL";state.pickupReason="work";state.currentObjection="work";state.pickupRequested=true;state.serviceTimeExplained=true;');
  await later.say("はい。ええ、土曜日のええ、16時4時からですとご予定が組めるんですが、いかがでしょうか？");
  reply(later, "appointmentSingleTime");
  assert.equal(later.run("state.appointmentTime"), "16時");
  await later.say("斎藤様、今回12カ月点検させていただくんですが、何か今不具合があるとか、そういうところはございませんか？");
  reply(later, "additionalServiceRequest");
  assert.equal(later.run("state.currentState"), "VISIT_GUIDANCE");
  assert.equal(later.run("state.serviceTimeNeedsReconfirmation"), true);
  await later.say("あの16時の時間でお待ちしておりますので、どうぞよろしくお願いいたします。ありがとうございます。");
  reply(later, "closing02");
  assert.equal(later.run("state.ended"), true);

  const options = open(pickup, mode);
  options.run('state.scriptStep=5;state.inspectionMileageAsked=true;state.inspectionMileageVariant="over60000";');
  await options.say("土曜日、日曜日、いいんですね。それでしたら9月の12日か13日いかがですか？");
  reply(options, "inspection_preferred_earlier_date_customer");
  await options.say("はい、9月の12日ですね。佐藤様、9月の12日ですと9時30分から作業できますが、いかがですか？");
  reply(options, "inspection_appointment_single_time_customer");
  assert.equal(options.run("state.inspectionAppointmentCandidate.minute"), 30);
  assert.equal(options.run("state.proposedAppointment"), null);
  options.run('state.inspectionPickupActive=true;state.inspectionPickupPhase="proposal";state.inspectionPickupReason="competitor";');
  await options.say("取りにはお伺いしたいんですが、人手が足りなくてお伺いできない時がありまして。代車の方をご用意させていただくので。で、代車と対応させてもらってもよろしいですか？");
  reply(options, "inspection_pickup_still_requested");
  assert.equal(options.run("state.inspectionLoanerRequested"), false);
  assert.equal(options.run("state.inspectionPickupActive"), true);
  await options.say("わかりました。それでは、引き取りはどちらまでお伺いすればよろしいですか？");
  reply(options, "inspection_pickup_location_customer");
  assert.equal(options.run("state.inspectionPickupOutcome"), "pickup");
  assert.equal(options.run("state.proposedAppointment"), null);

  const returnTime = open(pickup, mode);
  returnTime.run('state.inspectionMileageAsked=true;state.inspectionPickupOutcome="pickup";state.inspectionPickupPhase="location";state.inspectionPickupActive=true;');
  await returnTime.say("かしこまりました。では、9月の17日朝10時にご自宅の方にお伺いしてもよろしいですか？");
  assert.equal(returnTime.run("state.proposedAppointment.hour"), "10");
  assert.equal(returnTime.run('inspectionConversationMetricAchieved("pickup_next_action")'), true);
  await returnTime.say("で、聞き取りの場合は一日お預かりできればと思いますので、その日の。5時にお渡しする形でよろしいでしょうか。");
  reply(returnTime, "inspection_explained_lock_and_arrival_customer");
  assert.equal(returnTime.run("state.proposedAppointment.hour"), "10");
  assert.match(returnTime.run("state.pickupAudioMemory.returnSchedule.text"), /5時にお渡し/);

  const daysOff = open(pickup, mode);
  daysOff.run("state.scriptStep=5;");
  await daysOff.say("土日ですね。佐藤さんは土日はお休みでございますか？");
  reply(daysOff, "inspection_day_preference_answer");
  daysOff.run('state.inspectionPickupActive=true;state.inspectionPickupPhase="proposal";state.inspectionPickupReason="work";state.variantSeed=1;');
  await daysOff.say("土曜日もお仕事なんですね。大変ですね。もしよろしければお休みの日、教えていただければその日でもよろしいんですが、いかがですか？");
  reply(daysOff, "inspection_day_preference_answer");
  assert.equal(daysOff.run("state.inspectionPickupActive"), true);
  daysOff.run('state.inspectionPickupActive=false;state.inspectionPickupOutcome="visit";state.inspectionPickupPhase="resolved";state.scriptStep=7;');
  await daysOff.say("ありがとうございます。それでは佐藤様9月12日。9時30分のご予約になってます。申し訳ございません。その日手続き等ございますので、15分ほど前にご来店ください。");
  assert.equal(daysOff.run("state.proposedAppointment.minute"), 30);
  await daysOff.say("はい。それでは9月12日お待ちしております。本日はヤリスの車検のご予約ありがとうございました。お電話失礼いたします。");
  reply(daysOff, "inspection_closed_politely_customer");

  const work = open(pickup, mode);
  work.run("state.scriptStep=5;");
  await work.say("ございます。何か追加で整備したいところとかございますか？");
  reply(work, "inspection_asked_vehicle_concerns_customer");
  await work.say("ほかに追加で整備したいところはございますか？");
  reply(work, "inspection_additional_service_none_customer");
}

const controls = open(monthly, "off");
assert.equal(controls.run('extractScheduleTimeOptions("16時か4時").join()'), "16時,4時");
assert.equal(controls.run('extractScheduleTimeOptions("16時4時").join()'), "16時");
const booking = open(pickup, "off");
assert.equal(booking.run('inspectionAppointmentProposalMatch("9月12日と9月13日の9時半")'), null);
assert.equal(booking.run('inspectionAppointmentProposalMatch("9月12日10時、9月12日11時はいかがですか？")'), null);
assert.equal(booking.run('inspectionAppointmentProposalMatch("9月17日10時にお預かりし、その日の。5時にお渡しします。").hour'), "10");
assert.equal(booking.run('inspectionAppointmentProposalMatch("その日の。5時にお渡しします。")'), null);

console.log("11月27日〜12月1日の履歴: 来店枠・終話、車検の希望曜日・引取場所・返却時刻・予約・追加整備 OK");
