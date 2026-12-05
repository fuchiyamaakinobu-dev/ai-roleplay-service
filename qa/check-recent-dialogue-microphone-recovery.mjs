import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { session } from "./check-inspection-llm-selection.mjs";

const source = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
const scenarioSource = fs.readFileSync(new URL("../scenario.js", import.meta.url), "utf8");
const app = source.slice(0, source.indexOf('els.startButton.addEventListener'));
const monthly = "service-12month-visit-promotion";
const standard = "vehicle-inspection-phone-followup";
const pickup = "vehicle-inspection-pickup-delivery";

function openDialogue(id, mode) {
  const run = session(id, async (request) => {
    if (mode === "unavailable") throw Error("offline");
    if (/今かけているお電話/.test(request.text)) {
      const target = run.run(`inspectionLastQuestionClause(${JSON.stringify(request.text)})`);
      return { id: "inspection_confirmed_booking_time_customer", topic: "consent",
        kind: "question", evidence: target, answerTarget: target };
    }
    return { id: "rule" };
  });
  run.run(source.slice(source.indexOf("function addMessage("), source.indexOf("function renderConversation(")));
  run.run(`state.scriptStep = 5; state.variantSeed = 1; state.inspectionMileageVariant = "30000";
    renderConversation = () => {}; startSpeechInputAfterCustomer = () => {};
    interactionDelayMs = () => 0; continueSpeechInputWithoutCustomerReply = () => { state.resumedWithoutReply = true; };
    finishRoleplay = () => { state.ended = true; };`);
  if (mode === "rules") run.run("window.ROLEPLAY_INTENT_ASSIST.enabled = () => false;");
  return run;
}

function assertReply(run, id) {
  const reply = run.run("state.transcript.at(-1)");
  const key = JSON.stringify(id);
  assert.equal(reply.audioId, id, reply.text);
  assert.equal(reply.text, run.run(`audioIndex.get(${key}).text`));
  const file = run.run(`audioPath(${key})`);
  assert.ok(file && fs.existsSync(new URL(`../${file}`, import.meta.url)));
  assert.ok(!reply.emergencyAudio);
}

for (const mode of ["rules", "selection", "unavailable"]) {
  const schedule = openDialogue(pickup, mode);
  await schedule.say("はい。8月1日以降から作業を開始できます。今ですと。8月の22日、23日などいかがかなと思いますが、佐藤様ご都合いかがですか？");
  assertReply(schedule, "inspection_preferred_earlier_date_customer");
  assert.equal(schedule.run("state.scriptedPartialReplies.inspectionPickupDate.text"), "8月22日");
  assert.equal(schedule.run("state.proposedAppointment"), null);
  assert.equal(schedule.run("state.inspectionAppointmentCandidate"), null);
  await schedule.say("9時30分から作業が可能ですが、よろしいですか？");
  assertReply(schedule, "inspection_appointment_single_time_customer");
  assert.equal(schedule.run("state.inspectionAppointmentCandidate.minute"), 30);

  const dates = openDialogue(standard, mode);
  const notice = "ヤラセでございますが、車検の時期が9月の30日と近くなってまいりましたが。ええ、8月の一日事項作業が可能ですけども、ご都合はいかがでしょうか？";
  assert.equal(dates.run(`inspectionAppointmentDateCandidates(${JSON.stringify(notice)}).length`), 0);
  await dates.say(notice);
  assertReply(dates, "inspection_asked_availability_customer");
  assert.equal(dates.run("state.scriptedPartialReplies.inspectionPickupDate ?? null"), null);
  await dates.say("朝10時から作業が可能でございますが、いかがでしょうか？");
  assertReply(dates, "inspection_appointment_date_missing_retry");
  assert.equal(dates.run("state.proposedAppointment"), null);

  const contact = openDialogue(pickup, mode);
  contact.run('state.proposedAppointment = {month:"8", day:"22", hour:"9", minute:30};');
  await contact.say("車検の3日前にですね、車検の予約を押していただいたという確認のお電話をさせていただきたいんですが、今かけているお電話でよろしかったですか？");
  assertReply(contact, "inspection_confirmed_reminder_contact_customer");
  assert.equal(contact.run("hasInspectionReminderContactConfirmation('')"), true);
  assert.equal(contact.run("state.inspectionReminderContactAnswered"), true);
  await contact.say("ありがとうございます。");
  assert.equal(contact.run("state.transcript.at(-1).role"), "staff");
  assert.equal(contact.run("state.resumedWithoutReply"), true);
  assert.equal(contact.run("state.ended"), false);
  await contact.say("では、佐藤様、8月の22日9時30分でご来店お待ちしておりますので、よろしくお願いいたします。ありがとうございました。");
  assertReply(contact, "inspection_closed_politely_customer");
  assert.equal(contact.run("state.ended"), true);

  const waiting = openDialogue(standard, mode);
  waiting.run("state.inspectionMileageAsked = true;");
  await waiting.say("車検整備とオイル交換ですと、90分程度で作業は完了するかと思いますが。ご来店いただいてお待ちいただいいただく間に作業は可能でございますが。お待ちいただけますでしょうか。");
  assertReply(waiting, "inspection_duration_accepted_wait_in_store");
  assert.equal(waiting.run("state.inspectionWaitingMethod"), "store");
  await waiting.say("代車のご用意はしなくてもよろしいですか？");
  assertReply(waiting, "inspection_confirmed_waiting_customer");
  assert.equal(waiting.run("state.inspectionWaitingMethod"), "store");
}

