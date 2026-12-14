import assert from "node:assert/strict";
import fs from "node:fs";
import { session } from "./check-inspection-llm-selection.mjs";

const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const standard = "vehicle-inspection-phone-followup";
const pickup = "vehicle-inspection-pickup-delivery";
const failures = [];

function open(id, enabled, state) {
  const run = session(id, async () => ({ id: "rule" }));
  run.run(app.slice(app.indexOf("function addMessage("), app.indexOf("function renderConversation(")));
  run.run(`state.scriptStep = 5; renderConversation = () => {};
    startSpeechInputAfterCustomer = () => {}; interactionDelayMs = () => 0;
    finishRoleplay = () => { state.ended = true; };`);
  if (!enabled) run.run("window.ROLEPLAY_INTENT_ASSIST.enabled = () => false;");
  run.run(state);
  return run;
}

function reply(run, id) {
  const msg = run.run("state.transcript.at(-1)");
  assert.equal(msg.audioId, id, msg.text);
  assert.equal(msg.text, run.run(`audioIndex.get(${JSON.stringify(id)}).text`));
  assert.ok(!msg.emergencyAudio);
  assert.ok(msg.audioSrc && fs.existsSync(new URL(`../${msg.audioSrc}`, import.meta.url)));
}

function appointment(run, field) {
  return JSON.parse(run.run(`JSON.stringify(state.${field} ?? null)`));
}

for (const enabled of [false, true]) {
  for (const [label, id, setup, check] of [
    ["満了日と車検の依頼", standard, "state.scriptStep = 1;", async run => {
      await run.say("いつもお世話になってます。トヨタモビリティ帯広南店の田中と申しますが。佐藤様、あの、お乗りいただいてるお車が。ええ、9月30日と車検のええ日が近づいてきておりまして、ええ、車検の方。お願いしたかったんですが、いかがでしょうか？");
      reply(run, "inspection_asked_availability_customer");
      assert.equal(appointment(run, "scriptedPartialReplies.inspectionPickupDate"), null);
    }],
    ["日付後の13時の言い直し", standard, "", async run => {
      await run.say("はい。ありがとうございます。私どもの予定でいきますと、8月10日の日。ええ。お昼からのお時間でご予定を組めるんですが。いかがでしょうか。");
      reply(run, "inspection_appointment_time_missing_retry");
      await run.say("ええ、13時のお時間？一時ですね。13時の13時の時間でええお時間予約いただけます。");
      reply(run, "inspection_appointment_single_time_customer");
      assert.deepEqual(appointment(run, "proposedAppointment"),
        {month:"8", day:"10", hour:"13", minute:0, period:""});
      await run.say("佐藤様、それでは8月10日の13時にお待ちしております。ご予約ありがとうございました。失礼いたします。");
      reply(run, "inspection_closed_politely_customer");
      assert.equal(run.run("state.ended"), true);
    }],
    ["同じ候補日の繰り返し", pickup, "state.scriptStep = 6; state.inspectionMileageAsked = true; state.inspectionDurationQuestionAsked = true;", async run => {
      await run.say("ありがとうございます。土日でいきますと。8月ですと、22日か。ああ、ごめんなさい。22日が空いてますがいかがですか？");
      reply(run, "inspection_appointment_time_missing_retry");
      assert.equal(run.run("state.scriptedPartialReplies.inspectionPickupDate.text"), "8月22日");
      await run.say("はい。時間はですね、午前9時30分から作業できますが。がいかがですか？");
      reply(run, "inspection_appointment_single_time_customer");
      assert.equal(appointment(run, "inspectionAppointmentCandidate").minute, 30);
      assert.equal(appointment(run, "proposedAppointment"), null);
    }],
    ["確定済みの引取と返却日時", pickup, `
      state.scriptStep = 10; state.inspectionPickupActive = true;
      state.inspectionPickupPhase = "confirmation"; state.inspectionPickupOutcome = "pickup";
      state.inspectionMileageAsked = true; state.inspectionMileageVariant = "120000";
      state.inspectionAppointmentCandidate = {text:"8月22日9時30分",month:"8",day:"22",hour:"9",minute:30};
    `, async run => {
      await run.say("はい、わかりました。佐藤さんはあの代車の方を乗って、私の方で自宅まで。ええ、8月22日9時20分までお伺いさせてもらうんですが、よろしいですか？");
      const before = appointment(run, "proposedAppointment");
      assert.deepEqual(before, {month:"8", day:"22", hour:"9", minute:20, period:""});
      const text = "はい、わかりました。佐藤様、あの、お預かりさせていただきまして。ええ、お引き渡しは日曜日の23日夕方5時頃なんですが、よろしかったですか？";
      await run.say(text);
      reply(run, "inspection_explained_lock_and_arrival_customer");
      assert.deepEqual(appointment(run, "proposedAppointment"), before);
      assert.equal(run.run("state.pickupAudioMemory.returnSchedule.text"), text);
      assert.equal(appointment(run, "inspectionAppointmentCandidate").minute, 20);
      await run.say("それでは、佐藤様8月22日土曜日朝9時30分お伺いいたします。車検のご予約ありがとうございます。お電話失礼いたします。");
      assert.equal(run.run("lastInspectionRecapDateMismatch()"), true);
      assert.deepEqual(appointment(run, "proposedAppointment"), before);
    }],
    ["異なる候補時刻", standard, "", async run => {
      await run.say("8月10日はいかがでしょうか？");
      await run.say("10時ですね、11時のお時間で予約できますがいかがですか？");
      reply(run, "inspection_proposed_appointment_retry");
      assert.equal(appointment(run, "proposedAppointment"), null);
      assert.equal(appointment(run, "inspectionAppointmentCandidate"), null);
    }],
    ["日付後の午後一時", standard, "", async run => {
      await run.say("8月10日はいかがでしょうか？");
      await run.say("午後一時からご予約できます。");
      reply(run, "inspection_appointment_single_time_customer");
      assert.deepEqual(appointment(run, "proposedAppointment"),
        {month:"8", day:"10", hour:"1", minute:0, period:"午後"});
    }],
    ["作業可能日より前の予約", standard, `state.scriptedPartialReplies.inspectionPickupDate = {text:"7月31日"};`, async run => {
      await run.say("13時の13時から予約できます。");
      assert.equal(appointment(run, "proposedAppointment"), null);
      assert.equal(appointment(run, "inspectionAppointmentCandidate"), null);
    }],
  ]) {
    try {
      await check(open(id, enabled, setup));
    } catch (error) {
      failures.push(`${label} (LLM ${enabled ? "ON" : "OFF"}): ${error.message}`);
    }
  }
}
assert.deepEqual(failures, []);
console.log("12月11〜13日の車検実施履歴: 満了日・日付と時刻の保持・返却確認 OK（LLM ON/OFF）");