function openMicrophone(id) {
  const timers = new Map();
  const listeners = {};
  let timerId = 0;
  let now = 0;
  let starts = 0;
  let aborts = 0;
  let submitted = 0;
  let startBlocked = false;
  const classes = new Set();
  const node = () => ({ value: "", textContent: "" });
  const nodes = new Map();
  const context = vm.createContext({
    Date: { now: () => now },
    document: { querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, node());
      return nodes.get(selector);
    } },
    window: {
      SpeechRecognition: class {
        addEventListener(type, listener) { listeners[type] = listener; }
        start() {
          starts++;
          if (startBlocked) throw Object.assign(new Error("still stopping"), { name: "InvalidStateError" });
        }
        stop() {}
        abort() { aborts++; }
      },
      setTimeout(fn, delay) { timers.set(++timerId, { fn, due: now + delay }); return timerId; },
      clearTimeout(id) { timers.delete(id); }
    },
    scenarioId: id
  });
  vm.runInContext(scenarioSource, context);
  vm.runInContext(app, context);
  const mic = nodes.get("#micButton");
  mic.addEventListener = (type, listener) => { listeners[type] = listener; };
  mic.setAttribute = () => {};
  mic.classList = {
    add: (name) => classes.add(name),
    remove: (name) => classes.delete(name),
    toggle: (name, active) => active ? classes.add(name) : classes.delete(name)
  };
  nodes.get("#replyForm").requestSubmit = () => { submitted++; };
  const run = (script) => vm.runInContext(script, context);
  run('scenario = scenarios.find(item => item.id === scenarioId); state.started = true; setupSpeech();');

  return {
    run, nodes, mic, classes,
    starts: () => starts, aborts: () => aborts, submitted: () => submitted,
    blockStart: (blocked) => { startBlocked = blocked; },
    emit: (type, event) => listeners[type](event),
    recognize(text, isFinal = false) {
      const result = [{ transcript: text }];
      result.isFinal = isFinal;
      listeners.result({ results: [result] });
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...timers.entries()].sort((left, right) => left[1].due - right[1].due)[0];
        if (!next || next[1].due > target) break;
        const [id, { fn, due }] = next;
        timers.delete(id);
        now = due;
        fn();
      }
      now = target;
    }
  };
}

for (const id of [monthly, standard]) {
  const mic = openMicrophone(id);
  mic.run('beginAutomaticSpeechInput("案内を続けてください");');
  assert.equal(mic.starts(), 1);
  assert.ok(mic.classes.has("is-paused"));
  mic.emit("start");
  mic.recognize("当日は");
  mic.emit("error", { error: "network" }); // Some browsers omit the end event.
  assert.ok(mic.classes.has("is-paused"));
  mic.advance(250);
  assert.equal(mic.starts(), 2);
  mic.emit("start");
  mic.recognize("必要書類をお持ちください。", true);
  assert.equal(mic.nodes.get("#staffInput").value, "当日は 必要書類をお持ちください。");
  mic.advance(3000);
  assert.equal(mic.submitted(), 1);

  // A reply and its audio take priority over the recovery timer.
  mic.run('state.customerReplyPending = true; activeCustomerAudio = {};');
  mic.advance(2500);
  assert.equal(mic.starts(), 2);
  mic.run('state.customerReplyPending = false;');
  mic.advance(500);
  assert.equal(mic.starts(), 2);
  mic.run('activeCustomerAudio = null; startSpeechInputAfterCustomer();');
  mic.advance(180);
  assert.equal(mic.starts(), 3);

  // start() returned without an event. The watchdog retries while retaining draft input.
  mic.nodes.get("#staffInput").value = "続きの案内を保持";
  mic.advance(1800);
  assert.equal(mic.aborts(), 1);
  assert.ok(mic.classes.has("is-paused"));
  mic.advance(350);
  assert.equal(mic.starts(), 4);
  mic.emit("start");
  mic.recognize("受付へお越しください。");
  assert.equal(mic.nodes.get("#staffInput").value, "続きの案内を保持 受付へお越しください。");

  mic.emit("end");
  mic.emit("click");
  mic.advance(3500);
  assert.equal(mic.starts(), 4);
  assert.equal(mic.run("speechSessionActive"), false);
}

const stalled = openMicrophone(monthly);
stalled.run('beginAutomaticSpeechInput("開始");');
stalled.emit("start");
stalled.run('stopSpeechInput({preserveSession: true}); startSpeechInputAfterCustomer();');
stalled.advance(180 + 3 * 1800 + 2 * 350);
assert.equal(stalled.aborts(), 3);
assert.equal(stalled.run("speechSessionActive"), false);
assert.match(stalled.nodes.get("#speechNote").textContent, /開始に続けて失敗しました/);
stalled.advance(4000);
assert.equal(stalled.starts(), 4);

const stillStopping = openMicrophone(standard);
stillStopping.run('beginAutomaticSpeechInput("開始");');
stillStopping.emit("start");
stillStopping.recognize("入庫の案内");
stillStopping.emit("end");
stillStopping.blockStart(true);
stillStopping.advance(250 + 6 * 120);
assert.equal(stillStopping.aborts(), 1);
stillStopping.blockStart(false);
stillStopping.advance(350);
stillStopping.emit("start");
stillStopping.recognize("を続けます。");
assert.equal(stillStopping.nodes.get("#staffInput").value, "入庫の案内 を続けます。");

console.log("12月5日の会話再現と音声認識の自動復旧・入力保持・手動停止 OK");
