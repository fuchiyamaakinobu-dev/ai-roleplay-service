const scenarios = window.ROLEPLAY_SCENARIOS || [window.ROLEPLAY_SCENARIO];
let scenario = scenarios[0];
const audioDb = window.ROLEPLAY_AUDIO_DB || { basePath: "audio/", items: [] };
const audioIndex = new Map(audioDb.items.map((item) => [item.id, item]));
let inspectionAcknowledgementSelection = null;
let inspectionSemanticContext = null;
let inspectionDecisionBefore = null;
const ROLEPLAY_RELEASE = '20261214-1';

let speechRecognition = null;
let speechListening = false;
let speechRecognitionRunning = false;
let speechRecognitionHasStarted = false;
let speechStartStalls = 0;
let speechSessionActive = false;
let speechBaseText = "";
let speechRestartTimer = null;
let speechDecisionTimer = null;
let activeCustomerAudio = null;
let customerPlaybackGeneration = 0;
let speechInputStartTimer = null;
let speechSessionRecoveryTimer = null;
let speechStartWatchdogTimer = null;
let customerReplyTimer = null;

const state = {
  started: false,
  ended: false,
  currentState: "START",
  turn: 0,
  scriptStep: 0,
  proposedAppointment: null,
  inspectionAppointmentIncomplete: false,
  inspectionBookingCancelled: false,
  variantSeed: 0,
  pickupReason: null,
  currentObjection: null,
  resolutionType: null,
  serviceTimeExplained: false,
  serviceTimeNeedsReconfirmation: false,
  appointmentDateConfirmed: false,
  appointmentTimeConfirmed: false,
  appointmentTime: null,
  pickupRequested: false,
  serviceRequestAsked: false,
  vehicleConcernAsked: false,
  additionalServiceAnswered: false,
  additionalServiceReconfirmed: false,
  additionalServiceResumeState: null,
  employeeCode: "",
  startedAt: null,
  resultSaved: false,
  transcript: [],
  analyses: [],
  scriptedPartialReplies: {},
  inspectionExpiryEvidence: "",
  inspectionMileageAsked: false,
  inspectionDurationQuestionAsked: false,
  inspectionDurationProgressionPending: false,
  inspectionWaitingRequested: false,
  inspectionWaitingMethod: null,
  inspectionLoanerRequested: false,
  inspectionLoanerConfirmed: false,
  inspectionClosingPending: false,
  inspectionReminderContactAnswered: false,
  inspectionPickupActive: false,
  inspectionPickupPhase: null,
  inspectionPickupReason: null,
  inspectionPickupOutcome: null,
  inspectionAppointmentCandidate: null,
  inspectionButtonChecks: {},
  usedVariants: {},
  questionRepeats: {},
  customerReplyPending: false
};

const els = {
  scenarioList: document.querySelector("#scenarioList"),
  scenarioCount: document.querySelector("#scenarioCount"),
  startButton: document.querySelector("#startButton"),
  resetButton: document.querySelector("#resetButton"),
  finishButton: document.querySelector("#finishButton"),
  printButton: document.querySelector("#printButton"),
  audioEnabled: document.querySelector("#audioEnabled"),
  progressEnabled: document.querySelector("#progressEnabled"),
  progressToggleState: document.querySelector("#progressToggleState"),
  stickyContext: document.querySelector("#stickyContext"),
  customerInfoPanel: document.querySelector("#customerInfoPanel"),
  customerInfoText: document.querySelector("#customerInfoText"),
  customerSpeechPanel: document.querySelector("#customerSpeechPanel"),
  customerSpeechSummary: document.querySelector("#customerSpeechSummary"),
  requiredCustomerSpeech: document.querySelector("#requiredCustomerSpeech"),
  confirmedCustomerSpeech: document.querySelector("#confirmedCustomerSpeech"),
  progressPanel: document.querySelector("#progressPanel"),
  employeeCode: document.querySelector("#employeeCode"),
  voiceSelect: document.querySelector("#voiceSelect"),
  voiceCredit: document.querySelector("#voiceCredit"),
  interactionDelaySelect: document.querySelector("#interactionDelaySelect"),
  speechDecisionDelaySelect: document.querySelector("#speechDecisionDelaySelect"),
  replyForm: document.querySelector("#replyForm"),
  staffInput: document.querySelector("#staffInput"),
  micButton: document.querySelector("#micButton"),
  sendButton: document.querySelector("#sendButton"),
  speechNote: document.querySelector("#speechNote"),
  scenarioNote: document.querySelector("#scenarioNote"),
  conversationHighlightLegend: document.querySelector("#conversationHighlightLegend"),
  conversation: document.querySelector("#conversation"),
  progressStrip: document.querySelector("#progressStrip"),
  stateLabel: document.querySelector("#stateLabel"),
  scoreBadge: document.querySelector("#scoreBadge"),
  scoreNumber: document.querySelector("#scoreNumber"),
  scoreSummary: document.querySelector("#scoreSummary"),
  scoreDetails: document.querySelector("#scoreDetails"),
  scoreCalculation: document.querySelector("#scoreCalculation"),
  scorePenalties: document.querySelector("#scorePenalties"),
  scoreMissedItems: document.querySelector("#scoreMissedItems"),
  goodList: document.querySelector("#goodList"),
  improveList: document.querySelector("#improveList"),
  judgementList: document.querySelector("#judgementList"),
  recommendedTalkTitle: document.querySelector("#recommendedTalkTitle"),
  recommendedTalk: document.querySelector("#recommendedTalk"),
  resultSaveStatus: document.querySelector("#resultSaveStatus")
};

function normalizeEmployeeCode(value) {
  return String(value || "")
    .replace(/[０-９]/g, (character) =>
      String.fromCharCode(character.charCodeAt(0) - 0xFEE0)
    )
    .replace(/\D/g, "");
}

function isValidEmployeeCode(value) {
  return /^\d{6}$/.test(normalizeEmployeeCode(value));
}

function queueHistoryRecord(method, payload) {
  if (window.ROLEPLAY_RESULTS?.[method]) {
    window.ROLEPLAY_RESULTS[method](payload);
    return;
  }
  window.ROLEPLAY_RESULT_QUEUE = window.ROLEPLAY_RESULT_QUEUE || [];
  const queuedRecord = { method, payload };
  window.ROLEPLAY_RESULT_QUEUE.push(queuedRecord);
  if (method === "saveResult" && els.resultSaveStatus) {
    els.resultSaveStatus.textContent = "履歴保存サービスへ接続しています…";
    els.resultSaveStatus.className = "result-save-status is-saving";
    window.setTimeout?.(() => {
      if (!window.ROLEPLAY_RESULT_QUEUE?.includes(queuedRecord)) return;
      els.resultSaveStatus.textContent = "履歴保存サービスへ接続できませんでした。印刷結果は利用できます。";
      els.resultSaveStatus.className = "result-save-status is-error";
    }, 10000);
  }
}

const lexicon = {
  thanks: ["ありがとう", "ありがとうございます"],
  serviceTime: ["1時間", "一時間", "60分", "六十分"],
  reasonQuestion: ["なぜ", "理由", "どうして", "差し支え", "ご事情", "どのような"],
  visitBenefit: ["直接", "説明", "お車を見ながら", "点検内容", "整備内容", "安心", "詳しく"],
  weekend: ["土日", "週末", "土曜", "日曜", "休日"],
  otherStore: ["他店舗", "別店舗", "市内", "帯広", "近くのお店", "近い店舗", "近くの店舗", "最寄りの店舗"],
  choice: ["無理に", "可能です", "選べ", "ご都合", "難しい場合", "検討"],
  nextAction: ["いつ", "候補", "予約", "ご都合", "何日", "午前", "午後", "連絡", "確認"],
  additionalService: ["点検以外", "点検のほか", "点検の他", "ご用命", "追加整備", "オイル交換", "ほかに", "他に", "その他", "そのほか", "何か", "なにか"],
  vehicleConcern: ["気になる", "異音", "不具合", "症状", "調子", "違和感", "音"],
  pressure: ["必ず来店", "絶対に来店", "来店しか", "来店してください"],
  confirmedPickup: [
    "取りに伺います", "お取りに伺います", "車を取りに伺います",
    "取りに行きます", "車を取りに行きます", "引取に伺います",
    "引き取りに伺います", "引き取りに行きます", "伺います", "持っていきます"
  ],
  location: ["自宅", "会社", "職場", "駐車場", "住所", "どちらに"],
  timing: ["明日", "今日", "朝", "午後", "10時", "日時", "何時"]
};

function includesAny(text, words) {
  return words.some((word) => text.includes(word));
}

function isVehicleInspectionScenario(candidate = scenario) {
  return candidate?.mode === "staff-led-scripted";
}

function isPickupInspectionScenario(candidate = scenario) {
  return candidate?.id === "vehicle-inspection-pickup-delivery"
    && candidate?.pickupBranchEnabled === true;
}

function hasNegativeOptionExpression(text) {
  return /(?:できません|できない|出来ません|出来ない|ありません|ございません|していません|しておりません|難しい|不可|休み|休業|無理|空いていません|空いてない|埋まっています|いっぱい)/.test(text);
}

function hasAffirmativeOption(normalized, words, isQuestion, positiveWords = []) {
  return words.some((word) => {
    let searchFrom = 0;
    while (searchFrom < normalized.length) {
      const index = normalized.indexOf(word, searchFrom);
      if (index < 0) return false;
      const context = normalized.slice(index, index + 36);
      const politeInvitation = isQuestion
        && /(?:来店|予約|利用|お越し).{0,8}(?:できませんか|いただけませんか)/.test(context);
      if (!hasNegativeOptionExpression(context) || politeInvitation) {
        if (isQuestion || includesAny(context, positiveWords)) return true;
      }
      searchFrom = index + word.length;
    }
    return false;
  });
}

function hasVisitPressure(normalized) {
  return includesAny(normalized, lexicon.pressure)
    || /(?:必ず|絶対|どうしても).{0,12}(?:来店|お越し|店に来)/.test(normalized)
    || /(?:来店|お越し|店に来).{0,12}(?:しかありません|しかない|してもらいます|しなければなりません|必須です)/.test(normalized);
}

function hasPickupRefusal(normalized) {
  // 来店が難しい事情を尋ねる文を、引取への拒否と結び付けない。
  return normalized.split(/[。！？!?]/).some(sentence =>
    /(?:引取|引き取り|引取り|車を取り|取りに行|取りに伺)(?:(?!(?:来店|お越し|持ち込)).){0,16}(?:できません|できない|出来ません|出来ない|けません|けない|えません|えない|対応できません|難しい|無理|していません|行っていません)/.test(sentence));
}

function acknowledgesPickupCircumstances(normalized) {
  const acknowledgementEnding = /(?:ですね|のですね|んですね|なのですね|承知しました|分かりました|わかりました)/;
  const patterns = [
    /(?:畑|農作業|収穫).{0,16}(?:忙しい|お忙しい)/,
    /(?:仕事|お仕事|通勤).{0,20}(?:忙しい|お忙しい|時間がない|時間が取れない|来店.{0,8}(?:難しい|大変|ご負担))/,
    /(?:遠い|距離がある|距離があり|店まで遠い|お店まで遠い).{0,16}(?:のですね|んですね|大変|ご負担|難しい)/,
    /運転.{0,16}(?:自信がない|ご不安|不安|心配|難しい)/
  ];
  return acknowledgementEnding.test(normalized)
    && patterns.some((pattern) => pattern.test(normalized));
}

function hasAffirmativeServiceTime(normalized) {
  const matches = [...normalized.matchAll(/(?:(?:1|一)時間(?!半|15分|30分)|60分|六十分)/g)];
  return matches.some((match) => {
    const context = normalized.slice(match.index, match.index + match[0].length + 24);
    return !/(?:ではありません|ではない|じゃありません|じゃない|かかりません|終わりません|未定|分かりません|わかりません|不明)/.test(context);
  });
}

function hasAffirmativeVisitBenefit(normalized) {
  const positiveWords = [
    "できます", "出来ます", "いたします", "します", "させていただ",
    "可能です", "安心いただ", "安心して", "詳しく", "できて", "できる"
  ];
  return lexicon.visitBenefit.some((word) => {
    let searchFrom = 0;
    while (searchFrom < normalized.length) {
      const index = normalized.indexOf(word, searchFrom);
      if (index < 0) return false;
      const context = normalized.slice(Math.max(0, index - 12), index + word.length + 28);
      const uncertain = /(?:分かりません|わかりません|未定|とは限りません|保証できません)/.test(context);
      if (!hasNegativeOptionExpression(context) && !uncertain && includesAny(context, positiveWords)) return true;
      searchFrom = index + word.length;
    }
    return false;
  });
}

function hasScheduleDateExpression(normalized) {
  if (/(?:\d{1,2}月)\d{1,2}日/.test(normalized)) return true;
  if (/(?:今月|来月|再来月)(?:の)?\d{1,2}日/.test(normalized)) return true;
  if (/(?:今週|来週|再来週)?(?:月|火|水|木|金|土|日)曜日/.test(normalized)) return true;
  return [...normalized.matchAll(/\d{1,2}日/g)].some((match) => {
    const context = normalized.slice(Math.max(0, match.index - 8), match.index + match[0].length + 12);
    return !/(?:作業|点検).{0,4}\d{1,2}日/.test(context)
      && !/\d{1,2}日(?:間|程度|ほど|ぐらい|くらい|かか|必要|で終)/.test(context);
  });
}

function confirmsUnchangedServiceTime(text) {
  const normalized = text.replace(/\s+/g, "");
  return normalized.includes("時間")
    && includesAny(normalized, [
      "変更はありません",
      "変更ありません",
      "変更ないです",
      "変更はない",
      "変更なし",
      "変わりません",
      "変わらない",
      "変わらないです",
      "同じです",
      "同じになります",
      "時間は同じ"
    ]);
}

function isServiceTimeRequirementSatisfied(explainedServiceTime, needsReconfirmation) {
  return Boolean(explainedServiceTime && !needsReconfirmation);
}

function classifyCustomerReason(text) {
  const normalized = text.replace(/\s+/g, "");
  if (includesAny(normalized, ["運転に自信", "運転が不安", "運転するのが不安"])) return "drivingConfidence";
  if (includesAny(normalized, ["仕事", "職場", "通勤", "畑", "忙しく", "時間が無い", "時間がない"])) return "work";
  if (includesAny(normalized, ["遠い", "距離", "行くのが大変", "持って行くのが大変"])) return "distance";
  if (includesAny(normalized, ["他のお店", "他店", "ほかのお店"])) return "competitor";
  if (includesAny(normalized, ["言いませんでした", "説明と違", "聞いていた"])) return "misunderstanding";
  if (includesAny(normalized, ["主人と相談", "家族と相談"])) return "family";
  return null;
}

function isActivePickupRequest() {
  const lastCustomerMessage = [...state.transcript]
    .reverse()
    .find((message) => message.role === "customer");
  if (!lastCustomerMessage) return false;
  const text = lastCustomerMessage.text.replace(/\s+/g, "");
  const asksPickup = includesAny(text, [
    "取りに来", "取りにき", "取りに行", "取りにい", "引取", "引き取り",
    "持っていって", "持って行って", "職場に来", "自宅に来"
  ]);
  return state.currentState === "PICKUP_REQUEST" && asksPickup;
}

function renderScenarioList() {
  els.scenarioCount.textContent = `${scenarios.length}件`;
  els.scenarioNote.textContent = scenario.mode === "staff-led-scripted"
    ? "具体的な入庫日と時刻が確定すれば終話できます。その他の未確認項目は採点に反映されますが、AIお客様は聞き直しません。"
    : scenario.scoring.some((metric) => metric.key === "asked_additional_service")
      ? "点検以外のご用命と、その他気になる点を確認しない場合は減点されますが、会話は進みます。"
      : "AIお客様の質問・引取依頼・断り理由は、毎回ランダムに変わります。";
  els.scenarioList.innerHTML = scenarios
    .map((item) => {
      const selected = item.id === scenario.id;
      return `
        <button class="scenario-card ${selected ? "is-selected" : ""}" type="button"
          data-scenario-id="${escapeHtml(item.id)}" aria-pressed="${selected}">
          <span class="scenario-type">${escapeHtml(item.type || "ロープレ")}</span>
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.description || "")}</span>
        </button>`;
    })
    .join("");
}

function selectScenario(scenarioId) {
  const selected = scenarios.find((item) => item.id === scenarioId);
  if (!selected || selected.id === scenario.id) return;
  stopSpeechInput();
  stopCustomerPlayback();
  cancelPendingCustomerReply();
  scenario = selected;
  state.started = false;
  state.ended = false;
  state.currentState = "START";
  state.turn = 0;
  state.scriptStep = 0;
  state.proposedAppointment = null;
  state.inspectionAppointmentCandidate = null;
  state.inspectionAppointmentIncomplete = false;
  state.inspectionBookingCancelled = false;
  state.serviceTimeExplained = false;
  state.serviceTimeNeedsReconfirmation = false;
  state.appointmentDateConfirmed = false;
  state.appointmentTimeConfirmed = false;
  state.appointmentTime = null;
  state.pickupRequested = false;
  state.serviceRequestAsked = false;
  state.vehicleConcernAsked = false;
  state.additionalServiceAnswered = false;
  state.additionalServiceReconfirmed = false;
  state.additionalServiceResumeState = null;
  state.transcript = [];
  state.pickupAudioMemory = null;
  state.analyses = [];
  state.scriptedPartialReplies = {};
  state.inspectionExpiryEvidence = "";
  state.inspectionMileageAsked = false;
  state.inspectionDurationQuestionAsked = false;
  state.inspectionDurationProgressionPending = false;
  state.inspectionWaitingRequested = false;
  state.inspectionWaitingMethod = null;
  state.inspectionLoanerRequested = false;
  state.inspectionLoanerConfirmed = false;
  state.inspectionClosingPending = false;
  state.inspectionReminderContactAnswered = false;
  state.inspectionPickupActive = false;
  state.inspectionPickupPhase = null;
  state.inspectionPickupReason = null;
  state.inspectionPickupOutcome = null;
  state.inspectionButtonChecks = {};
  state.usedVariants = {};
  state.questionRepeats = {};
  state.startedAt = null;
  state.resultSaved = false;
  if (els.employeeCode) els.employeeCode.disabled = false;
  if (els.resultSaveStatus) {
    els.resultSaveStatus.textContent = "採点後、社員コードと結果を履歴へ保存します。";
    els.resultSaveStatus.className = "result-save-status";
  }
  clearStaffInput();
  resetResults();
  updateVoiceSelection();
  renderScenarioList();
  renderConversation();
  renderProgress();
  els.staffInput.placeholder = scenario.mode === "staff-led-scripted"
    ? "スタッフから最初の電話応対を入力"
    : "スタッフとして返答を入力";
  els.speechNote.textContent = scenario.mode === "staff-led-scripted"
    ? "このシナリオはスタッフの発話から始まります。ロープレ開始後に本人確認をしてください。"
    : "AIお客様の発話後に音声入力が始まります。";
}

function mergedProgressAchievements() {
  return state.analyses.reduce((merged, analysis) => {
    Object.entries(analysis).forEach(([key, value]) => {
      if (value === true) merged[key] = true;
    });
    return merged;
  }, {});
}

function serviceAlternativeAchieved(merged) {
  if (state.pickupReason === "work") {
    return Boolean(merged.proposed_weekend || merged.proposed_time);
  }
  if (["distance", "drivingConfidence"].includes(state.pickupReason)) {
    return Boolean(merged.proposed_other_store || merged.proposed_family_visit);
  }
  if (state.pickupReason === "competitor") {
    return Boolean(merged.explained_visit_benefit || merged.left_choice);
  }
  if (state.pickupReason === "misunderstanding") {
    return Boolean(merged.acknowledged_request || merged.left_choice);
  }
  if (state.pickupReason === "family") {
    return Boolean(state.resolutionType === "familyConsultation" || merged.next_action_confirmed);
  }
  return Boolean(
    merged.proposed_weekend
    || merged.proposed_time
    || merged.proposed_other_store
    || merged.proposed_family_visit
  );
}

function serviceProgressStatus(item, merged) {
  let achieved = false;
  let notApplicable = false;

  switch (item.state) {
    case "START":
      achieved = state.started;
      break;
    case "INSPECTION_REQUEST_RECEIVED":
      achieved = Boolean(merged.acknowledged_request);
      break;
    case "ADDITIONAL_SERVICE_REQUEST":
      achieved = state.serviceRequestAsked && state.vehicleConcernAsked;
      break;
    case "ADDITIONAL_SERVICE_RECONFIRMATION":
      achieved = state.additionalServiceReconfirmed;
      notApplicable = !state.additionalServiceAnswered;
      break;
    case "SERVICE_TIME_QUESTION":
      if (state.serviceTimeNeedsReconfirmation) return "warning";
      achieved = isServiceTimeRequirementSatisfied(merged.explained_service_time, false);
      break;
    case "PICKUP_REQUEST":
      achieved = state.pickupRequested;
      break;
    case "VISIT_PROPOSAL":
      achieved = Boolean(merged.asked_reason && merged.explained_visit_benefit);
      break;
    case "ALTERNATIVE_PROPOSAL":
      achieved = serviceAlternativeAchieved(merged);
      break;
    case "APPOINTMENT_CONFIRMATION":
      achieved = state.appointmentDateConfirmed && state.appointmentTimeConfirmed;
      break;
    case "VISIT_GUIDANCE":
      achieved = state.currentState === "VISIT_GUIDANCE"
        && Boolean(merged.explained_visit_early_arrival && merged.explained_visit_lock_nut);
      notApplicable = state.ended && state.currentState !== "VISIT_GUIDANCE";
      break;
    default:
      break;
  }

  if (achieved) return "done";
  if (state.started && !state.ended && item.state === state.currentState) return "active";
  if (notApplicable) return "na";
  return "";
}

function scriptedProgressStatus(item) {
  const steps = scenario.steps.filter((step) => step.state === item.state);
  const requiredSteps = steps.filter((step) =>
    step.advanceOnFailure !== true
    && !state.analyses.some((analysis) =>
      analysis.stepKey === step.key && analysis.notApplicable === true
    )
  );
  const achieved = requiredSteps.length > 0
    && requiredSteps.every((step) =>
      state.analyses.some((analysis) => analysis[step.key] === true)
    );
  if (achieved) return "done";
  if (state.started && !state.ended && item.state === state.currentState) return "active";
  if (
    state.ended
    && steps.length > 0
    && steps.every((step) => step.optionalAfterAppointment)
  ) return "na";
  return "";
}

function renderCustomerInfo() {
  const visible = isVehicleInspectionScenario();
  if (els.customerInfoPanel) els.customerInfoPanel.hidden = !visible;
  if (!visible || !els.customerInfoText) return visible;

  const details = [
    scenario.customerName,
    scenario.vehicleName,
    scenario.expiryDate ? `車検満了日${scenario.expiryDate}` : "",
    scenario.availableFrom ? `${scenario.availableFrom}以降作業可能` : ""
  ].filter(Boolean);
  els.customerInfoText.textContent = details.join("／");
  return visible;
}

function renderCustomerSpeechIndicator(progressVisible) {
  const visible = progressVisible && isVehicleInspectionScenario();
  if (els.customerSpeechPanel) els.customerSpeechPanel.hidden = !visible;
  if (!visible) return;

  const analyses = state.analyses || [];
  const staffTexts = state.transcript
    .filter((message) => message.role === "staff")
    .map((message) => message.text);
  const passed = (key) => analyses.some((analysis) =>
    analysis.stepKey === key && analysis.passed === true
  );
  const notApplicable = (key) => analyses.some((analysis) =>
    analysis.stepKey === key && analysis.notApplicable === true
  );
  const anyStaffText = (matcher) => staffTexts.some((text) => matcher(normalizeScriptedText(text), text));
  const asksVehicleCondition = (normalized) =>
    isScriptedQuestion(normalized)
    && /(?:気になる|不具合|不都合|調子|具合|症状|異音|違和感|見てほしい|見てもらいたい)/.test(normalized);
  const asksAdditionalWork = (normalized, originalText) =>
    asksInspectionAdditionalServiceFollowUp(originalText)
    || (
      isScriptedQuestion(normalized)
      && /(?:オイル交換|追加作業|追加整備|ご用命)/.test(normalized)
    );
  const explainsWaiting = (normalized, originalText) =>
    /(?:待|店内)/.test(normalized)
    && (
      asksInspectionWaitingMethodConfirmation(originalText)
      || /(?:可能|できます|できる|大丈夫|構いません)/.test(normalized)
    );

  const checkpoints = [
    { buttonKey: "opening", label: "開始挨拶", keys: ["confirmed_identity"], done: staffTexts.length > 0, staffText: "もしもし。", responseText: "はい、もしもし。", audioId: "inspection_phone_greeting_customer" },
    { buttonKey: "identity", label: "本人確認", keys: ["confirmed_identity"], done: passed("confirmed_identity"), na: notApplicable("confirmed_identity"), staffText: "佐藤様でしょうか。", responseText: "そうです。", audioId: "inspection_confirmed_identity_customer" },
    { buttonKey: "introduction", label: "店舗・担当者名", keys: ["introduced_self"], done: passed("introduced_self"), na: notApplicable("introduced_self"), staffText: "私、トヨタモビリティ帯広の山田と申します。", responseText: "お世話になっております。", audioId: "inspection_introduced_self_customer" },
    { buttonKey: "thanks", label: "日頃のお礼", keys: ["thanked_customer"], done: passed("thanked_customer"), na: notApplicable("thanked_customer"), staffText: "日頃は大変お世話になり、誠にありがとうございます。", responseText: "こちらこそ。", audioId: "inspection_thanked_customer_customer" },
    { buttonKey: "inspectionNotice", label: "車検期日案内", keys: ["explained_inspection_notice", "explained_available_period"], done: passed("explained_inspection_notice") && passed("explained_available_period"), na: notApplicable("explained_inspection_notice") && notApplicable("explained_available_period"), staffText: "お使いのヤリスの車検満了日は9月30日で、8月1日以降作業可能です。", responseText: "案内のはがきが来ていましたよ。", audioId: "inspection_explained_inspection_notice_customer" },
    { buttonKey: "availability", label: "ご都合確認", keys: ["asked_availability"], done: passed("asked_availability"), na: notApplicable("asked_availability"), staffText: "ご予定はお決まりでしたでしょうか。", responseText: "お願いしたいんですけど、いつできますか？", audioId: "inspection_asked_availability_customer" },
    { buttonKey: "mileage", label: "走行距離確認", keys: ["explained_duration_and_wait"], done: state.inspectionMileageAsked, na: notApplicable("explained_duration_and_wait"), staffText: "現在の走行距離は何キロくらいでしょうか。", responseText: "今、3万キロくらいです。", audioId: "inspection_current_mileage_customer" },
    { buttonKey: "concerns", label: "調子確認", keys: ["asked_vehicle_concerns"], done: anyStaffText(asksVehicleCondition), na: notApplicable("asked_vehicle_concerns"), staffText: "お車の調子や気になる点はございますか。", responseText: "オイル交換もお願いしたいです。", audioId: "inspection_asked_vehicle_concerns_customer" },
    { buttonKey: "additionalWork", label: "追加作業確認", keys: ["asked_vehicle_concerns"], done: anyStaffText(asksAdditionalWork), na: notApplicable("asked_vehicle_concerns"), staffText: "オイル交換など、ほかに追加作業のご希望はございますか。", responseText: "そのほかは大丈夫です。", audioId: "inspection_additional_service_none_customer" },
    { buttonKey: "duration", label: "作業時間案内", keys: ["explained_duration_and_wait"], done: anyStaffText((normalized, originalText) => hasSupportedInspectionDuration(originalText)), na: notApplicable("explained_duration_and_wait"), staffText: "基本作業は90分程度です。", responseText: "お店で待つことはできますか？", audioId: "inspection_duration_wait_missing_retry" },
    { buttonKey: "appointment", label: "入庫日時案内", keys: ["proposed_appointment"], done: passed("proposed_appointment"), na: notApplicable("proposed_appointment"), staffText: "8月30日午前10時はいかがでしょうか。", responseText: "では、その日でお願いします。", audioId: "inspection_proposed_appointment_customer" },
    { buttonKey: "waiting", label: "来店・待ち方確認", keys: ["explained_duration_and_wait", "confirmed_waiting"], done: passed("explained_duration_and_wait") || passed("confirmed_waiting") || anyStaffText(explainsWaiting), na: notApplicable("explained_duration_and_wait") && notApplicable("confirmed_waiting"), staffText: "当日はご来店いただき、店内でお待ちになりますか。", responseText: "出かける可能性があるので、一応代車を用意してほしいんですが、できますか？", audioId: "inspection_waiting_followup_loaner_request" },
    { buttonKey: "loaner", label: "代車案内", keys: ["explained_loaner"], done: passed("explained_loaner"), na: notApplicable("explained_loaner"), staffText: "早めのご予約ですので、代車をご用意できます。", responseText: "お願いします。", audioId: "inspection_booking_invitation_accept_customer" },
    { buttonKey: "bookingTime", label: "予約手続き時間", keys: ["confirmed_booking_time"], done: passed("confirmed_booking_time"), na: notApplicable("confirmed_booking_time"), staffText: "このまま予約手続きを進めます。10分程度お時間をいただきますが、よろしいでしょうか。", responseText: "大丈夫ですよ。", audioId: "inspection_confirmed_booking_time_customer" },
    { buttonKey: "documents", label: "荷物・必要書類", keys: ["explained_documents"], done: passed("explained_documents"), na: notApplicable("explained_documents"), staffText: "当日は車内と荷室の荷物を降ろしてください。車検証。自賠責の証明書。納税証明書。この3点をお持ちください。", responseText: "はい。", audioId: "inspection_explained_documents_customer" },
    { buttonKey: "lockArrival", label: "ロックナット・15分前", keys: ["explained_lock_and_arrival"], done: passed("explained_lock_and_arrival"), na: notApplicable("explained_lock_and_arrival"), staffText: "ロックナットを使用している場合はキーまたはアダプターをお持ちいただき、受付の15分前にご来店ください。", responseText: "分かりました。", audioId: "inspection_explained_lock_and_arrival_customer" },
    { buttonKey: "reminder", label: "3日前確認連絡", keys: ["confirmed_reminder_contact"], done: passed("confirmed_reminder_contact"), na: notApplicable("confirmed_reminder_contact"), staffText: "入庫日の3日前に確認のお電話をいたします。この携帯へのご連絡でよろしいでしょうか。", responseText: "この携帯にお願いします。", audioId: "inspection_confirmed_reminder_contact_customer" },
    { buttonKey: "recap", label: "入庫日時最終確認", keys: ["recapped_appointment"], done: passed("recapped_appointment"), na: notApplicable("recapped_appointment"), staffText: "佐藤様、8月30日午前10時、代車をご用意してお待ちしております。", responseText: "お願いします。", audioId: "inspection_recapped_appointment_customer" },
    { buttonKey: "closing", label: "終了挨拶", keys: ["closed_politely"], done: passed("closed_politely"), na: notApplicable("closed_politely"), staffText: "本日はありがとうございました。当日はよろしくお願いいたします。", responseText: "ありがとうございました。", audioId: "inspection_closed_politely_customer" }
  ];
  const currentStepKey = scenario.steps?.[state.scriptStep]?.key;
  const activeIndex = state.started && !state.ended
    ? checkpoints.findIndex((item) => !item.done && !item.na && item.keys.includes(currentStepKey))
    : -1;
  const fallbackActiveIndex = state.started && !state.ended && activeIndex < 0
    ? checkpoints.findIndex((item) => !item.done && !item.na)
    : activeIndex;
  const completedCount = checkpoints.filter((item) => item.done).length;

  if (els.customerSpeechSummary) {
    els.customerSpeechSummary.textContent = !state.started
      ? `開始前／全${checkpoints.length}項目`
      : `完了 ${completedCount}／${checkpoints.length}`;
  }
  if (els.requiredCustomerSpeech) {
    els.requiredCustomerSpeech.innerHTML = checkpoints.map((item, index) => {
      const status = item.done ? "done" : item.na ? "na" : index === fallbackActiveIndex ? "active" : "pending";
      const statusLabel = item.done ? "確認済み" : item.na ? "対象外" : status === "active" ? "対応中" : "未確認";
      const marker = item.done ? "✓" : String(index + 1);
      const disabled = !state.started || state.ended || state.customerReplyPending ? " disabled" : "";
      return `<button class="inspection-checkpoint is-${status}" type="button"
        data-inspection-button-key="${escapeHtml(item.buttonKey)}"
        data-inspection-staff-text="${escapeHtml(item.staffText)}"
        data-inspection-response="${escapeHtml(item.responseText)}"
        data-inspection-audio-id="${escapeHtml(item.audioId)}"
        aria-label="${escapeHtml(item.label)}: ${statusLabel}。スタッフ発話の代わりに押す"${disabled}>
        <span class="inspection-checkpoint-number">${marker}</span>
        <strong>${escapeHtml(item.label)}</strong>
        <span class="inspection-checkpoint-state">${statusLabel}</span>
      </button>`;
    }).join("");
  }
  if (els.confirmedCustomerSpeech) {
    els.confirmedCustomerSpeech.innerHTML = "";
  }
}

function handleInspectionCheckpointTest(event) {
  const button = event.target.closest("[data-inspection-button-key]");
  if (
    !button
    || !isVehicleInspectionScenario()
    || !state.started
    || state.ended
    || state.customerReplyPending
  ) return;

  const buttonKey = button.dataset.inspectionButtonKey || "";
  let staffText = button.dataset.inspectionStaffText || "";
  if (typeof inspectionHighMileage === "function" && inspectionHighMileage() && buttonKey === "duration") {
    staffText = state.inspectionMileageVariant === "over60000" ? "オイル交換も含めてワンデー車検で1日お預かりします。" : "オイル交換も含めてお預かりして整備します。";
  }
  const responseText = button.dataset.inspectionResponse || "";
  const audioId = button.dataset.inspectionAudioId || "";
  if (!buttonKey || !staffText || !responseText) return;

  stopSpeechInput({ preserveSession: true });
  stopCustomerPlayback();
  addMessage("staff", staffText, { immediate: true, hiddenFromConversation: true });
  state.inspectionButtonChecks[buttonKey] = true;
  if (typeof isPickupInspectionScenario === "function" && isPickupInspectionScenario()) { handleScriptedStaffReply(staffText); return; }

  const markPassed = (key) => {
    const step = scenario.steps.find((item) => item.key === key);
    if (step) markScriptedStepPassed(step, `進行ボタン: ${buttonKey}`);
  };
  const directStepKeys = {
    identity: ["confirmed_identity"],
    introduction: ["introduced_self"],
    thanks: ["thanked_customer"],
    inspectionNotice: ["explained_inspection_notice", "explained_available_period"],
    availability: ["asked_availability"],
    concerns: ["asked_vehicle_concerns"],
    loaner: ["explained_loaner"],
    bookingTime: ["confirmed_booking_time"],
    documents: ["explained_documents"],
    lockArrival: ["explained_lock_and_arrival"],
    reminder: ["confirmed_reminder_contact"],
    recap: ["recapped_appointment"],
    closing: ["closed_politely"]
  };
  (directStepKeys[buttonKey] || []).forEach(markPassed);
  if (buttonKey === "mileage") state.inspectionMileageAsked = true;
  if (["mileage", "duration", "waiting"].every((key) => state.inspectionButtonChecks[key])) {
    markPassed("explained_duration_and_wait");
  }
  if (buttonKey === "waiting") markPassed("confirmed_waiting");
  if (buttonKey === "appointment") {
    state.proposedAppointment = { month: 8, day: 30, hour: 10, minute: 0 };
    markPassed("proposed_appointment");
  }

  while (
    scenario.steps[state.scriptStep]
    && state.analyses.some((analysis) =>
      analysis.stepKey === scenario.steps[state.scriptStep].key
      && (analysis.passed || analysis.notApplicable)
    )
  ) {
    state.scriptStep += 1;
  }
  if (scenario.steps[state.scriptStep]) {
    state.currentState = scenario.steps[state.scriptStep].state;
  }
  state.turn += 1;
  if (els.speechNote) {
    els.speechNote.textContent = "ボタンをスタッフ発話として反映しました。AIお客様の音声終了後に次の項目を選べます。";
  }
  const finished = buttonKey === "closing" && Boolean(state.proposedAppointment);
  addMessage("customer", responseText, {
    audioId,
    immediate: true,
    skipSpeechInputRestart: true,
    onCommitted: finished
      ? () => finishRoleplay({ keepCustomerPlayback: true })
      : null
  });
  renderProgress();
}

function renderProgress() {
  const booking = state.proposedAppointment;
  const pendingBooking = state.inspectionAppointmentCandidate;
  const displayBooking = booking || pendingBooking;
  window.ROLEPLAY_INTENT_ASSIST?.updateDecisionState?.({
    appointment: displayBooking ? `${booking ? '確定' : '候補・未確定'}：${displayBooking.month}月${displayBooking.day}日 ${displayBooking.hour}時${Number(displayBooking.minute || 0)}分` : state.scriptedPartialReplies?.inspectionPickupDate?.text ? `${state.scriptedPartialReplies.inspectionPickupDate.text}を認識済み／時刻未確認` : '未確定',
    route: `${state.inspectionPickupOutcome === 'pickup' ? '引取' : state.inspectionPickupOutcome === 'visit' ? '来店' : '未確定'} ／ ${state.pickupAudioMemory?.location === 'home' ? '自宅' : state.pickupAudioMemory?.location === 'workplace' ? '職場' : '場所未確定'}`
  });
  const visible = els.progressEnabled?.checked !== false;
  const customerVisible = renderCustomerInfo();
  const usesInspectionCheckpoints = isVehicleInspectionScenario();
  if (els.stickyContext) els.stickyContext.hidden = !customerVisible && !visible;
  if (els.progressPanel) els.progressPanel.hidden = !visible || usesInspectionCheckpoints;
  if (els.stateLabel) els.stateLabel.hidden = !visible;
  if (els.progressToggleState) els.progressToggleState.textContent = visible ? "ON" : "OFF";
  renderCustomerSpeechIndicator(visible);
  if (!visible) return;

  const merged = mergedProgressAchievements();
  const statusLabels = {
    active: "対応中",
    done: "確認済み",
    warning: "再確認必要",
    na: "対象外",
    "": "未確認"
  };
  if (!usesInspectionCheckpoints) {
    els.progressStrip.innerHTML = scenario.progress
      .map((item) => {
        const status = scenario.mode === "staff-led-scripted"
          ? scriptedProgressStatus(item)
          : serviceProgressStatus(item, merged);
        const klass = status ? `is-${status}` : "";
        const statusLabel = statusLabels[status];
        return `<div class="progress-item ${klass}" aria-label="${escapeHtml(item.label)}: ${statusLabel}">
          ${escapeHtml(item.label)}
          <span class="progress-status">${statusLabel}</span>
        </div>`;
      })
      .join("");
  }
  const active = scenario.progress.find((item) => item.state === state.currentState);
  els.stateLabel.textContent = !state.started ? "開始前" : active ? active.label : "進行中";
}

function audioPath(audioId) {
  const item = audioIndex.get(audioId);
  if (!item || item.status !== "ready") return "";
  const voice = audioDb.voices?.[els.voiceSelect?.value] || audioDb.voices?.[audioDb.defaultVoice];
  const basePath = audioId.startsWith("inspection_")
    ? voice?.basePath
    : audioDb.basePath;
  return `${basePath || "audio/"}${item.file}`;
}

function updateVoiceSelection() {
  const voiceKey = els.voiceSelect?.value || audioDb.defaultVoice;
  const voice = audioDb.voices?.[voiceKey];
  if (!voice) return;
  localStorage.setItem("roleplayVoice", voiceKey);
  const usesInspectionVoice = isVehicleInspectionScenario();
  if (els.voiceSelect) els.voiceSelect.disabled = !usesInspectionVoice;
  if (els.voiceCredit) {
    els.voiceCredit.textContent = usesInspectionVoice ? voice.credit : "従来音声";
    if (usesInspectionVoice) els.voiceCredit.href = voice.creditUrl;
    else els.voiceCredit.removeAttribute("href");
  }
}

function interactionDelayMs() {
  const selected = Number(els.interactionDelaySelect?.value);
  return [200, 300, 500, 800, 1000, 1500].includes(selected) ? selected : 500;
}

function speechDecisionDelayMs() {
  const selected = Number(els.speechDecisionDelaySelect?.value);
  return [500, 800, 1000, 1500, 2000, 2500, 3000, 4000].includes(selected) ? selected : 3000;
}

function setCustomerReplyPending(pending) {
  state.customerReplyPending = pending;
  els.replyForm?.setAttribute("aria-busy", String(pending));
  const shouldDisable = pending || state.ended;
  if (els.staffInput) els.staffInput.disabled = shouldDisable;
  if (els.micButton) els.micButton.disabled = shouldDisable;
  if (els.sendButton) els.sendButton.disabled = shouldDisable;
}

function cancelPendingCustomerReply() {
  if (customerReplyTimer) {
    window.clearTimeout(customerReplyTimer);
    customerReplyTimer = null;
  }
  setCustomerReplyPending(false);
}

function registered12MonthCustomerMessage(role, text, audioId) {
  if (role !== "customer" || scenario.id !== "service-12month-visit-promotion") {
    return { text, audioId };
  }
  const item = audioIndex.get(audioId);
  if (item?.status === "ready" && audioPath(audioId)) {
    return { text: item.text, audioId };
  }
  const fallbackAudioId = scenario.audio.continueGeneric;
  const fallbackItem = audioIndex.get(fallbackAudioId);
  return {
    text: fallbackItem?.text || "ありがとうございます。続けてお願いします。",
    audioId: fallbackAudioId
  };
}

function inspectionEmergencyAudio(text, audioId) {
  if (!isVehicleInspectionScenario()) return null;
  const item = audioIndex.get(audioId);
  if (item?.text === text && audioPath(audioId)) return null;
  const matching = [...audioIndex.values()].find(item => item.text === text && audioPath(item.id));
  if (matching) return {text, audioId:matching.id};
  const staffText = state.transcript.filter(m => m.role === 'staff').at(-1)?.text || '';
  const issue = {key:'missing-response|' + text, text, audioId:audioId || '未登録',
    audioFile:item?.file || '音声ファイルなし', staffText,
    reason:'適切な登録音声なし。「はい。」で非常代替。本来の返答：' + text + '／スタッフ：' + staffText,
    createdAt:new Date().toISOString(), status:'needed'};
  try {
    const issues = JSON.parse(localStorage.getItem('roleplayAudioIssues') || '[]');
    issues.unshift(issue);
    localStorage.setItem('roleplayAudioIssues', JSON.stringify(issues));
  } catch (_) { /* Transcript retains the record even when local storage is unavailable. */ }
  return {text:'はい。', audioId:'inspection_thanked_customer_retry',
    emergencyAudio:{intendedText:text, intendedAudioId:audioId || '', staffText, reason:'missing_registered_audio'}};
}

function commitMessage(role, text, options = {}) {
  const emergency = role === 'customer' ? inspectionEmergencyAudio(text, options.audioId || '') : null;
  if (emergency) { text = emergency.text; options = {...options,audioId:emergency.audioId,emergencyAudio:emergency.emergencyAudio}; }

  const registeredCustomerMessage = registered12MonthCustomerMessage(
    role,
    text,
    options.audioId || ""
  );
  const message = {
    role,
    text: registeredCustomerMessage.text,
    at: new Date().toISOString(),
    audioId: registeredCustomerMessage.audioId,
    audioSrc: audioPath(registeredCustomerMessage.audioId),
    ...(options.answerTarget ? {decision: {answerTarget: options.answerTarget}} : {}),
    ...(options.emergencyAudio ? {emergencyAudio:options.emergencyAudio} : {}),
    hiddenFromConversation: options.hiddenFromConversation === true
  };
  state.transcript.push(message);
  if (typeof options.onReplyAccepted === 'function') options.onReplyAccepted(message);
  window.ROLEPLAY_INTENT_ASSIST?.traceMessage?.(message);

  if (
    role === "customer"
    && isVehicleInspectionScenario()
    && /代車.*(?:貸して|用意して|借りたい|お願い|ほしい)/.test(normalizeScriptedText(message.text))
  ) {
    state.inspectionLoanerRequested = true;
  }
  if (
    role === "customer"
    && isVehicleInspectionScenario()
    && /どれ(?:くらい|ぐらい).*時間.*かか/.test(normalizeScriptedText(message.text))
  ) {
    state.inspectionDurationQuestionAsked = true;
  }
  if (role === 'customer' && isVehicleInspectionScenario()) {
    const staffText = state.transcript.filter(m=>m.role==='staff').at(-1)?.text || '';
    message.decision = {...(message.decision || {}),
      ...(options.semanticSelection ? {
        answerTarget:options.semanticSelection.answerTarget,
        meaning:options.semanticSelection.topic,
        selectedId:options.semanticSelection.id,
        route:'LLM意味判定を採用・顧客設定と登録音声を確認'
      } : {}),
      answerTarget:options.semanticSelection?.answerTarget || message.decision?.answerTarget || inspectionLastQuestionClause(staffText),
      adoptedId:message.audioId || '',
      before:inspectionDecisionBefore || inspectionDecisionState(), after:inspectionDecisionState()};
  }
  renderConversation();
  renderProgress();
  if (role === "customer" && !options.deferCustomerPlayback) {
    const onCustomerFinished = options.skipSpeechInputRestart === true
      ? null
      : startSpeechInputAfterCustomer;
    if (els.audioEnabled.checked && message.audioSrc) {
      playAudio(message.audioSrc, message.text, false, onCustomerFinished);
    } else if (onCustomerFinished) {
      onCustomerFinished();
    }
  } else if (role !== "staff" && role !== "customer" && message.audioSrc && els.audioEnabled.checked) {
    playAudio(message.audioSrc, message.text, false);
  }
  if (typeof options.onCommitted === "function") options.onCommitted(message);
}

function isInspectionServiceDismissal(text) {
  return /(?:よそ|他店|他のお店|別のお店).{0,12}(?:入れてください|行ってください|頼んでください|やってください|受けてください|やっていただいて構いません)|(?:車検|車|予約).{0,8}(?:お願いしたくない|受け付けません|受けたくない)/.test(normalizeScriptedText(text));
}

function answerInspectionServiceDismissal(text) {
  if (!isInspectionServiceDismissal(text)) return false;
  if (state.ended) return true;
  state.turn += 1;
  state.ended = true;
  addMessage("system", "不適切な発言があった為、ロープレを終了します", {
    audioId: "roleplay_terminated_inappropriate_speech", immediate: true
  });
  finishRoleplay({ keepCustomerPlayback: true });
  return true;
}

function inspectionAcknowledgementCandidates(text) {
  const completeExplanation = /(?:朝.*預か.*夕方.*返|作業時間).*(?:できますが|ございますが)[。]*$/.test(normalizeScriptedText(text));
  if (isInspectionServiceDismissal(text)) return [];
  if (!isVehicleInspectionScenario() || state.ended || (isInspectionIncompleteOrNoiseUtterance(text) && !completeExplanation)
    || isInspectionFinalClosingThanks(text) || hasInspectionSelfIntroduction(normalizeScriptedText(text))
    || hasCourtesyExpression(normalizeScriptedText(text))
    || inspectionAppointmentDateCandidates(text).length) return [];
  const n = normalizeScriptedText(text);
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  const instruction = /(?:持ってきて|持参|お持ち|荷物|荷室|トランク|工具|分前)/.test(n)
    && /(?:ください|いただけ|お願い|空に)/.test(n) && !isScriptedQuestion(q);
  const consent = /(?:オイル交換|予約|手続き)/.test(n)
    && /(?:よろしい|よろしかった|大丈夫|いいですか)/.test(q)
    && !/(?:不要|できません|できない|キャンセル|変更|どちら|何|いつ)/.test(q);
  let action, ids;
  if (instruction) return ['inspection_explained_lock_and_arrival_customer'].map(id => audioIndex.get(id))
    .filter(item => item?.status === 'ready').map(item => ({id:item.id,text:item.text,action:'inspection_ack_understood'}));
  if (consent) return ['inspection_recapped_appointment_customer','inspection_pickup_confirmed_customer'].map(id => audioIndex.get(id))
    .filter(item => item?.status === 'ready').map(item => ({id:item.id,text:item.text,action:'inspection_ack_consent'}));
  if (/(?:お持ち(?!込)|持参|降ろ|ご準備|ご用意|ご確認|ロックナット|アダプタ|分前にご来店)/.test(q)
    && /(?:ください|いただけ|お願い)/.test(q)) {
    action = "inspection_ack_understood";
    ids = ["inspection_explained_lock_and_arrival_customer"];
  } else if (isScriptedQuestion(q)) {
    if (/(?:どちら|どっち|それとも|何|いつ|いくつ)/.test(q)) return [];
    const operation = /(?:予約|手続き|お手続き|このまま|代車.{0,14}(?:用意|手配)|引取.{0,14}手配)/.test(q);
    if (!operation || !/(?:よろしい|大丈夫|いいですか)/.test(q)
      || /(?:不要|できません|できない|キャンセル|変更)/.test(q)) return [];
    action = "inspection_ack_consent";
    ids = ["inspection_pickup_confirmed_customer", "inspection_recapped_appointment_customer"];
  } else if (/(?:お持ち(?!込)|持参|ご用意ください|降ろ|ロックナット|アダプタ|ご準備|ご確認ください|分前にご来店)/.test(q)) {
    action = "inspection_ack_understood";
    ids = ["inspection_explained_lock_and_arrival_customer"];
  } else if (/(?:です|ます|できますが|ございますが|ください)[。！!]*$/.test(q)
    && !/(?:希望|お願い|入庫|来店|引取|代車)/.test(q)) {
    action = "inspection_ack_listening";
    ids = ["inspection_thanked_customer_retry", "inspection_ack_listening_ee", "inspection_explained_lock_and_arrival_customer"];
  } else return [];
  return ids.map(id => audioIndex.get(id)).filter(item => item?.status === "ready" && audioPath(item.id))
    .map(item => ({id:item.id,text:item.text,action}));
}

function inspectionNeutralReplyForContext(staff) {
  const n = normalizeScriptedText(staff);
  const question = isScriptedQuestion(n);
  const history = state.transcript.filter(m => m.role === 'staff').map(m => normalizeScriptedText(m.text));
  const durationKnown = history.some(t => /(?:90分|1時間半|[0-9]+時間|[0-9]+分(?:程度|ほど|で|かか))/.test(t)
    || /(?:終了|終わ|完了|返却|お返し)/.test(t) && /[0-9]+時(?!間)/.test(t));
  if (/(?:お日にち|日程|都合).*(?:いつ|何日).*(?:ですか|でしょうか|よろしかった)/.test(n)) return 'inspection_day_preference_answer';
  if (/(?:ご覧いただく|ご確認いただく).*(?:可能|よろし).*(?:ですか|でしょうか)/.test(n)) return 'inspection_confirmed_booking_time_customer';
  if (/(?:入庫日|[0-9]+月[0-9]+日).*(?:いいでしょうか|いいですか)/.test(n)) return 'inspection_recapped_appointment_customer';
  if (asksInspectionIdentityConfirmation(staff)) return 'inspection_confirmed_identity_customer';
  if (/(?:ワンデー|1日車検|一日車検)/.test(n)) return durationKnown ? 'inspection_confirmed_booking_time_customer' : 'inspection_explained_duration_and_wait_retry';
  if (/(?:預かり|預からせ)/.test(n) && question) return 'inspection_confirmed_booking_time_customer';
  if (/(?:お預かり|預からせ)/.test(n) && /(?:ご来店|来店)/.test(n)
    && /(?:いただければと思います|いただきます|お願いします)[。！!]*$/.test(n)) return 'inspection_explained_lock_and_arrival_customer';
  if (/(?:工具|持参|ご準備|荷室|トランク|車検証|自賠責|納税)/.test(n)
    && /(?:ください|お願い|ご用意|ご準備)/.test(n)) return 'inspection_explained_lock_and_arrival_customer';
  if (/(?:代車|お届け|返却|完了|終了)/.test(n) && /(?:用意|伺います|予定です|します|いたします)/.test(n)
    && !/(?:何時|いつ|どのくらい)/.test(n)) return 'inspection_explained_lock_and_arrival_customer';
  if (/(?:よろしくお願い|予約.{0,12}(?:入れます|入れて|承り))/.test(n)) return 'inspection_recapped_appointment_customer';
  if (question && /(?:待ち車検|町車検)/.test(n)) return durationKnown ? 'inspection_recapped_appointment_customer' : 'inspection_explained_duration_and_wait_retry';
  if (question && /(?:電話|手続き|お時間|聞きたい)/.test(n)) return 'inspection_confirmed_booking_time_customer';
  if (question && /(?:いかが|よろしい|大丈夫)/.test(n)) return durationKnown ? 'inspection_confirmed_booking_time_customer' : 'inspection_explained_duration_and_wait_retry';
  if (/^(?:はい[。、]*)?(?:どうも|本日は|ご予約|それでは|では|はい|ええ|[。、])*ありがとう(?:ございます|ございました)[。！!]*$/.test(n)) return 'inspection_thanked_customer_customer';
  return null;
}

function contextualInspectionAcknowledgement(role, text, options) {
  if (options.semanticSelection || options.audioId === "inspection_closed_politely_customer") return {text, options};
  if (role !== "customer" || !isVehicleInspectionScenario()
    || !["はい。", "ええ。", "分かりました。", "お願いします。", "はい、お願いします。", "大丈夫ですよ。", "ありがとうございました。"].includes(text)) return {text, options};
  // Only substitute neutral replies. Never replace a date, preference, factual answer or question.
  const staff = state.transcript.filter(m => m.role === "staff").at(-1)?.text;
  if (!staff) return {text, options};
  if (options.audioId === "inspection_confirmed_booking_time_customer"
    && inspectionReplyFocus(staff)?.topic === "call_permission"
    && hasExplicitBookingContinuationConfirmation(staff)) return {text, options};
  const explicitId = ['はい。','ええ。','ありがとうございました。'].includes(text) ? inspectionNeutralReplyForContext(staff) : null;
  const explicit = explicitId && audioIndex.get(explicitId);
  if (explicit) return {text:explicit.text,options:{...options,audioId:explicit.id}};
  let candidates = inspectionAcknowledgementCandidates(staff);
  // Only vary a neutral reply after legacy date validation, without changing state.
  if (!candidates.length && inspectionAppointmentDateCandidates(staff).length
    && /(?:いかが|お願いできます|よろし)/.test(staff) && !state.inspectionPickupActive) {
    const item = audioIndex.get('inspection_explained_lock_and_arrival_customer');
    if (item?.status === 'ready') candidates = [{id:item.id,text:item.text}];
  }
  if (!candidates.length) return {text, options};
  const previous = state.transcript.filter(m => m.role === "customer").at(-1)?.text;
  const selected = inspectionAcknowledgementSelection?.text === staff
    ? candidates.find(c => c.id === inspectionAcknowledgementSelection.id) : null;
  const candidate = selected && (selected.text !== previous || candidates.length === 1) ? selected
    : candidates.find(c => c.text !== previous) || candidates[0];
  return {text:candidate.text,options:{...options,audioId:candidate.id}};
}

function inspectionDurationAnswerEvidence(text) {
  const t = normalizeScriptedText(text).replace(/\d{1,2}月(?:の)?\d{1,2}日/g,'');
  return /(?:[0-9一二三]+時間|[0-9]+分|[0-9一二三]+泊[0-9一二三]+日|[0-9一二三]+日(?:ほど|くらい|で|お預かり))/.test(t)
    || /朝.{0,16}預か.{0,24}夕方.{0,12}(?:渡し|返し|返却|納車)/.test(t);
}
const inspectionQuestionTopics = [
  {key:'duration',label:'作業時間',question:/(?:どれくらい|どのくらい|どれぐらい).*(?:時間|かか)|何時間/,answer:t=>inspectionDurationAnswerEvidence(t)},
  {key:'time',label:'入庫時刻',question:/何時が空いて|何時に(?:伺|行|来)|具体的な日時/,answer:t=>{const admission=inspectionAdmissionTimeText(t);return [...admission.matchAll(/\d{1,2}時(?!間)/g)].length === 1 && !/(?:それとも|または)/.test(admission)}},
  {key:'store',label:'近隣店舗名',question:/近くのお店は.*どちら/,answer:t=>Boolean(inspectionVisitStoreName(t))},
  {key:'loaner',label:'代車の用意',question:/代車.*(?:用意して|貸して|借り|できますか)/,answer:t=>/代車/.test(t)&&/(?:用意|貸|ご利用|ございます|ありません|できません|可能|無料)/.test(t)},
  {key:'documents',label:'持参品',question:/必要な物を教えて|ほかに持って行く物/,answer:t=>/(?:車検証|自賠責|納税証明|ロックナット|専用工具)/.test(t)},
  {key:'expiry',label:'車検期限',question:/車検はいつまで|いつまでに受け/,answer:t=>/(?:満了|期限|車検切れ)/.test(t)&&/\d{1,2}月\d{1,2}日/.test(t)}
];
function inspectionStoreQuestionHistory() {
  // The caller's opening store name does not answer which nearby store is offered.
  let start = -1;
  state.transcript.forEach((m,index) => {
    if (start < 0 && m.role === 'staff' && /(?:近く|近隣|最寄り).{0,20}(?:店舗|店)/.test(normalizeScriptedText(m.text))
      && !inspectionVisitStoreName(m.text)) start = index;
  });
  return state.transcript.slice(Math.max(0,start));
}
function inspectionUnansweredQuestions() {
  if (!isVehicleInspectionScenario()) return [];
  return inspectionQuestionTopics.filter(topic => {
    const history = topic.key === 'time' ? inspectionTimeQuestionHistory() : topic.key === 'store' ? inspectionStoreQuestionHistory() : state.transcript;
    return history.some(m=>m.role==='customer'&&topic.question.test(normalizeScriptedText(m.text)))
      && !history.some(m=>m.role==='staff'&&topic.answer(normalizeScriptedText(m.text)));
  });
}
function inspectionTimeQuestionHistory() {
  const history = state.transcript;
  let currentDate = '', month = '', start = 0;
  history.forEach((m,index) => {
    if (m.role !== 'staff') return;
    const n = normalizeScriptedText(m.text);
    if (/(?:満了|期限|以降|作業可能|返却|終了|納車|お返し|届け)/.test(n)
      && !/(?:いかが|変更|来店|伺)/.test(n)) return;
    if (!hasInspectionScheduleQuestionIntent(n) && !/(?:変更|予約|来店|伺|預かり)/.test(n)) return;
    let dates = inspectionAppointmentDateCandidates(m.text);
    if (!dates.length && month && !/\d{1,2}月/.test(n) && /\d{1,2}日/.test(n)) dates = inspectionAppointmentDateCandidates(`${month}月${n}`);
    if (dates.length !== 1) return;
    const key = `${Number(dates[0].month)}/${Number(dates[0].day)}`;
    month = dates[0].month;
    if (key !== currentDate) { currentDate = key; start = index; }
  });
  return history.slice(start);
}
function inspectionRepeatedQuestionReply(text, options) {
  const topic=inspectionQuestionTopics.find(q=>q.question.test(normalizeScriptedText(text)));
  if (!topic) return {text,options};
  const history = topic.key === 'time' ? inspectionTimeQuestionHistory() : topic.key === 'store' ? inspectionStoreQuestionHistory() : state.transcript;
  const answered=history.some(m=>m.role==='staff'&&topic.answer(normalizeScriptedText(m.text)));
  const asked=history.some(m=>m.role==='customer'&&topic.question.test(normalizeScriptedText(m.text)));
  if (!answered&&!asked) return {text,options};
  const id=options.audioId==='inspection_current_mileage_and_duration_customer'?'inspection_current_mileage_customer':answered?'inspection_explained_lock_and_arrival_customer':'inspection_ack_listening_ee';
  const item=audioIndex.get(id);
  if (item) window.ROLEPLAY_INTENT_ASSIST?.noteDecision?.({candidate:text,reason:answered?'回答済みのため質問を抑止':'同じ対象への質問済み・未回答のため繰り返しを抑止'});
  return item ? {text:item.text,options:{...options,audioId:id}} : {text,options};
}

function addMessage(role, text, options = {}) {
  // All reply paths must use the same customer mileage as scoring.
  if (role === 'customer' && isVehicleInspectionScenario()
    && ['inspection_current_mileage_customer','inspection_current_mileage_and_duration_customer','inspection_current_mileage_over60000_customer','inspection_current_mileage_120000_customer'].includes(options.audioId)) {
    const preserveLow = !['over60000','120000'].includes(state.inspectionMileageVariant) && ['inspection_current_mileage_customer','inspection_current_mileage_and_duration_customer'].includes(options.audioId);
    const mileage = preserveLow ? {text:audioIndex.get(options.audioId).text,audioId:options.audioId} : inspectionMileageReply();
    text = mileage.text; options = {...options,audioId:mileage.audioId};
  }
  if (role === 'customer' && options.audioId === 'inspection_confirmed_reminder_contact_customer') {
    const latest = state.transcript.filter(m=>m.role==='staff').at(-1)?.text || '';
    if (!options.semanticSelection && !asksInspectionReminderContactDestination(options.answerTarget || inspectionLastQuestionClause(latest))) {
      text = 'はい。'; options = {...options,audioId:'inspection_thanked_customer_retry'};
    }
  }
  if (!options.answerTarget) {
    ({text, options} = contextualInspectionAcknowledgement(role, text, options));
    if (role === 'customer') ({text, options} = guardInspectionFinalQuestionReply(text, options));
  }
  if (role === "customer" && isPickupInspectionScenario() && state.pickupAudioMemory
    && !state.pickupAudioMemory.location && options.audioId === "inspection_pickup_location_customer") {
    state.pickupAudioMemory.location = "home";
  }
  if (role === "customer" && isPickupInspectionScenario()
    && state.pickupAudioMemory?.location === "workplace"
    && options.audioId === "inspection_pickup_location_customer") {
    options = { ...options, audioId: "inspection_pickup_workplace_request" };
    text = audioIndex.get(options.audioId).text;
  }
  if (role === 'customer' && isVehicleInspectionScenario() && !options.answerTarget) {
    ({text, options} = inspectionRepeatedQuestionReply(text, options));
  }
  const previousMessage = state.transcript[state.transcript.length - 1];
  const delay = role === "customer"
    && previousMessage?.role === "staff"
    && options.immediate !== true
      ? interactionDelayMs()
      : 0;

  if (delay <= 0) {
    commitMessage(role, text, options);
    return;
  }

  cancelPendingCustomerReply();
  setCustomerReplyPending(true);
  customerReplyTimer = window.setTimeout(() => {
    customerReplyTimer = null;
    setCustomerReplyPending(false);
    commitMessage(role, text, options);
  }, delay);
}

function renderConversation() {
  if (els.conversationHighlightLegend) {
    els.conversationHighlightLegend.hidden = !isVehicleInspectionScenario();
  }
  if (state.transcript.length === 0) {
    els.conversation.innerHTML = `
      <div class="empty-state">
        <strong>ロープレ開始を押してください</strong>
        <span>AIお客様役との会話がここに表示されます。</span>
      </div>`;
    return;
  }

  els.conversation.innerHTML = state.transcript
    .map((message, index) => ({ message, index }))
    .filter(({ message }) => !message.hiddenFromConversation)
    .map(({ message, index }) => {
      const roleClass = message.role === "customer" ? "customer" : message.role === "staff" ? "staff" : "system";
      const speaker = message.role === "customer" ? "AIお客様" : message.role === "staff" ? "スタッフ" : "判定メモ";
      const audioButton = message.role === "customer"
        ? `<button class="play-audio" type="button" data-audio-index="${index}" aria-label="お客様音声を再生">再生</button>`
        : "";
      const issueButton = state.ended && message.role === "customer"
        ? `<button class="report-audio" type="button" data-report-audio-index="${index}" aria-label="矛盾または不足音声として記録">矛盾・音声不足を記録</button>`
        : "";
      const messageText = message.role === "staff"
        && isVehicleInspectionScenario()
          ? renderInspectionConversationHighlights(message.text)
          : escapeHtml(message.text);
      return `
        <div class="message ${roleClass}">
          <div class="message-top">
            <span class="speaker">${speaker}</span>
            <span class="message-tools">${audioButton}${issueButton}</span>
          </div>
          <span>${messageText}</span>
        </div>`;
    })
    .join("");
  els.conversation.scrollTop = els.conversation.scrollHeight;
}

function stopCustomerPlayback() {
  customerPlaybackGeneration += 1;
  if (speechInputStartTimer) {
    window.clearTimeout(speechInputStartTimer);
    speechInputStartTimer = null;
  }
  if (activeCustomerAudio) {
    const audio = activeCustomerAudio;
    activeCustomerAudio = null;
    audio.pause();
    audio.removeAttribute("src");
    try {
      audio.load();
    } catch (_) {
      // 再生停止後の解放に失敗しても、次の会話進行は止めない。
    }
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function playAudio(src, fallbackText = "", showMissingMessage = true, onFinished = null) {
  stopCustomerPlayback();
  const playbackGeneration = customerPlaybackGeneration;
  const audio = new Audio(src);
  activeCustomerAudio = audio;
  let finished = false;
  const playbackWatchdog = window.setTimeout(() => finishOnce(), 30000);
  const finishOnce = () => {
    if (finished || playbackGeneration !== customerPlaybackGeneration) return;
    finished = true;
    window.clearTimeout(playbackWatchdog);
    if (activeCustomerAudio === audio) activeCustomerAudio = null;
    if (typeof onFinished === "function") onFinished();
  };
  audio.addEventListener("ended", finishOnce, { once: true });
  audio.addEventListener("playing", () => window.ROLEPLAY_INTENT_ASSIST?.tracePlayback?.(src, "再生開始"), { once: true });
  audio.addEventListener("error", () => window.ROLEPLAY_INTENT_ASSIST?.tracePlayback?.(src, "再生失敗"), { once: true });
  audio.addEventListener("error", finishOnce, { once: true });
  audio.play().catch(() => {
    if (showMissingMessage) {
      addMessage("system", `音声ファイルを再生できませんでした: ${src}`);
    }
    finishOnce();
  });
}

function speakCustomerText(text, onFinished = null) {
  stopCustomerPlayback();
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    if (typeof onFinished === "function") onFinished();
    return;
  }
  const playbackGeneration = customerPlaybackGeneration;
  let finished = false;
  const playbackWatchdog = window.setTimeout(() => finishOnce(), 30000);
  const finishOnce = () => {
    if (finished || playbackGeneration !== customerPlaybackGeneration) return;
    finished = true;
    window.clearTimeout(playbackWatchdog);
    if (typeof onFinished === "function") onFinished();
  };
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.rate = 1.05;
  utterance.pitch = 1;
  utterance.addEventListener("end", finishOnce, { once: true });
  utterance.addEventListener("error", finishOnce, { once: true });
  window.speechSynthesis.speak(utterance);
}

function beginAutomaticSpeechInput(noteText, retryCount = 0) {
  if (!state.started || state.ended || speechListening) return false;
  if (!speechRecognition) {
    els.speechNote.textContent = "このブラウザでは音声入力を利用できません。テキスト入力で練習できます。";
    return false;
  }

  // 会話を再開する際、まだ送信していない入力を新しい認識結果に引き継ぐ。
  speechBaseText = els.staffInput?.value.trim() || "";
  speechSessionActive = true;
  if (speechSessionRecoveryTimer) {
    window.clearTimeout(speechSessionRecoveryTimer);
    speechSessionRecoveryTimer = null;
  }
  speechListening = true;
  updateMicButtonPaused();
  els.speechNote.textContent = "音声入力を開始しています。";
  try {
    speechRecognition.start();
    scheduleSpeechStartWatchdog(noteText);
    return true;
  } catch (error) {
    speechListening = false;
    if (speechSessionActive && !state.ended) updateMicButtonPaused();
    else updateMicButton(false);
    // recognition.stop()の完了前にstart()すると、ブラウザーによっては
    // InvalidStateErrorになる。予約確定後の「かしこまりました」など、
    // AI音声を挟まず入力を続ける場面でもマイクをOFFのままにしない。
    if (
      error?.name === "InvalidStateError"
      && retryCount < 6
      && state.started
      && !state.ended
    ) {
      if (speechInputStartTimer) window.clearTimeout(speechInputStartTimer);
      els.speechNote.textContent = "音声入力の再開を待っています。";
      speechInputStartTimer = window.setTimeout(() => {
        speechInputStartTimer = null;
        beginAutomaticSpeechInput(noteText, retryCount + 1);
      }, 120);
      return false;
    }
    if (
      error?.name === "InvalidStateError"
      && speechSessionActive
      && state.started
      && !state.ended
    ) {
      recoverUnresponsiveSpeech(noteText);
      return false;
    }
    speechSessionActive = false;
    updateMicButton(false);
    els.speechNote.textContent = "音声入力を開始できませんでした。マイクボタンを押してください。";
    return false;
  }
}

function clearSpeechStartWatchdog() {
  if (!speechStartWatchdogTimer) return;
  window.clearTimeout(speechStartWatchdogTimer);
  speechStartWatchdogTimer = null;
}

function scheduleSpeechStartWatchdog(noteText) {
  clearSpeechStartWatchdog();
  // 初回はブラウザーのマイク許可操作に時間がかかるため監視しない。
  // 一度正常開始した後の、会話途中の再開停止だけを自動復旧する。
  if (!speechRecognitionHasStarted) return;
  speechStartWatchdogTimer = window.setTimeout(() => {
    speechStartWatchdogTimer = null;
    if (!speechListening || speechRecognitionRunning || !speechSessionActive || state.ended) return;
    recoverUnresponsiveSpeech(noteText);
  }, 1800);
}

function recoverUnresponsiveSpeech(noteText) {
  const exhausted = ++speechStartStalls >= 3;
  speechListening = false;
  updateMicButtonPaused();
  els.speechNote.textContent = "音声入力の応答がないため、自動的に再接続しています。";
  try {
    speechRecognition.abort();
  } catch (_) {
    // すでに停止している場合も復旧タイマーへ進む。
  }
  if (exhausted) {
    stopSpeechInput();
    els.speechNote.textContent = "音声入力の開始に続けて失敗しました。入力内容は保持しています。マイクを押して再試行するか、文字入力で続けてください。";
    return;
  }
  scheduleSpeechSessionRecovery(noteText, 350);
}

function scheduleSpeechSessionRecovery(noteText, delay = 2500) {
  if (speechSessionRecoveryTimer) {
    window.clearTimeout(speechSessionRecoveryTimer);
  }
  if (!speechSessionActive || !state.started || state.ended) {
    speechSessionRecoveryTimer = null;
    return;
  }
  speechSessionRecoveryTimer = window.setTimeout(() => {
    speechSessionRecoveryTimer = null;
    if (!speechSessionActive || !state.started || state.ended || speechListening) return;
    if (state.customerReplyPending || activeCustomerAudio) {
      scheduleSpeechSessionRecovery(noteText, 500);
      return;
    }
    beginAutomaticSpeechInput(noteText);
  }, delay);
}

function startSpeechInputAfterCustomer() {
  if (speechInputStartTimer) {
    window.clearTimeout(speechInputStartTimer);
  }
  const playbackGeneration = customerPlaybackGeneration;
  speechInputStartTimer = window.setTimeout(() => {
    speechInputStartTimer = null;
    if (playbackGeneration !== customerPlaybackGeneration) return;
    beginAutomaticSpeechInput("AIお客様の発話が終了しました。音声入力中です。話し終えたら送信を押してください。");
  }, 180);
}

function startSpeechInputForStaffOpening() {
  beginAutomaticSpeechInput("音声入力中です。お客様のお名前を確認する発話から始めてください。");
}

function startStaffLedOpening() {
  const isVehicleInspection = isVehicleInspectionScenario();
  const ringbackAudioId = scenario.ringbackAudioId
    || (isVehicleInspection ? "inspection_call_ringback" : "");
  const openingCustomerMessage = scenario.openingCustomerMessage
    || (isVehicleInspection ? "はい、もしもし。" : "");
  const openingCustomerAudioId = scenario.openingCustomerAudioId
    || (isVehicleInspection ? "inspection_phone_greeting_customer" : "");

  if (!openingCustomerMessage) {
    startSpeechInputForStaffOpening();
    return;
  }

  const playGreeting = () => addMessage("customer", openingCustomerMessage, {
    audioId: openingCustomerAudioId,
    immediate: true
  });
  const ringbackSrc = audioPath(ringbackAudioId);
  if (els.audioEnabled.checked && ringbackSrc) {
    playAudio(ringbackSrc, "", false, playGreeting);
  } else {
    playGreeting();
  }
}

function staffLedStartInstruction() {
  if (
    isVehicleInspectionScenario()
    && !scenario.ringbackAudioId
  ) {
    return "電話をかけています。呼び出し音の後にお客様が『はい、もしもし』と応答します。顧客情報は『佐藤様／ヤリス／車検満了日9月30日／8月1日以降作業可能』です。応答後に『佐藤様でしょうか』と本人確認を始めてください。";
  }
  return scenario.startInstruction;
}

function clearStaffInput() {
  els.staffInput.value = "";
  speechBaseText = "";
}

function inspectionHighlightPassed(stepKey) {
  return state.analyses.some((analysis) =>
    analysis.stepKey === stepKey && analysis.passed === true
  );
}

function inspectionHighlightPatterns(text) {
  const normalized = normalizeScriptedText(text);
  const rules = [];
  const add = (stepKey, patterns) => rules.push({
    stepKey,
    label: (scenario.scoring || []).find((item) => item.key === stepKey)?.label || stepKey,
    confirmed: inspectionHighlightPassed(stepKey),
    patterns
  });
  const customerName = String(scenario.customerName || "佐藤").replace(/様/g, "");
  const vehicleName = String(scenario.vehicleName || "ヤリス");
  const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
  const escapePattern = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  if (isScriptedQuestion(normalized) && [customerName, "佐藤", "斉藤"].some((name) => name && normalized.includes(name))) {
    add("confirmed_identity", [new RegExp(`${escapePattern(customerName || "佐藤")}\\s*様?`, "g"), /佐藤\s*様?/g, /斉藤\s*様?/g]);
  }
  if (/(?:トヨタ|とよた|豊田)/.test(normalized)) {
    add("introduced_self", [/(?:トヨタ|とよた|豊田)(?:\s*(?:モビリティ|もびりてぃ|モビリヒロ|もびりひろ))?(?:\s*(?:帯広|おびひろ))?/g, /[一-龯々ぁ-んァ-ヶー]{1,12}\s*(?:と\s*(?:申|もう)します|で\s*ございます|と\s*(?:言|い)います)/g]);
  }
  if (hasCourtesyExpression(normalized)) {
    add("thanked_customer", [/(?:日頃|いつも|平素)/g, /お世話にな(?:って(?:おります|います)|り(?:まして)?)/g, /(?:ご利用|ご愛顧)/g, /(?:ありがとう|感謝)/g]);
  }
  if (hasClearInspectionPurposeNotice(normalized)) {
    add("explained_inspection_notice", [new RegExp(escapePattern(vehicleName), "g"), /車検/g, /[0-9０-９]{1,2}\s*月\s*(?:の\s*)?[0-9０-９]{1,2}\s*日/g]);
  }
  if (hasInspectionBookingInvitation(normalized)) {
    add("asked_availability", [/(?:ご都合|都合|ご予定|予定|日程|予約)/g, /(?:お決まり|決まり|いかが|よろしい)/g]);
  }
  if (expiryDate && normalized.includes(expiryDate)) {
    add("explained_available_period", [/[0-9０-９]{1,2}\s*月\s*(?:の\s*)?[0-9０-９]{1,2}\s*日/g, /(?:満了日|満了)/g]);
  }
  if (/(?:走行距離|何キロ|\d+\s*(?:万)?\s*(?:km|キロ)|60分|六十分|75分|七十五分|90分|九十分|1時間|一時間|店内|店舗で|お待ち|待て|待つ)/i.test(normalized)) {
    add("explained_duration_and_wait", [/(?:走行距離|何\s*キロ|[0-9０-９]+\s*(?:万)?\s*(?:km|キロ))/gi, /(?:[6６][0０]\s*分|六十分|[7７][5５]\s*分|七十五分|[9９][0０]\s*分|九十分|[1１]\s*時間|一時間)/g, /(?:店内|店舗で|お待ち|待て|待つ)/g]);
  }
  if (/(?:代車|代わりのお車|代替車)/.test(normalized)) {
    add("explained_loaner", [/(?:代車|代わりのお車|代替車)/g, /(?:ご用意|用意|準備|手配)/g, /(?:早め|お早め|早期|予約)/g]);
  }
  if (hasBookingContinuationConfirmation(normalized)) {
    add("confirmed_booking_time", [/(?:このまま|予約手続き|予約|手続き|進め|続け)/g, /(?:[1１][0０]\s*分|十分|もう少し|お時間|時間)/g]);
  }
  if (inspectionAppointmentProposalMatch(normalized)) {
    add("proposed_appointment", [/[0-9０-９]{1,2}\s*月\s*(?:の\s*)?[0-9０-９]{1,2}\s*日/g, /(?:午前|午後)?\s*[0-9０-９]{1,2}\s*時/g, /(?:いかが|どうでしょう)/g]);
  }
  if (/(?:店内|店舗で|お待ち|待て|待つ|代車|代わりのお車)/.test(normalized) && isScriptedQuestion(normalized)) {
    add("confirmed_waiting", [/(?:店内|店舗で|お待ち|待て|待つ|代車|代わりのお車)/g]);
  }
  if (isScriptedQuestion(normalized) && /(?:気になる|不具合|調子|具合|追加作業|オイル交換)/.test(normalized)) {
    add("asked_vehicle_concerns", [/(?:気になる|不具合|調子|具合|追加作業|オイル交換)/g]);
  }
  if (inspectionTextHasSplitGuidanceKey(normalized, "explained_documents")) {
    add("explained_documents", [/(?:荷物|荷室|トランク|ラゲージ|空荷|荷)/g, /(?:車検証|自賠責(?:保険証明書|保険証書)?|納税証明書?)/g, /(?:空|積|降|下)/g]);
  }
  if (inspectionTextHasSplitGuidanceKey(normalized, "explained_lock_and_arrival")) {
    add("explained_lock_and_arrival", [/(?:ロックナットキー|ロックキー|ロックナット|アダプター|専用工具|外す工具)/g, /(?:[1１][0０]\s*分前|十分前|[1１][5５]\s*分前|十五分前|早め)/g]);
  }
  if (inspectionTextHasSplitGuidanceKey(normalized, "confirmed_reminder_contact")) {
    add("confirmed_reminder_contact", [/(?:[3３]\s*日前|三日前)/g, /(?:確認|連絡|電話)/g, /(?:この携帯|この電話|同じ電話|連絡先|電話番号)/g]);
  }
  const appointment = state.proposedAppointment;
  if (appointment
    && normalized.includes(`${appointment.month}月`)
    && normalized.includes(`${appointment.day}日`)
    && normalized.includes(`${appointment.hour}時`)
    && appointmentPeriodsMatch(appointment, inspectionAppointmentProposalMatch(normalized))
    && [customerName, "佐藤", "斉藤"].some((name) => name && normalized.includes(name))
    && /(?:お待ちしております|ご来店をお待ち|予約を承りました|予約でございます)/.test(normalized)) {
    add("recapped_appointment", [new RegExp(`${escapePattern(customerName || "佐藤")}\\s*様?`, "g"), /佐藤\s*様?/g, /斉藤\s*様?/g, /[0-9０-９]{1,2}\s*月\s*(?:の\s*)?[0-9０-９]{1,2}\s*日/g, /(?:午前|午後)?\s*[0-9０-９]{1,2}\s*時/g]);
  }
  if (/ありがとうございました/.test(normalized)) {
    add("closed_politely", [/ありがとうございました/g]);
  }
  return rules;
}

function renderInspectionConversationHighlights(text) {
  const ranges = [];
  inspectionHighlightPatterns(text).forEach((rule) => {
    rule.patterns.forEach((pattern) => {
      const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
      const matcher = new RegExp(pattern.source, flags);
      let match;
      while ((match = matcher.exec(text)) !== null) {
        if (!match[0]) {
          matcher.lastIndex += 1;
          continue;
        }
        ranges.push({
          start: match.index,
          end: match.index + match[0].length,
          confirmed: rule.confirmed,
          label: rule.label
        });
      }
    });
  });
  if (ranges.length === 0) return escapeHtml(text);

  const boundaries = [...new Set([0, text.length, ...ranges.flatMap((range) => [range.start, range.end])])]
    .sort((left, right) => left - right);
  let html = "";
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    const segment = text.slice(start, end);
    const covering = ranges.filter((range) => range.start <= start && range.end >= end);
    if (covering.length === 0) {
      html += escapeHtml(segment);
      continue;
    }
    const confirmed = covering.some((range) => range.confirmed);
    const labels = [...new Set(covering.map((range) => range.label))].join("／");
    const status = confirmed ? "確認済み" : "一部認識";
    html += `<mark class="conversation-keyword ${confirmed ? "is-confirmed" : "is-partial"}" title="${escapeHtml(`${status}：${labels}`)}">${escapeHtml(segment)}</mark>`;
  }
  return html;
}

function continueSpeechInputWithoutCustomerReply(noteText) {
  if (speechInputStartTimer) {
    window.clearTimeout(speechInputStartTimer);
  }
  speechInputStartTimer = window.setTimeout(() => {
    speechInputStartTimer = null;
    beginAutomaticSpeechInput(noteText);
  }, 180);
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  })[char]);
}

function looksLikeCompleteJapaneseSentence(text) {
  const normalized = text.replace(/\s+/g, "").trim();
  if (!normalized) return false;
  const withoutTrailingPunctuation = normalized.replace(/[、。,.！？!?]+$/g, "");
  if (/(?:それから|それと|それともし|それともしも|そして|続いて|このあと|そのあと|ええと|えっと|あの|あと)$/.test(withoutTrailingPunctuation)) {
    return false;
  }
  // 語尾の句点だけで完成文とみなさない。Web Speech APIが
  // 「お使いのヤリスが。」のような助詞終わりをisFinalで返す場合も続きを待つ。
  if (hasCompleteInspectionWaitingProposal(text)) return true;
  if (/(?:が|を|に|の|と|で|へ|から|ので|けど|ですが|ますが|ましたが)$/.test(withoutTrailingPunctuation)) {
    return false;
  }
  const completeShortReplies = [
    "はい", "いいえ", "大丈夫です", "いいですよ", "良いですよ",
    "わかりました", "分かりました", "承知しました", "かしこまりました", "行きます", "いきます"
  ];
  if (completeShortReplies.includes(normalized)) return true;
  if (hasTrailingServiceInquiry(normalized)) return true;
  if (normalized.length < 5) return false;
  if (/[！？!?]$/.test(normalized)) return true;
  // 音声認識では疑問符が付かないため、「どうされるか」のような
  // 終助詞「か」で終わる実質問も完成発話として判定する。
  const hasPlainKaQuestionEnding = /か$/.test(withoutTrailingPunctuation)
    && /(?:いつ|何時|何日|どこ|どちら|誰|なぜ|どう|いかが|よろしい|よろしかった|必要|可能|大丈夫|都合|希望|できます|できる|待ち|待つ|待たれ)/.test(withoutTrailingPunctuation)
    && !/(?:可能かと思います|どうかと思います)$/.test(withoutTrailingPunctuation);
  if (hasPlainKaQuestionEnding) return true;
  if (/\d{1,2}月\d{1,2}日.*\d{1,2}時/.test(withoutTrailingPunctuation)) return true;
  // 句点が付いただけの意味不明な断片を完成発話とみなさない。
  // 文法的な終止表現がある場合だけ自動送信し、列挙途中や誤認識は続きを待つ。
  return /(?:です|ございます|ます|ました|ません|ませんか|でしょう|ください|お願いします|と思います|できます|できません|出来ます|出来ません|伺います|行きます|します|ですか|ますか|でしょうか)$/.test(withoutTrailingPunctuation);
}

// 一つの発話に説明と複数の質問が含まれる場合、AIお客様の返答は
// 最後に実際に尋ねられた疑問節を優先する。採点には元の発話全体を残す。
function inspectionLastQuestionClause(text) {
  const source = String(text || "").trim().replace(/[。！!]+$/, '');
  // Keep the subject of a single question across commas (damage lists, stores,
  // contact and receiving time). A later sentence/question still takes priority.
  const finalSentence = source.split(/[。！？!?]/).filter(t => t.trim()).at(-1)?.trim() || source;
  const damageQuestion = inspectionGlassDamageQuestions(source).at(-1);
  if (damageQuestion && source.endsWith(damageQuestion)) return damageQuestion;
  if (isScriptedQuestion(source) && (
    /(?:近く|近隣|最寄り).{0,20}(?:店舗|店).*(?:いかが|よろし)/.test(finalSentence)
    || /(?:連絡先|お電話).*(?:こちら|今お話し).*(?:よろし)/.test(finalSentence)
    || /お受け取りいただけますか/.test(finalSentence)
    || /お?休みの日[、,]?(?:を)?(?:教えて|お聞かせ)/.test(finalSentence)
    || /(?:来店|お越し|来て)いただ.{0,65}(?:預かり(?:する)?こと|乗って.{0,16}帰).{0,8}(?:可能|大丈夫|よろし)/.test(finalSentence))) {
    return finalSentence + (/[？?]$/.test(source) ? source.slice(-1) : "");
  }
  // 疑問符・読点が省かれた音声認識でも、質問の話題が続けば最後を選ぶ。
  // 採点・候補日時の記録には、この切り出しではなく元の発話全体を使用する。
  const lastTopicClause = (clause) => {
    if (/^お願い(?:でき(?:ます|ません)|してもよろしい)(?:でしょう)?か[？?]*$/.test(clause)) {
      const prefix = source.slice(0, source.lastIndexOf(clause));
      const visit = prefix.match(/((?:ご?来店|お越し)(?:の(?:方|ほう))?[、,\s]*)$/);
      if (visit) return visit[1] + clause;
    }
    if (/^お電話.{0,12}(?:よろし|大丈夫)/.test(clause)) {
      const prefix = source.slice(0, source.lastIndexOf(clause));
      const callContext = prefix.match(/((?:今|現在|ただいま|少しお時間|少々お時間)[、,\s]*)$/);
      if (callContext) return callContext[1] + clause;
    }
    // 「少しお時間お電話」は一つの通話許可。時間の文脈を捨てない。
    if (/(?:少し|少々|もう少し)?お時間お電話/.test(clause)) return clause;
    // Retain weekday choices before a punctuation-split "which" question.
    if (/^(?:どちら|どっち)(?:が|の方が|のほうが)?(?:よろしい|いい|良い|ご都合)/.test(clause)) {
      const prefix = source.slice(0, source.lastIndexOf(clause));
      const options = prefix.match(/((?:平日|土日|週末|土曜日|日曜日)(?:(?:[、,。\s]|もしくは|または|それとも|と|か|の|方|ほう|は|が|ええ|えー|あの)|(?:平日|土日|週末|土曜日|日曜日))*)$/);
      if (options && (options[1].match(/平日|土日|週末|土曜日|日曜日/g) || []).length >= 2) {
        return options[1] + clause;
      }
    }
    const topics = [...clause.matchAll(/(?:ご都合|走行距離|距離数|気になる|見てほしい|代車|お時間|お電話(?=.{0,12}(?:よろしい|よろしかった|大丈夫))|\d{1,2}月の?\d{1,2}日.{0,12}?\d{1,2}時(?!間))/g)];
    if (topics.length === 1 && /\d{1,2}月/.test(topics[0][0])) {
      const dated = clause.slice(topics[0].index);
      if (isScriptedQuestion(dated)) return dated;
    }
    if (topics.length < 2) return clause;
    const lastTopic = topics[topics.length - 1];
    const lastClause = clause.slice(lastTopic.index);
    return isScriptedQuestion(lastClause) ? lastClause : clause;
  };
  const questionEnd = Math.max(source.lastIndexOf("？"), source.lastIndexOf("?"));
  if (questionEnd < 0) {
    // Web Speech APIは疑問符を付けないことが多い。語尾が疑問形なら、
    // 最後の読点・句点以降を質問節として扱う。
    if (!isScriptedQuestion(normalizeScriptedText(source))) return source;
    const clauseStart = Math.max(
      source.lastIndexOf("、"),
      source.lastIndexOf(","),
      source.lastIndexOf("。"),
      source.lastIndexOf("！"),
      source.lastIndexOf("!")
    );
    return lastTopicClause(source.slice(clauseStart + 1).trim() || source);
  }

  const beforeQuestion = source.slice(0, questionEnd);
  const previousQuestion = Math.max(
    beforeQuestion.lastIndexOf("？"),
    beforeQuestion.lastIndexOf("?")
  );
  const clauseStart = Math.max(
    beforeQuestion.lastIndexOf("、"),
    beforeQuestion.lastIndexOf(","),
    beforeQuestion.lastIndexOf("。"),
    beforeQuestion.lastIndexOf("！"),
    beforeQuestion.lastIndexOf("!"),
    previousQuestion
  );
  return lastTopicClause(source.slice(clauseStart + 1, questionEnd + 1).trim() || source);
}

function isInspectionOperationalNoiseUtterance(text) {
  const normalized = normalizeScriptedText(text);
  return /(?:送信ボタン|マイク(?:つけ|付け|入れ)|コメント転換|間違えた|多分|まあいいや|次.*(?:何|なん)でしたっけ|聞き忘れ)/.test(normalized)
    || /^なんで(?:ですか)?[?？。]*$/.test(normalized);
}

function hasCompleteInspectionWaitingProposal(text) {
  const n = text.replace(/\s+/g, "").replace(/[、。,.！？!?]+$/g, "");
  return /(?:60|75|90|六十|七十五|九十)分(?:車検)?/.test(n)
    && /(?:待っている間|お待ち|店内で待)/.test(n)
    && /(?:ご利用|利用|お待ち|待って)(?:[^。！？!?]){0,40}(?:よろしいかと思いますが|いただければと思いますが|いかがでしょうか)$/.test(n)
    && !/(?:待てません|待つことはできません|お待ちいただけません|店内待ちはできません|それとも|代車|引取)/.test(n);
}

function isInspectionIncompleteOrNoiseUtterance(text) {
  const normalized = normalizeScriptedText(text);
  if (!normalized) return true;
  if (!looksLikeCompleteJapaneseSentence(text)) return true;

  // 操作中の独り言や、単独では意味を確定できない疑問節は採点・工程判定へ渡さない。
  if (isInspectionOperationalNoiseUtterance(text)) return true;
  const questionClause = normalizeScriptedText(inspectionLastQuestionClause(text));
  return normalized === questionClause
    && /^(?:で)?(?:いらっしゃいます|ございます|よろしい)(?:か|でしょうか)?[?？]?$/.test(questionClause);
}

function startRoleplay() {
  inspectionDecisionBefore = null;
  window.ROLEPLAY_INTENT_ASSIST?.resetDecision?.();
  stopSpeechInput();
  stopCustomerPlayback();
  cancelPendingCustomerReply();
  const hasEmployeeCodeField = typeof els.employeeCode?.setCustomValidity === "function";
  const employeeCode = hasEmployeeCodeField
    ? normalizeEmployeeCode(els.employeeCode.value)
    : "";
  if (els.employeeCode) els.employeeCode.value = employeeCode;
  if (hasEmployeeCodeField && !isValidEmployeeCode(employeeCode)) {
    els.employeeCode?.setCustomValidity("社員コードは6桁の数字で入力してください。");
    els.employeeCode?.reportValidity();
    els.employeeCode?.focus();
    if (els.resultSaveStatus) {
      els.resultSaveStatus.textContent = "ロープレ開始前に6桁の社員コードを入力してください。";
      els.resultSaveStatus.className = "result-save-status is-error";
    }
    return;
  }
  if (hasEmployeeCodeField) els.employeeCode.setCustomValidity("");
  state.started = true;
  state.ended = false;
  state.currentState = scenario.mode === "staff-led-scripted"
    ? scenario.steps[0].state
    : "INSPECTION_REQUEST_RECEIVED";
  state.turn = 0;
  state.scriptStep = 0;
  state.proposedAppointment = null;
  state.inspectionAppointmentCandidate = null;
  state.inspectionAppointmentIncomplete = false;
  state.variantSeed = Math.floor(Math.random() * 1000);
  state.inspectionBookingCancelled = false;
  state.inspectionMileageVariant = isPickupInspectionScenario() ? ["30000", "over60000", "120000"][Math.floor(Math.random() * 3)] : "30000";
  state.pickupReason = null;
  state.currentObjection = null;
  state.resolutionType = null;
  state.serviceTimeExplained = false;
  state.serviceTimeNeedsReconfirmation = false;
  state.appointmentDateConfirmed = false;
  state.appointmentTimeConfirmed = false;
  state.appointmentTime = null;
  state.pickupRequested = false;
  state.serviceRequestAsked = false;
  state.vehicleConcernAsked = false;
  state.additionalServiceAnswered = false;
  state.additionalServiceReconfirmed = false;
  state.additionalServiceResumeState = null;
  state.transcript = [];
  state.pickupAudioMemory = null;
  state.analyses = [];
  state.scriptedPartialReplies = {};
  state.inspectionExpiryEvidence = "";
  state.inspectionMileageAsked = false;
  state.inspectionDurationQuestionAsked = false;
  state.inspectionDurationProgressionPending = false;
  state.inspectionWaitingRequested = false;
  state.inspectionWaitingMethod = null;
  state.inspectionLoanerRequested = false;
  state.inspectionLoanerConfirmed = false;
  state.inspectionClosingPending = false;
  state.inspectionReminderContactAnswered = false;
  state.inspectionPickupActive = false;
  state.inspectionPickupPhase = null;
  state.inspectionPickupReason = null;
  state.inspectionPickupOutcome = null;
  state.inspectionButtonChecks = {};
  state.usedVariants = {};
  state.questionRepeats = {};
  state.employeeCode = employeeCode;
  state.startedAt = new Date().toISOString();
  state.resultSaved = false;
  setCustomerReplyPending(false);
  if (els.employeeCode) els.employeeCode.disabled = true;
  resetResults();
  if (isValidEmployeeCode(employeeCode)) {
    queueHistoryRecord("recordStart", {
      employeeCode,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      scenarioMode: scenario.mode || "customer-led",
      startedAt: state.startedAt
    });
  }
  if (scenario.mode === "staff-led-scripted") {
    addMessage("system", staffLedStartInstruction());
    startStaffLedOpening();
  } else {
    addMessage("customer", scenario.initialCustomerMessage, { audioId: scenario.audio.initial });
  }
  renderProgress();
  els.staffInput.focus();
}

function resetResults() {
  els.scoreBadge.textContent = "未採点";
  els.scoreNumber.textContent = "--";
  els.scoreSummary.textContent = "ロープレ終了後に表示されます。";
  if (els.scoreDetails) els.scoreDetails.hidden = true;
  els.goodList.innerHTML = "";
  els.improveList.innerHTML = "";
  els.judgementList.innerHTML = "";
  els.recommendedTalkTitle.textContent = scenario.mode === "staff-led-scripted"
    ? "推奨トーク"
    : "次回の改善トーク";
  els.recommendedTalk.textContent = "結果に応じて表示されます。";
  if (els.resultSaveStatus) {
    els.resultSaveStatus.textContent = state.started
      ? "ロープレ実施中です。採点すると結果を保存します。"
      : "採点後、社員コードと結果を履歴へ保存します。";
    els.resultSaveStatus.className = state.started
      ? "result-save-status is-pending"
      : "result-save-status";
  }
}

function nextQuestionVariant(key, variants) {
  const count = state.questionRepeats[key] || 0;
  state.questionRepeats[key] = count + 1;
  if (count < variants.length) return variants[count];
  if (variants.length <= 1) return variants[0];
  const repeatIndex = 1 + ((count - variants.length) % (variants.length - 1));
  return variants[repeatIndex];
}

function customerQuestionTurn(key, variants) {
  const selected = nextQuestionVariant(key, variants);
  return customerTurn(selected.text, selected.audioId || "");
}

function normalizeFullWidthDigits(text) {
  return text.replace(/[０-９]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) - 0xFEE0)
  );
}

function normalizeKanjiScheduleHours(text) {
  const kanjiHours = {
    "二十三": 23, "二十二": 22, "二十一": 21, "二十": 20,
    "十九": 19, "十八": 18, "十七": 17, "十六": 16, "十五": 15,
    "十四": 14, "十三": 13, "十二": 12, "十一": 11, "十": 10,
    "九": 9, "八": 8, "七": 7, "六": 6, "五": 5,
    "四": 4, "三": 3, "二": 2, "一": 1
  };
  const pattern = Object.keys(kanjiHours).join("|");
  return String(text || "").replace(
    new RegExp(`(${pattern})時(?!間|点|的|停止|休止)`, "g"),
    (match, hour) => `${kanjiHours[hour]}時`
  );
}

function extractScheduleTimeOptions(normalized) {
  const scheduleText = normalizeKanjiScheduleHours(normalized)
    .replace(/(?<!\d)(1[3-9]|2[0-3])時([1-9]|1[01])時(?!間|点)/g,
      (match, hour, repeatedHour) => Number(hour) === Number(repeatedHour) + 12 ? hour + "時" : match);
  const timeOptions = [...scheduleText.matchAll(/(\d{1,2})時(?!間|点)/g)].map((match) => {
    let hour = Number.parseInt(match[1], 10);
    const context = scheduleText.slice(Math.max(0, match.index - 24), match.index);
    const lastMorningMarker = Math.max(
      context.lastIndexOf("午前"),
      context.lastIndexOf("朝")
    );
    const lastAfternoonMarker = Math.max(
      context.lastIndexOf("午後"),
      context.lastIndexOf("お昼から"),
      context.lastIndexOf("昼から"),
      context.lastIndexOf("お昼"),
      context.lastIndexOf("昼頃"),
      context.lastIndexOf("昼過ぎ"),
      context.lastIndexOf("夕方"),
      context.lastIndexOf("夜")
    );
    if (lastAfternoonMarker > lastMorningMarker && hour >= 1 && hour < 12) {
      hour += 12;
    }
    if (hour < 0 || hour > 23) return null;
    return `${hour}時`;
  }).filter(Boolean);
  return [...new Set(timeOptions)];
}

function isMorningTimeBandOffer(normalized, isQuestion) {
  if (!normalized.includes("午前") || normalized.includes("午後")) return false;

  const denied = /(?:午前中?|午前の時間帯).*?(?:空いていません|空いてない|空き(?:が|は)?(?:ありません|ございません)|予約(?:できません|不可)|ご案内(?:できません|不可)|対応(?:できません|不可)|難しい|埋まっています|いっぱい|無理)/.test(normalized);
  if (denied) return false;
  if (isQuestion) return true;

  return /(?:午前中?|午前の時間帯)(?:が|に|は)?(?:空いて(?:います|おります)|空きが(?:あります|ございます)|予約(?:可能|できます)|ご案内(?:可能|できます)|対応(?:可能|できます))/.test(normalized);
}

function hasTrailingServiceInquiry(normalized) {
  return /(?:気になる(?:所|ところ|点)|調子の悪い(?:所|ところ)|オイル交換)(?:(?:など|とか))?(?:は|など|とか)[。.!！]?$/.test(normalized);
}

function isDayOffVisitQuestion(normalized, isQuestion) {
  if (!isQuestion) return false;
  const mentionsCustomerDayOff = includesAny(normalized, [
    "仕事が休み", "仕事がお休み", "仕事の休み", "仕事のお休み",
    "お仕事が休み", "お仕事がお休み", "お仕事の休み", "お仕事のお休み",
    "休みの日", "お休みの日", "休みの時", "お休みの時", "休日"
  ]);
  const asksAboutVisit = includesAny(normalized, ["来店", "お越し", "店に行", "店まで行"]);
  const rejectsVisit = /(?:来店|お越し|店に行|店まで行).{0,12}(?:難しい|無理|できません[。.!！]?|できない)/.test(normalized)
    && !/(?:来店|お越し).{0,8}(?:できませんか|いただけませんか)/.test(normalized);
  return mentionsCustomerDayOff && asksAboutVisit && !rejectsVisit;
}

function hasInspectionOilChangeRequest() {
  return state.transcript.some((message) =>
    message.role === "customer"
    && normalizeScriptedText(message.text).includes("オイル交換")
  );
}

function asksInspectionAdditionalServiceFollowUp(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  const asksAboutOtherWork = /(?:その他|そのほか|ほかに|他に|追加|車検以外|ご希望の作業)/.test(normalized);
  // 「追加整備」だけでなく、音声会話で自然に挟まれる
  // 「追加する整備」「ほかに整備」なども同じ再確認として扱う。
  // オイル交換を受け付けた直後は「その他、気になるところはございませんか」も
  // 残る要望の再確認であるため、車両状態の語を含む言い換えも同じ扱いにする。
  const hasServiceContext = /(?:追加作業|追加整備|ご用命|オイル交換|作業|整備|気になる|不具合|不都合|調子|具合|症状|見てほしい)/.test(normalized);
  // 「あと気になるところございませんか」のように「その他」が省略されても、
  // オイル交換受付後に残る要望を尋ねる否定疑問なら同じ再確認として扱う。
  const asksWhetherConcernsRemain = /(?:あと.{0,8})?(?:気になる|不具合|不都合|調子|具合|症状|見てほしい).{0,24}(?:ございませんか|ありませんか|ないですか|ないでしょうか)/.test(normalized);
  return (asksAboutOtherWork && hasServiceContext) || asksWhetherConcernsRemain;
}

function asksInspectionOilChangeOffer(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  const hasOilChange = normalized.includes("オイル交換");
  const asksPreference = /(?:いかが|希望|ご希望|しますか|されますか|ございます(?:でしょう)?か|どうしますか|必要.{0,8}(?:ありません|ございません|です|でしょう|ない))/.test(normalized);
  return hasOilChange && asksPreference;
}

function asksInspectionForCustomerQuestions(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  const hasQuestionTopic = /(?:不明点|ご不明|分からない点|わからない点|ご質問|質問)/.test(normalized);
  const asksWhetherAnyExist = /(?:ございます|あります|ありませんか|ないでしょうか)/.test(normalized);
  return hasQuestionTopic && asksWhetherAnyExist;
}

function asksInspectionCallTimingPermission(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  // 「今おかけしている電話番号でよろしいですか」は、冒頭の通話可否ではなく
  // 3日前確認連絡の連絡先質問として扱う。電話番号・携帯・連絡先を含む質問を
  // ここで除外し、専用の連絡先回答分岐へ渡す。
  if (/(?:電話番号|携帯|連絡先|この電話|同じ電話|今の電話|こちらの番号|この番号|今(?:かけて|お話し?して)いる(?:お?電話|番号))/.test(normalized)) {
    return false;
  }
  const hasCurrentCallContext = /(?:今(?!日)|ただいま|現在).{0,10}(?:お?電話|お話)/.test(normalized)
    || /(?:お?電話|お話).{0,10}(?:今(?!日)|ただいま|現在)/.test(normalized);
  // 「お時間よろしいですか？」だけでも、具体的な日時を含まなければ
  // 冒頭の通話継続確認として扱う。予約日時や10分の手続き時間とは区別する。
  const hasBareTimePermission = /(?:お時間|時間)(?:の方)?(?:は)?(?:少し|少々|もう少し)?(?:いただいて)?(?:いい|よろしい|よろしかった|大丈夫|構いません|可能)/.test(normalized)
    && !/(?:\d{1,2}(?:月|日|時|分)|午前|午後)/.test(normalized);
  // 「あともう少しだけお電話大丈夫ですか」のように「時間」を省いた
  // 通話継続確認も、持参品など現在工程の了承ではなく質問そのものへ答える。
  const hasContinuedCallPermission = /(?:聞きたいこと|お聞きしたいこと).{0,30}(?:この)?お電話.{0,8}(?:よろしい|大丈夫)/.test(normalized)
    || /(?:少し|少々|もう少し).{0,12}お電話.{0,12}(?:よろしい|よろしかった|大丈夫)/.test(normalized)
    || /(?:あと|もう少し).{0,12}(?:お?電話|お話).{0,12}(?:よろしい|大丈夫|構いません|可能)/.test(normalized)
    || /(?:お?電話|お話).{0,12}(?:あと|もう少し).{0,12}(?:よろしい|大丈夫|構いません|可能)/.test(normalized);
  const asksPermission = /(?:いい|よろしい|よろしかった|大丈夫|構いません|可能)/.test(normalized);
  return (hasCurrentCallContext || hasBareTimePermission || hasContinuedCallPermission) && asksPermission;
}

function serviceVisitGuidance(normalized) {
  const sentences = normalized.split(/[。！？!?]/);
  const fifteenMinutes = /(?<![\d一二三四五六七八九十百千])(?:15|十五)分(?:ほど|[くぐ]らい|程度)?/.source;
  const fifteenMinutesEarly = `${fifteenMinutes}(?:前|早(?:く|め))`;
  const arrival = /(?:ご?来店|お越し|ご?入庫|来て)/.source;
  const arrivalTimePrefix = `${fifteenMinutesEarly}(?:までに|を目安に|には?|の|で)?`;
  // 音声認識で分かれた「15分程度。ええ。前に」と来店の依頼をつなぐ。
  const joinedArrival = normalized
    .replace(new RegExp(`(${fifteenMinutes})[。．、,]+(?:(?:ええ|えー|あの)[。．、,]*)?(?=前(?:に|までに)お?早めに${arrival})`, "g"), "$1")
    .replace(new RegExp(`(${arrivalTimePrefix})(?:[。．、,]+(?:ええ|えー|あの)?|(?:ええ|えー|あの))[。．、,]*(?=${arrival})`, "g"), "$1");
  const arrivalRequest = new RegExp(
    `${arrivalTimePrefix}[、,]?(?:お?早めに)?(?:(?:当店|店舗|お店|受付)(?:に|へ))?${arrival}(?:の(?:方|ほう))?(?:を|は)?(?:ええ|えー|あの)?(?:ください|下さい|いただ|頂|もら|お願い)`
    + `|${arrival}(?:は|時間は)[^、,]{0,20}?${fifteenMinutesEarly}(?:で|に)?(?:お願い|です|になります)`
  );
  const bringRequest = /(?:(?:お持ち|おもち)(?:いただ|頂|くださ|下さい)|持って(?:きて|来て|お越し)(?:いただ|頂|くださ|下さい|もら|ほしい)|(?:持参|持ち込み)(?:を|して|のうえ|するよう)?(?:いただ|頂|くださ|下さい|お願い)|(?:積んで|車内に入れて)(?:おいて)?(?:いただ|頂|くださ|下さい))/;
  const waived = /(?:なくて(?:も)?(?:結構|大丈夫|構いません|かまいません|問題ありません)|必要(?:は|が)?(?:ありません|ございません|ない)|不要|いりません|いただ(?:かなくて|けません)|持ってこないで|早く来なくて)/;
  return {
    explained_visit_early_arrival: joinedArrival.split(/[。！？!?]/).some((sentence) =>
      arrivalRequest.test(sentence) && !waived.test(sentence)),
    explained_visit_lock_nut: sentences.some((sentence) =>
      bringRequest.test(sentence) && !waived.test(sentence) && hasLockNutToolExpression(sentence))
  };
}

function analyzeStaff(text) {
  // 音声認識が主要語をひらがなで返した場合も、表示文を変更せず判定だけをそろえる。
  const normalized = normalizeScriptedText(text);
  const isQuestion = /[？?]$/.test(text)
    || includesAny(normalized, ["でしょうか", "ですか", "ますか", "ませんか", "ないですか", "ございませんか", "でしょう"])
    || hasTrailingServiceInquiry(normalized);
  const isQuote = /「.*伺.*」|'.*伺.*'|以前|言った|ということ/.test(text);
  const hasConfirmedPickupWords = includesAny(normalized, lexicon.confirmedPickup);
  const isPickupRequestTurn = isActivePickupRequest();
  const shortPickupAgreement = isPickupRequestTurn
    && includesAny(normalized, [
      "いいですよ", "良いですよ", "行きます", "いきます", "大丈夫です",
      "わかりました", "分かりました", "承知しました", "かしこまりました"
    ])
    && !isQuestion
    && !isQuote
    && !includesAny(normalized, ["難しい", "できません", "出来ません", "無理", "確認します", "検討します"]);
  const forcePickupAcceptance = includesAny(normalized, [
    "取りに行きます", "取りに伺います", "お取りに伺います",
    "車を取りに行きます", "車を取りに伺います", "引取に伺います",
    "引き取りに伺います", "引き取りに行きます"
  ]) && !isQuestion && !isQuote || shortPickupAgreement;
  const hasConcretePickup = includesAny(normalized, lexicon.location) || includesAny(normalized, lexicon.timing);
  const conditional = includesAny(normalized, ["可能ですが", "できますが", "場合", "検討", "まず", "ご来店", "難しい場合"]);

  let pickupStrength = "none";
  if (forcePickupAcceptance) {
    pickupStrength = "confirmed";
  } else if (hasConfirmedPickupWords && !isQuestion && !isQuote) {
    pickupStrength = hasConcretePickup ? "confirmed" : conditional ? "conditional" : "possible";
  }
  if (conditional && pickupStrength === "none" && includesAny(normalized, ["引取", "引き取り", "取りに"])) {
    pickupStrength = "conditional";
  }

  const acceptedPickup = forcePickupAcceptance || (pickupStrength === "confirmed" && hasConcretePickup && !conditional);
  const hasConcreteServiceTime = hasAffirmativeServiceTime(normalized);
  const confirmedServiceTimeUnchanged = confirmsUnchangedServiceTime(normalized);
  const proposedWeekend = hasAffirmativeOption(
    normalized,
    lexicon.weekend,
    isQuestion,
    ["営業", "空い", "空き", "予約", "ご案内", "対応", "利用", "来店", "可能", "できます", "いかが", "よろしい", "どちら", "いい", "時"]
  );
  const proposedOtherStore = hasAffirmativeOption(
    normalized,
    lexicon.otherStore,
    isQuestion,
    ["ご案内", "案内", "紹介", "利用", "来店", "可能", "できます", "いかが", "選べ"]
  );
  const proposedTime = hasAffirmativeOption(
    normalized,
    ["時間帯", "午前", "午後", "夕方", "仕事前", "仕事後"],
    isQuestion,
    ["空い", "空き", "予約", "ご案内", "対応", "利用", "来店", "可能", "できます", "いかが", "よろしい", "どちら", "いい", "時"]
  );
  const offeredTimeBandChoice = isQuestion
    && normalized.includes("午前")
    && normalized.includes("午後");
  const offeredMorningTimeBand = isMorningTimeBandOffer(normalized, isQuestion);
  const proposedFamilyVisit = hasAffirmativeOption(
    normalized,
    ["ご主人", "ご家族", "家族と一緒", "一緒にご来店"],
    isQuestion,
    ["来店", "一緒", "可能", "できます", "いかが", "よろしい"]
  );
  const proposedDayOffVisit = isDayOffVisitQuestion(normalized, isQuestion);
  const hasActionableProposal = proposedWeekend
    || proposedOtherStore
    || proposedTime
    || proposedFamilyVisit
    || proposedDayOffVisit;
  const hasPositiveScheduleOffer = !hasNegativeOptionExpression(normalized)
    || /(?:空いています|空いております|空きがあります|空きがございます|予約できます|ご案内できます|可能です|いかが(?:でしょうか|ですか)|よろしいでしょうか)/.test(normalized);
  const hasScheduleDate = hasPositiveScheduleOffer && hasScheduleDateExpression(normalized);
  const scheduleTimeOptions = hasPositiveScheduleOffer
    ? extractScheduleTimeOptions(normalized)
    : [];
  const hasScheduleTime = scheduleTimeOptions.length === 1;
  const hasMultipleScheduleTimes = scheduleTimeOptions.length > 1;
  const hasConcreteSchedule = hasScheduleDate && hasScheduleTime;
  const hasConcreteExplanation = hasConcreteServiceTime
    || hasActionableProposal
    || includesAny(normalized, lexicon.visitBenefit)
    || /\d+(?:分|時間|日|時|円|km|キロ)/i.test(normalized)
    || includesAny(normalized, [
      "標準作業", "追加作業", "作業内容", "点検内容", "整備内容", "交換部品",
      "お車の状態", "車両の状態", "混雑状況", "予約状況", "部品", "不具合",
      "場合は", "場合に", "内容によって", "状況によって", "確認してから"
    ]);
  const hasHedgingExpression = includesAny(normalized, ["一応", "場合によって", "たぶん", "かもしれ", "と思います"])
    || text.trim().endsWith("...");
  const ambiguous = hasHedgingExpression
    && !hasConcreteExplanation
    && !acceptedPickup;

  const serviceQuestions = staffQuestionClauses(text).map(clause => {
    const normalizedClause = normalizeScriptedText(clause);
    return hasAffirmativeServiceTime(normalizedClause)
      ? normalizeScriptedText(inspectionLastQuestionClause(clause)) : normalizedClause;
  });
  const askedServiceRequest = serviceQuestions.some(question => includesAny(
    question.replace(/(?:何か|なにか)(?=[^。！？?]{0,12}(?:あれば|ありましたら|ございましたら|あった場合))/g, ""),
    lexicon.additionalService));
  const askedVehicleConcern = serviceQuestions.some(question => includesAny(question, lexicon.vehicleConcern));
  const askedReason = (isQuestion
    && (includesAny(normalized, lexicon.reasonQuestion) || normalized.includes("難しい")))
    || acknowledgesPickupCircumstances(normalized);
  const explainedVisitBenefit = hasAffirmativeVisitBenefit(normalized);
  const leftChoice = includesAny(normalized, [
    "無理に", "選べ", "難しい場合", "ご都合に合わせ", "一緒に確認", "ご検討"
  ]) || (isQuestion && includesAny(normalized, ["どちら", "いずれ", "ご希望", "いかが", "ご都合"]));
  const nextActionConfirmed = hasConcreteSchedule
    || (isQuestion
      && includesAny(normalized, ["いつ", "何日", "何時", "曜日", "時間帯", "午前", "午後", "ご都合"])
      && includesAny(normalized, ["予約", "来店", "入庫", "ご都合", "曜日", "時間帯", "連絡"]));

  const visitGuidance = serviceVisitGuidance(normalized);
  const result = {
    acknowledged_request: includesAny(normalized, lexicon.thanks) || includesAny(normalized, ["承知", "かしこまり", "そうなのですね"]),
    asked_service_request: askedServiceRequest,
    asked_vehicle_concern: askedVehicleConcern,
    asked_additional_service: askedServiceRequest && askedVehicleConcern,
    accepted_pickup: acceptedPickup,
    pickup_acceptance_strength: pickupStrength,
    asked_reason: askedReason,
    explained_service_time: hasConcreteServiceTime,
    confirmed_service_time_unchanged: confirmedServiceTimeUnchanged,
    explained_visit_benefit: explainedVisitBenefit,
    proposed_weekend: proposedWeekend,
    proposed_other_store: proposedOtherStore,
    proposed_time: proposedTime,
    offered_time_band_choice: offeredTimeBandChoice,
    offered_morning_time_band: offeredMorningTimeBand,
    proposed_family_visit: proposedFamilyVisit,
    proposed_day_off_visit: proposedDayOffVisit,
    has_schedule_date: hasScheduleDate,
    has_schedule_time: hasScheduleTime,
    has_multiple_schedule_times: hasMultipleScheduleTimes,
    schedule_time_options: scheduleTimeOptions,
    has_concrete_schedule: hasConcreteSchedule,
    mentioned_previous_pickup: includesAny(normalized, ["以前", "前回", "前に", "取りに来ると", "取りに伺うと"]),
    proposed_alternative: hasActionableProposal,
    pressured_customer: hasVisitPressure(normalized)
      && !(state.currentState === "VISIT_GUIDANCE" && visitGuidance.explained_visit_early_arrival),
    refused_pickup: hasPickupRefusal(normalized),
    left_choice: leftChoice,
    next_action_confirmed: nextActionConfirmed,
    ...visitGuidance,
    closed_visit: /(?:ありがとうございました|失礼(?:いた|致)?します)(?=$|[。！？!?、,])/.test(normalized)
      || (state.currentState === "VISIT_GUIDANCE" && !isQuestion
        && /お待ちしております(?:(?:ので)?[。、,]?(?:どうぞ)?よろしくお願い(?:いた)?します)?(?:[。、,]?ありがとうございます)?[。！!]*$/.test(normalized)),
    ambiguous,
    evidence: collectEvidence(normalized)
  };

  result.decision = decide(result);
  result.confidence = confidenceFor(result);
  state.analyses.push(result);
  return result;
}

function collectEvidence(text) {
  const evidence = [];
  Object.values(lexicon).flat().forEach((word) => {
    if (text.includes(word) && evidence.length < 6) evidence.push(word);
  });
  return evidence;
}

function decide(analysis) {
  if (analysis.pressured_customer || analysis.refused_pickup) return "needs_more_context";
  if (analysis.accepted_pickup) return "pickup_accepted_immediately";
  if (analysis.explained_visit_benefit || analysis.proposed_alternative || analysis.asked_reason) {
    return "continue_visit_promotion";
  }
  return "continue";
}

function confidenceFor(analysis) {
  if (analysis.ambiguous) return 0.48;
  if (analysis.accepted_pickup) return 0.9;
  if (analysis.explained_visit_benefit || analysis.proposed_alternative) return 0.84;
  return 0.68;
}

function customerTurn(text, audioId = "") {
  return { text, audioId };
}

function customerTurnFromAudio(audioId, fallbackText = "") {
  const item = audioIndex.get(audioId);
  return customerTurn(item?.text || fallbackText, audioId);
}

function pickupRequestTurn() {
  state.currentState = "PICKUP_REQUEST";
  state.pickupRequested = true;
  const index = pickRandomIndex(scenario.pickupRequests, "pickup-request");
  state.pickupReason = classifyCustomerReason(scenario.pickupRequests[index]);
  return customerTurn(scenario.pickupRequests[index], scenario.audio.pickupRequests[index]);
}

function repeatServiceTimeQuestionTurn() {
  const lastCustomerText = [...state.transcript]
    .reverse()
    .find((message) => message.role === "customer")?.text;
  const availableIndexes = scenario.serviceTimeQuestions
    .map((text, index) => ({ text, index }))
    .filter((item) => item.text !== lastCustomerText)
    .map((item) => item.index);
  const pool = availableIndexes.length > 0
    ? availableIndexes
    : scenario.serviceTimeQuestions.map((_, index) => index);
  const selectedIndex = pool[randomIndex(pool.length)];
  return customerTurn(
    scenario.serviceTimeQuestions[selectedIndex],
    scenario.audio.serviceTimeQuestions[selectedIndex]
  );
}

function randomIndex(length) {
  if (length <= 1) return 0;
  if (window.crypto?.getRandomValues) {
    const value = new Uint32Array(1);
    window.crypto.getRandomValues(value);
    return value[0] % length;
  }
  return Math.floor(Math.random() * length);
}

function pickRandomIndex(values, group) {
  if (!Array.isArray(values) || values.length === 0) return -1;
  const used = state.usedVariants[group] || [];
  const available = values
    .map((_, index) => index)
    .filter((index) => !used.includes(index));
  const lastSelected = used.at(-1);
  const resetPool = values
    .map((_, index) => index)
    .filter((index) => values.length <= 1 || index !== lastSelected);
  const pool = available.length > 0
    ? available
    : resetPool.length > 0
      ? resetPool
      : values.map((_, index) => index);
  const selected = pool[randomIndex(pool.length)];
  state.usedVariants[group] = available.length > 0 ? [...used, selected] : [selected];
  return selected;
}

function pickVariant(values, group = "default") {
  if (!Array.isArray(values)) return values;
  if (values.length === 0) return "";
  return values[pickRandomIndex(values, group)];
}

function rememberCompletedCheckpoints(analysis) {
  if (analysis.asked_service_request || analysis.asked_additional_service) state.serviceRequestAsked = true;
  if (analysis.asked_vehicle_concern || analysis.asked_additional_service) state.vehicleConcernAsked = true;
  const serviceTimeReconfirmed = analysis.explained_service_time
    || (state.serviceTimeExplained && analysis.confirmed_service_time_unchanged);
  if (serviceTimeReconfirmed) {
    state.serviceTimeExplained = true;
    state.serviceTimeNeedsReconfirmation = false;
  }
  if ([
    "VISIT_PROPOSAL",
    "ALTERNATIVE_PROPOSAL",
    "APPOINTMENT_CONFIRMATION"
  ].includes(state.currentState) && !(state.currentState === "VISIT_PROPOSAL"
    && ["distance", "drivingConfidence"].includes(state.pickupReason || state.currentObjection)
    && !analysis.proposed_other_store && !analysis.proposed_family_visit)) {
    if (analysis.has_schedule_date) state.appointmentDateConfirmed = true;
    if (analysis.has_schedule_time) {
      state.appointmentTimeConfirmed = true;
      state.appointmentTime = analysis.schedule_time_options[0];
    }
  }
}

function branchingWaitingCandidate() {
  if (scenario.id !== "service-12month-visit-promotion" || state.ended
    || !["ALTERNATIVE_PROPOSAL", "APPOINTMENT_CONFIRMATION"].includes(state.currentState)) return null;
  const text = state.transcript.filter(m => m.role === "staff").at(-1)?.text || "";
  if (!text) return null;
  const focus = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (!/(?:お待ち|待って|店内で待)/.test(focus)
    || !/(?:ますか|でしょうか|ですか|よろしかった|いかが)/.test(focus)
    || /(?:代車|引取|取りに|それとも|どちら|待てない|待てません|待つことはできません|お待ちいただけません)/.test(focus)) return null;
  const item = audioIndex.get(scenario.audio.acceptedPickup);
  return item?.status === "ready" && audioPath(item.id)
    ? {id: item.id, text: item.text, action: "waiting_confirmation"} : null;
}

function nextCustomerMessage(analysis, conversationIntent = null) {
  const incompatibleTime = ["VISIT_PROPOSAL", "ALTERNATIVE_PROPOSAL", "APPOINTMENT_CONFIRMATION"].includes(state.currentState)
    && serviceCustomerRequiresEvening()
    && (analysis.schedule_time_options?.length
      ? !analysis.schedule_time_options.some((time) => Number.parseInt(time, 10) >= 16)
      : analysis.offered_morning_time_band);
  rememberCompletedCheckpoints(incompatibleTime ? { ...analysis, has_schedule_time: false } : analysis);
  // LLM evidence is for reply routing only. Never add it to scoring analyses/checkpoints.
  const asksService = analysis.asked_service_request || analysis.asked_vehicle_concern
    || analysis.asked_additional_service || conversationIntent?.asksService === true;

  if (analysis.decision === "pickup_accepted_immediately") {
    state.currentState = "PICKUP_REQUEST";
    state.ended = true;
    return customerTurn("はい、お願いします。", scenario.audio.acceptedPickup);
  }

  if (analysis.decision === "needs_more_context") {
    return customerQuestionTurn(`needs-more-context:${state.currentState}`, [
      {
        text: "おっしゃっていることがよく分からないんですけど。",
        audioId: scenario.audio.needsMoreContext
      }
    ]);
  }

  if (state.currentState === "VISIT_GUIDANCE") {
    const achievements = mergedProgressAchievements();
    if (analysis.closed_visit || (achievements.explained_visit_early_arrival && achievements.explained_visit_lock_nut)) {
      state.ended = true;
      return customerTurnFromAudio(scenario.audio.closings[1] || "closing02");
    }
    if (analysis.explained_visit_early_arrival || analysis.explained_visit_lock_nut) {
      return customerTurnFromAudio(scenario.audio.acceptedPickup);
    }
    if (asksService) {
      if (state.additionalServiceAnswered) return customerTurnFromAudio(scenario.audio.additionalServiceNone);
      state.additionalServiceAnswered = true;
      if (state.serviceTimeExplained) state.serviceTimeNeedsReconfirmation = true;
      return customerTurnFromAudio(scenario.audio.additionalServiceRequest);
    }
    return customerTurnFromAudio(scenario.audio.continueGeneric);
  }

  if (
    scenario.scoring.some((metric) => metric.key === "asked_additional_service")
    && asksService
    && !state.additionalServiceAnswered
  ) {
    if (state.serviceTimeExplained) state.serviceTimeNeedsReconfirmation = true;
    state.additionalServiceAnswered = true;
    state.additionalServiceResumeState = state.currentState;
    state.currentState = "ADDITIONAL_SERVICE_REQUEST";
    return customerTurnFromAudio(
      scenario.audio.additionalServiceRequest,
      "オイル交換もお願いします。"
    );
  }

  const waiting = branchingWaitingCandidate();
  if (waiting) return customerTurnFromAudio(waiting.id);
  if (incompatibleTime) return customerTurnFromAudio("objectionWork03");

  if (state.currentState === "INSPECTION_REQUEST_RECEIVED") {
    if (state.serviceTimeExplained) return pickupRequestTurn();
    state.currentState = "SERVICE_TIME_QUESTION";
    const index = pickRandomIndex(scenario.serviceTimeQuestions, "service-time");
    return customerTurn(
      scenario.serviceTimeQuestions[index],
      scenario.audio.serviceTimeQuestions[index]
    );
  }

  if (state.currentState === "ADDITIONAL_SERVICE_REQUEST") {
    if (asksService) {
      state.additionalServiceReconfirmed = true;
      state.currentState = "ADDITIONAL_SERVICE_RECONFIRMATION";
      return customerTurnFromAudio(
        scenario.audio.additionalServiceNone,
        "そのほかは大丈夫です。"
      );
    }
    const resumeState = state.additionalServiceResumeState || "INSPECTION_REQUEST_RECEIVED";
    state.additionalServiceResumeState = null;
    state.currentState = resumeState;
    return nextCustomerMessage(analysis, conversationIntent);
  }

  if (state.currentState === "ADDITIONAL_SERVICE_RECONFIRMATION") {
    const resumeState = state.additionalServiceResumeState || "INSPECTION_REQUEST_RECEIVED";
    state.additionalServiceResumeState = null;
    state.currentState = resumeState;
    return nextCustomerMessage(analysis, conversationIntent);
  }

  if (state.currentState === "SERVICE_TIME_QUESTION") {
    if (!state.serviceTimeExplained) {
      return repeatServiceTimeQuestionTurn();
    }
    return pickupRequestTurn();
  }

  if (state.currentState === "PICKUP_REQUEST") {
    const directAgreement = selectContextualCustomerResponse(analysis);
    if (directAgreement) {
      state.currentState = "ALTERNATIVE_PROPOSAL";
      return directAgreement;
    }
    state.currentState = "VISIT_PROPOSAL";
    state.currentObjection = selectObjection(analysis);
    const objection = scenario.objections[state.currentObjection];
    const objectionTexts = objection.customer;
    const objectionAudio = scenario.audio.objections[state.currentObjection];
    const index = state.pickupReason === "drivingConfidence"
      ? objectionTexts.findIndex((text) => text.includes("運転に自信"))
      : pickRandomIndex(objectionTexts, `objection-${state.currentObjection}`);
    return customerTurn(
      objectionTexts[index >= 0 ? index : 0],
      objectionAudio[index >= 0 ? index : 0]
    );
  }

  if (state.currentState === "VISIT_PROPOSAL") {
    const contextualResponse = selectContextualCustomerResponse(analysis);
    if (contextualResponse) {
      state.currentState = "ALTERNATIVE_PROPOSAL";
      const acceptableWorkTime = ["weekend", "time", "dayOffAvailability"].includes(state.resolutionType);
      if (acceptableWorkTime && analysis.has_concrete_schedule) {
        return selectAppointmentTimeOption(analysis) || contextualResponse;
      }
      return contextualResponse;
    }
    if (["distance", "drivingConfidence"].includes(state.pickupReason || state.currentObjection)
      && (analysis.explained_visit_benefit || analysis.proposed_alternative
        || analysis.has_schedule_date || analysis.has_schedule_time)) {
      return unresolvedDistanceOrDrivingTurn();
    }
    state.resolutionType = state.resolutionType || "continuedWithMissingConfirmation";
    state.currentState = "ALTERNATIVE_PROPOSAL";
    if (state.appointmentDateConfirmed && state.appointmentTimeConfirmed) {
      return confirmServiceVisit(customerTurnFromAudio(scenario.audio.closings[0], "では、その日にお願いします。"), analysis.closed_visit);
    }
    return appointmentFollowUpTurn(analysis);
  }

  if (state.currentState === "ALTERNATIVE_PROPOSAL") {
    const selectedTime = selectAppointmentTimeOption(analysis);
    if (selectedTime) return selectedTime;
    if (state.appointmentDateConfirmed && state.appointmentTimeConfirmed) {
      return confirmServiceVisit(customerTurnFromAudio(scenario.audio.closings[0], "では、その日にお願いします。"), analysis.closed_visit);
    }
    state.currentState = "APPOINTMENT_CONFIRMATION";
    return appointmentFollowUpTurn(analysis);
  }

  if (state.currentState === "APPOINTMENT_CONFIRMATION") {
    const selectedTime = selectAppointmentTimeOption(analysis);
    if (selectedTime) return selectedTime;
    if (state.appointmentDateConfirmed && state.appointmentTimeConfirmed) {
      return confirmServiceVisit(customerTurnFromAudio(scenario.audio.closings[0], "では、その日にお願いします。"), analysis.closed_visit);
    }
    return appointmentFollowUpTurn(analysis);
  }

  return customerTurn(
    "ありがとうございます。続けてお願いします。",
    scenario.audio?.continueGeneric || "continueGeneric"
  );
}

function confirmServiceVisit(reply, staffClosed) {
  if (scenario.id === "service-12month-visit-promotion") {
    state.currentState = "VISIT_GUIDANCE";
    const achievements = mergedProgressAchievements();
    state.ended = staffClosed === true
      || Boolean(achievements.explained_visit_early_arrival && achievements.explained_visit_lock_nut);
  } else {
    state.ended = true;
  }
  return reply;
}

function unresolvedDistanceOrDrivingTurn() {
  const objection = scenario.objections.distance;
  const objectionTexts = objection.customer;
  const objectionAudio = scenario.audio.objections.distance;
  const reason = state.pickupReason || state.currentObjection;
  const index = reason === "drivingConfidence"
    ? objectionTexts.findIndex((text) => text.includes("運転に自信"))
    : pickRandomIndex(objectionTexts, "objection-distance-unresolved");
  const selectedIndex = index >= 0 ? index : 0;
  return customerTurn(objectionTexts[selectedIndex], objectionAudio[selectedIndex]);
}

function serviceCustomerRequiresEvening() {
  return state.transcript?.some((message) => message.role === "customer" && message.audioId === "objectionWork03");
}

function selectAppointmentTimeOption(analysis) {
  if (!state.appointmentDateConfirmed || !analysis.schedule_time_options?.length) return null;

  const timeOptions = analysis.schedule_time_options
    .map((time) => Number.parseInt(time, 10))
    .filter(Number.isFinite)
    .sort((left, right) => left - right);

  if (analysis.has_schedule_time && timeOptions.length === 1) {
    const selectedTime = timeOptions[0];
    state.appointmentTimeConfirmed = true;
    state.appointmentTime = `${selectedTime}時`;
    return confirmServiceVisit(customerTurn(
      "では、その時間でお願いします。",
      scenario.audio?.appointmentSingleTime || "appointmentSingleTime"
    ), analysis.closed_visit);
  }

  if (!analysis.has_multiple_schedule_times || timeOptions.length < 2) return null;

  const choice = serviceCustomerRequiresEvening() && timeOptions[0] < 16
    ? "later"
    : pickVariant(["earlier", "later"], "appointment-time-choice");
  const selectedTime = choice === "later"
    ? timeOptions[timeOptions.length - 1]
    : timeOptions[0];
  if (!Number.isFinite(selectedTime)) return null;

  state.appointmentTimeConfirmed = true;
  state.appointmentTime = `${selectedTime}時`;
  if (choice === "later") {
    return confirmServiceVisit(customerTurn(
      "では、遅い時間でお願いします。",
      scenario.audio?.appointmentLaterTime || "appointmentLaterTime"
    ), analysis.closed_visit);
  }
  return confirmServiceVisit(customerTurn(
    "では、早いほうでお願いします。",
    scenario.audio?.appointmentEarlierTime || "appointmentEarlierTime"
  ), analysis.closed_visit);
}

function selectObjection(analysis) {
  const linkedObjection = {
    work: "work",
    distance: "distance",
    drivingConfidence: "distance",
    competitor: "competitor",
    misunderstanding: "misunderstanding",
    family: "family"
  }[state.pickupReason];
  if (linkedObjection) return linkedObjection;

  // 家族相談は引取希望の事情ではないため、引取依頼後のランダム回答には使用しない。
  const candidates = ["work", "distance"];
  if (analysis.proposed_other_store) candidates.push("competitor");
  if (analysis.mentioned_previous_pickup) candidates.push("misunderstanding");
  return candidates[randomIndex(candidates.length)];
}

function appointmentFollowUpTurn(analysis = {}) {
  const staffText = state.transcript?.filter((message) => message.role === "staff").at(-1)?.text || "";
  if (state.currentObjection === "work" && !analysis.has_schedule_date && !analysis.has_schedule_time) {
    const question = normalizeScriptedText(inspectionLastQuestionClause(staffText));
    if (/平日(?:でも|も|は).{0,12}(?:大丈夫|可能|よろし|いかが)/.test(question)
      && isScriptedQuestion(question)) {
      const constraint = state.transcript.filter((message) => message.role === "customer"
        && ["objectionWork02", "objectionWork03"].includes(message.audioId)).at(-1);
      if (constraint) return customerTurnFromAudio(constraint.audioId);
    }
  }

  if (serviceCustomerRequiresEvening()) {
    if (analysis.offered_time_band_choice) return customerTurnFromAudio("objectionWork03");
    if (state.appointmentDateConfirmed) return customerTurnFromAudio("appointmentTimeRepeat");
  }
  if (analysis.has_schedule_date && !analysis.has_schedule_time && !analysis.has_multiple_schedule_times
    && /(?:[空開]いて(?:おり|い)?ます|空きが(?:あります|ございます))/.test(normalizeScriptedText(staffText))) {
    return customerTurnFromAudio("appointmentTimeRepeat");
  }

  if (
    state.appointmentDateConfirmed
    && analysis.offered_morning_time_band
    && !analysis.has_schedule_time
  ) {
    return customerQuestionTurn("appointment-morning-time", [
      {
        text: "では、午前中でお願いします。何時が空いていますか？",
        audioId: scenario.audio?.appointmentMorningNeedTime || "appointmentMorningNeedTime"
      },
      {
        text: "何時が空いていますか？",
        audioId: "appointmentMorningTimeRepeat"
      },
      {
        text: "午前中の何時が空いていますか？",
        audioId: "appointmentMorningTimeSpecific"
      }
    ]);
  }
  if (!state.appointmentDateConfirmed && analysis.offered_time_band_choice) {
    return customerQuestionTurn("appointment-morning-date", [
      {
        text: "午前中がいいです。今週だと何日が空いていますか？",
        audioId: scenario.audio?.appointmentMorningNeedDate || "appointmentMorningNeedDate"
      },
      {
        text: "午前中で空いている日はいつですか？",
        audioId: "appointmentMorningDateRepeat"
      },
      {
        text: "今週だと何日が空いていますか？",
        audioId: "appointmentMorningDateSpecific"
      }
    ]);
  }
  if (state.appointmentDateConfirmed) {
    return customerQuestionTurn("appointment-time-missing", [
      {
        text: "午前中と午後ならどちらが空いていますか？",
        audioId: scenario.audio.followUps[2]
      },
      {
        text: "何時が空いていますか？",
        audioId: "appointmentTimeRepeat"
      },
      {
        text: "何時に行けばいいんですか？",
        audioId: "appointmentTimeSpecific"
      }
    ]);
  }
  const index = state.appointmentDateConfirmed
    ? 2
    : pickRandomIndex(scenario.audio.followUps.slice(0, 2), "appointment-date-follow-up");
  const fallbackTexts = [
    "では、いつなら空いていますか？",
    "今週だと空いている日はありますか？",
    "午前中と午後ならどちらが空いていますか？"
  ];
  return customerTurnFromAudio(scenario.audio.followUps[index], fallbackTexts[index]);
}

function selectContextualCustomerResponse(analysis) {
  const reason = state.pickupReason || state.currentObjection;
  if (reason === "family") {
    state.resolutionType = "familyConsultation";
    return customerTurn(
      "ありがとうございます。家族と相談して、改めてご連絡します。",
      scenario.audio?.familyFollowUp || "familyFollowUp"
    );
  }
  if (reason === "misunderstanding") {
    if (analysis.acknowledged_request || analysis.left_choice) {
      state.resolutionType = "clarified";
      return customerTurn(
        "分かりました。では、負担の少ない方法を相談させてください。",
        scenario.audio?.misunderstandingClarified || "misunderstandingClarified"
      );
    }
    return null;
  }
  if (["distance", "drivingConfidence"].includes(reason)) {
    if (analysis.proposed_other_store || analysis.proposed_family_visit) {
      state.resolutionType = "nearbyOrFamily";
      return customerTurn(
        "近い店舗や家族と一緒なら、来店できるかもしれません。",
        scenario.audio?.nearbyOrFamilyAgreement || "nearbyOrFamilyAgreement"
      );
    }
    return null;
  }
  if (reason === "competitor") {
    if (analysis.explained_visit_benefit || analysis.left_choice) {
      state.resolutionType = "visitBenefit";
      return customerTurnFromAudio(scenario.audio.possibleAgreements[2], "それなら店に行ってみます。");
    }
    return null;
  }
  if (reason === "work") {
    if (analysis.proposed_day_off_visit) {
      state.resolutionType = "dayOffAvailability";
      return customerTurnFromAudio(scenario.audio.possibleAgreements[0], "土日なら行けるかもしれません。");
    }
    if (analysis.proposed_weekend) {
      state.resolutionType = "weekend";
      return customerTurnFromAudio(scenario.audio.possibleAgreements[0], "土日なら行けるかもしれません。");
    }
    if (analysis.proposed_time) {
      state.resolutionType = "time";
      return customerTurnFromAudio(scenario.audio.possibleAgreements[1], "その時間なら行けそうです。");
    }
    return null;
  }
  if (analysis.proposed_weekend) {
    state.resolutionType = "weekend";
    return customerTurnFromAudio(scenario.audio.possibleAgreements[0], "土日なら行けるかもしれません。");
  }
  if (analysis.proposed_time) {
    state.resolutionType = "time";
    return customerTurnFromAudio(scenario.audio.possibleAgreements[1], "その時間なら行けそうです。");
  }
  if (analysis.explained_visit_benefit) {
    state.resolutionType = "visitBenefit";
    return customerTurnFromAudio(scenario.audio.possibleAgreements[2], "それなら店に行ってみます。");
  }
  return null;
}

function normalizeLoanerHomophone(text) {
  return String(text || "").replace(/(?:台車|代償)/g, "代車");
}

function normalizeScriptedText(text) {
  let normalized = String(text || "")
    .replace(/[０-９]/g, (character) =>
      String.fromCharCode(character.charCodeAt(0) - 0xFEE0)
    )
    // 音声認識が「ついたち」を漢字の「一日」で返した場合も、
    // 月の直後だけを予約日の1日として扱う。「作業に一日かかる」は変換しない。
    .replace(/(\d{1,2}月)の?一日(?!間)/g, (match, month) => `${month}1日`)
    .replace(/(\d{1,2}月)の(?=\d{1,2}日)/g, "$1")
    .replace(/(?:台車|代償)/g, "代車")
    .replace(/朝(?=\d{1,2}時)/g, "午前")
    .replace(/\s+/g, "");

  // 日付で使われる固有の読みを先に数値へ変換する。
  const specialDayReadings = [
    ["ついたち", 1], ["ふつか", 2], ["みっか", 3], ["よっか", 4],
    ["いつか", 5], ["むいか", 6], ["なのか", 7], ["ようか", 8],
    ["ここのか", 9], ["とおか", 10], ["じゅうよっか", 14],
    ["はつか", 20], ["にじゅうよっか", 24]
  ];
  specialDayReadings
    .sort(([left], [right]) => right.length - left.length)
    .forEach(([reading, value]) => {
      // 「いつか」は日付以外の通常語にもなるため、月に続く場合だけ日へ変換する。
      normalized = normalized.replace(
        new RegExp(`(\\d{1,2}月)(?:の)?${reading}`, "g"),
        (match, month) => `${month}${value}日`
      );
    });

  // 月日・時刻・分数に続くひらがなの数詞だけを数値化する。
  // 通常文中の数詞は変換しないため、表示や別の語への誤補正を避ける。
  const digitReadings = {
    1: ["いち"], 2: ["に"], 3: ["さん"], 4: ["よん", "し"],
    5: ["ご"], 6: ["ろく"], 7: ["なな", "しち"],
    8: ["はち"], 9: ["きゅう", "く"]
  };
  const kanaNumberMap = new Map();
  for (let value = 1; value <= 99; value += 1) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    const tensReadings = tens === 0
      ? [""]
      : tens === 1
        ? ["じゅう"]
        : digitReadings[tens].map((reading) => `${reading}じゅう`);
    const onesReadings = ones === 0 ? [""] : digitReadings[ones];
    tensReadings.forEach((tensReading) => {
      onesReadings.forEach((onesReading) => {
        kanaNumberMap.set(`${tensReading}${onesReading}`, value);
      });
    });
  }
  const kanaNumberPattern = [...kanaNumberMap.keys()]
    .sort((left, right) => right.length - left.length)
    .join("|");
  const replaceKanaNumber = (match, reading, unit) => `${kanaNumberMap.get(reading)}${unit}`;
  normalized = normalized
    .replace(/じゅっ(?=ぷん)/g, "じゅう")
    .replace(/じっ(?=ぷん)/g, "じゅう")
    .replace(new RegExp(`(${kanaNumberPattern})がつ`, "g"), (match, reading) => replaceKanaNumber(match, reading, "月"))
    .replace(new RegExp(`(${kanaNumberPattern})にち`, "g"), (match, reading) => replaceKanaNumber(match, reading, "日"))
    .replace(new RegExp(`(${kanaNumberPattern})じかん`, "g"), (match, reading) => replaceKanaNumber(match, reading, "時間"))
    .replace(
      new RegExp(`(${kanaNumberPattern})じ(?=$|[、。,.!?！？]|から|まで|では|です|に|の|が|を|と|は)`, "g"),
      (match, reading) => replaceKanaNumber(match, reading, "時")
    )
    .replace(new RegExp(`(${kanaNumberPattern})(?:ふん|ぷん)`, "g"), (match, reading) => replaceKanaNumber(match, reading, "分"))
    .replace(/(\d{1,2})じかん/g, "$1時間")
    .replace(/(\d{1,2})時間はん/g, "$1時間半")
    .replace(/(\d{1,2}(?:日|分))まえ/g, "$1前")
    // 「くがつの一日」は、月を数値化した後に「9月1日」へそろえる。
    // 「作業に一日かかる」のような期間表現は月の直後ではないため変換しない。
    .replace(/(\d{1,2}月)の?一日(?!間)/g, (match, month) => `${month}1日`)
    // 「くがつの30日」のように月だけがひらがなの場合、月を数値化した後で
    // 残る「の」を除去し、登録済みの「9月30日」と同じ判定値にそろえる。
    .replace(/(\d{1,2}月)の(?=\d{1,2}日)/g, "$1")
    // 音声認識が「くがつ、26日」のように月と日の間へ読点を入れても、
    // 予約日としては「9月26日」と同じ値にそろえる。
    .replace(/(\d{1,2}月)[、,](?=\d{1,2}日)/g, "$1");

  // 日付を受けて「迎える」と続いた場合だけ、実施履歴の音声認識違いを補正する。
  normalized = normalized.replace(/(\d{1,2}月\d{1,2}日(?:に|が|で)?)(?:満龍日|マリオ日|満曜日)(?=を?迎)/g, "$1満了日");

  // ひらがなの月を数値化した後で、「8月ついたち」のような日付読みを変換する。
  specialDayReadings.forEach(([reading, value]) => {
    normalized = normalized.replace(
      new RegExp(`(\\d{1,2}月)(?:の)?${reading}`, "g"),
      (match, month) => `${month}${value}日`
    );
  });

  // 判定専用の同義表記。会話欄・保存ログの発話原文には適用しない。
  const recognitionAliases = [
    [/豊田(?=(?:モビリティ|もびりてぃ|モビリヒロ|もびりひろ))/g, "トヨタ"],
    [/(?:トヨタ|とよた)と(?=(?:モビリティ|もびりてぃ))/g, "トヨタ"],
    [/(?:とよたもびりてぃ|トヨタもびりてぃ)/g, "トヨタモビリティ"],
    [/おびひろ/g, "帯広"], [/ふちやま/g, "渕山"],
    [/さとう/g, "佐藤"], [/さいとう/g, "斉藤"],
    [/(?:やりす|ヤリす|やるしす|ヤルシス)/g, "ヤリス"],
    [/のうぜいしょうめいしょ/g, "納税証明書"], [/のうぜいしょうめい/g, "納税証明"],
    [/しゃけんしょう/g, "車検証"], [/じばいせき/g, "自賠責"],
    [/しゃけん/g, "車検"], [/てんけん/g, "点検"], [/まんりょう/g, "満了"],
    [/さぎょう/g, "作業"], [/にゅうこ/g, "入庫"], [/かのう/g, "可能"], [/だいしゃ/g, "代車"],
    [/ごりよう/g, "ご利用"], [/ごあいこ/g, "ご愛顧"], [/かんしゃ/g, "感謝"],
    [/ごつごう/g, "ご都合"], [/つごう/g, "都合"], [/よてい/g, "予定"],
    [/にってい/g, "日程"], [/(?:よやく|ご役)/g, "予約"], [/てつづき/g, "手続き"],
    [/ごきぼう/g, "ご希望"], [/きぼう/g, "希望"], [/ひにち/g, "日にち"],
    [/そうこうきょり/g, "走行距離"], [/きょりすう/g, "距離数"], [/(?:キュリー|きゅりー)/g, "距離"], [/なんきろ/g, "何キロ"],
    [/おいるこうかん/g, "オイル交換"], [/ついかせいび/g, "追加整備"], [/ごようめい/g, "ご用命"],
    [/てんない/g, "店内"], [/おはやめ/g, "お早め"], [/はやめ/g, "早め"], [/ようい/g, "用意"],
    [/じゅんび/g, "準備"], [/てはい/g, "手配"], [/いらい/g, "依頼"],
    [/きになる/g, "気になる"], [/ふぐあい/g, "不具合"], [/ちょうし/g, "調子"],
    [/ぐあい/g, "具合"], [/いおん/g, "異音"], [/しょうじょう/g, "症状"], [/いわかん/g, "違和感"],
    [/にもつ/g, "荷物"], [/ろっくなっときー/g, "ロックナットキー"],
    [/ろっくなっと/g, "ロックナット"], [/ろっくきー/g, "ロックキー"],
    [/あだぷたー/g, "アダプター"], [/せんようこうぐ/g, "専用工具"], [/こうぐ/g, "工具"], [/どうぐ/g, "道具"],
    [/(?:さんにちまえ|みっかまえ)/g, "3日前"], [/れんらく/g, "連絡"],
    [/けいたい/g, "携帯"], [/でんわばんごう/g, "電話番号"],
    [/へいじつ/g, "平日"], [/どにち/g, "土日"], [/しゅうまつ/g, "週末"],
    [/どよう/g, "土曜"], [/にちよう/g, "日曜"], [/きゅうじつ/g, "休日"],
    [/ごぜん/g, "午前"], [/ごご/g, "午後"], [/じかんたい/g, "時間帯"],
    [/ひきとり/g, "引き取り"], [/じたく/g, "自宅"], [/しょくば/g, "職場"],
    [/うんてん/g, "運転"], [/ふあん/g, "不安"], [/しごと/g, "仕事"],
    [/はたけ/g, "畑"], [/いそがしい/g, "忙しい"], [/とおい/g, "遠い"], [/きょり/g, "距離"],
    [/らいてん/g, "来店"], [/せつめい/g, "説明"], [/あんしん/g, "安心"],
    [/ちかくのおみせ/g, "近くのお店"], [/ちかいてんぽ/g, "近い店舗"],
    [/もよりのてんぽ/g, "最寄りの店舗"], [/たてんぽ/g, "他店舗"], [/べつてんぽ/g, "別店舗"],
    [/ごしゅじん/g, "ご主人"], [/かぞく/g, "家族"], [/しゅじん/g, "主人"], [/しょうち/g, "承知"]
  ];
  recognitionAliases.forEach(([pattern, replacement]) => {
    normalized = normalized.replace(pattern, replacement);
  });

  return normalized;
}

function hasSupportedInspectionDuration(text) {
  const normalized = normalizeScriptedText(text);
  return /(?:60|75|90)分/.test(normalized)
    || /(?:六十|七十五|九十)分/.test(normalized)
    || /(?:1|一)時間(?:15|十五|30|三十)分/.test(normalized)
    || /(?:1|一)時間半/.test(normalized)
    || /(?:1|一)時間(?![0-9一二三四五六七八九十]*分)/.test(normalized);
}

function hasInspectionWaitingChoiceOffer(text) {
  const normalized = normalizeScriptedText(text);
  const hasWaitingContext = /(?:待|店内)/.test(normalized);
  const offersWaitingChoice = /(?:いかが(?:でしょうか|ですか)|お待ちになりますか|待たれますか|待っていただけますか)/.test(normalized);
  const deniesWaiting = /(?:待てません|待つことはできません|お待ちいただけません|店内待ちはできません)/.test(normalized);
  return hasWaitingContext && offersWaitingChoice && !deniesWaiting;
}

function asksInspectionWaitingMethodConfirmation(text) {
  const normalized = normalizeScriptedText(text);
  const hasWaitingContext = /(?:待|店内)/.test(normalized);
  const asksCustomerToWait = /(?:お待ちいただけ|お待ちになり|待たれ|待っていただけ)ます(?:でしょう)?か/.test(normalized);
  const deniesWaiting = /(?:待てません|待つことはできません|お待ちいただけません|店内待ちはできません)/.test(normalized);
  return hasWaitingContext && asksCustomerToWait && !deniesWaiting;
}

function asksInspectionLoanerNeed(text) {
  const normalized = normalizeScriptedText(text);
  const hasLoanerContext = /(?:代車|代わりのお車|代わりの車|代替車)/.test(normalized);
  const asksNeedOrUse = /(?:必要|使い|使われ|お使い|利用|乗って|お?乗りいただいて.{0,12}(?:お?帰り|帰って|外出)|用意|準備|手配|外出|お出かけ|出かけ|あった方|あったほう|あれば|ある方|いかがいたしましょう|いかがでしょう|どうされます|どうします)/.test(normalized);
  const isChoiceQuestion = /(?:でしょうか|ますか|ですか|[?？])/.test(normalized)
    || /(?:いかがいたしましょう|どうされます|どうします)/.test(normalized);
  return hasLoanerContext && asksNeedOrUse && isChoiceQuestion;
}

function hasInspectionLoanerConfirmation(text, allowImplicitLoaner = false) {
  const normalized = normalizeScriptedText(text);
  const clauses = [...normalized.matchAll(/([^。.!！?？]+)([。.!！?？]+|$)/g)]
    .map((match) => ({
      text: match[1],
      hasQuestionMark: /[?？]/.test(match[2] || "")
    }))
    .filter((clause) => clause.text);
  const candidates = [...clauses];
  // 音声認識が「代車ですね。」「ご用意は。」「問題なくできます。」のように
  // 一続きの承諾を短く区切る場合があるため、隣接する最大3文も合わせて判定する。
  for (let size = 2; size <= 3; size += 1) {
    for (let start = 0; start + size <= clauses.length; start += 1) {
      const adjacentClauses = clauses.slice(start, start + size);
      candidates.push({
        text: adjacentClauses.map((clause) => clause.text).join(""),
        hasQuestionMark: adjacentClauses.some((clause) => clause.hasQuestionMark)
      });
    }
  }
  return candidates.some((candidate) => {
    const clause = candidate.text;
    const hasLoaner = /(?:代車|代わりの車)/.test(clause) || allowImplicitLoaner;
    const hasArrangement = /(?:用意|準備|手配|依頼)/.test(clause);
    const hasNegative = /(?:できません|できない|難しい|空きがない|空いていない|空いていません|空いてません|用意がない|用意はない)/.test(clause);
    const isPendingConfirmation = /(?:できるか|可能か|空き(?:を|が)?).*確認(?:します|いたします|して)/.test(clause);
    const hasCommitment = /(?:できます|出来ます|(?:できる|出来る)(?:か)?と思います|可能です|いたします|します|させていただ|しておきます|しておきましょう|なります)/.test(clause)
      || /(?:できる|出来る)$/.test(clause);
    const isQuestion = candidate.hasQuestionMark
      || /(?:でしょうか|ますか|ですか|ませんか|ございませんか)/.test(clause);
    const hasContextualAvailability = allowImplicitLoaner
      && /(?:空いて(?:ます|います|る)|空き(?:が)?あります)/.test(clause)
      && !isQuestion;
    const hasContextualAffirmation = allowImplicitLoaner
      && /(?:(?:大丈夫|だいじょうぶ)(?:です(?:よ)?)?|できます|出来ます|可能です)$/.test(clause)
      && !isQuestion;
    const confirmsArrangement = hasArrangement && hasCommitment;
    return hasLoaner
      && (confirmsArrangement || hasContextualAvailability || hasContextualAffirmation)
      && !hasNegative
      && !isPendingConfirmation
      && !isQuestion;
  });
}

function hasInspectionAvailableFromInformation(text) {
  const normalized = normalizeScriptedText(text);
  const availableFrom = normalizeScriptedText(scenario.availableFrom || "");
  return Boolean(availableFrom)
    && normalized.includes(availableFrom)
    && /(?:作業|車検|入庫|受け|可能|以降)/.test(normalized);
}

function hasInspectionAvailablePeriodEvidence(text) {
  const current = normalizeScriptedText(text);
  const staffUtterances = (Array.isArray(state?.transcript) ? state.transcript : [])
    .filter((message) => message.role === "staff")
    .map((message) => normalizeScriptedText(message.text));
  if (current && staffUtterances.length === 0) staffUtterances.push(current);
  const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
  const availableFrom = normalizeScriptedText(scenario.availableFrom || "");
  const hasExpiryGuidance = staffUtterances.some((utterance) =>
    utterance.includes(expiryDate) && /(?:満了|期限|まで|車検)/.test(utterance)
  );
  const hasAvailableFromGuidance = staffUtterances.some((utterance) => {
    const index = utterance.indexOf(availableFrom);
    if (index < 0) return false;
    const nearby = utterance.slice(index, index + availableFrom.length + 16);
    return new RegExp(`${availableFrom}(?:以降|以後|から|より)`).test(nearby)
      || new RegExp(`${availableFrom}.{0,8}(?:作業可能|入庫可能|車検可能|受けられ)`).test(nearby);
  });
  return Boolean(expiryDate && availableFrom && hasExpiryGuidance && hasAvailableFromGuidance);
}

function hasLockNutToolExpression(text) {
  const normalized = normalizeScriptedText(text);
  if (normalized.includes("アダプター")) return true;
  const hasToolWord = /(?:キー|工具|道具)/.test(normalized);
  const hasLockNutContext = /(?:ロック|ナット|ホイール|外す|外し|取り外|専用)/.test(normalized);
  return hasToolWord && hasLockNutContext;
}

function asksCurrentMileage(text) {
  const normalized = normalizeScriptedText(text).toLowerCase();
  const mileageHowMuch = /(?:走行距離|距離数).{0,12}(?:どのくらい|どれくらい|どのぐらい|どれぐらい)/.test(normalized);
  const politeMileageQuestion = /何(?:キロ|km).*(?:でしょう|です)[。？?]*$/.test(normalized);
  if (!isScriptedQuestion(normalized) && !mileageHowMuch && !politeMileageQuestion) return false;
  return /(?:何(?:キロ|km)|(?:走行距離|距離数|距離).{0,20}(?:どのくらい|どれくらい|どのぐらい|どれぐらい|教えて|伺|何|いくつ|わかります|分かります|おわかり|お分かり))/.test(normalized);
}

function hasBookingContinuationConfirmation(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  const asksPermission = /(?:よろしい|よろしかった|大丈夫|ありますか|ございます|いただけ(?:ます|る)|構いません|構わない)/.test(normalized)
    || /(?:予約|手続き).{0,24}いかが(?:でしょうか|ですか)/.test(normalized);
  if (!asksPermission) return false;
  const hasTimeContext = /(?:10分|十分|もう少し|少し|お時間)/.test(normalized);
  const hasBookingContext = /(?:予約|手続き)/.test(normalized);
  const explicitlyAsksToContinue = /このまま.{0,16}(?:予約|手続き|進め|続け)/.test(normalized)
    || /(?:予約|手続き).{0,16}(?:進め|続け|させていただ|しても)/.test(normalized);
  // 単なる予約日時の提案（「9月11日10時でよろしいですか」）は、
  // 予約手続きに必要な時間・継続可否の確認として加点しない。
  // 現在の予約手続き工程では「もう少しお時間ありますか」も自然な確認として扱う。
  // 会話全体からの採点では、予約手続きまたは車検説明を続ける文脈を確認する。
  return hasTimeContext || (hasBookingContext && explicitlyAsksToContinue);
}

function hasExplicitBookingContinuationConfirmation(text) {
  const normalized = normalizeScriptedText(text);
  if (isScriptedQuestion(normalized) && /(?:引き続き|このまま)/.test(normalized)
    && /(?:車検|予約|手続き)/.test(normalized) && /説明/.test(normalized)
    && /(?:お電話|お話).{0,12}(?:よろしい|よろしかった|大丈夫)/.test(normalized)) return true;
  if (isScriptedQuestion(normalized) && /(?:このまま|引き続き).{0,16}(?:予約|手続き).{0,20}(?:進め|続け).{0,12}(?:よろし|大丈夫)/.test(normalized)) return true;
  return hasBookingContinuationConfirmation(normalized)
    && /(?:予約|手続き|このまま.{0,30}(?:車検|説明)|車検.{0,20}説明)/.test(normalized)
    && /(?:10分|十分|もう少し|少し|お時間)/.test(normalized);
}

function isInspectionDurationProgressAcknowledgement(text) {
  const normalized = String(text || "").replace(/[\s、。,.!?！？]/g, "");
  return /^(?:ありがとうございます|ありがとう)$/.test(normalized);
}

function hasInspectionBookingInvitation(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  if (/車検/.test(normalized) && /(?:どのように|どう).{0,8}お?考え|車検.{0,15}考えて/.test(normalized)) return true;
  if (/車検.{0,20}お願いしたい.{0,15}いかが/.test(normalized)) return true;
  if (/車検.{0,10}いかがいたしましょう/.test(normalized)) return true;
  if (/(?:車検).{0,16}(?:お?決まり|決めて|決められ)/.test(normalized)) return true;
  const asksWhetherInspectionPlanIsDecided = /(?:ご)?予定/.test(normalized);
  // 「予定」と疑問形がそろえば都合確認として十分。
  // 同じ発話内の「車検」が「派遣」などへ誤変換されても、中立の「はい」へ
  // 落とさず、空き日時を尋ねる自然な返答へ進める。
  if (asksWhetherInspectionPlanIsDecided) return true;
  if (!normalized.includes("予約")) return false;
  if (/(?:代車.{0,10}予約|予約.{0,10}代車)/.test(normalized)) return false;
  return /(?:この電話|お電話).{0,16}(?:ご)?予約/.test(normalized)
    || /(?:ご)?予約(?:を)?(?:承|お取り|取れ|でき|進め|しま)/.test(normalized)
    || /(?:ご)?予約.{0,12}いかが/.test(normalized);
}

function asksInspectionVisitAttendance(text) {
  const normalized = normalizeScriptedText(text);
  const hasVisitContext = /(?:ご)?来店/.test(normalized);
  const asksWhetherCustomerCanVisit = /(?:いただけます|いただける|できます|可能|大丈夫|よろしい)/.test(normalized);
  return hasVisitContext
    && asksWhetherCustomerCanVisit
    && isScriptedQuestion(normalized);
}

function hasInspectionAvailabilityRequest(text) {
  const normalized = normalizeScriptedText(text);
  // 「9月1日は予定がありませんので、9時半はいかがでしょう」は
  // 一般的な都合確認ではなく、具体的な日時の提案として処理する。
  if (hasCompleteInspectionAppointmentProposal(normalized)) return false;
  if (hasInspectionBookingInvitation(normalized)) return true;

  // 「ご都合の良い日を教えていただければと思います」のように、
  // 疑問形ではなく依頼形で希望日を尋ねる自然な電話表現も都合確認とする。
  const hasAvailabilityContext = /(?:ご)?都合|(?:ご)?予定|希望(?:日|日時)|日程/.test(normalized);
  const requestsCustomerChoice = /(?:いかが|よろしい|よろしかった|教えて|お聞かせ|伺え|伺い|伺いた|お知らせ|ご提示|いただければ|お願い(?:いた)?します)/.test(normalized);
  // 「いつがご都合良いでしょうか」のような一般的な疑問形は、
  // 「よろしい」を含まなくても明確な都合確認である。
  const asksWhenConvenient = /いつ/.test(normalized)
    && /(?:ご)?都合/.test(normalized)
    && /(?:でしょうか|ですか|ますか|[?？])/.test(normalized);
  const asksWhen = /いつ(?:ごろ|頃|が|なら|に)?(?:が|は)?(?:よろしい|良い|いい)/.test(normalized)
    && isScriptedQuestion(normalized);
  const asksForPreferredSlot = /都合(?:の|が)?(?:よろしい|よい|良い|いい)(?:お?日(?:にち|時|程)?|曜日|時(?:間(?:帯)?)?|とき)(?:とか|など)?(?:は|が)?(?:あります|ありません|ございます|ございません)(?:でしょう)?か/.test(normalized);
  const asksForPreferredDate = /(?:ご?希望の(?:お?日(?:にち|時|程)?|曜日)|お?日(?:にち|時|程)(?:の|は)?(?:ご)?都合)(?:とか|など)?(?:は|が)?(?:あります|ありません|ございます|ございません)(?:でしょう)?か[。?？]*$/.test(normalized);
  return hasAvailabilityContext && (requestsCustomerChoice || asksWhenConvenient)
    || asksWhen || asksForPreferredSlot || asksForPreferredDate;
}

function hasDirectInspectionBookingInvitation(text) {
  const normalized = normalizeScriptedText(text);
  if (!isScriptedQuestion(normalized)) return false;
  if (!normalized.includes("予約")) return false;
  if (/(?:代車.{0,10}予約|予約.{0,10}代車)/.test(normalized)) return false;
  return /(?:この電話|お電話|このまま).{0,16}(?:ご)?予約/.test(normalized)
    || /(?:ご)?予約(?:を)?(?:承|お取り|取れ|でき|進め|しま)/.test(normalized)
    || /(?:ご)?予約.{0,12}いかが/.test(normalized);
}

function declaresInspectionBookingAvailability(text) {
  return /予約(?:を|が)?(?:いただけます|できます|可能です|お取りできます)[。.!！]*$/.test(text);
}

function hasInspectionAppointmentProposalEvidence(text) {
  const normalized = normalizeScriptedText(text);
  const hasConcreteDateOrTime = inspectionAppointmentDateCandidates(normalized).length > 0
    || /\d{1,2}時/.test(normalized);
  // 高得点実績では「9月30日10時半にご来店いただけますか」のように、
  // 「予約」「いかが」を使わず来店・店内待ちと日時を一緒に確認する表現も多い。
  const hasProposalContext = /(?:いかが|どうでしょう|よろしい|よろしかった|よろしければ|空いて|空き|予約|予定|ご来店|来店いただ|お越し|お待ち)/.test(normalized);
  const hasCompleteDateTime = Boolean(inspectionAppointmentProposalMatch(normalized));
  const declaresServiceAvailability = /(?:作業|入庫|車検|受付).{0,20}(?:可能|できます|できる|開始|になります)/.test(normalized);
  return hasConcreteDateOrTime
    && (
      hasProposalContext && isScriptedQuestion(normalized)
      || hasCompleteDateTime && hasProposalContext
      || hasCompleteDateTime && declaresServiceAvailability
      || /\d{1,2}時(?!間)/.test(normalized)
        && (declaresServiceAvailability || declaresInspectionBookingAvailability(normalized))
    );
}

function hasCompleteInspectionAppointmentProposal(text) {
  const normalized = normalizeScriptedText(text);
  return hasInspectionAppointmentProposalEvidence(normalized)
    && Boolean(inspectionAppointmentProposalMatch(normalized));
}

function inspectionAppointmentBeforeAvailableFrom(text) {
  if (!hasInspectionAppointmentProposalEvidence(text)) return false;
  const appointment = inspectionAppointmentProposalMatch(text);
  const availableFromMatch = normalizeScriptedText(scenario.availableFrom || "")
    .match(/(\d{1,2})月(\d{1,2})日/);
  if (!appointment || !availableFromMatch) return false;
  const appointmentValue = Number(appointment.month) * 100 + Number(appointment.day);
  const availableFromValue = Number(availableFromMatch[1]) * 100 + Number(availableFromMatch[2]);
  return appointmentValue < availableFromValue;
}

function isInspectionDeadlineDateCandidate(normalized, date) {
  const precedingText = normalized.slice(Math.max(0, date.index - 18), date.index);
  const followingText = normalized.slice(date.end, date.end + 14);
  const hasDeadlineLabel = /(?:満了日?|車検期限|有効期限)[^月日。！？!?]{0,8}$/.test(precedingText);
  const hasVehicleDeadlineWording = /車検[^予約日程]{0,10}$/.test(precedingText)
    && /^(?:まで|となり|となって|と近くな)/.test(followingText);
  const misheardDeadline = /^[、,。.]*(?:に|が|で)?車検回り指(?:です|なんです)/.test(followingText)
    || (/車検の(?:件|ご?案内)[^。！？!?]{0,8}$/.test(precedingText)
      && /^(?:に|が|で)?木曜日を?迎/.test(followingText));
  const approachingDeadline = /^[、,。.]*(?:と|に|が|で)?車検の[えあー、,]*日(?:にち)?が近づ/.test(followingText);
  return hasDeadlineLabel || hasVehicleDeadlineWording
    || misheardDeadline || approachingDeadline
    || /^[、,。.]*(?:に|が|で)?(?:車検)?(?:満了|有効期限)/.test(followingText);
}

function inspectionAdmissionScheduleText(text) {
  const normalized = normalizeScriptedText(text);
  // 翌日と明示されず、返却の日付を直接伝えた場合も、入庫日には含めない。
  const datedReturn = /(?:(?:\d{1,2}月)?\d{1,2}日(?:の)?|(?:その日|当日)(?:の|は|に)?。?)(?:午前中?|午後|朝|夕方|夜)?(?:\d{1,2}時(?:半|\d{1,2}分)?)?(?:頃|ごろ|ぐらい|くらい)?(?:までに|に|は|が|で)?[、,]?(?:お?車(?:を|の)?)?(?:お?引き渡し|お渡し|お返し|返却|お届け)/g;
  const returnBeforeTime = /(?:お?引き渡し|お渡し|お返し|返却|納車|お届け)(?:日時|時刻|日)?(?:は|が)(?:[月火水木金土日]曜日の)?(?:(?:\d{1,2}月)?\d{1,2}日(?:の)?)?(?:午前|午後|朝|夕方|夜)?\d{1,2}時(?:半|\d{1,2}分)?/g;
  return normalized
    .replace(/(\d{1,2}月\d{1,2}日)事項(?=(?:から)?(?:作業|車検|入庫).{0,8}(?:可能|できます|できる|開始))/g, "$1以降")
    .replace(/(?:翌日|作業後|返却(?:日時|日)?は|納車(?:日時|日)?は)[^。！？!?]*(?:お引き渡し|引き渡し|お渡し|お返し|返却|納車|お届け)[^。！？!?]*/g, "")
    .replace(datedReturn, "")
    .replace(returnBeforeTime, "");
}

function inspectionAppointmentDateCandidates(text) {
  const normalized = inspectionAdmissionScheduleText(text);
  const explicitDates = [...normalized.matchAll(/(\d{1,2})月(\d{1,2})日/g)]
    .filter((match) => {
      const followingText = normalized.slice(match.index + match[0].length);
      return !/^[、,。.]*(?:以降|以後|から|より|まで)/.test(followingText);
    })
    .map((match) => ({
      month: match[1],
      day: match[2],
      index: match.index,
      end: match.index + match[0].length
    }));

  // 「8月1日以降」と案内した後の「9日土曜日」のように、
  // 会話上明らかな月を省略した日付は、直前の月と組み合わせて保持する。
  const contextualDates = [...normalized.matchAll(/(\d{1,2})日/g)]
    .filter((match) => normalized[match.index - 1] !== "月")
    .filter((match) => {
      const followingText = normalized.slice(match.index + match[0].length);
      const precedingText = normalized.slice(0, match.index);
      return !/^[、,。.]*(?:以降|以後|から|より|まで)/.test(followingText)
        && !/^(?:間|車検|点検|お預かり|預かり|程度|ほど|かか|掛か)/.test(followingText)
        && !/(?:作業|所要|期間|預かり|お預かり|最短|最長|約|およそ|\d+泊)(?:時間|日数)?(?:は|が|に|で|を|として)?$/.test(precedingText);
    })
    .map((match) => {
      const precedingMonths = [...normalized.slice(0, match.index).matchAll(/(\d{1,2})月/g)];
      const precedingMonth = precedingMonths[precedingMonths.length - 1];
      if (!precedingMonth) return null;
      return {
        month: precedingMonth[1],
        day: match[1],
        index: match.index,
        end: match.index + match[0].length
      };
    })
    .filter(Boolean);

  return [...explicitDates, ...contextualDates]
    .filter((date) => !isInspectionDeadlineDateCandidate(normalized, date))
    .sort((a, b) => a.index - b.index);
}

function inspectionAppointmentProposalMatch(text) {
  const normalized = inspectionAdmissionScheduleText(text);
  const dates = inspectionAppointmentDateCandidates(normalized);
  const date = dates[0];
  if (!date || dates.some(item => item.month !== date.month || item.day !== date.day)) return null;
  const following = normalized.slice(date.end);
  const timeMatches = [...following.matchAll(/(午前|午後)?(\d{1,2})時(?!間)(?:(半)|(\d{1,2})分)?/g)];
  const correctedTime = timeMatches.length === 2
    && /(?:じゃ|ではなく|訂正|やっぱり|変更して)/.test(following.slice(timeMatches[0].index + timeMatches[0][0].length, timeMatches[1].index))
    && !/(?:または|それとも|どちら)/.test(following);
  if (timeMatches.length !== 1 && !correctedTime) return null;
  const timeMatch = correctedTime ? timeMatches[1] : timeMatches[0];
  return {
    month: date.month,
    day: date.day,
    hour: timeMatch[2],
    minute: timeMatch[3] === "半" ? 30 : Number(timeMatch[4] || 0),
    period: timeMatch[1] || ""
  };
}

function hasInspectionScheduleQuestionIntent(normalized) {
  return isScriptedQuestion(normalized)
    || /(?:ご)?都合.{0,12}(?:よろしい|良い|いい)(?:でしょう)?/.test(normalized);
}

function asksOpenInspectionDatePreference(text) {
  const normalized = normalizeScriptedText(text);
  const hasPreference = /(?:希望|都合)/.test(normalized);
  const hasDateContext = /(?:日程|日にち|日付|日取り|何日|いつ(?!も)|希望のお?日(?:とか|など|は|が|を|ございます|あります))/.test(normalized);
  const asksForAnswer = isScriptedQuestion(normalized)
    || /(?:教えて|お聞かせ|ございますでしょう)/.test(normalized);
  const asksWhenPlanWorks = /(?:いつ頃|いつごろ|いつ).{0,12}(?:予定|都合)/.test(normalized)
    || /(?:予定|都合).{0,12}(?:いつ頃|いつごろ|いつ)/.test(normalized);
  const asksWhenConvenient = /いつ(?:頃|ごろ|ぐらい)?(?:が|なら|は)?(?:よろしい|よろしかった|いい|良い|よい)(?:です|でしょう|でした|でしたでしょう)?か[?？。]*$/.test(normalized);
  const requestsPreferredDay = /(?:希望|都合).{0,8}(?:日|日程|日にち)/.test(normalized)
    && /(?:教えて|お聞かせ|伺|いつ|何日)/.test(normalized) && asksForAnswer;
  return (hasPreference && hasDateContext && asksForAnswer)
    || (asksWhenPlanWorks && asksForAnswer) || asksWhenConvenient || requestsPreferredDay;
}

// A damage check needs a named part, subsequent damage wording and a question.
// Evaluate each clause separately so unrelated questions cannot grant credit.
function asksInspectionGlassDamage(text) {
  return inspectionGlassDamageQuestions(text).length > 0;
}

function inspectionGlassDamageQuestions(text) {
  const source = String(text || "");
  const questions = [];
  let continuationStart = null;
  for (const clause of source.matchAll(/[^。！？?\n]+[。！？?]?/g)) {
    const start = continuationStart ?? clause.index;
    const combined = source.slice(start, clause.index + clause[0].length);
    const normalized = normalizeScriptedText(combined);
    if (/(?:フロントガラス|ガラス|ヘッドライト|レンズ|ランプ|ライト|灯火類).{0,90}(?:割れ|われ|ヒビ|ひび|亀裂|穴|損傷|カケ|欠け|かけ|(?:傷|飛び石)(?!対策|防止|保護))/.test(normalized)
      && /(?:ありませんか|ございませんか|いませんか|いますか|ありますか|ですか|でしょうか|ないですか|ないでしょうか|ないか.{0,12}(?:教えて|お聞かせ))/.test(normalized)
      && !/(?:確認しなく|確認不要|聞かなく)/.test(normalized)) {
      questions.push(combined.trim());
    }
    // 音声認識が列挙の途中で句点を入れた場合だけ、次の節へ対象物を引き継ぐ。
    continuationStart = (/(?:とか|や|の)(?:ですね)?\s*。$/.test(clause[0])
      || (continuationStart !== null && /^\s*(?:ええ|えーと|えっと|あの)\s*。$/.test(clause[0])))
      && !/\n/.test(combined) ? start : null;
  }
  return questions;
}

// One answer target for candidate selection and the rule fallback. Earlier clauses
// remain in the original text for scoring and as conditions, not competing questions.
function inspectionReplyFocus(text) {
  if (!isVehicleInspectionScenario() || state.ended) return null;
  const target = inspectionLastQuestionClause(text);
  const n = normalizeScriptedText(target);
  if (!isScriptedQuestion(n) && !asksCurrentMileage(target) && !/(?:教えて|お聞かせ).*(?:ください|いただけ)/.test(n)) return null;
  const asksBookingTime = !state.inspectionPickupActive
    && (hasExplicitBookingContinuationConfirmation(target)
      || hasBookingContinuationConfirmation(target) && hasExplicitBookingContinuationConfirmation(text)
        && !/(?:来店|入庫|何時|\d{1,2}時(?!間)|日時|時刻|変更)/.test(n));
  let topic = null;
  if (asksInspectionIdentityConfirmation(target)) topic = 'identity';
  else if (asksInspectionCallTimingPermission(target) || /いつ頃.{0,15}相談.{0,16}(?:いいですか|よろしい)/.test(n) || asksBookingTime) topic = 'call_permission';
  else if (!state.proposedAppointment && !state.inspectionPickupActive && /(?:車検|入庫).{0,15}お任せいただけ/.test(n)) topic = 'booking_intent';
  else if (!state.proposedAppointment && state.inspectionPickupActive && /(?:引取|引き取り).{0,12}(?:ご希望日|希望日).*(?:ありますか|ございますか)/.test(n)) topic = 'weekday';
  else if (!state.proposedAppointment && !state.inspectionAppointmentCandidate
    && !state.inspectionBookingCancelled && !state.inspectionPickupActive
    && !inspectionAppointmentDateCandidates(target).length && !/\d{1,2}時/.test(n)
    && (asksOpenInspectionDatePreference(target) || asksInspectionDayPreference(target))) topic = 'weekday';
  else if (asksCurrentMileage(target)) topic = 'mileage';
  else if (asksInspectionReminderContactDestination(target)) topic = 'contact';
  else if (asksInspectionGlassDamage(target) || asksInspectionVehicleConcerns(target) || asksInspectionAdditionalServiceFollowUp(target) || asksInspectionOilChangeOffer(target)) topic = 'work';
  // A validated model analysis may survive id=rule. Never replace a known local
  // target/topic or accept an earlier clause as the model's answer target.
  if (!topic && inspectionSemanticContext?.text === text
    && normalizeScriptedText(inspectionSemanticContext.answerTarget) === n
    && ['mileage','work','contact'].includes(inspectionSemanticContext.topic)) topic = inspectionSemanticContext.topic;
  return {target, topic, compound: target.trim() !== String(text).trim()};
}

function inspectionFocusedCandidates(text) {
  const focus = inspectionReplyFocus(text);
  if (!focus?.topic) return null;
  let id, action;
  if (focus.topic === 'booking_intent') { id = 'inspection_asked_availability_customer'; action = 'inspection_booking_intent'; }
  if (focus.topic === 'identity') { id = 'inspection_confirmed_identity_customer'; action = 'inspection_identity'; }
  if (focus.topic === 'call_permission') { id = 'inspection_confirmed_booking_time_customer'; action = 'inspection_call_permission'; }
  if (focus.topic === 'weekday') { id = 'inspection_day_preference_answer'; action = 'inspection_weekday'; }
  if (focus.topic === 'mileage') {
    id = inspectionHighMileage() ? inspectionMileageReply().audioId
      : state.inspectionDurationQuestionAsked || state.transcript.some(m => m.role === 'staff' && hasSupportedInspectionDuration(m.text))
        ? 'inspection_current_mileage_customer' : 'inspection_current_mileage_and_duration_customer';
    action = 'inspection_mileage';
  }
  if (focus.topic === 'contact') { id = 'inspection_confirmed_reminder_contact_customer'; action = 'inspection_contact'; }
  if (focus.topic === 'work') {
    const damage = asksInspectionGlassDamage(focus.target);
    const concernsOnly = asksInspectionVehicleConcerns(focus.target) && !/(?:オイル|交換|追加|作業)/.test(focus.target);
    id = damage ? 'inspection_confirmed_booking_time_customer' : concernsOnly ? 'inspection_vehicle_condition_no_concerns'
      : hasInspectionOilChangeRequest() ? 'inspection_additional_service_none_customer' : 'inspection_asked_vehicle_concerns_customer';
    action = !damage && concernsOnly ? 'inspection_extra' : 'inspection_work';
  }
  const item = audioIndex.get(id);
  return item?.status === 'ready' && audioPath(id) ? [{id, action, text:item.text}] : [];
}

function answerInspectionFocusedFallback(text) {
  const focus = inspectionReplyFocus(text);
  // Explicit factual questions may not fall back to an earlier greeting/step.
  const candidates = inspectionFocusedCandidates(text);
  if (!candidates?.length) return false;
  return applyInspectionLlmSelection(text, {id:candidates[0].id, kind:'question',
    topic:focus.topic, answerTarget:focus.target, evidence:focus.target},
    asksInspectionGlassDamage(focus.target) ? candidates : null);
}

function guardInspectionFinalQuestionReply(text, options = {}) {
  const staffText = state.transcript.filter(m => m.role === 'staff').at(-1)?.text || '';
  const focus = inspectionReplyFocus(staffText);
  const greeting = ['inspection_thanked_customer_customer','inspection_introduced_self_customer'].includes(options.audioId);
  if (!focus || !greeting) return {text, options};
  const candidates = inspectionFocusedCandidates(staffText);
  if (candidates?.length) return {text:candidates[0].text, options:{...options,audioId:candidates[0].id}};
  // Distinguish an unresolved target from a genuinely missing recording.
  return unresolvedInspectionReply(staffText, focus.target, options);
}

function unresolvedInspectionReply(staffText, target, options = {}) {
  const intendedText = `「${target}」への回答（要確認）`;
  const issue = {key:'unresolved-target|' + target, text:intendedText,
    audioId:'未選定', audioFile:'要確認', staffText, answerTarget:target,
    reason:'最後の質問への回答を選定できないため、未解決として「はい。」で非常代替。',
    createdAt:new Date().toISOString(), status:'needed'};
  try {
    const issues = JSON.parse(localStorage.getItem('roleplayAudioIssues') || '[]');
    issues.unshift(issue); localStorage.setItem('roleplayAudioIssues', JSON.stringify(issues));
  } catch (_) { /* Also retained in the transcript. */ }
  return {text:'はい。', options:{...options, audioId:'inspection_thanked_customer_retry',
    emergencyAudio:{intendedText,intendedAudioId:'',staffText,answerTarget:target,reason:'answer_target_unresolved'}}};
}

function hasInspectionAppointmentCoordinationEvidence(text) {
  if (hasInspectionAppointmentProposalEvidence(text)) return true;
  const normalized = normalizeScriptedText(text);
  const hasDayPreference = /(?:平日|土日|週末|(?:月|火|水|木|金|土|日)(?:曜|曜日))/.test(normalized);
  const hasTimePreference = /(?:何時|午前|午後|時間帯)/.test(normalized);
  const openTimingQuestion = /(?:いつ(?:ぐらい|頃|ごろ|なら|が|に|から|まで)|何日|何時)/;
  const asksOpenPreference = new RegExp(`(?:都合|希望).{0,24}${openTimingQuestion.source}|${openTimingQuestion.source}.{0,24}(?:都合|希望)`).test(normalized);
  const hasSchedulingContext = /(?:予約|予定|日程|日にち|希望|空いて|空き|都合|いかが|よろしい)/.test(normalized);
  const asksDayPreference = asksInspectionDayPreference(normalized);
  const asksOpenDatePreference = asksOpenInspectionDatePreference(normalized);
  return (hasDayPreference && hasTimePreference || asksOpenPreference || asksDayPreference || asksOpenDatePreference)
    && hasSchedulingContext
    && (hasInspectionScheduleQuestionIntent(normalized) || asksOpenDatePreference);
}

function advancedPastScriptedStep(startingIndex, currentIndex, steps, stepKey) {
  const targetIndex = steps.findIndex((item) => item.key === stepKey);
  return targetIndex >= 0 && startingIndex <= targetIndex && currentIndex > targetIndex;
}

function shouldAnswerCombinedInspectionAvailability(text, startingIndex, currentIndex) {
  const availabilityIndex = scenario.steps.findIndex((item) => item.key === "asked_availability");
  const availabilityStep = scenario.steps[availabilityIndex];
  return Boolean(
    availabilityStep
    && (
      advancedPastScriptedStep(startingIndex, currentIndex, scenario.steps, "asked_availability")
      || (startingIndex > availabilityIndex && asksOpenInspectionDatePreference(text))
    )
    && scriptedStepMatches(text, availabilityStep)
  );
}

function hasClearInspectionPurposeNotice(text) {
  const normalized = normalizeScriptedText(text);
  const explicitlyStatesInspectionPurpose = normalized.includes("車検")
    && /(?:時期|近|案内|連絡|電話|予約)/.test(normalized);
  const vehicleName = normalizeScriptedText(scenario.vehicleName || "");
  const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
  const impliesInspectionFromRegisteredDetails = Boolean(
    vehicleName
    && expiryDate
    && normalized.includes(vehicleName)
    && normalized.includes(expiryDate)
    && /(?:予定|予約|都合|決まり|決め|いかが)/.test(normalized)
  );
  return explicitlyStatesInspectionPurpose || impliesInspectionFromRegisteredDetails;
}

function hasInspectionSelfIntroduction(text) {
  const normalized = normalizeScriptedText(text);
  // 個人名の辞書は使わない。店舗を表す単語列の後ろに残った未知の日本語を
  // 「名前らしい語」として取り出し、名乗り語尾が続くことを確認する。
  const storeMatch = normalized.match(
    /(?:トヨタ|とよた|豊田)(?:(?:モビリティー?|モビリテ|もびりてぃー?)(?:帯広|おびひろ)|(?:モビリヒロ|もびりひろ))/
  );
  if (!storeMatch || storeMatch.index === undefined) return false;

  const afterStore = normalized.slice(storeMatch.index + storeMatch[0].length);
  const endingMatch = afterStore.match(
    /(?:と[、,]?(?:申|もう)します|で[、,]?ございます|と[、,]?(?:言|い)います|です)/
  );
  if (!endingMatch || endingMatch.index === undefined) return false;

  let beforeEnding = afterStore.slice(0, endingMatch.index);
  // 店舗側の単語は氏名候補から除外する。本別店の「店」省略と、
  // 音声認識が「本。別店」「本、別店」と区切る誤認も許容する。
  beforeEnding = beforeEnding
    .replace(/^本[、,。．.]?別(?:店)?/, "")
    .replace(/^[一-龯々ぁ-んァ-ヶー]{1,12}店(?=(?:の|、|,))/, "")
    .replace(/^(?:の|、|,)+/, "");

  const nameLikeWord = beforeEnding.replace(/[、,]/g, "");
  return /^[一-龯々ぁ-んァ-ヶー]{1,12}$/.test(nameLikeWord)
    && !/^(?:帯広|本別|本別店|店舗|店|担当者|スタッフ|営業|サービス|受付)$/.test(nameLikeWord);
}

function hasInspectionDocumentGuidance(text) {
  const normalized = normalizeScriptedText(text);
  // 音声認識で文章が崩れても、「荷物側」と「空にする側」の文字が
  // それぞれ残っていれば空荷説明として扱う。片方だけでは達成にしない。
  const hasLuggageArea = /(?:荷物|荷室|トランク|ラゲージ|空荷|荷)/.test(normalized);
  const explainsEmptyVehicle = /(?:空|積|降|下)/.test(normalized);
  const hasEmptyVehicleGuidance = hasLuggageArea && explainsEmptyVehicle;
  return hasEmptyVehicleGuidance
    && normalized.includes("納税証明")
    && normalized.includes("車検証")
    && normalized.includes("自賠責");
}

const inspectionCurrentCallContact = /今お話し?している(?:お?電話|番号|連絡先)/;

function inspectionTextHasSplitGuidanceKey(text, stepKey) {
  const normalized = normalizeScriptedText(text);
  if (stepKey === "explained_available_period") {
    return /(?:満了|期限|車検|作業|入庫|可能|以降|から|まで|\d{1,2}月\d{1,2}日)/.test(normalized);
  }
  if (stepKey === "explained_documents") {
    return /(?:荷物|荷室|トランク|空荷|車検証|自賠責|納税証明|持ち物)/.test(normalized);
  }
  if (stepKey === "explained_lock_and_arrival") {
    return /(?:ロック|ナット|アダプター|専用工具|外す工具|受付|10分前|十分前|15分前|十五分前)/.test(normalized);
  }
  if (stepKey === "confirmed_reminder_contact") {
    const hasReminderFragment = /(?:3日前|三日前)/.test(normalized)
      && /(?:連絡|電話)/.test(normalized);
    const hasContactFragment = /(?:この|同じ|今の|こちらの|今かけている).{0,8}(?:携帯|お?電話|連絡先|番号)/.test(normalized)
      || /(?:携帯|電話番号|連絡先).{0,12}(?:よろしい|良い|大丈夫)/.test(normalized)
      || inspectionCurrentCallContact.test(normalized);
    return hasReminderFragment || hasContactFragment;
  }
  return false;
}

function inspectionStaffConversationEvidence(text = "", stepKey = "") {
  const transcript = typeof state !== "undefined" && Array.isArray(state.transcript)
    ? state.transcript
    : [];
  const staffTexts = transcript
    .filter((message) => message.role === "staff")
    .map((message) => message.text)
    .filter((staffText) => !stepKey || inspectionTextHasSplitGuidanceKey(staffText, stepKey));
  const currentText = !stepKey || inspectionTextHasSplitGuidanceKey(text, stepKey)
    ? text
    : "";
  return normalizeScriptedText([...staffTexts, currentText].filter(Boolean).join(" "));
}

function inspectionSplitGuidanceFragmentKey(text) {
  if (inspectionTextHasSplitGuidanceKey(text, "explained_documents")) {
    return "explained_documents";
  }
  if (inspectionTextHasSplitGuidanceKey(text, "explained_lock_and_arrival")) {
    return "explained_lock_and_arrival";
  }
  if (inspectionTextHasSplitGuidanceKey(text, "confirmed_reminder_contact")) {
    return "confirmed_reminder_contact";
  }
  return "";
}

function isInspectionGuidancePrefaceOrIncompleteFragment(text) {
  const normalized = normalizeScriptedText(text);
  if (!normalized || isScriptedQuestion(normalized)) return false;
  return /(?:当日の)?(?:持ち物|お願い).{0,18}(?:確認|説明)させてください/.test(normalized)
    || /(?:恐れ入りますが)?当日お持ち(?:ください)?[。.!！]*$/.test(normalized)
    || /(?:それから|また)?受付に[。.!！]*$/.test(normalized)
    || /^(?:それから|それと(?:もし)?|また|続いて)[。.!！]*$/.test(normalized);
}

function isInspectionAcknowledgementOnlyAfterAppointment(text) {
  const normalized = normalizeScriptedText(text);
  return /^(?:かしこまりました|承知しました|分かりました|わかりました|ありがとうございます|ありがとう)[。.!！]*$/.test(normalized);
}

function asksInspectionAvailabilityAgainAfterAppointment(text) {
  const normalized = normalizeScriptedText(text);
  return isScriptedQuestion(normalized)
    && /(?:日時|日程|予定|都合)/.test(normalized)
    && /(?:いかが|よろしい|決まり)/.test(normalized)
    && !hasInspectionAppointmentProposalEvidence(normalized);
}

function confirmedInspectionAppointmentMatches(text) {
  const appointment = state.proposedAppointment;
  if (!appointment) return false;
  const match = inspectionAppointmentProposalMatch(normalizeScriptedText(text));
  return Boolean(
    match
    && match.month === appointment.month
    && match.day === appointment.day
    && match.hour === appointment.hour
    && Number(match.minute || 0) === Number(appointment.minute || 0)
    && appointmentPeriodsMatch(appointment, match)
  );
}

function inspectionAppointmentContradicts(text) {
  const a=state.proposedAppointment;
  if (!a) return false;
  if (inspectionAppointmentProposalMatch(text)) return !confirmedInspectionAppointmentMatches(text);
  const n=normalizeScriptedText(text), d=n.match(/(\d{1,2})月(\d{1,2})日/), t=n.match(/(\d{1,2})時(半|\d{1,2}分)?/);
  return Boolean(d && (Number(d[1])!==Number(a.month)||Number(d[2])!==Number(a.day))
    || t && (Number(t[1])!==Number(a.hour)|| (t[2]==='半'?30:parseInt(t[2]||'0'))!==Number(a.minute||0)));
}

function asksInspectionIdentityConfirmation(text) {
  const normalized = normalizeScriptedText(text);
  const customerName = normalizeScriptedText(scenario.customerName || "").replace(/様$/, "");
  if (!customerName || !normalized.includes(customerName) || !isScriptedQuestion(normalized)) return false;
  return new RegExp(`${customerName}(?:様|さん)?(?:のお電話|のお宅|のお客|ご本人|様)?(?:でいらっしゃいます|でしょうか|ですか|ではなかったでしょうか|で?よろし(?:い|かった)(?:ですか|でしょうか))`).test(normalized);
}

function inspectionWrongNameAudio(text) {
  if (!isVehicleInspectionScenario() || state.ended || state.proposedAppointment
    || state.inspectionPickupActive
    || state.scriptStep > scenario.steps.findIndex(s => s.key === "explained_inspection_notice")
    || state.analyses.some(a => a.stepKey === "confirmed_identity" && a.passed)) return null;
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  const match = q.match(/([一-龠ぁ-んァ-ヶーA-Za-z]{1,20})(?:様|さん)(?:のお電話|のお宅|ご本人)?(?:でいらっしゃいますか|でいらっしゃいますでしょうか|でしょうか|ですか|でよろしいでしょうか|でよろしいですか)/);
  const name = normalizeScriptedText(scenario.customerName || "").replace(/様$/, "");
  if (!match || !name || match[1].endsWith(name)) return null;
  const introduced = hasInspectionSelfIntroduction(normalizeScriptedText(text))
    || state.transcript.some(m => m.role === "staff" && hasInspectionSelfIntroduction(normalizeScriptedText(m.text)));
  return introduced ? "inspection_identity_missing_after_introduction" : "inspection_confirmed_identity_retry";
}

function answerInspectionWrongName(text) {
  const id = inspectionWrongNameAudio(text);
  const item = audioIndex.get(id);
  if (!item || item.status !== "ready") return false;
  state.turn += 1;
  addMessage("customer", item.text, { audioId: id });
  renderProgress();
  return true;
}

function repeatedInspectionCoreStepAfterAppointment(text) {
  if (!state.proposedAppointment || isScriptedQuestion(normalizeScriptedText(text))) return null;
  const appointmentStepIndex = scenario.steps.findIndex((candidate) => candidate.key === "proposed_appointment");
  if (appointmentStepIndex < 0) return null;
  const coreKeys = new Set([
    "confirmed_identity",
    "introduced_self",
    "thanked_customer",
    "explained_inspection_notice",
    "asked_availability"
  ]);
  return scenario.steps.slice(0, appointmentStepIndex).find((candidate) =>
    coreKeys.has(candidate.key)
    && state.analyses.some((analysis) => analysis.stepKey === candidate.key && analysis.passed)
    && scriptedStepMatches(text, candidate)
  ) || null;
}

function hasInspectionReminderContactConfirmation(text) {
  const current = normalizeScriptedText(text);
  const conversationEvidence = inspectionStaffConversationEvidence(
    current,
    "confirmed_reminder_contact"
  );
  const hasThreeDayReminder = /(?:3日前|三日前)/.test(conversationEvidence)
    && /(?:連絡|電話)/.test(conversationEvidence);
  const asksKnownContact = /(?:この|同じ|今の|こちらの|今かけている|かけている).{0,8}(?:携帯|お?電話|連絡先|番号)/.test(conversationEvidence)
    || /今.{0,20}(?:お電話|電話).{0,20}番号/.test(conversationEvidence)
    || /(?:携帯|電話番号|連絡先).{0,12}(?:よろしい|良い|大丈夫)/.test(conversationEvidence)
    || /(?:どちら|電話番号)/.test(conversationEvidence)
    || inspectionCurrentCallContact.test(conversationEvidence);
  const hasContactQuestion = conversationEvidence.split(/(?<=[。.!！?？])/).some((fragment) =>
    asksKnownContact
    && isScriptedQuestion(fragment)
    && (/(?:携帯|電話番号|連絡先|このお?電話|同じお?電話|今のお?電話|こちらの番号|この番号|今かけている番号|かけているお?電話|お電話.{0,20}番号)/.test(fragment)
      || inspectionCurrentCallContact.test(fragment))
  );
  return hasThreeDayReminder && asksKnownContact && hasContactQuestion;
}

function asksInspectionReminderContactDestination(text) {
  const normalized = normalizeScriptedText(text);
  if (asksInspectionIdentityConfirmation(text) || asksInspectionCallTimingPermission(text)) return false;
  return isScriptedQuestion(normalized)
    && (/(?:携帯|電話番号|連絡先|このお?電話|同じお?電話|今のお?電話|こちらのお?電話|こちらの番号|この番号|かけている(?:お?電話|番号)|(?:今|現在).{0,10}(?:お電話|電話))/.test(normalized)
      || inspectionCurrentCallContact.test(normalized))
    && /(?:よろしい|よろしかった|良い|大丈夫|どちら|どこ|お願いしますか)/.test(normalized);
}

function scriptedRequiredGroupsMatch(normalized, step, matchedGroups) {
  // 「ありがとうございます」は会話途中のお礼として扱い、過去形の
  // 「ありがとうございました」のときだけ終話あいさつを達成する。
  if (step.key === "closed_politely") {
    return isInspectionFinalClosingThanks(normalized);
  }

  // Firestoreに予約手続き時間だけを必須とする旧条件が残っていても、
  // 予約をこのまま進めてよいか確認する自然な言い回しを有効にする。
  // 「よろしければご予約をいただければと思いますが、いかがでしょうか」も
  // ここで完了扱いにし、同じ予約可否をお客様が聞き返さないようにする。
  if (step.key === "confirmed_booking_time") {
    return hasBookingContinuationConfirmation(normalized);
  }

  // 「もしよろしければ9月12日10時30分」のように、具体的な日時を
  // 提示していれば「いかがでしょうか」が省略されても予約提案とする。
  if (step.key === "proposed_appointment") {
    return hasInspectionAppointmentProposalEvidence(normalized)
      && Boolean(inspectionAppointmentProposalMatch(normalized));
  }

  // 音声認識で「申します」が「もうします」となる場合も、
  // 店舗名と担当者名がそろっていれば名乗りとして扱う。
  if (step.key === "introduced_self") {
    return hasInspectionSelfIntroduction(normalized);
  }

  // 「ご利用」「ご愛顧」を使わなくても、日頃から世話になっていることと
  // 感謝を同じ発話で伝えた場合は、日頃の利用へのお礼として扱う。
  if (step.key === "thanked_customer") {
    return hasCourtesyExpression(normalized);
  }

  // Firestoreに旧キーワード条件が残っていても、登録済みの具体的な
  // 満了日と入庫可能日の両方を会話全体で案内した場合だけ達成とする。
  if (step.key === "explained_available_period") {
    return hasInspectionAvailablePeriodEvidence(normalized);
  }

  // Firestoreの公開シナリオに旧キーワードが残っていても、
  // 走行距離確認と、確定済みの作業時間（60・75・90分）・店内待ちを必須にする。
  if (step.key === "explained_duration_and_wait") {
    const hasWaiting = ["待", "店内"].some((word) => normalized.includes(word))
      && !/(?:待てません|待つことはできません|お待ちいただけません|店内待ちはできません)/.test(normalized);
    return state.inspectionMileageAsked
      && hasSupportedInspectionDuration(normalized)
      && hasWaiting;
  }

  // Firestoreの公開シナリオとローカル標準シナリオの差にかかわらず、
  // 必要書類と空荷を複数発話に分けて案内した場合も合算して確認する。
  if (step.key === "explained_documents") {
    return hasInspectionDocumentGuidance(
      inspectionStaffConversationEvidence(normalized, step.key)
    );
  }

  // お客様がすでに代車を希望した分岐では、スタッフが手配を明確に承諾すれば完了とする。
  // スタッフ側から先に代車を案内する通常分岐では、従来の「早め・予約・用意」を維持する。
  if (
    step.key === "explained_loaner"
    && state.inspectionLoanerRequested
    && hasInspectionLoanerConfirmation(normalized, true)
  ) {
    return true;
  }

  // 入庫日時確定後、スタッフが代車を手配済みと明確に案内した場合は、
  // お客様から先に代車希望がなくても当日の待ち方を代車利用として確定する。
  if (step.key === "confirmed_waiting" && hasInspectionLoanerConfirmation(normalized)) {
    return true;
  }

  // Firestoreに15分前のみの旧条件が残っていても、10分前・15分前の両方を有効にする。
  if (step.key === "explained_lock_and_arrival") {
    const conversationEvidence = inspectionStaffConversationEvidence(normalized, step.key);
    const hasArrivalLeadTime = /(?:10分|十分|15分|十五分)/.test(conversationEvidence)
      && /(?:早め|前)/.test(conversationEvidence);
    return hasLockNutToolExpression(conversationEvidence)
      && hasArrivalLeadTime;
  }

  // 「この電話」「この連絡先でよろしいですか」も、3日前確認の
  // 連絡先を尋ねる自然な表現として扱う。
  if (step.key === "confirmed_reminder_contact") {
    return hasInspectionReminderContactConfirmation(normalized);
  }

  // 「どこか不都合なところ」「見てほしいところ」のような言い換えも、
  // 車両状態や追加整備の希望を尋ねる質問として扱う。
  if (step.key === "asked_vehicle_concerns") {
    return asksInspectionVehicleConcerns(normalized);
  }

  if (matchedGroups.every((matches) => matches.length > 0)) return true;

  if (step.key === "asked_availability") {
    return hasInspectionAvailabilityRequest(normalized);
  }

  if (step.key !== "explained_inspection_notice") return false;

  const vehicleName = normalizeScriptedText(scenario.vehicleName || "");
  const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
  return Boolean(
    vehicleName
    && expiryDate
    && normalized.includes(vehicleName)
    && normalized.includes("車検")
    && normalized.includes(expiryDate)
  );
}

function analyzeScriptedStaff(text, step) {
  const normalized = normalizeScriptedText(text);
  const matchedGroups = step.requiredGroups.map((group) => group.filter((word) => normalized.includes(word)));
  let passed = scriptedRequiredGroupsMatch(normalized, step, matchedGroups)
    && scriptedStepSpecificMatches(normalized, step);
  let recappedConfirmedDateTime = false;

  if (step.key === "proposed_appointment") {
    const appointmentMatch = inspectionAppointmentProposalMatch(normalized);
    passed = Boolean(passed && appointmentMatch
      && !(isPickupInspectionScenario() && state.inspectionPickupActive));
    if (passed) {
      state.proposedAppointment = {
        month: appointmentMatch.month,
        day: appointmentMatch.day,
        hour: appointmentMatch.hour,
        minute: appointmentMatch.minute,
        period: appointmentMatch.period || ""
      };
      state.inspectionAppointmentIncomplete = false;
    }
  }

  if (step.key === "recapped_appointment") {
    recappedConfirmedDateTime = hasConfirmedInspectionAppointmentRecap(normalized);
    passed = Boolean(
      passed
      && recappedConfirmedDateTime
    );
  }
  const mileageOnlyMissing = step.key === "explained_duration_and_wait"
    && !state.inspectionMileageAsked
    && hasSupportedInspectionDuration(normalized)
    && ["待", "店内"].some((word) => normalized.includes(word));
  const canAdvance = passed
    || mileageOnlyMissing
    || recappedConfirmedDateTime
    || step.key === "recapped_appointment"
    || scriptedStepCanAdvanceOnFailure(step);
  const analysis = {
    scripted: true,
    stepKey: step.key,
    expected: step.expected,
    passed,
    canAdvance,
    blocked: !canAdvance,
    confidence: passed ? 0.95 : 0.55,
    evidence: matchedGroups.flat().slice(0, 8)
  };
  analysis[step.key] = passed;
  if (recappedConfirmedDateTime && !passed) {
    analysis.evidence.push("確定済みの予約日時を復唱（氏名・締め表現は不足）");
  } else if (step.key === "recapped_appointment" && !passed) {
    analysis.evidence.push("予約復唱を実施（確定済み日時との不一致または必要表現不足）");
  }
  state.analyses.push(analysis);
  if (
    passed
    && (
      (step.key === "explained_loaner" && state.inspectionLoanerRequested)
      || (step.key === "confirmed_waiting" && hasInspectionLoanerConfirmation(normalized))
    )
  ) {
    state.inspectionLoanerConfirmed = true;
    state.inspectionWaitingMethod = state.inspectionWaitingMethod || "loaner";
  }
  if (typeof renderConversation === "function") renderConversation();
  return analysis;
}

function scriptedStepCanAdvanceOnFailure(step) {
  if (!step) return false;
  // 会話を止める最低条件は具体的な入庫日・時刻と最終の終話あいさつだけ。
  // それ以外は未達項目として採点へ残し、次工程の発話を受け付ける。
  return !["proposed_appointment", "closed_politely"].includes(step.key);
}

function markScriptedStepNotApplicable(step, reason) {
  if (!step || state.analyses.some((analysis) =>
    analysis.stepKey === step.key && analysis.notApplicable === true
  )) return;

  const analysis = {
    scripted: true,
    stepKey: step.key,
    expected: step.expected,
    passed: false,
    canAdvance: true,
    blocked: false,
    notApplicable: true,
    confidence: 1,
    evidence: [reason]
  };
  analysis[step.key] = false;
  state.analyses.push(analysis);
}

function markScriptedStepPassed(step, evidence) {
  if (!step || state.analyses.some((analysis) =>
    analysis.stepKey === step.key && analysis.passed === true
  )) return;

  const analysis = {
    scripted: true,
    stepKey: step.key,
    expected: step.expected,
    passed: true,
    canAdvance: true,
    blocked: false,
    confidence: 1,
    evidence: [evidence]
  };
  analysis[step.key] = true;
  state.analyses.push(analysis);
  if (typeof renderConversation === "function") renderConversation();
}

function scriptedStepMatches(text, step) {
  const normalized = normalizeScriptedText(text);
  const matchedGroups = step.requiredGroups.map((group) =>
    group.filter((word) => normalized.includes(word))
  );
  return scriptedRequiredGroupsMatch(normalized, step, matchedGroups)
    && scriptedStepSpecificMatches(normalized, step);
}

function isScriptedQuestion(normalized) {
  const text = String(normalized || "").replace(/[\s。．.!！?？]+$/g, "");
  const hasPlainKaQuestionEnding = /か$/.test(text)
    && /(?:いつ|何時|何日|どこ|どちら|誰|なぜ|どう|いかが|よろしい|よろしかった|必要|可能|大丈夫|都合|希望|できます|できる|待ち|待つ|待たれ)/.test(text)
    && !/(?:可能かと思います|どうかと思います)$/.test(text);
  return /[?？]/.test(String(normalized || ""))
    || /(?:でしょうか|ましょうか|ますか|ですか|ませんか|ございますか|ございませんか)$/.test(text)
    || hasPlainKaQuestionEnding;
}

function inspectionPartialPhaseResponse(step, text) {
  if (!step) return null;
  const normalized = normalizeScriptedText(text);
  const hasPhaseWord = (step.requiredGroups || []).flat().some((word) =>
    word && normalized.includes(normalizeScriptedText(word))
  );
  if (!hasPhaseWord) return null;

  const responses = {
    introduced_self: {
      text: "お世話になっております。",
      audioId: "inspection_introduced_self_customer"
    },
    thanked_customer: {
      text: "こちらこそ。",
      audioId: "inspection_thanked_customer_customer"
    },
    explained_inspection_notice: {
      text: "分かりました。",
      audioId: "inspection_explained_lock_and_arrival_customer"
    },
    asked_availability: {
      text: "お願いしたいんですけど、いつできますか？",
      audioId: "inspection_asked_availability_customer"
    },
    explained_available_period: {
      text: "分かりました。",
      audioId: "inspection_explained_lock_and_arrival_customer"
    },
    explained_duration_and_wait: {
      text: "出かける可能性があるので、一応代車を用意してほしいんですが、できますか？",
      audioId: "inspection_waiting_followup_loaner_request"
    },
    explained_loaner: {
      text: "お願いします。",
      audioId: "inspection_booking_invitation_accept_customer"
    },
    confirmed_booking_time: {
      text: "大丈夫ですよ。",
      audioId: "inspection_confirmed_booking_time_customer"
    },
    confirmed_waiting: {
      text: "待っています。",
      audioId: "inspection_confirmed_waiting_customer"
    },
    explained_documents: {
      text: "分かりました。",
      audioId: "inspection_explained_lock_and_arrival_customer"
    },
    explained_lock_and_arrival: {
      text: "分かりました。",
      audioId: "inspection_explained_lock_and_arrival_customer"
    },
    confirmed_reminder_contact: {
      text: "分かりました。",
      audioId: "inspection_explained_lock_and_arrival_customer"
    },
    recapped_appointment: {
      text: "お願いします。",
      audioId: "inspection_recapped_appointment_customer"
    }
  };
  return responses[step.key] || null;
}

function asksInspectionVehicleConcerns(text) {
  const normalized = normalizeScriptedText(text);
  return isScriptedQuestion(normalized)
    && /(?:気になる|不具合|不都合|調子|具合|症状|異音|違和感|見てほしい|見てもらいたい)/.test(normalized);
}

function scriptedStepSpecificMatches(normalized, step) {
  if (step.key === "confirmed_identity") {
    return asksInspectionIdentityConfirmation(normalized);
  }

  if (step.key === "introduced_self") {
    return hasInspectionSelfIntroduction(normalized);
  }

  if (step.key === "asked_availability") {
    return hasInspectionAvailabilityRequest(normalized);
  }

  if (step.key === "confirmed_booking_time") {
    return hasBookingContinuationConfirmation(normalized);
  }

  if (step.key === "proposed_appointment") {
    return Boolean(inspectionAppointmentProposalMatch(normalized));
  }

  if (step.key === "explained_available_period") {
    return hasInspectionAvailablePeriodEvidence(normalized);
  }

  if (step.key === "explained_duration_and_wait") {
    return hasSupportedInspectionDuration(normalized);
  }

  if (step.key === "confirmed_waiting") {
    return isScriptedQuestion(normalized) || hasInspectionLoanerConfirmation(normalized);
  }

  if (step.key === "asked_vehicle_concerns") {
    return asksInspectionVehicleConcerns(normalized);
  }

  if (step.key === "explained_lock_and_arrival") {
    return hasLockNutToolExpression(
      inspectionStaffConversationEvidence(normalized, step.key)
    );
  }

  return true;
}

function hasCourtesyExpression(text) {
  const normalized = text.replace(/\s+/g, "");
  const hasThanks = /(?:ありがとう|感謝)/.test(normalized);
  const hasDirectPatronage = /(?:ご利用|ご愛顧)/.test(normalized);
  const hasAlwaysThanks = normalized.includes("いつも") && hasThanks;
  const hasEstablishedGreeting = /お世話になって(?:おります|おりまして|います|ます)/.test(normalized);
  // 「日頃」が人名などへ誤変換されても、「お世話になり」と感謝が
  // 同じ発話にあれば、継続利用へのお礼として意味が成立している。
  const hasRelationshipThanks = /お世話になり(?:まして)?/.test(normalized) && hasThanks;
  const hasOngoingRelationship = /(?:日頃|日ごろ|いつも|平素)/.test(normalized)
    && /お世話にな(?:って(?:おります|おりまして|います|ます)|り(?:まして)?)/.test(normalized);
  return hasAlwaysThanks
    || hasEstablishedGreeting
    || hasRelationshipThanks
    || (hasThanks && (hasDirectPatronage || hasOngoingRelationship));
}

function isAffirmativeScriptedReply(text) {
  const normalized = text.replace(/[\s、。,.!?！？]/g, "");
  return /^(?:はい|ええ|もちろん|大丈夫|できます|可能です|はいできます|もちろんできます|大丈夫です)$/.test(normalized);
}

function isAffirmativeBookingAvailabilityReply(text) {
  const normalized = normalizeScriptedText(text);
  if (isScriptedQuestion(normalized)) return false;
  if (/(?:できません|出来ません|不可|難しい|空いていません|確認します)/.test(normalized)) return false;
  return isAffirmativeScriptedReply(normalized)
    || /^(?:はい|ええ)?大丈夫(?:です)?よ?$/.test(normalized.replace(/[、。,.!?！？]/g, ""))
    || /(?:このまま)?(?:ご)?予約(?:が|は|を)?(?:できます|出来ます|可能です|可能)/.test(normalized)
    || /このまま.{0,8}(?:できます|出来ます|可能です|可能)/.test(normalized);
}

function combinedScriptedReply(text, step) {
  // 完全な日時を言い直した場合、以前の日付断片を重ねて複数候補にしない。
  if (step.key === "proposed_appointment" && hasCompleteInspectionAppointmentProposal(text)) return text;
  const pending = state.scriptedPartialReplies[step.key];
  const expiryEvidence = step.key === "explained_available_period"
    ? state.inspectionExpiryEvidence
    : "";
  if (!pending && !expiryEvidence) return text;

  const parts = [expiryEvidence, pending?.text, text];
  if (isAffirmativeScriptedReply(text)) {
    if (pending?.missingDetail === "waiting") {
      parts.push("店内で待つことができます");
    }
    if (pending?.missingDetail === "reminderDestination") {
      parts.push("携帯へ連絡します");
    }
  }
  return parts.filter(Boolean).join(" ");
}

function asksInspectionDayPreference(text) {
  const normalized = normalizeScriptedText(text);
  // 「9月 の 12日 土曜日」のように月日・曜日が分かれて認識されても、
  // 具体日の提案を曜日選択質問へ戻さない。
  if (/\d{1,2}月\d{1,2}日/.test(normalized) || /\d{1,2}日/.test(normalized)) return false;
  const hasDayChoice = /(?:平日|土日|週末|曜日)/.test(normalized);
  const asksPreference = /(?:どちら|希望|都合|よろしい|良い|いかが)/.test(normalized);
  const asksAboutDaysOff = /(?:土日|週末)(?:は|が)?お?休み(?:でございます|です)(?:でしょう)?か/.test(normalized)
    || /お?休みの日[、,]?(?:を)?(?:教えて|お聞かせ)/.test(normalized);
  return ((hasDayChoice && asksPreference) || asksAboutDaysOff) && isScriptedQuestion(normalized);
}

function scriptedRetryForMissingDetails(text, step) {
  const normalized = normalizeScriptedText(text);

  if (step.key === "proposed_appointment") {
    const hasDate = inspectionAppointmentDateCandidates(normalized).length > 0;
    const hasTime = /\d{1,2}時/.test(normalized);
    const hasWeekday = /(?:月|火|水|木|金|土|日)(?:曜|曜日)/.test(normalized);
    const asksTimePreference = /(?:何時|午前|午後|時間帯)/.test(normalized);
    const asksGeneralAvailability = /(?:でしょうか|ますか|ですか|[?？])/.test(normalized)
      && /(?:ご)?都合.{0,16}(?:いかが|よろしい|良い|いい)/.test(normalized);
    const asksGeneralBooking = /(?:でしょうか|ますか|ですか|[?？])/.test(normalized)
      && /(?:ご)?予約.{0,12}(?:いかが|よろしい|良い|いい)/.test(normalized);
    if (
      !hasDate
      && !hasTime
      && (asksGeneralBooking || asksGeneralAvailability)
    ) {
      return {
        text: "お願いしたいんですけど、いつできますか？",
        audioId: "inspection_asked_availability_customer",
        missingDetail: "appointmentDate"
      };
    }
    if (
      !hasDate
      && !hasTime
      && hasWeekday
      && asksTimePreference
      && hasInspectionScheduleQuestionIntent(normalized)
    ) {
      return {
        text: "午前中でお願いします。何日の予定ですか？",
        audioId: "inspection_appointment_morning_need_date",
        missingDetail: "appointmentDate"
      };
    }
    if (!hasDate && !hasTime && asksInspectionDayPreference(normalized)) {
      return {
        text: "土日がいいです。",
        audioId: "inspection_day_preference_answer",
        missingDetail: "appointmentDate"
      };
    }
    if (!hasDate && !hasTime && asksOpenInspectionDatePreference(normalized)) {
      return {
        text: "お願いしたいんですけど、いつできますか？",
        audioId: "inspection_asked_availability_customer",
        missingDetail: "appointmentDate"
      };
    }
    if (hasDate && !hasTime) {
      return {
        text: "何時が空いていますか？",
        audioId: "inspection_appointment_time_missing_retry",
        missingDetail: "appointmentTime"
      };
    }
    if (hasTime && !hasDate) {
      return {
        text: "何日の予定ですか？",
        audioId: "inspection_appointment_date_missing_retry",
        missingDetail: "appointmentDate"
      };
    }
  }

  if (step.key === "explained_available_period") {
    const conversationEvidence = inspectionStaffConversationEvidence(
      normalized,
      step.key
    );
    const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
    const availableFrom = normalizeScriptedText(scenario.availableFrom || "");
    const hasExpiryDate = Boolean(expiryDate) && conversationEvidence.includes(expiryDate);
    const hasAvailableFrom = Boolean(availableFrom) && conversationEvidence.includes(availableFrom);
    if (asksInspectionDayPreference(normalized)) {
      return {
        text: "土日がいいです。ちなみに、車検はいつまでですか？",
        audioId: "inspection_day_preference_and_expiry_question",
        missingDetail: null,
        alternatives: [
          {
            text: "土日がいいです。ちなみに、車検はいつまでですか？",
            audioId: "inspection_day_preference_and_expiry_question"
          },
          {
            text: "週末のほうが都合がいいです。それと、車検はいつまでに受ければよいですか？",
            audioId: "inspection_weekend_preference_and_expiry_question"
          },
          {
            text: "土日が希望です。車検の期限も教えてください。",
            audioId: ""
          }
        ]
      };
    }
    if (hasExpiryDate && !hasAvailableFrom) {
      return {
        text: "いつから車検を受けられるんですか？",
        audioId: "inspection_available_from_optional_question",
        missingDetail: "availableFrom"
      };
    }
    if (!hasExpiryDate && hasAvailableFrom) {
      return {
        text: "車検はいつまでですか？",
        audioId: "inspection_explained_available_period_retry",
        missingDetail: "expiryDate"
      };
    }
    return {
      text: "車検はいつまでですか？",
      audioId: "inspection_explained_available_period_retry",
      missingDetail: null,
      alternatives: [
        {
          text: "車検はいつまでですか？",
          audioId: "inspection_explained_available_period_retry"
        },
        {
          text: "いつまでに受けなきゃダメですか？",
          audioId: "inspection_expiry_deadline_retry"
        }
      ]
    };
  }

  if (step.key === "explained_duration_and_wait") {
    const hasDuration = hasSupportedInspectionDuration(normalized);
    const hasWaiting = ["待", "店内"].some((word) => normalized.includes(word));
    if (hasDuration && !hasWaiting) {
      return {
        text: "お店で待つことはできますか？",
        audioId: "inspection_duration_wait_missing_retry",
        missingDetail: "waiting"
      };
    }
  }

  if (step.key === "confirmed_reminder_contact") {
    const hasReminder = ["3日前", "三日前"].some((word) => normalized.includes(word))
      && normalized.includes("連絡");
    const hasDestination = ["どちら", "携帯", "電話番号"].some((word) => normalized.includes(word));
    if (hasReminder && !hasDestination) {
      return {
        text: "連絡は、この携帯に来ますか？",
        audioId: "inspection_reminder_destination_missing_retry",
        missingDetail: "reminderDestination"
      };
    }
  }

  // 公開済みFirestoreに旧文言が残っていても、表示文と登録済みMP3を一致させる。
  if (step.key === "recapped_appointment") {
    return {
      text: "ん！？、何日の予定でしたっけ？",
      audioId: "inspection_recapped_appointment_retry",
      missingDetail: null
    };
  }

  return {
    text: step.retryResponse,
    audioId: `inspection_${step.key}_retry`,
    missingDetail: null
  };
}

function shouldUseInspectionTimeOnlyAppointmentResponse(text, step, analysis) {
  if (step?.key !== "proposed_appointment" || !analysis?.passed) return false;
  const normalized = normalizeScriptedText(text);
  const partial = state.scriptedPartialReplies?.[step.key];
  return partial?.missingDetail === "appointmentTime"
    && inspectionAppointmentDateCandidates(normalized).length === 0
    && /\d{1,2}時/.test(normalized);
}

function hasNewInspectionAppointmentPartial(text, pendingText = "") {
  const current = normalizeScriptedText(text);
  const pending = normalizeScriptedText(pendingText);
  const currentHasDate = inspectionAppointmentDateCandidates(current).length > 0;
  const pendingHasDate = inspectionAppointmentDateCandidates(pending).length > 0;
  const currentHasTime = /\d{1,2}時/.test(current);
  const pendingHasTime = /\d{1,2}時/.test(pending);
  return (currentHasDate && !pendingHasDate)
    || (currentHasTime && !pendingHasTime);
}

function naturalScriptedRetryVariants(retry, step) {
  const variants = retry.alternatives?.length
    ? retry.alternatives.map((item) => ({ ...item }))
    : [{ text: retry.text, audioId: retry.audioId }];
  const registeredAudioVariants = variants.filter((item) => item.audioId);

  // 車検誘致は「まこと」の登録済みMP3だけを使用する。
  // 「すみません、」などを自動追加するとMP3がなくブラウザー標準音声になるため、
  // 音声IDのない自動生成文はお客様発話候補へ含めない。
  return registeredAudioVariants.length
    ? registeredAudioVariants.slice(0, 3)
    : [{ text: retry.text, audioId: retry.audioId }];
}

function isPhoneGreetingOnly(text) {
  const normalized = text.replace(/[\s、。,.!?！？]/g, "");
  return /^(?:もしもし|はいもしもし|もしもしお世話になっております)$/.test(normalized);
}

function hasScriptedClosingIntent(text) {
  const normalized = text.replace(/\s+/g, "");
  const isQuestion = /(?:でしょうか|ますか|ですか|[?？])/.test(normalized);
  if (isQuestion) return false;

  // 入庫日時確定後は、実際の電話で使われる自然な締め表現も終話として扱う。
  // 「ありがとうございます」は会話途中のお礼にも使うため、日時確定後も終話意図にしない。
  if (
    state.proposedAppointment
    && /(?:よろしくお願い(?:いた)?します|失礼(?:いた)?します)/.test(normalized)
  ) {
    return true;
  }

  return isInspectionFinalClosingThanks(normalized) || [
    /ご?予約.*承り/,
    /以上.*(?:予約|案内)/,
    /これで.*(?:予約|案内)/
  ].some((pattern) => pattern.test(normalized));
}

function isInspectionFinalClosingThanks(text) {
  const normalized = normalizeScriptedText(text);
  if (!/ありがとうございました/.test(normalized)) return false;
  if (/[「『“\"]ありがとうございました[」』”\"]/.test(normalized)) return false;
  if (/(?:まだ|とは|では|じゃ).{0,12}ありがとうございました.{0,12}(?:言っていません|言ってない|ありません|ない)/.test(normalized)) return false;
  return true;
}

function hasScriptedAppointmentRecapEvidence(text) {
  const normalized = inspectionAdmissionScheduleText(text);
  const hasDateAndTime = /\d{1,2}月\d{1,2}日/.test(normalized)
    && /\d{1,2}時/.test(normalized);
  return hasDateAndTime && /(?:予約|予定|お待ち|来店)/.test(normalized);
}

function rememberFutureScriptedAchievements(text, currentIndex) {
  const excludedKeys = new Set([
    "proposed_appointment",
    "recapped_appointment",
    "closed_politely"
  ]);

  scenario.steps.slice(currentIndex + 1).forEach((candidate) => {
    if (excludedKeys.has(candidate.key)) return;
    const matched = scriptedStepMatches(text, candidate)
      || (candidate.key === "thanked_customer" && hasCourtesyExpression(text));
    if (!matched) return;
    markScriptedStepPassed(candidate, text);
  });
}

function recoverEarlierInspectionOpeningStep(text, currentIndex) {
  const openingKeys = new Set(["confirmed_identity", "introduced_self"]);
  const matchedSteps = scenario.steps.slice(0, currentIndex).filter((candidate) =>
    openingKeys.has(candidate.key)
    && !state.analyses.some((analysis) =>
      analysis.stepKey === candidate.key && analysis.passed === true
    )
    && scriptedStepMatches(text, candidate)
  );

  matchedSteps.forEach((candidate) => markScriptedStepPassed(candidate, text));

  // 本人確認と名乗りを同じ発話で行った場合は、名乗りへの挨拶を優先する。
  return matchedSteps.find((candidate) => candidate.key === "introduced_self")
    || matchedSteps.find((candidate) => candidate.key === "confirmed_identity")
    || null;
}

function recoverEarlierInspectionStep(text, currentIndex) {
  const excludedKeys = new Set([
    "confirmed_identity",
    "introduced_self",
    "proposed_appointment",
    "closed_politely"
  ]);
  const matchedSteps = scenario.steps.slice(0, currentIndex).filter((candidate) =>
    !excludedKeys.has(candidate.key)
    && !state.analyses.some((analysis) =>
      analysis.stepKey === candidate.key && analysis.passed === true
    )
    && scriptedStepMatches(text, candidate)
  );

  matchedSteps.forEach((candidate) => markScriptedStepPassed(candidate, text));
  return matchedSteps[matchedSteps.length - 1] || null;
}

function recordOptionalShortcutEvidence(text, startIndex, closingIndex) {
  const normalized = text.replace(/\s+/g, "");
  const appointment = state.proposedAppointment;

  scenario.steps.slice(startIndex, closingIndex).forEach((step) => {
    if (!step.optionalAfterAppointment) return;
    const matchedGroups = step.requiredGroups.map((group) => group.filter((word) => normalized.includes(word)));
    let passed = matchedGroups.every((matches) => matches.length > 0)
      && scriptedStepSpecificMatches(normalized, step);

    if (step.key === "recapped_appointment") {
      passed = Boolean(passed && appointment && hasConfirmedInspectionAppointmentRecap(normalized));
    }
    if (!passed) return;

    const analysis = {
      scripted: true,
      stepKey: step.key,
      expected: step.expected,
      passed: true,
      canAdvance: true,
      blocked: false,
      confidence: 0.95,
      evidence: matchedGroups.flat().slice(0, 8)
    };
    analysis[step.key] = true;
    state.analyses.push(analysis);
  });
}

function recordSkippedScriptedSteps(text, startIndex, targetIndex, reason) {
  const normalized = normalizeScriptedText(text);

  scenario.steps.slice(startIndex, targetIndex).forEach((step) => {
    delete state.scriptedPartialReplies[step.key];
    if (state.analyses.some((analysis) => analysis.stepKey === step.key && analysis.passed)) return;

    const matchedGroups = step.requiredGroups.map((group) =>
      group.filter((word) => normalized.includes(word))
    );
    const passed = scriptedStepMatches(normalized, step)
      || (step.key === "thanked_customer" && hasCourtesyExpression(normalized));
    if (!passed && state.analyses.some((analysis) => analysis.stepKey === step.key)) return;

    const analysis = {
      scripted: true,
      stepKey: step.key,
      expected: step.expected,
      passed,
      canAdvance: true,
      blocked: false,
      skippedForAppointment: !passed,
      confidence: passed ? 0.95 : 1,
      evidence: passed ? matchedGroups.flat().slice(0, 8) : [reason]
    };
    analysis[step.key] = passed;
    state.analyses.push(analysis);
  });
}

function recordSkippedStepsBeforeAppointment(text, startIndex, appointmentIndex) {
  recordSkippedScriptedSteps(text, startIndex, appointmentIndex, "入庫日時調整を優先");
}

function advancePastPassedScriptedSteps(responseStep, options = {}) {
  let latestResponseStep = responseStep;
  const normalizedCurrentEvidence = options.currentEvidence
    ? normalizeScriptedText(options.currentEvidence)
    : "";
  while (
    state.scriptStep < scenario.steps.length
    && state.analyses.some((item) =>
      item.stepKey === scenario.steps[state.scriptStep].key
      && (item.passed || item.notApplicable)
    )
  ) {
    // 同じ発話で先の工程も達成済みなら、実際に最後に達成した工程の
    // お客様返答を選ぶ。以前の別ターンで先に達成していた工程は通過だけにし、
    // 無関係なタイミングで古い返答を遅れて発話しない。
    const passedInCurrentTurn = !normalizedCurrentEvidence
      || state.analyses.some((item) =>
        item.stepKey === scenario.steps[state.scriptStep].key
        && item.passed
        && item.evidence?.some((evidence) =>
          normalizeScriptedText(evidence) === normalizedCurrentEvidence
        )
      );
    if (!options.preserveResponseStep && passedInCurrentTurn) {
      latestResponseStep = scenario.steps[state.scriptStep];
    }
    state.scriptStep += 1;
  }
  return latestResponseStep;
}

function findFurthestMatchingOptionalStepIndex(text, startIndex) {
  if (!state.proposedAppointment) return -1;

  let targetIndex = -1;
  for (let index = startIndex + 1; index < scenario.steps.length; index += 1) {
    const candidate = scenario.steps[index];
    if (!candidate.optionalAfterAppointment) break;
    if (
      scriptedStepMatches(text, candidate)
      || (candidate.key === "recapped_appointment" && hasScriptedAppointmentRecapEvidence(text))
    ) {
      targetIndex = index;
    }
  }
  return targetIndex;
}

const inspectionPickupReasons = [
  {
    key: "work",
    text: "仕事があるので、なかなかお店まで持って行けないんです。",
    audioId: "inspection_pickup_reason_work",
    alternatives: ["土日", "土曜", "日曜", "週末", "時間帯", "仕事の前", "仕事の後", "夕方"]
  },
  {
    key: "distance",
    text: "家から少し遠いので、持って行くのが大変なんです。",
    audioId: "inspection_pickup_reason_distance",
    alternatives: ["近い店舗", "近くの店舗", "最寄り", "他店舗", "家族"]
  },
  {
    key: "driving",
    text: "運転に自信がないので、お店まで持って行くのが不安なんです。",
    audioId: "inspection_pickup_reason_driving",
    alternatives: ["近い店舗", "近くの店舗", "最寄り", "他店舗", "家族", "ご主人"]
  },
  {
    key: "competitor",
    text: "ほかのお店では、取りに来てくれると聞いたんですが。",
    audioId: "inspection_pickup_reason_competitor",
    alternatives: ["お車を見ながら", "点検内容", "整備内容", "詳しく", "説明"]
  },
  {
    key: "misunderstanding",
    text: "以前は取りに来てもらえると聞いたような気がするんですが。",
    audioId: "inspection_pickup_reason_misunderstanding",
    alternatives: ["申し訳", "すみません", "説明", "確認"]
  }
];

function markInspectionPickupMetric(key, passed, evidence) {
  if (state.analyses.some((analysis) => analysis.stepKey === key && analysis[key] === true)) return;
  const analysis = {
    scripted: true,
    stepKey: key,
    expected: scenario.scoring.find((metric) => metric.key === key)?.action || key,
    passed: Boolean(passed),
    canAdvance: true,
    blocked: false,
    confidence: passed ? 0.95 : 0.6,
    evidence: evidence ? [evidence] : []
  };
  analysis[key] = Boolean(passed);
  state.analyses.push(analysis);
}

function inspectionPickupReasonFromQuestion(text) {
  const normalized = normalizeScriptedText(text);
  // 「現在の走行距離はどのくらいですか」の「距離」を、引取理由の
  // 「家から遠い」と取り違えない。引取分岐中でも最新の走行距離質問を
  // 通常の車検応答へ渡し、約3万kmを回答できるようにする。
  if (asksCurrentMileage(normalized)) return null;
  if (/(?:仕事|勤務|お休み|休み|平日|忙し)/.test(normalized)) return "work";
  // 「距離3万kmですと」のような走行距離の説明を、店舗まで遠いという
  // 引取理由と取り違えない。自宅・店舗・持込み負担の文脈がある場合だけ扱う。
  if (/(?:遠い|家.{0,8}距離|自宅.{0,8}距離|店.{0,8}距離|店舗.{0,8}距離|持って行く.{0,8}大変|近くの店舗|近い店舗)/.test(normalized)) return "distance";
  if (/(?:運転|自信|不安|ご家族|家族)/.test(normalized)) return "driving";
  if (/(?:ほかのお店|他のお店|他店|他社|競合)/.test(normalized)) return "competitor";
  if (/(?:以前|前回|聞いた|説明|勘違い|認識)/.test(normalized)) return "misunderstanding";
  return null;
}

function inspectionPickupReasonQuestion(text) {
  const normalized = normalizeScriptedText(text);
  if (asksInspectionDayPreference(text) && !/(?:なぜ|どうして|理由|事情|状況)/.test(normalized)) return false;
  if (asksInspectionDirectVisitInvitation(text) && !/(?:なぜ|どうして|理由|事情|状況)/.test(normalized)) return false;
  if (/(?:家族|ご主人).{0,30}(?:一緒|同伴).{0,30}(?:来|越|難し|いかが|可能)/.test(normalized)
    && !/(?:なぜ|どうして|理由|事情|状況)/.test(normalized)) return false;
  const politeReasonRequest = /(?:理由|事情).{0,24}(?:教えて|お聞かせ|伺い|お聞き).{0,24}(?:いただきた|いただけ|ください|たく)/.test(normalized);
  if (!isScriptedQuestion(normalized) && !politeReasonRequest) return false;
  // 開放質問に加え、実績で使われた「お仕事でご都合が悪いですか」など、
  // 理由を仮定して確かめる自然な質問も理由確認として扱う。
  return /(?:なぜ|どうして|理由|事情|状況|差し支え|不都合|どのような)/.test(normalized)
    || /(?:来られない|来れない|来店できない).{0,8}(?:ご)?都合/.test(normalized)
    || Boolean(inspectionPickupReasonFromQuestion(normalized));
}

function inspectionPickupAcknowledgesReason(normalized, reason) {
  if (!normalized || !reason) return false;
  if (reason === "work") {
    return /(?:仕事|勤務|平日|忙し|時間が取れ).{0,20}(?:大変|難しい|ご負担|なのですね|んですね|承知)/.test(normalized);
  }
  if (reason === "distance") {
    return /(?:遠い|遠く|距離|持って行くのが大変).{0,20}(?:大変|難しい|ご負担|なのですね|んですね|承知)/.test(normalized);
  }
  if (reason === "driving") {
    return /(?:運転|自信|不安).{0,20}(?:ご不安|心配|大変|難しい|なのですね|んですね|承知)/.test(normalized);
  }
  if (reason === "competitor") {
    return /(?:ほかのお店|他のお店|他店|他社|比較).{0,20}(?:聞いた|なのですね|んですね|承知|検討)/.test(normalized);
  }
  if (reason === "misunderstanding") {
    return /(?:以前|前回|聞いた|説明|認識|勘違い).{0,20}(?:申し訳|確認|なのですね|んですね|承知)/.test(normalized);
  }
  return false;
}

function inspectionPickupProposalEvidence(text, reason) {
  const normalized = normalizeScriptedText(text);
  const reasonDefinition = inspectionPickupReasons.find((item) => item.key === reason);
  const acknowledged = inspectionPickupAcknowledgesReason(normalized, reason);
  const alternative = Boolean(
    reasonDefinition?.alternatives.some((word) => normalized.includes(word))
    || reason === "competitor" && /整備(?:の)?(?:内容|結果)/.test(normalized)
      && /(?:直接|詳しく)/.test(normalized) && /(?:説明|お伝え)/.test(normalized)
    || ["distance", "driving"].includes(reason)
      && /(?:近く|近い|近隣).{0,20}(?:店舗|店)/.test(normalized)
  );
  const choicePreserved = /(?:引取|引き取り|取りに)/.test(normalized)
    && /(?:来店|お越し|持って)/.test(normalized)
    || /(?:どちら|選べ|ご都合|難しい場合|無理な場合)/.test(normalized);
  const proposal = alternative
    && (isScriptedQuestion(normalized) || /(?:できます|可能|案内|提案)/.test(normalized));
  return { acknowledged, alternative, choicePreserved, proposal };
}

function markPickupRouteBaseStepsNotApplicable() {
  ["explained_loaner", "confirmed_waiting", "explained_lock_and_arrival"].forEach((key) => {
    if (inspectionHighMileage() && key !== "explained_lock_and_arrival") return;
    const step = scenario.steps.find((candidate) => candidate.key === key);
    markScriptedStepNotApplicable(step, "引取納車");
  });
  while (
    state.scriptStep < scenario.steps.length
    && state.analyses.some((analysis) =>
      analysis.stepKey === scenario.steps[state.scriptStep].key
      && (analysis.passed || analysis.notApplicable)
    )
  ) {
    state.scriptStep += 1;
  }
  state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
}

function inspectionAddressConfirmation(text) {
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  return isPickupInspectionScenario() && (state.inspectionPickupActive || state.inspectionPickupOutcome === 'pickup')
    && /(?:登録|ご住所|住所)/.test(q) && /住所.{0,12}変更.{0,10}(?:ありませんか|ないですか|ございませんか)/.test(q);
}

function answerInspectionAddressConfirmation(text) {
  if (!inspectionAddressConfirmation(text)) return false;
  state.turn += 1;
  addMessage('customer','大丈夫ですよ。',{audioId:'inspection_confirmed_booking_time_customer',
    semanticSelection:{id:'inspection_confirmed_booking_time_customer',topic:'consent',answerTarget:inspectionLastQuestionClause(text)}});
  renderProgress();
  return true;
}

function inspectionNearbyStoreCandidate(text) {
  if (!isPickupInspectionScenario() || !state.inspectionPickupActive
    || !['distance','driving'].includes(state.inspectionPickupReason)) return null;
  const q = inspectionLastQuestionClause(text);
  const n = normalizeScriptedText(q);
  const storeName = inspectionVisitStoreName(text);
  const previous = state.transcript.filter(m => m.role === 'customer').at(-1);
  const followsStoreQuestion = previous?.audioId === "inspection_nearby_store_question_customer";
  const answersStoreName = followsStoreQuestion && (!isScriptedQuestion(n) || /(?:いかが|よろし)/.test(n));
  if (storeName && answersStoreName
    && !/(?:店舗|店|入庫|来店).{0,16}(?:できません|難しい|不可|ございません|ありません)/.test(normalizeScriptedText(text))) {
    return state.variantSeed % 3 === 0 ? 'inspection_pickup_still_requested' : 'inspection_pickup_visit_agreement';
  }
  if (isScriptedQuestion(n) && /(?:いかが|よろし)/.test(n)
    && /(?:近く|近隣|最寄り).{0,20}(?:店舗|店)/.test(n) && !storeName)
    return 'inspection_nearby_store_question_customer';
  return null;
}

function answerInspectionNearbyStore(text) {
  const id = inspectionNearbyStoreCandidate(text);
  if (!id) return false;
  rememberFutureScriptedAchievements(text,-1);
  const evidence = inspectionPickupProposalEvidence(text,state.inspectionPickupReason);
  markInspectionPickupMetric('pickup_circumstance_acknowledged',evidence.acknowledged,text);
  markInspectionPickupMetric('pickup_alternative_proposed',true,text);
  state.turn += 1;
  const fallbackText = id === "inspection_pickup_still_requested"
    ? "今回は引き取りでお願いしたいです。"
    : inspectionPickupVisitResponse(state.inspectionPickupReason, text).text;
  addMessage('customer',audioIndex.get(id)?.text || fallbackText,{audioId:id,onReplyAccepted: message => {
    if (message.audioId !== id || message.emergencyAudio) return;
    if (id === 'inspection_pickup_still_requested') {state.inspectionPickupOutcome='pickup';state.inspectionPickupPhase='location';}
    if (id === 'inspection_pickup_visit_agreement') {state.inspectionPickupOutcome='visit';state.inspectionPickupPhase='resolved';state.inspectionPickupActive=false;}
  }});
  renderProgress();
  return true;
}

function inspectionPickupVisitResponse(reason, text = "") {
  if (/(?:近く|近い|近隣|最寄り).{0,20}(?:店舗|店)/.test(normalizeScriptedText(text))
    && !inspectionVisitStoreName(text)) {
    return { text: "近くのお店は、どちらのお店になりますか？", audioId: "inspection_nearby_store_question_customer" };
  }
  if (reason === "work") {
    const unspecifiedDayOff = /お?休み/.test(normalizeScriptedText(text))
      && !/(?:\d{1,2}時|午前|午後|夕方)/.test(normalizeScriptedText(text));
    return unspecifiedDayOff || state.variantSeed % 2 === 0
      ? { text: "土日なら持って行けるかもしれません。", audioId: "inspection_pickup_visit_weekend" }
      : { text: "その時間なら持って行けそうです。", audioId: "inspection_pickup_visit_time" };
  }
  return {
    text: "それなら、お店に持って行きます。",
    audioId: "inspection_pickup_visit_agreement"
  };
}

function shouldStartInspectionPickupAfterDuration(step, analysis) {
  return isPickupInspectionScenario()
    && step?.key === "explained_duration_and_wait"
    && analysis?.passed === true
    && !state.inspectionPickupActive
    && !state.inspectionPickupPhase;
}

function asksInspectionDirectVisitInvitation(text) {
  const normalized = normalizeScriptedText(text);
  const hasVisitWording = /(?:ご入庫|入庫|ご入校|入校|ご来店|来店|お越し|来ていただ|来てもら|来ること|(?:当社|弊社|店舗|お店).{0,8}(?:寄って|よって)いただ|店(?:で|内で|の方で).{0,8}待|こちら(?:の方)?で.{0,8}待)/.test(normalized);
  const asksOrRequestsVisit = /(?:お願い|いただけ|いただき|いただく|いただいて|できます|できませんか|可能|いかが|よろしい|いいですか|難しいですか)/.test(normalized);
  return hasVisitWording
    && asksOrRequestsVisit
    && (isScriptedQuestion(normalized) || /(?:お願いしたい|お願いでき)/.test(normalized));
}

function shouldStartInspectionPickupFallback(text, step) {
  if (asksInspectionDayPreference(inspectionLastQuestionClause(text))) return false;
  if (
    !isPickupInspectionScenario()
    || state.inspectionPickupActive
    || state.inspectionPickupPhase
    || state.proposedAppointment
    // 作業時間・店内待ち工程では、通常達成または一度の不足確認後に処理する。
    || step?.key === "explained_duration_and_wait"
  ) {
    return false;
  }
  const decisionText = inspectionLastQuestionClause(text);
  return hasInspectionAppointmentCoordinationEvidence(text)
    || hasExplicitBookingContinuationConfirmation(text)
    || asksInspectionWaitingMethodConfirmation(decisionText)
    || hasInspectionWaitingChoiceOffer(text)
    || asksInspectionDirectVisitInvitation(text);
}

function startInspectionPickupRequest(note, explicitChoice = false) {
  // 予約候補や都合確認だけで引取相談を始めない。
  const latestStaff = state.transcript.filter(item => item.role === "staff").at(-1)?.text || "";
  const directArrival = inspectionDirectArrivalConfirmation(latestStaff);
  if (!explicitChoice && !state.inspectionPickupPhase && !directArrival && (!state.inspectionMileageAsked || !hasInspectionOilChangeRequest()
    || (inspectionHighMileage()
      ? !(inspectionHighMileagePlanExplained() && inspectionHighMileageLoanerExplained())
      : !inspectionWaitingPlanExplained(latestStaff)))) {
    addMessage("customer", "はい。", { audioId: "inspection_thanked_customer_retry" });
    return;
  }
  const pickupDurationStep = scenario.steps.find(
    (candidate) => candidate.key === "explained_duration_and_wait"
  );
  state.inspectionPickupActive = true;
  state.inspectionPickupPhase = "reason";
  state.inspectionPickupOutcome = null;
  state.turn += 1;
  addMessage(
    "customer",
    pickupDurationStep?.customerResponse || "できれば、車を取りに来てもらえませんか？",
    { audioId: pickupDurationStep?.customerAudioId || "inspection_pickup_request_customer" }
  );
  els.speechNote.textContent = note;
  renderProgress();
}

function isInspectionPickupChoiceQuestion(text) {
  if (!isPickupInspectionScenario() || state.ended || state.proposedAppointment || state.inspectionPickupOutcome) return false;
  const last = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (!/(?:引取|引き取|取りに|待|どちら|どっち)/.test(last)) return false;
  // Keep both options across commas, while excluding earlier sentences and later unrelated questions.
  const q = normalizeScriptedText(String(text).split(/[。！!]/).filter(s => s.trim()).at(-1) || "");
  return isScriptedQuestion(q)
    && /(?:店内|お店|店舗).{0,16}(?:待|待機)|待ち車検/.test(q)
    && /(?:引取|引き取|取りに)/.test(q)
    && /(?:それとも|どちら|あるいは|または|か、|かそれ)/.test(q);
}

function answerInspectionPickupChoice(text) {
  if (!isInspectionPickupChoiceQuestion(text)) return false;
  rememberFutureScriptedAchievements(text, -1);
  if (!state.inspectionPickupPhase) {
    startInspectionPickupRequest("店内待機と引取の選択への返答として、引取希望を伝えました。", true);
  } else {
    state.turn += 1;
    const item = audioIndex.get("inspection_pickup_still_requested");
    addMessage("customer", item.text, {audioId:item.id});
    renderProgress();
  }
  return true;
}

function asksInspectionPickupArrangementConfirmation(text) {
  if (!isPickupInspectionScenario() || state.ended || state.proposedAppointment
    || !state.inspectionPickupActive || !["reason", "proposal", "location"].includes(state.inspectionPickupPhase)) return false;
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  return isScriptedQuestion(q)
    && !asksInspectionPickupLocation(q)
    && /(?:引取|引き取|取りに)/.test(q)
    && /(?:手配|受付|伺|承|お願い|進め|引取で|引き取りで)/.test(q)
    && /(?:よろしい|よろしかった|大丈夫|いいですか|いいでしょうか)/.test(q)
    && !/(?:難しい場合|難しければ|無理な場合|できません|できない|不要|ではなく|ではない)/.test(q);
}

function answerInspectionPickupArrangementConfirmation(text) {
  if (!asksInspectionPickupArrangementConfirmation(text)) return false;
  rememberFutureScriptedAchievements(text, -1);
  const evidence = inspectionPickupProposalEvidence(text, state.inspectionPickupReason);
  markInspectionPickupMetric("pickup_circumstance_acknowledged", evidence.acknowledged, text);
  markInspectionPickupMetric("pickup_alternative_proposed", evidence.alternative, text);
  markInspectionPickupMetric("pickup_choice_preserved", evidence.choicePreserved, text);
  state.inspectionPickupOutcome = "pickup";
  state.inspectionPickupPhase = "location";
  state.turn += 1;
  const item = audioIndex.get("inspection_pickup_confirmed_customer");
  addMessage("customer", item.text, {audioId:item.id});
  els.speechNote.textContent = "引取手配に同意しました。引取場所と具体的な日時を確認してください。";
  renderProgress();
  return true;
}

function inspectionCustomerResponseAudioId(
  customerResponseOverride,
  partialPhaseResponse,
  responseStep,
  skippedIncompleteStep
) {
  return customerResponseOverride?.audioId
    || partialPhaseResponse?.audioId
    || (skippedIncompleteStep
      ? "inspection_thanked_customer_retry"
      : responseStep.customerAudioId || `inspection_${responseStep.key}_customer`);
}

function handleInspectionPickupBranchReply(text) {
  if (!isPickupInspectionScenario() || !state.inspectionPickupActive) return false;

  const normalized = normalizeScriptedText(text);
  // 「引取希望ですね、かしこまりました。理由はありますか」の
  // かしこまりましたは希望の受領であり、引取受付の確定ではない。
  // 受付・手配・訪問を明示した場合だけ直接受付として扱う。
  const directlyAcceptsPickup = /(?:引取|引き取り|取りに).{0,20}(?:承ります|受付(?:します|いたします)|手配(?:します|いたします)|伺います|行きます|可能です)/.test(normalized)
    || /(?:承ります|受付(?:します|いたします)|手配(?:します|いたします)).{0,20}(?:引取|引き取り|取りに)/.test(normalized);
  if (
    directlyAcceptsPickup
    && !(inspectionPickupProposalEvidence(text, state.inspectionPickupReason).proposal
      && /(?:難しい場合|難しければ|無理な場合)/.test(normalized))
    && !inspectionPickupReasonQuestion(text)
    && ["reason", "proposal", "location"].includes(state.inspectionPickupPhase)
  ) {
    state.inspectionPickupOutcome = "pickup";
    state.inspectionPickupPhase = "confirmation";
    state.turn += 1;
    addMessage("customer", "自宅に取りに来てもらえますか？", {
      audioId: "inspection_pickup_location_customer"
    });
    els.speechNote.textContent = "引取希望を受け付けました。引取場所は自宅です。受付を確認して具体的な日時へ進んでください。";
    renderProgress();
    return true;
  }

  if (state.inspectionPickupPhase === "reason") {
    if (!inspectionPickupReasonQuestion(text)) {
      // 理由を尋ねないまま来店を勧められた場合は「はい」と承諾しない。
      // 理由確認の得点は付けず、お客様側から事情を伝えて、理由に合う
      // 提案と引取選択肢を案内できる状態を維持する。
      if (!asksInspectionDirectVisitInvitation(text)) return false;
      const reason = inspectionPickupReasons[state.variantSeed % inspectionPickupReasons.length];
      state.inspectionPickupReason = reason.key;
      state.inspectionPickupPhase = "proposal";
      state.turn += 1;
      addMessage("customer", reason.text, { audioId: reason.audioId });
      els.speechNote.textContent = "引取理由の確認は未達です。お客様の事情を受け止め、理由に合う来店方法と引取の選択肢を案内してください。";
      renderProgress();
      return true;
    }
    const detectedReason = inspectionPickupReasonFromQuestion(text);
    const reason = inspectionPickupReasons.find((item) => item.key === detectedReason)
      || inspectionPickupReasons[state.variantSeed % inspectionPickupReasons.length];
    state.inspectionPickupReason = reason.key;
    state.inspectionPickupPhase = "proposal";
    markInspectionPickupMetric("pickup_reason_confirmed", true, text);
    state.turn += 1;
    addMessage("customer", reason.text, { audioId: reason.audioId });
    els.speechNote.textContent = "引取希望の理由を確認しました。事情を受け止め、理由に合う来店方法を提案してください。";
    renderProgress();
    return true;
  }

  if (state.inspectionPickupPhase === "proposal") {
    const evidence = inspectionPickupProposalEvidence(text, state.inspectionPickupReason);
    // 整備説明の利点だけでは運転・距離・仕事の負担は解消しない。
    // 予約工程へ落とさず、現在の引取理由を保持して回答する。
    const explanationBenefit = /(?:整備|車の状況|お車の状況|工場)/.test(normalized)
      && /(?:説明|お伝え|アドバイス|報告)/.test(normalized)
      && /(?:直接|詳しく|確実|確認)/.test(normalized);
    if (explanationBenefit && !evidence.alternative && !evidence.choicePreserved
      && ["work", "distance", "driving"].includes(state.inspectionPickupReason)
      && !hasInspectionAppointmentProposalEvidence(text)
      && !asksInspectionVehicleConcerns(inspectionLastQuestionClause(text))
      && !asksInspectionLoanerNeed(inspectionLastQuestionClause(text))) {
      const reason = inspectionPickupReasons.find(item => item.key === state.inspectionPickupReason);
      state.turn += 1;
      addMessage("customer", reason.text, {audioId:reason.audioId});
      renderProgress();
      return true;
    }
    if (!evidence.alternative && asksInspectionDirectVisitInvitation(text)
      || !evidence.acknowledged && !evidence.alternative && !evidence.choicePreserved) {
      // 運転不安・距離などの事情に合う代替案も、引取を選べる説明もない
      // 一方的な来店依頼には同意せず、既存音声で引取希望を維持する。
      if (!asksInspectionDirectVisitInvitation(text)) return false;
      markInspectionPickupMetric("pickup_circumstance_acknowledged", evidence.acknowledged, text);
      state.inspectionPickupOutcome = "pickup";
      state.inspectionPickupPhase = "location";
      state.turn += 1;
      addMessage("customer", "今回は引き取りでお願いしたいです。", {
        audioId: "inspection_pickup_still_requested"
      });
      els.speechNote.textContent = "理由に合う来店案と選択肢がないため、引取希望を維持しています。引取場所を確認してください。";
      renderProgress();
      return true;
    }
    markInspectionPickupMetric("pickup_circumstance_acknowledged", evidence.acknowledged, text);
    markInspectionPickupMetric("pickup_alternative_proposed", evidence.alternative, text);
    markInspectionPickupMetric("pickup_choice_preserved", evidence.choicePreserved, text);
    if (!evidence.proposal) {
      state.turn += 1;
      addMessage("customer", "はい。", { audioId: "inspection_thanked_customer_retry" });
      els.speechNote.textContent = "事情の受け止めを確認しました。来店方法と引取の選択肢を案内してください。";
      renderProgress();
      return true;
    }

    const keepsPickup = state.variantSeed % 3 === 0;
    state.inspectionPickupOutcome = keepsPickup ? "pickup" : "visit";
    state.turn += 1;
    if (keepsPickup) {
      state.inspectionPickupPhase = "location";
      addMessage("customer", "今回は引き取りでお願いしたいです。", {
        audioId: "inspection_pickup_still_requested"
      });
      els.speechNote.textContent = "お客様は引取を希望しています。希望を尊重し、引取場所を確認してください。";
    } else {
      state.inspectionPickupActive = false;
      state.inspectionPickupPhase = "resolved";
      const response = inspectionPickupVisitResponse(state.inspectionPickupReason, text);
      addMessage("customer", response.text, { audioId: response.audioId, allowSpeechSynthesis: !response.audioId });
      els.speechNote.textContent = "来店で進めることに同意しました。通常の車検予約へ続けてください。";
    }
    renderProgress();
    return true;
  }

  if (state.inspectionPickupPhase === "location"
    || state.inspectionPickupPhase === "confirmation" && asksInspectionDirectVisitInvitation(text)) {
    // お客様がいったん引取を希望した後でも、スタッフが来店日時や
    // 来店可否を具体的に確認した場合は、通常車検と同じ来店予約へ戻せる。
    // 分岐を解消してから既存17工程をそのまま継続する。
    const asksVisit = asksInspectionDirectVisitInvitation(text)
      || isScriptedQuestion(normalized) && /(?:ご来店|来店いただ|お越し|持って来|持ってき)/.test(normalized);
    // 日時だけの提示は引取日時の調整でも使われるため、来店の明示が
    // ない限り引取から来店へ自動変更しない。
    if (asksVisit) {
      // 引取を希望し続ける理由に合わない再提案だけでは、来店へ変更しない。
      // どの理由でも、単なる来店可否の再確認では引取希望を変更しない。
      const proposalEvidence = inspectionPickupProposalEvidence(text, state.inspectionPickupReason);
      const unresolvedPickupReason = !proposalEvidence.proposal
        || state.inspectionPickupReason === "competitor" && state.inspectionPickupOutcome === "pickup"
          && !proposalEvidence.choicePreserved;
      if (unresolvedPickupReason) {
        const retryKey = "inspection-pickup-unfit-visit";
        if (!state.questionRepeats?.[retryKey]) {
          state.questionRepeats = state.questionRepeats || {};
          state.questionRepeats[retryKey] = 1;
          state.turn += 1;
          addMessage("customer", "今回は引き取りでお願いしたいです。", {
            audioId: "inspection_pickup_still_requested"
          });
        } else {
          state.turn += 1;
          addMessage("customer", "今回は引き取りでお願いしたいです。", {audioId:"inspection_pickup_still_requested"});
        }
        els.speechNote.textContent = "引取希望の理由に合う具体策がないため、希望を維持しています。";
        renderProgress();
        return true;
      }
      state.inspectionPickupOutcome = "visit";
      state.inspectionPickupActive = false;
      state.inspectionPickupPhase = "resolved";
      state.turn += 1;
      const response = hasCompleteInspectionAppointmentProposal(text)
        ? {
            text: "では、その日でお願いします。",
            audioId: "inspection_proposed_appointment_customer"
          }
        : inspectionPickupVisitResponse(state.inspectionPickupReason, text);
      addMessage("customer", response.text, { audioId: response.audioId, allowSpeechSynthesis: !response.audioId });
      els.speechNote.textContent = "来店で進めることに同意しました。通常の車検予約へ続けてください。";
      renderProgress();
      return true;
    }
    const asksLocation = isScriptedQuestion(normalized)
      && /(?:どこ|どちら|場所|自宅|職場|住所|引取先|引き取り先)/.test(normalized);
    if (!asksLocation) return false;
    state.inspectionPickupPhase = "confirmation";
    state.turn += 1;
    addMessage("customer", "自宅に取りに来てもらえますか？", {
      audioId: "inspection_pickup_location_customer"
    });
    els.speechNote.textContent = "引取場所は自宅です。受付可否を伝えて、具体的な日時調整へ進んでください。";
    renderProgress();
    return true;
  }

  if (state.inspectionPickupPhase === "confirmation") {
    const accepted = /(?:かしこまり|承知|分かりました|わかりました|伺います|取りに行きます|お取りに|引取.{0,8}(?:可能|受付|手配|用意))/.test(normalized);
    // 引取場所を確認済みで具体的な日時を提示した場合は、明示的な
    // 「承ります」がなくても引取受付を継続し、通常の日時回答へ渡す。
    if (!accepted && hasCompleteInspectionAppointmentProposal(text)) {
      state.inspectionPickupActive = false;
      state.inspectionPickupPhase = "resolved";
      markPickupRouteBaseStepsNotApplicable();
      return false;
    }
    if (!accepted) return false;
    state.inspectionPickupActive = false;
    state.inspectionPickupPhase = "resolved";
    markPickupRouteBaseStepsNotApplicable();
    state.turn += 1;
    addMessage("customer", "はい、お願いします。", {
      audioId: "inspection_pickup_confirmed_customer"
    });
    els.speechNote.textContent = "自宅への引取を受け付けました。具体的な引取日と時刻を確定してください。";
    renderProgress();
    return true;
  }

  return false;
}

function hasInspectionPickupVisitConflict(text) {
  if (
    !isPickupInspectionScenario()
    || state.inspectionPickupOutcome !== "pickup"
    || !["location", "confirmation", "resolved"].includes(state.inspectionPickupPhase)
  ) {
    return false;
  }
  const normalized = normalizeScriptedText(text);
  const mentionsVisit = /(?:ご来店|来店|お越し|来ていただ|来てもら|店(?:で|内で|の方で).{0,8}(?:お)?待)/.test(normalized);
  const mentionsPickup = /(?:引取|引き取り|取りに伺|自宅.{0,8}伺)/.test(normalized);
  return mentionsVisit && !mentionsPickup;
}

function confirmInspectionPickupAppointmentCandidate(allowPreparationSkip = false) {
  const candidate = state.inspectionAppointmentCandidate;
  if (!candidate || (state.inspectionPickupPhase !== "resolved"
    && !(allowPreparationSkip && !state.inspectionPickupPhase && !state.inspectionPickupActive))) return false;
  if (inspectionAppointmentBeforeAvailableFrom(candidate.text)) return false;
  // 案内が後工程へ進んだ場合も日時は保持する。省略した引取相談の得点は付けない。
  if (allowPreparationSkip && !state.inspectionPickupPhase) state.inspectionPickupPhase = "resolved";
  const { month, day, hour, minute, period } = candidate;
  state.proposedAppointment = { month, day, hour, minute, period };
  state.inspectionAppointmentIncomplete = false;
  markScriptedStepPassed(scenario.steps.find((item) => item.key === "proposed_appointment"), candidate.text);
  delete state.scriptedPartialReplies.proposed_appointment;
  const confirmedCandidateIndex = scenario.steps.findIndex((item) => item.key === "proposed_appointment");
  state.scriptStep = Math.max(state.scriptStep, confirmedCandidateIndex + 1);
  state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
  return true;
}

function inspectionPickupAppointmentReproposal(text) {
  const normalized = inspectionAdmissionScheduleText(text);
  // 誤った最終復唱は既存どおり未達採点。明示的な再提案だけを変更する。
  if (/(?:最後|最終|復唱|確認させて)/.test(normalized)
    || !/(?:いかが|変更|よろしい|よろしかった)/.test(normalized)
    || !isScriptedQuestion(normalized)) return null;
  const full = inspectionAppointmentProposalMatch(text);
  if (full) return { text, ...full };
  const previous = state.proposedAppointment || state.inspectionAppointmentCandidate;
  if (!previous) return null;
  const dayMatches = [...normalized.matchAll(/(\d{1,2})日(?!前|後|間)/g)];
  const timeMatches = [...normalized.matchAll(/(午前|午後)?(\d{1,2})時(?!間)(?:(半)|(\d{1,2})分)?/g)];
  if (/\d{1,2}月/.test(normalized) || dayMatches.length > 1 || timeMatches.length > 1
    || !dayMatches.length && !timeMatches.length) return null;
  const day = dayMatches[0]?.[1] || previous.day;
  const hour = timeMatches[0]?.[2] || previous.hour;
  const minute = timeMatches.length
    ? timeMatches[0][3] ? 30 : Number(timeMatches[0][4] || 0) : previous.minute;
  const period = timeMatches[0]?.[1] || previous.period || "";
  const completeText = `${previous.month}月${day}日${period}${hour}時${minute}分はいかがでしょうか`;
  return { text: completeText, ...inspectionAppointmentProposalMatch(completeText) };
}

function inspectionVisitStoreName(text) {
  const normalized = normalizeScriptedText(text)
    .replace(/\d{1,2}月\d{1,2}日/g, "")
    .replace(/(?:午前|午後)?\d{1,2}時(?:半|\d{1,2}分)?/g, "");
  const matches = [...normalized.matchAll(/(?:^|[、。]|近い|近くの|ですと|例えば|に|の|は)([一-龯ァ-ヶーA-Za-z0-9]{1,16}店)(?=と(?:いう|言う|ある)|って|に|で|へ|の|[、。]|$)/g)];
  return matches.map((match) => match[1]).find((name) => !/^(?:店舗|近隣店|最寄店)$/.test(name)) || null;
}

function inspectionVisitStoreSelection() {
  let selected = null;
  for (let index = 0; index < state.transcript.length; index += 1) {
    const message = state.transcript[index];
    if (message.role !== "staff") continue;
    const text = normalizeScriptedText(message.text);
    const reply = state.transcript[index + 1];
    if (/(?:近く|近い|近隣|最寄り).{0,20}(?:店舗|店)/.test(text)
      && reply?.role === "customer"
      && /(?:それなら、お店に持って行きます|近くのお店は、どちらのお店)/.test(reply.text)) {
      selected = { name: inspectionVisitStoreName(text) };
    } else if (selected && !selected.name
      && !/(?:最後|最終|復唱)/.test(text)
      && inspectionVisitStoreName(text)) {
      selected.name = inspectionVisitStoreName(text);
    }
  }
  return selected;
}

function handleInspectionPickupPriorityReply(text, decisionText, questionsOnly = false) {
  // 理由相談中でも、最後に引取場所を尋ねられたら自宅を回答する。
  if (state.inspectionPickupActive && asksInspectionPickupLocation(decisionText)
    && /(?:どこ|どちら)/.test(normalizeScriptedText(decisionText))) {
    rememberFutureScriptedAchievements(text, -1);
    state.inspectionPickupOutcome = "pickup";
    state.inspectionPickupPhase = "confirmation";
    state.turn += 1;
    const id = state.pickupAudioMemory?.location === "workplace"
      ? "inspection_pickup_workplace_request" : "inspection_pickup_location_customer";
    addMessage("customer", audioIndex.get(id).text, {audioId: id});
    renderProgress();
    return true;
  }
  // 曜日の相談では仕事の事情を繰り返さず、希望する曜日だけを答える。
  if (state.inspectionPickupActive && state.inspectionPickupReason === "work"
    && asksInspectionDayPreference(decisionText)
    && !asksInspectionDirectVisitInvitation(text)) {
    rememberFutureScriptedAchievements(text, -1);
    state.turn += 1;
    addMessage("customer", "土日がいいです。", { audioId: "inspection_day_preference_answer" });
    renderProgress();
    return true;
  }
  // 理由を一度伝えた後の聞き直しにも、同じ事情を答える。受付状態は変えない。
  if (state.inspectionPickupActive && state.inspectionPickupReason
    && inspectionPickupReasonQuestion(decisionText)
    && (!asksInspectionDirectVisitInvitation(decisionText)
      || /(?:なぜ|どうして|理由|事情|状況)/.test(normalizeScriptedText(decisionText)))
    && !hasInspectionAppointmentProposalEvidence(decisionText)) {
    const reason = inspectionPickupReasons.find((item) => item.key === state.inspectionPickupReason);
    if (reason) {
      rememberFutureScriptedAchievements(text, -1);
      markInspectionPickupMetric("pickup_reason_confirmed", true, text);
      if (state.inspectionPickupPhase === "reason") state.inspectionPickupPhase = "proposal";
      state.turn += 1;
      addMessage("customer", reason.text, { audioId: reason.audioId });
      renderProgress();
      return true;
    }
  }
  if (isInspectionOperationalNoiseUtterance(text)) return false;
  if (!questionsOnly && state.inspectionPickupOutcome === "visit") {
    const selectedStore = inspectionVisitStoreSelection();
    const recapStore = inspectionVisitStoreName(text);
    if (selectedStore && /(?:最後|最終|復唱|確認させて)/.test(normalizeScriptedText(text))
      && (!selectedStore.name || recapStore && recapStore !== selectedStore.name)) {
      state.turn += 1;
      // 店舗名によって文章が変わるため、登録済みMP3を流用せず音声合成を使う。
      addMessage("customer", selectedStore.name
        ? `ご案内いただいた${selectedStore.name}の予約ではありませんか？`
        : "近くのお店は、どちらのお店になりますか？", { allowSpeechSynthesis: true });
      els.speechNote.textContent = "来店先の店舗を確認し、同じ店舗名で予約を復唱してください。";
      renderProgress();
      return true;
    }
    if (state.inspectionWaitingMethod === "loaner"
      && (asksInspectionWaitingMethodConfirmation(decisionText)
        || hasSupportedInspectionDuration(text) && /(?:店内|お待ちいただ(?:く|いて))/.test(normalizeScriptedText(text)))
      && !asksInspectionLoanerNeed(decisionText)) {
      rememberFutureScriptedAchievements(text, -1);
      state.turn += 1;
      addMessage("customer", "代車を用意してもらえますか？", { audioId: "inspection_explained_loaner_retry" });
      els.speechNote.textContent = "お客様は代車を希望しています。店内待ちへ変更せず、代車利用で案内してください。";
      renderProgress();
      return true;
    }
  }
  const concerns = asksInspectionVehicleConcerns(decisionText);
  const callPermission = !concerns && (asksInspectionCallTimingPermission(decisionText)
    || /^(?:よろしい|大丈夫)(?:ですか|でしょうか)[？?。]*$/.test(normalizeScriptedText(decisionText))
      && asksInspectionCallTimingPermission(text)
    || hasBookingContinuationConfirmation(decisionText)
    || /(?:お?電話|お話).{0,12}(?:よろしい|よろしかった|大丈夫)/.test(normalizeScriptedText(decisionText))
      && asksInspectionCallTimingPermission(text));
  if (callPermission || concerns) {
    rememberFutureScriptedAchievements(text, -1);
    if (state.inspectionPickupPhase === "resolved") confirmInspectionPickupAppointmentCandidate();
    if (concerns && state.inspectionLoanerRequested && hasInspectionLoanerConfirmation(text, true)) {
      state.inspectionLoanerConfirmed = true;
      state.inspectionWaitingMethod = "loaner";
      markScriptedStepPassed(scenario.steps.find((item) => item.key === "explained_loaner"), text);
    }
    const oilAlreadyRequested = hasInspectionOilChangeRequest();
    const response = callPermission
      ? { text: "大丈夫ですよ。", audioId: "inspection_confirmed_booking_time_customer" }
      : oilAlreadyRequested
        ? { text: "そのほかは大丈夫です。", audioId: "inspection_additional_service_none_customer" }
        : { text: "オイル交換もお願いしたいです。", audioId: "inspection_asked_vehicle_concerns_customer" };
    state.turn += 1;
    addMessage("customer", response.text, { audioId: response.audioId });
    els.speechNote.textContent = "最後の質問へ回答しました。説明済みの内容は会話全体の採点へ保持します。";
    renderProgress();
    return true;
  }
  const mileageQuestion = asksCurrentMileage(decisionText);
  const loanerQuestion = asksInspectionLoanerNeed(decisionText);
  if (mileageQuestion || loanerQuestion) {
    rememberFutureScriptedAchievements(text, -1);
    let response;
    if (mileageQuestion) {
      state.inspectionMileageAsked = true;
      const durationKnown = state.inspectionDurationQuestionAsked || state.transcript.some((message) =>
        message.role === "staff" && hasSupportedInspectionDuration(message.text));
      response = durationKnown
        ? { text: "今、3万キロくらいです。", audioId: "inspection_current_mileage_customer" }
        : { text: "今、3万キロくらいです。どれくらい時間がかかるのですか？", audioId: "inspection_current_mileage_and_duration_customer" };
    } else if (state.inspectionWaitingMethod === "store") {
      response = { text: "待っています。", audioId: "inspection_confirmed_waiting_customer" };
    } else {
      state.inspectionWaitingMethod = "loaner";
      state.inspectionLoanerRequested = true;
      markScriptedStepPassed(scenario.steps.find((item) => item.key === "confirmed_waiting"), "お客様が代車利用を希望");
      const preparationOffer = /(?:用意|準備|手配).*(?:ますか|ましょうか|でしょうか)/.test(normalizeScriptedText(decisionText))
        && !/必要/.test(normalizeScriptedText(decisionText));
      response = preparationOffer
        ? { text: "代車を用意してもらえますか？", audioId: "inspection_explained_loaner_retry" }
        : { text: "お願いします。", audioId: "inspection_booking_invitation_accept_customer" };
    }
    if (state.inspectionPickupPhase === "resolved") confirmInspectionPickupAppointmentCandidate();
    state.turn += 1;
    addMessage("customer", response.text, { audioId: response.audioId });
    renderProgress();
    return true;
  }
  if (state.inspectionPickupActive && ["location", "confirmation"].includes(state.inspectionPickupPhase)
    && !asksInspectionDirectVisitInvitation(text) && !hasInspectionPickupVisitConflict(text)
    && !hasInspectionAppointmentProposalEvidence(text)
    && !/(?:どこ|どちら|場所|自宅|職場|住所|引取先|引き取り先)/.test(normalizeScriptedText(decisionText))
    && (hasSupportedInspectionDuration(text)
      || inspectionPickupProposalEvidence(text, state.inspectionPickupReason).alternative)) {
    // 店舗・時間の補足だけでは受付方法を変えず、説明済み時間も聞き直さない。
    rememberFutureScriptedAchievements(text, -1);
    state.turn += 1;
    addMessage("customer", "はい。", { audioId: "inspection_thanked_customer_retry" });
    renderProgress();
    return true;
  }
  if (questionsOnly) return false;
  const proposal = inspectionPickupAppointmentReproposal(text)
    || (!state.proposedAppointment && hasCompleteInspectionAppointmentProposal(text)
      && !/(?:最後|最終|復唱)/.test(normalizeScriptedText(text))
      ? { text, ...inspectionAppointmentProposalMatch(text) } : null);
  if (!proposal) return false;
  if (inspectionAppointmentBeforeAvailableFrom(proposal.text)) return false;
  state.inspectionAppointmentCandidate = proposal;
  if (state.inspectionPickupActive) {
    // 引取場所を未確認のまま日時だけで予約確定しない。
    if (state.inspectionPickupOutcome !== "pickup") {
      state.turn += 1;
      const reason = inspectionPickupReasons.find((item) => item.key === state.inspectionPickupReason)
        || inspectionPickupReasons[state.variantSeed % inspectionPickupReasons.length];
      state.inspectionPickupReason = reason.key;
      state.inspectionPickupPhase = "proposal";
      addMessage("customer", reason.text, { audioId: reason.audioId });
      renderProgress();
      return true;
    }
    if (hasInspectionPickupVisitConflict(text)) return false;
    if (state.inspectionPickupPhase === "confirmation") {
      // 場所回答後の日時提案は同じ自宅への受付を継続する。
      state.inspectionPickupActive = false;
      state.inspectionPickupPhase = "resolved";
      markPickupRouteBaseStepsNotApplicable();
      rememberFutureScriptedAchievements(text, -1);
      confirmInspectionPickupAppointmentCandidate();
      state.turn += 1;
      addMessage("customer", "では、その時間でお願いします。", { audioId: "inspection_appointment_single_time_customer" });
      renderProgress();
      return true;
    }
    state.inspectionPickupPhase = "confirmation";
    state.turn += 1;
    addMessage("customer", "自宅に取りに来てもらえますか？", { audioId: "inspection_pickup_location_customer" });
    els.speechNote.textContent = "日時候補を保持しました。自宅への引取受付を確認してください。";
    renderProgress();
    return true;
  }
  if (!state.inspectionPickupPhase) {
    startInspectionPickupRequest("日時候補を保持し、引取希望の相談を開始しました。");
    return true;
  }
  rememberFutureScriptedAchievements(text, -1);
  if (!confirmInspectionPickupAppointmentCandidate()) return false;
  const pickupAppointmentStepIndex = scenario.steps.findIndex((item) => item.key === "proposed_appointment");
  state.scriptStep = Math.max(state.scriptStep, pickupAppointmentStepIndex + 1);
  state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
  state.turn += 1;
  const timeOnly = /\d{1,2}時(?!間)/.test(normalizeScriptedText(text))
    && !/\d{1,2}(?:月|日)/.test(normalizeScriptedText(text));
  addMessage("customer", timeOnly ? "では、その時間でお願いします。" : "では、その日でお願いします。", {
    audioId: timeOnly ? "inspection_appointment_single_time_customer" : "inspection_proposed_appointment_customer"
  });
  els.speechNote.textContent = "提示された日時で予約を確認しました。以後の案内へ続けてください。";
  renderProgress();
  return true;
}

function inspectionHighMileage() {
  return isPickupInspectionScenario() && ["over60000", "120000"].includes(state.inspectionMileageVariant);
}
function inspectionMileageReply() {
  if (state.inspectionMileageVariant === "120000") return { text: "12万キロ走っています。", audioId: "inspection_current_mileage_120000_customer" };
  if (state.inspectionMileageVariant === "over60000") return { text: "今の走行距離ですか？何キロだったかな～。たしか6万キロは超えています。", audioId: "inspection_current_mileage_over60000_customer" };
  return { text: "今、3万キロくらいです。どれくらい時間がかかるのですか？", audioId: "inspection_current_mileage_and_duration_customer" };
}
function inspectionHighMileagePlanExplained() {
  return state.transcript.some(message => {
    if (message.role !== "staff") return false;
    const t = normalizeScriptedText(message.text);
    if (/(?:できません|できない|不可|不要|しません)/.test(t) && !/(?:お預かり|預かり|1日|一日|ワンデー)/.test(t)) return false;
    return state.inspectionMileageVariant === "over60000"
      ? /(?:1日車検|一日車検|ワンデー|[1一]日(?:お)?預か(?:り|らせ)|1日で|一日で)/.test(t) && !/(?:1日|一日|ワンデー).{0,12}(?:できません|できない|無理)/.test(t)
      : /(?:お預かり|預かり|預からせ|[1一]泊[2二]日の?車検)/.test(t) && !/(?:預かりません|預かれません)/.test(t);
  });
}
function inspectionHighMileageLoanerExplained() {
  return state.transcript.some(message => message.role === "staff"
    && /(?:代車|代わりのお車)/.test(normalizeScriptedText(message.text))
    && /(?:用意|準備|手配|利用)/.test(normalizeScriptedText(message.text))
    && !/(?:できません|できない|ありません|不要|必要ですか)/.test(normalizeScriptedText(message.text)));
}

function inspectionWaitingPlanExplained(text) {
  const staffTexts = [...state.transcript.filter(item => item.role === "staff").map(item => item.text), text];
  const latestWaiting = staffTexts.map(normalizeScriptedText).filter(t => /(?:店内|お待ち|待ち車検|待っていただ|待てません|待つこと)/.test(t)).at(-1) || "";
  const waiting = /(?:店内|お待ち|待ち車検|待っていただ)/.test(latestWaiting)
    && !/(?:待てません|待つことはできません|お待ちいただけません)/.test(latestWaiting);
  return waiting && state.transcript.some(item => item.role === "staff" && hasSupportedInspectionDuration(item.text));
}

function inspectionDirectArrivalConfirmation(text) {
  const stoppingBy = /(?:当社|弊社|店舗|お店).{0,8}(?:寄って|よって)いただ/.test(normalizeScriptedText(text));
  return Boolean(state.inspectionAppointmentCandidate || state.proposedAppointment || state.inspectionMileageAsked)
    && (/(?:来店|お越し|来ていただ)/.test(normalizeScriptedText(text)) || stoppingBy)
    && asksInspectionDirectVisitInvitation(text);
}

function handleInspectionPickupPreparation(text, decisionText) {
  if (!isPickupInspectionScenario() || state.inspectionPickupPhase || state.inspectionPickupActive) return false;
  const normalized = normalizeScriptedText(text);
  const reply = (body, audioId) => {
    rememberFutureScriptedAchievements(text, -1);
    state.turn += 1;
    addMessage("customer", body, { audioId });
    renderProgress();
    return true;
  };
  // 質問が複数ある場合は最後の質問を優先する。
  if (asksCurrentMileage(decisionText)) {
    state.inspectionMileageAsked = true;
    state.inspectionDurationQuestionAsked = true;
    const mileage = inspectionMileageReply();
    return reply(mileage.text, mileage.audioId);
  }
  const otherWorkConfirmation = hasInspectionOilChangeRequest()
    && /(?:その他|そのほか|ほか|他).{0,8}大丈夫/.test(normalizeScriptedText(decisionText))
    && isScriptedQuestion(decisionText);
  if (asksInspectionVehicleConcerns(decisionText) || asksInspectionAdditionalServiceFollowUp(decisionText)
    || otherWorkConfirmation) {
    return hasInspectionOilChangeRequest()
      ? reply("そのほかは大丈夫です。", "inspection_additional_service_none_customer")
      : reply("オイル交換もお願いしたいです。", "inspection_asked_vehicle_concerns_customer");
  }
  if (asksInspectionLoanerNeed(decisionText)) {
    return handleInspectionPickupPriorityReply(text, decisionText, true);
  }
  // 読点で「よろしいですか」だけが切り出された場合は、直前の来店依頼も参照する。
  const bareConsentQuestion = /^(?:(?:よろしい|よろしかった|大丈夫)(?:ですか|でしょうか)|いかが(?:ですか|でしょうか))[？?。]*$/.test(normalizeScriptedText(decisionText));
  const arrivalQuestion = bareConsentQuestion ? String(text).split(/[。！？!?]/).filter(part => part.trim()).at(-1) || decisionText : decisionText;
  if (inspectionDirectArrivalConfirmation(arrivalQuestion)) {
    rememberFutureScriptedAchievements(text, -1);
    startInspectionPickupRequest("日時候補後の来店可否確認に対し、引取希望を伝えました。");
    return true;
  }
  const oilRequested = hasInspectionOilChangeRequest();
  if (inspectionHighMileage() && state.inspectionMileageAsked) {
    if (oilRequested && inspectionHighMileagePlanExplained() && inspectionHighMileageLoanerExplained()) {
      state.inspectionWaitingMethod = "loaner";
      state.inspectionLoanerRequested = true;
      state.inspectionLoanerConfirmed = true;
      rememberFutureScriptedAchievements(text, -1);
      startInspectionPickupRequest("預かり方法と代車の案内を受けて引取希望へ進みました。");
      return true;
    }
    if (asksInspectionLoanerNeed(decisionText) || /(?:店内|お待ち|待ち車検|代車)/.test(normalized)) {
      state.inspectionWaitingMethod = "loaner";
      state.inspectionLoanerRequested = true;
      if (inspectionHighMileageLoanerExplained() && !asksInspectionWaitingMethodConfirmation(decisionText)) {
        state.inspectionLoanerConfirmed = true;
        return reply("はい。", "inspection_thanked_customer_retry");
      }
      return reply("代車を用意してもらえますか？", "inspection_explained_loaner_retry");
    }
    if (/(?:預かり|ワンデー|1日|一日)/.test(normalized)) return reply("はい。", "inspection_thanked_customer_retry");
  }
  const waitingOffer = /(?:店内|お待ち|待ち車検|待っていただ)/.test(normalized)
    && !/(?:待てません|待つことはできません|お待ちいただけません)/.test(normalized);
  if (!inspectionHighMileage() && oilRequested && state.inspectionMileageAsked && inspectionWaitingPlanExplained(text)
    && (hasSupportedInspectionDuration(text) || waitingOffer || asksInspectionDirectVisitInvitation(text))) {
    rememberFutureScriptedAchievements(text, -1);
    startInspectionPickupRequest("追加作業を踏まえた待ち車検の案内を受け、引取希望を伝えました。");
    return true;
  }
  if (hasExplicitBookingContinuationConfirmation(text)) {
    return reply("大丈夫ですよ。", "inspection_confirmed_booking_time_customer");
  }
  if (hasDirectInspectionBookingInvitation(text)) {
    return reply("お願いします。", "inspection_booking_invitation_accept_customer");
  }
  if (/(?:入庫|ご利用|当社|弊社)/.test(normalized)
    && /(?:いただけ|頂け|お願いでき|お願い出来)/.test(normalized)
    && isScriptedQuestion(normalized)
    && !/(?:代車|代わり|引取|引き取)/.test(normalized)
    && !hasInspectionAppointmentProposalEvidence(text)) {
    markScriptedStepPassed(scenario.steps.find(item => item.key === "asked_availability"), text);
    return reply("お願いしたいんですけど、いつできますか？", "inspection_asked_availability_customer");
  }
  if (!hasCompleteInspectionAppointmentProposal(text)
    && (hasInspectionAvailabilityRequest(decisionText)
      || hasInspectionBookingInvitation(text) && /(?:考え|いかが)/.test(decisionText))) {
    return reply("お願いしたいんですけど、いつできますか？", "inspection_asked_availability_customer");
  }
  if (hasCompleteInspectionAppointmentProposal(text) || hasSupportedInspectionDuration(text)
    || waitingOffer || asksInspectionDirectVisitInvitation(text)) {
    // 先に提示された日時は候補として保持し、受付方法が決まるまで確定しない。
    if (hasCompleteInspectionAppointmentProposal(text)) {
      state.inspectionAppointmentCandidate = { text, ...inspectionAppointmentProposalMatch(text) };
      return reply("では、その時間でお願いします。", "inspection_appointment_single_time_customer");
    }
    return reply("はい。", "inspection_thanked_customer_retry");
  }
  return false;
}

function shouldAnswerInspectionBookingIntent(text) {
  if (!isVehicleInspectionScenario() || state.ended || state.proposedAppointment
    || state.inspectionAppointmentCandidate || state.inspectionPickupActive || state.inspectionBookingCancelled) return false;
  const customers = state.transcript.filter(m => m.role === "customer");
  if (customers.some(m => m.audioId === "inspection_asked_availability_customer"
    || /いつできますか|何時が空いて|何日の予定/.test(m.text))) return false;
  if (state.transcript.some(m => m.role === "staff"
    && hasInspectionAppointmentCoordinationEvidence(m.text))) return false;
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (inspectionAppointmentDateCandidates(text).length || /\d{1,2}時|何日|何時|日程|いつ/.test(q)) return false;
  if (hasInspectionAppointmentProposalEvidence(text) || hasScriptedAppointmentRecapEvidence(text)
    || /(?:代車|荷物|連絡先|電話番号|キャンセル|取り消|入庫できない)/.test(q)) return false;
  if (/車検.{0,20}お願いした(?:い|かった).{0,15}いかが(?:です|でしょう)か[？?。]*$/.test(normalizeScriptedText(text))
    && /^(?:お願いした(?:い|かった).{0,12})?いかが(?:です|でしょう)か[？?。]*$/.test(q)) return true;
  if (!customers.some(m => m.audioId === "inspection_explained_inspection_notice_customer"
    || m.text === "案内のはがきが来ていましたよ。")) return false;
  const asksConsent = isScriptedQuestion(q) || /(?:いただけないか|お願いできないか)/.test(q);
  return asksConsent && (
    /入庫.{0,16}(?:いただけ|いただくこと|お願いでき|お願いして|されます|お考え)/.test(q)
    || /(?:当社|当店|弊社|こちら).{0,16}(?:車検|お任せ).{0,16}(?:お願い|いただけ|よろしい)/.test(q)
  );
}

function handleInspectionBookingOutcome(text) {
  if (!isPickupInspectionScenario()) return false;
  const n = normalizeScriptedText(text);
  const reply = id => {rememberFutureScriptedAchievements(text,-1);state.turn+=1;addMessage('customer',audioIndex.get(id).text,{audioId:id});renderProgress();return true;};
  if (recordInspectionPickupCommitment(text)) {
    return reply(state.inspectionPickupPhase === "location"
      ? 'inspection_pickup_location_customer' : 'inspection_pickup_confirmed_customer');
  }
  if (hasExplicitBookingContinuationConfirmation(text) && /(?:お電話|お話)/.test(n)
    && !/(?:携帯|電話番号|連絡先)/.test(n)) return reply('inspection_confirmed_booking_time_customer');
  const last=normalizeScriptedText(inspectionLastQuestionClause(text));
  if (/(?:電話|お時間|時間).*(?:続け|もう少し|もう少々|このまま)/.test(n) && /(?:よろし|大丈夫|いかが)/.test(last)) return reply('inspection_confirmed_booking_time_customer');
  if (/(?:用事|外出).*(?:ありますか|ございますか|すること)/.test(last)) return reply('inspection_waiting_followup_loaner_request');
  if (state.inspectionPickupActive && /(?:来店|お越し|お店)/.test(n)
    && /(?:土日|土曜|日曜|休日|休み|出勤前)/.test(n)
    && /(?:可能|いただ|いかが|できます)/.test(n)
    && state.inspectionPickupReason==='work') {
    state.inspectionPickupActive=false;state.inspectionPickupOutcome='visit';state.inspectionPickupPhase='resolved';
    return reply('inspection_pickup_visit_agreement');
  }

  // Explicit final recap must receive a reply even when the scripted step was already passed.
  if (!state.inspectionBookingCancelled && state.proposedAppointment
    && /(?:最終確認|最後の確認|復唱)/.test(n) && hasScriptedAppointmentRecapEvidence(text)
    && !isScriptedQuestion(n)) {
    const passed = hasConfirmedInspectionAppointmentRecap(text);
    state.analyses.push({scripted:true,stepKey:'recapped_appointment',passed,recapped_appointment:passed,
      appointmentRecapCheck:true,dateMismatch:inspectionAppointmentContradicts(text),evidence:[text]});
    state.turn += 1;
    addMessage('customer','お願いします。',{audioId:'inspection_recapped_appointment_customer'});
    renderProgress();
    return true;
  }

  if (isPickupInspectionScenario() && !state.inspectionBookingCancelled && !state.proposedAppointment
    && !state.inspectionPickupActive && !state.inspectionPickupOutcome
    && /(?:理由|事情|難し|できない|都合)/.test(n)
    && inspectionPickupReasonQuestion(text) && /(?:来店|引取|引き取|持ち込)/.test(n)) {
    state.inspectionPickupActive = true;
    state.inspectionPickupPhase = 'reason';
    return handleInspectionPickupBranchReply(text);
  }
  const benefitInvitation = /(?:来店|お越し|お店|工場)/.test(n) && /(?:工場|整備結果|直接.*説明)/.test(n) && /(?:説明|お伝え)/.test(n) && isScriptedQuestion(n);
  if (isPickupInspectionScenario() && benefitInvitation && !state.inspectionBookingCancelled && !state.proposedAppointment) {
    // Preserve the customer's stated reason; repetition is not consent.
    if (state.inspectionPickupActive) return handleInspectionPickupBranchReply(text);
    if (state.inspectionPickupPhase || state.inspectionPickupOutcome) return false;
    startInspectionPickupRequest('来店促進に対して引取希望を伝えました。', true);
    return true;
  }

  if (!state.inspectionBookingCancelled && !state.proposedAppointment && !state.inspectionPickupPhase
    && (/(?:今回の)?車検(?:を|は)?お願いできます(?:か|でしょうか)/.test(n)
      || /車検[、。]?(?:ぜひ)?お願いしたいんですが[、。]?よろしかったですか/.test(n))) {
    rememberFutureScriptedAchievements(text, -1);
    state.turn += 1;
    addMessage('customer', 'お願いしたいんですけど、いつできますか？', {audioId:'inspection_asked_availability_customer'});
    renderProgress();
    return true;
  }
  if (!state.inspectionBookingCancelled && state.inspectionPickupActive
    && /お?休み(?:とか)?(?:は|が|って)?(?:あります|ございます|いつ|何曜)/.test(n)
    && isScriptedQuestion(n)) {
    state.turn += 1;
    addMessage('customer', '土日がいいです。', {audioId:'inspection_day_preference_answer'});
    renderProgress();
    return true;
  }
  if (!state.proposedAppointment && !state.inspectionPickupActive && !state.inspectionBookingCancelled
    && asksOpenInspectionDatePreference(inspectionLastQuestionClause(text))) {
    return reply('inspection_day_preference_answer');
  }
  const cancel = /予約(?:は|を)?(?:無し|なし|取り消し|取消|キャンセル)(?:ということで|で|に|を|します|してください|お願いします)/.test(n)
    && !/(?:しない|しません|ではない|ではありません|場合|なら)/.test(n);
  if (cancel) {
    state.inspectionBookingCancelled = true;
    state.proposedAppointment = null;
    state.inspectionAppointmentCandidate = null;
    state.inspectionAppointmentIncomplete = true;
    state.scriptedPartialReplies.inspectionPickupDate = null;
  }
  if (state.inspectionBookingCancelled) {
    state.turn += 1;
    if (isInspectionFinalClosingThanks(text)) {
      state.ended = true;
      addMessage('customer', 'ありがとうございました。', {audioId:'inspection_closed_politely_customer', onCommitted:()=>finishRoleplay({keepCustomerPlayback:true})});
    } else {
      addMessage('customer', '分かりました。', {audioId:'inspection_explained_lock_and_arrival_customer'});
    }
    renderProgress();
    return true;
  }
  // 紹介への了承は、来店や予約の成立とは別に扱う。
  if (state.inspectionPickupActive && /(?:他|ほか|別)のお?店|他店|他店舗/.test(n)
    && /(?:紹介|やってもら|させてもら|さしてもら)/.test(n)
    && isScriptedQuestion(n)) {
    state.turn += 1;
    addMessage('customer', 'お願いします。', {audioId:'inspection_recapped_appointment_customer'});
    renderProgress();
    return true;
  }
  return false;
}

// Acknowledgement and reservation state share one transition, regardless of LLM use.
// Keep date acceptance separate from location; method-only consent is not a booking.
function recordInspectionPickupCommitment(text) {
  if (!isPickupInspectionScenario() || state.inspectionBookingCancelled || state.proposedAppointment
    || !(state.inspectionPickupActive || state.inspectionPickupOutcome === 'pickup')) return false;
  const n = normalizeScriptedText(text);
  if (/(?:できない|できません|未定|ではなく|キャンセル|変更|それとも|または|返却|お届け|届けられ|納車)/.test(n)) return false;
  const question = normalizeScriptedText(inspectionLastQuestionClause(text));
  const pickupVisit = /(?:預かりに|取りに).{0,8}(?:行|伺)|(?:自宅|職場).{0,16}(?:伺|行)/.test(n);
  const visitAfterPickupRequest = state.inspectionPickupActive && state.inspectionPickupPhase !== "reason"
    && !/(?:来店|お越し|店舗|お店|代車)/.test(question)
    && /\d{1,2}時(?:半|\d{1,2}分)?(?:頃|ごろ|ぐらい|くらい)?(?:に)?[、,]?お?伺いしてもよろし/.test(n);
  if (!(pickupVisit || visitAfterPickupRequest)
    || !/(?:よろし(?:い|かった)|お願いします|伺います|伺いさせていただきます|行きます)/.test(n)) return false;
  let evidence = text;
  const previous = state.inspectionAppointmentCandidate;
  // A day without a month may inherit a month only from an accepted pickup date.
  if (!/\d{1,2}月/.test(n) && previous?.pickupAccepted
    && new RegExp(`(?:^|\\D)${previous.day}日`).test(n)) evidence = `${previous.month}月${text}`;
  const proposal = inspectionAppointmentProposalMatch(evidence);
  if (!proposal || inspectionAppointmentBeforeAvailableFrom(evidence)) return false;
  state.inspectionAppointmentCandidate = {...proposal,text:evidence,pickupAccepted:true};
  state.inspectionPickupOutcome = 'pickup';
  const location = /職場/.test(n) ? 'workplace' : /自宅/.test(n) ? 'home' : state.pickupAudioMemory?.location;
  if (location) {
    state.pickupAudioMemory = {...state.pickupAudioMemory,location};
    state.inspectionPickupActive = false;
    state.inspectionPickupPhase = 'resolved';
    markPickupRouteBaseStepsNotApplicable();
    confirmInspectionPickupAppointmentCandidate();
  } else {
    state.inspectionPickupActive = true;
    state.inspectionPickupPhase = 'location';
  }
  return true;
}

function handleInspectionInstructionReply(text) {
  const n = normalizeScriptedText(text);
  const replyWithAudio = id => {
    const item = audioIndex.get(id) || {text:({inspection_thanked_customer_customer:'こちらこそ。',inspection_explained_lock_and_arrival_customer:'分かりました。',inspection_explained_loaner_retry:'代車を用意してもらえますか？',inspection_pickup_still_requested:'今回は引き取りでお願いしたいです。'})[id]};
    rememberFutureScriptedAchievements(text, -1);
    state.turn += 1;
    addMessage('customer', item.text, {audioId:id});
    renderProgress();
    return true;
  };
  if (/^(?:はい[。、]*)?ありがとうございます[。！!]*$/.test(n)) return replyWithAudio('inspection_thanked_customer_customer');
  if (state.inspectionPickupOutcome === "pickup"
    && /(?:来ていただく|来店いただく).{0,12}(?:取りに|引取に|引き取りに)伺う/.test(n)
    && /(?:用意|準備).{0,32}よろしいですか/.test(n)) {
    return replyWithAudio('inspection_explained_lock_and_arrival_customer');
  }
  if (/代わりの出した.*必要(?:ですか|でしょうか)/.test(n)) {
    state.inspectionLoanerRequested = true;
    state.inspectionWaitingMethod = 'loaner';
    return replyWithAudio('inspection_explained_loaner_retry');
  }
  const instruction = /(?:工具|ロックナット|分.{0,4}前|持参|荷室|トランク)/.test(n)
    && /(?:ください|お願いいたします|お願いします|お願いできますか)[。！？?]*$/.test(n);
  if (instruction && !asksCurrentMileage(inspectionLastQuestionClause(text))
    && !asksInspectionVehicleConcerns(inspectionLastQuestionClause(text))) {
    return replyWithAudio(hasInspectionPickupVisitConflict(text)
      ? 'inspection_pickup_still_requested' : 'inspection_explained_lock_and_arrival_customer');
  }
  if (!state.proposedAppointment && state.inspectionPickupActive
    && isInspectionFinalClosingThanks(text) && /(?:本日|失礼)/.test(n)) {
    state.inspectionAppointmentIncomplete = true;
    state.ended = true;
    state.turn += 1;
    addMessage('customer','こちらこそ。',{audioId:'inspection_thanked_customer_customer',onCommitted:()=>finishRoleplay({keepCustomerPlayback:true})});
    return true;
  }

  return false;
}

function handleScriptedStaffReply(text) {
  // 予約の確認後にお礼だけを受けたら、相づちを返さず次の案内を待つ。
  if (state.proposedAppointment && isInspectionAcknowledgementOnlyAfterAppointment(text)) {
    els.speechNote.textContent = "スタッフの案内の続きを待っています。";
    renderProgress();
    continueSpeechInputWithoutCustomerReply("音声入力中です。案内の続きを話してください。");
    return;
  }
  // 来店への取り違えは他の返答候補より先に、一度だけ訂正する。
  if (hasInspectionPickupVisitConflict(text)) {
    const conflictKey = "inspection-pickup-route-conflict";
    const correctionCount = state.questionRepeats[conflictKey] || 0;
    if (correctionCount === 0) {
      state.questionRepeats[conflictKey] = 1;
      state.turn += 1;
      addMessage("customer", "今回は引き取りでお願いしたいです。", {
        audioId: "inspection_pickup_still_requested"
      });
      els.speechNote.textContent = "引取受付済みです。来店案内へ戻らず、引取場所・日時の案内を続けてください。";
      renderProgress();
      return;
    }
    els.speechNote.textContent = "引取受付済みです。同じ訂正を繰り返さず、引取の案内を続けてください。";
    renderProgress();
    continueSpeechInputWithoutCustomerReply("音声入力中です。引取の案内を続けてください。");
    return;
  }

  if (answerInspectionAddressConfirmation(text)) return;
  if (answerInspectionNearbyStore(text)) return;
  if (answerInspectionServiceDismissal(text)) return;
  if (answerInspectionPartialAppointment(text)) return;
  if (answerInspectionTimePreference(text)) return;
  if (answerInspectionFocusedFallback(text)) return;
  if (isPickupInspectionScenario() && state.inspectionPickupOutcome === "visit"
    && !state.proposedAppointment && !state.inspectionBookingCancelled
    && /ご?予約(?:に(?:なって|なり)|を(?:承りました|お取りしました))/.test(normalizeScriptedText(text))) {
    const appointment = inspectionAppointmentProposalMatch(text);
    if (appointment && !inspectionAppointmentBeforeAvailableFrom(text)) {
      state.inspectionAppointmentCandidate = {text, ...appointment};
      confirmInspectionPickupAppointmentCandidate();
    }
  }
  if (handleInspectionInstructionReply(text)) return;

  if (handleInspectionBookingOutcome(text)) return;
  if (answerInspectionServiceDismissal(text)) return;
  const waiting = inspectionStoreWaitingCandidate(text);
  if (waiting) { applyPickupExtra(text, waiting); return; }
  if (applyInspectionSpeechAnalysis(text)) return;
  if (answerInspectionWrongName(text)) return;
  if (answerInspectionPickupChoice(text)) return;
  if (answerInspectionPickupArrangementConfirmation(text)) return;
  if (shouldAnswerInspectionBookingIntent(text)) {
    rememberFutureScriptedAchievements(text, -1);
    const index = scenario.steps.findIndex(step => step.key === "asked_availability");
    if (index >= state.scriptStep) {
      state.scriptStep = index + 1;
      state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
    }
    state.turn += 1;
    addMessage("customer", "お願いしたいんですけど、いつできますか？", {
      audioId: "inspection_asked_availability_customer"
    });
    renderProgress();
    return;
  }
  if (isPickupInspectionScenario()) {
    const pendingAppointment = state.inspectionAppointmentCandidate;
    const recapText = normalizeScriptedText(text);
    if (!state.proposedAppointment && pendingAppointment && hasScriptedAppointmentRecapEvidence(text)
      && !isScriptedQuestion(recapText)
      && (/(?:最後|最終|復唱)/.test(recapText) || /予約/.test(recapText) && /よろしく/.test(recapText))) {
      const recap = inspectionAppointmentProposalMatch(text);
      const mismatch = recap && (Number(recap.month) !== Number(pendingAppointment.month)
        || Number(recap.day) !== Number(pendingAppointment.day) || Number(recap.hour) !== Number(pendingAppointment.hour)
        || recap.minute !== pendingAppointment.minute || !appointmentPeriodsMatch(pendingAppointment, recap));
      if (recap) state.analyses.push({ appointmentRecapCheck: true, dateMismatch: Boolean(mismatch), evidence: [text] });
      if (mismatch) {
        if (!isInspectionFinalClosingThanks(text)) {
          rememberFutureScriptedAchievements(text, -1);
          state.turn += 1;
          addMessage("customer", "はい。", { audioId: "inspection_thanked_customer_retry" });
          renderProgress();
          return;
        }
      }
    }
    const actualQuestion = inspectionLastQuestionClause(text);
    if (!isInspectionFinalClosingThanks(text) && asksInspectionReminderContactDestination(actualQuestion)
      && (!asksInspectionCallTimingPermission(actualQuestion) || /(?:番号|かけている)/.test(actualQuestion))) {
      rememberFutureScriptedAchievements(text, -1);
      if (hasInspectionReminderContactConfirmation(text)) {
        markScriptedStepPassed(scenario.steps.find(item => item.key === "confirmed_reminder_contact"), text);
      }
      state.inspectionReminderContactAnswered = true;
      state.turn += 1;
      addMessage("customer", "この携帯にお願いします。", { audioId: "inspection_confirmed_reminder_contact_customer" });
      renderProgress();
      return;
    }
    if (/(?:お願い事|お願いが|説明).{0,30}(?:よろしい|よろしかった|大丈夫)/.test(normalizeScriptedText(text))
      && isScriptedQuestion(actualQuestion) && !asksCurrentMileage(actualQuestion)
      && !asksInspectionVehicleConcerns(actualQuestion) && !isInspectionFinalClosingThanks(text)) {
      rememberFutureScriptedAchievements(text, -1);
      if (inspectionHighMileage() && inspectionHighMileageLoanerExplained()) {
        state.inspectionWaitingMethod = "loaner";
        state.inspectionLoanerRequested = true;
        state.inspectionLoanerConfirmed = true;
      }
      const candidate = inspectionPickupAppointmentReproposal(text)
        || (!state.proposedAppointment && hasCompleteInspectionAppointmentProposal(text)
          ? { text, ...inspectionAppointmentProposalMatch(text) } : null);
      if (candidate && !inspectionAppointmentBeforeAvailableFrom(candidate.text)) state.inspectionAppointmentCandidate = candidate;
      if (state.inspectionPickupPhase === "resolved") confirmInspectionPickupAppointmentCandidate();
      state.turn += 1;
      addMessage("customer", "大丈夫ですよ。", { audioId: "inspection_confirmed_booking_time_customer" });
      renderProgress();
      return;
    }
    // お礼だけで前の工程の返答を再生しない。次のスタッフ案内を待つ。
    const lastCustomer = state.transcript.filter(item => item.role === "customer").at(-1)?.text;
    if (isInspectionDurationProgressAcknowledgement(text)
      && (/^(?:お願いしたいんですけど、いつできますか？|お願いします。|何時が空いていますか？|何日の予定ですか？)$/.test(lastCustomer || "")
        || state.scriptedPartialReplies.inspectionPickupDate)) {
      continueSpeechInputWithoutCustomerReply("音声入力中です。続けてご案内ください。");
      return;
    }
    const questionText = inspectionLastQuestionClause(text);
    if (!state.proposedAppointment && hasInspectionAppointmentProposalEvidence(text)
      && !asksCurrentMileage(questionText) && !asksInspectionVehicleConcerns(questionText)
      && !asksInspectionLoanerNeed(questionText) && !hasExplicitBookingContinuationConfirmation(text)
      && !(hasInspectionAvailableFromInformation(text) && hasInspectionAvailabilityRequest(questionText)
        && !/\d{1,2}時(?!間)/.test(normalizeScriptedText(text)))) {
      const dates = inspectionAppointmentDateCandidates(text);
      const hasTime = /\d{1,2}時(?!間)/.test(normalizeScriptedText(text));
      if (dates.length === 1 && !hasTime) {
        const dateText = `${dates[0].month}月${dates[0].day}日`;
        const previous = state.scriptedPartialReplies.inspectionPickupDate?.text;
        state.scriptedPartialReplies.inspectionPickupDate = { text: dateText };
        rememberFutureScriptedAchievements(text, -1);
        state.turn += 1;
        addMessage("customer", previous === dateText ? "はい。" : "何時が空いていますか？", {
          audioId: previous === dateText ? "inspection_thanked_customer_retry" : "inspection_appointment_time_missing_retry"
        });
        renderProgress();
        return;
      }
      if (!dates.length && hasTime && state.scriptedPartialReplies.inspectionPickupDate) {
        text = `${state.scriptedPartialReplies.inspectionPickupDate.text} ${text}`;
        const proposal = inspectionAppointmentProposalMatch(text);
        if (proposal && !state.inspectionPickupPhase && !state.inspectionPickupActive
          && !inspectionAppointmentBeforeAvailableFrom(text)) {
          // 日付に続く時刻は明確に了承する。受付方法の相談は完了扱いにしない。
          state.inspectionAppointmentCandidate = { text, ...proposal };
          rememberFutureScriptedAchievements(text, -1);
          state.turn += 1;
          addMessage("customer", "では、その時間でお願いします。", {
            audioId: "inspection_appointment_single_time_customer"
          });
          renderProgress();
          return;
        }
      }
    }
    const question = inspectionLastQuestionClause(text);
    const normalized = normalizeScriptedText(text);
    const permission = hasExplicitBookingContinuationConfirmation(text)
      || asksInspectionCallTimingPermission(question);
    const aftercare = /(?:車検証|自賠責|納税証明|荷室|荷物|空荷|ロックナット)/.test(normalized);
    // 先に提示済みの日時を、当日案内や最終確認へ進んだ時点で引き継ぐ。
    // 引取相談が進行中の場合は、受付方法を勝手に確定しない。
    if (state.inspectionAppointmentCandidate && !state.proposedAppointment
      && (aftercare || /(?:最後|最終|復唱|確認させて)/.test(normalized) && hasScriptedAppointmentRecapEvidence(text)
        || isInspectionFinalClosingThanks(text))) {
      confirmInspectionPickupAppointmentCandidate(true);
      if (!state.proposedAppointment && isInspectionFinalClosingThanks(text)) {
        // 日時候補はあるが引取受付が未解決。日時を再質問せず未確定として採点する。
        state.inspectionAppointmentIncomplete = true;
      }
    }
    if (inspectionHighMileage() && inspectionHighMileageLoanerExplained()) {
      state.inspectionWaitingMethod = "loaner";
      state.inspectionLoanerRequested = true;
      state.inspectionLoanerConfirmed = true;
    }
    if (permission && !asksCurrentMileage(question) && !asksInspectionVehicleConcerns(question)
      && !isInspectionFinalClosingThanks(text)) {
      const candidate = inspectionPickupAppointmentReproposal(text)
        || (!state.proposedAppointment && hasCompleteInspectionAppointmentProposal(text)
          ? { text, ...inspectionAppointmentProposalMatch(text) } : null);
      if (candidate && !inspectionAppointmentBeforeAvailableFrom(candidate.text)) state.inspectionAppointmentCandidate = candidate;
      if (state.inspectionPickupPhase === "resolved") confirmInspectionPickupAppointmentCandidate();
      rememberFutureScriptedAchievements(text, -1);
      state.turn += 1;
      addMessage("customer", "大丈夫ですよ。", { audioId: "inspection_confirmed_booking_time_customer" });
      renderProgress();
      return;
    }
  }
  // 日付の食い違いは会話中に訂正せず、最後の復唱を採点する。
  if (state.proposedAppointment && hasScriptedAppointmentRecapEvidence(text)
    && !inspectionPickupAppointmentReproposal(text)) {
    state.analyses.push({ appointmentRecapCheck: true,
      dateMismatch: inspectionAppointmentContradicts(text), evidence: [text] });
  }

  if (inspectionHighMileage() && state.inspectionPickupPhase && !isInspectionFinalClosingThanks(text)) {
    if (asksCurrentMileage(inspectionLastQuestionClause(text))) {
      const mileage = inspectionMileageReply();
      addMessage("customer", mileage.text, { audioId: mileage.audioId });
      return;
    }
    if (asksInspectionWaitingMethodConfirmation(inspectionLastQuestionClause(text))) {
      state.inspectionWaitingMethod = "loaner";
      state.inspectionLoanerRequested = true;
      addMessage("customer", "代車を用意してもらえますか？", { audioId: "inspection_explained_loaner_retry" });
      return;
    }
  }
  const startingScriptStep = state.scriptStep;
  const step = scenario.steps[state.scriptStep];
  if (!step) {
    if (isInspectionFinalClosingThanks(text)) {
      finishRoleplay();
      return;
    }
    const closingIndex = scenario.steps.findIndex((item) => item.key === "closed_politely");
    if (closingIndex >= 0) {
      state.scriptStep = closingIndex;
      state.currentState = scenario.steps[closingIndex].state;
      state.inspectionClosingPending = true;
      state.ended = false;
      handleScriptedStaffReply(text);
      return;
    }
    return;
  }

  const decisionText = inspectionLastQuestionClause(text);
  // 説明と質問が一つの音声認識結果に連結された場合でも、最後の質問節と
  // 発話全体の両方を確認し、前半の「代車をご用意します」より
  // 後半の「気になるところはありますか」への返答を優先する。
  const asksVehicleConcernsQuestion = asksInspectionVehicleConcerns(decisionText)
    || asksInspectionVehicleConcerns(text);

  // 具体的な予約日時が確定済みなら、最終の「ありがとうございました」を
  // 連絡先確認などすべての個別判定より先に処理して確実に終話する。
  if (
    (state.proposedAppointment || state.inspectionAppointmentIncomplete)
    && isInspectionFinalClosingThanks(text)
  ) {
    const closingStep = scenario.steps.find((candidate) => candidate.key === "closed_politely");
    markScriptedStepPassed(closingStep, text);
    state.scriptStep = scenario.steps.length;
    state.ended = true;
    state.turn += 1;
    addMessage("customer", closingStep?.customerResponse || "ありがとうございました。", {
      audioId: "inspection_closed_politely_customer",
      onCommitted: () => finishRoleplay({ keepCustomerPlayback: true })
    });
    renderProgress();
    return;
  }

  // 登録済みの作業可能日より前の具体的な日時は予約として確定しない。
  // 音声認識の月違いにも同じ日時承諾を返さず、既存の日時確認音声で
  // 日付だけを一度確認する。作業可能日以降の既存予約処理は変更しない。
  if (
    isPickupInspectionScenario()
    && !state.proposedAppointment
    && inspectionAppointmentBeforeAvailableFrom(text)
  ) {
    state.turn += 1;
    addMessage("customer", "何日の予定ですか？", {
      audioId: "inspection_appointment_date_missing_retry"
    });
    els.speechNote.textContent = `${scenario.availableFrom}より前の日付は予約できません。作業可能日以降の具体的な日時を案内してください。`;
    renderProgress();
    return;
  }

  // 相談中の日時も候補として保持する。受付方法が決まるまでは予約確定にしない。
  if (isPickupInspectionScenario()) {
    const candidate = inspectionPickupAppointmentReproposal(text)
      || (!state.proposedAppointment && hasCompleteInspectionAppointmentProposal(text)
        ? { text, ...inspectionAppointmentProposalMatch(text) } : null);
    if (candidate && !inspectionAppointmentBeforeAvailableFrom(candidate.text)) {
      state.inspectionAppointmentCandidate = candidate;
    }
  }
  if (isPickupInspectionScenario() && asksInspectionLoanerNeed(text)
    && /(?:外出|必要|用意|準備|手配)/.test(decisionText) && !asksInspectionVehicleConcerns(decisionText)
    && !asksCurrentMileage(decisionText) && !asksInspectionCallTimingPermission(decisionText)
    && handleInspectionPickupPriorityReply(text, text, true)) return;
  if (handleInspectionPickupPreparation(text, decisionText)) return;

  // 引取納車の応用分岐は新シナリオでのみ有効。既存の車検誘致には影響させない。
  if (isPickupInspectionScenario() && handleInspectionPickupPriorityReply(text, decisionText, true)) return;
  if (handleInspectionPickupBranchReply(text)) {
    if (state.inspectionPickupPhase === "resolved") confirmInspectionPickupAppointmentCandidate();
    return;
  }
  if (isPickupInspectionScenario() && handleInspectionPickupPriorityReply(text, decisionText)) return;

  if (isPickupInspectionScenario() && state.inspectionPickupActive) {
    const normalized = normalizeScriptedText(text);
    const aftercare = /(?:車検証|自賠責|納税証明|荷室|荷物|空荷|ロックナット)/.test(normalized);
    if (aftercare && !hasInspectionPickupVisitConflict(text)
      && !asksInspectionVehicleConcerns(decisionText) && !asksInspectionLoanerNeed(decisionText)) {
      rememberFutureScriptedAchievements(text, -1);
      state.turn += 1;
      addMessage("customer", "分かりました。", { audioId: "inspection_explained_lock_and_arrival_customer" });
      renderProgress();
      return;
    }
    if (state.inspectionPickupPhase === "proposal" && /(?:店内|お待ち|待っていただ)/.test(normalized)
      && !inspectionPickupProposalEvidence(text, state.inspectionPickupReason).alternative) {
      const reason = inspectionPickupReasons.find(item => item.key === state.inspectionPickupReason);
      if (reason) {
        rememberFutureScriptedAchievements(text, -1);
        state.turn += 1;
        addMessage("customer", reason.text, { audioId: reason.audioId });
        renderProgress();
        return;
      }
    }
  }

  if (isPickupInspectionScenario() && state.inspectionPickupActive
    && /(?:最後|最終|復唱|確認させて)/.test(normalizeScriptedText(text))
    && hasScriptedAppointmentRecapEvidence(text)) {
    // 未解決の来店・引取相談を最終復唱だけで確定しない。会話は遮らない。
    rememberFutureScriptedAchievements(text, -1);
    state.inspectionAppointmentIncomplete = true;
    state.turn += 1;
    addMessage("customer", "はい。", { audioId: "inspection_thanked_customer_retry" });
    renderProgress();
    return;
  }

  // 発話途中や周囲のノイズは、確認済み・未確認の判定や減点回数へ加えない。
  // 短い相づちを返した後も現在工程を保持し、MP3終了後にマイクを自動再開する。
  if (
    (isInspectionIncompleteOrNoiseUtterance(text) && !asksInspectionLoanerNeed(text))
    || isInspectionGuidancePrefaceOrIncompleteFragment(text)
  ) {
    if (!isInspectionOperationalNoiseUtterance(text)) {
      const fragmentKey = state.proposedAppointment
        ? inspectionSplitGuidanceFragmentKey(text) || step.key
        : step.key;
      const previousFragment = state.scriptedPartialReplies[fragmentKey]?.text || "";
      state.scriptedPartialReplies[fragmentKey] = {
        text: `${previousFragment} ${text}`.trim(),
        missingDetail: "incompleteSpeech"
      };
    }
    state.turn += 1;
    addMessage("customer", "はい。", {
      audioId: "inspection_thanked_customer_retry"
    });
    els.speechNote.textContent = `相づちのみです。未確認項目「${step.label || step.key}」の説明・確認を続けてください。`;
    renderProgress();
    return;
  }

  // 車検案内と予約意思確認をまとめた模範フローでは、お客様の「お願いします。」に
  // スタッフが「ありがとうございます。」と応じた後、お客様から自然に作業時間を尋ねる。
  // この1ターンは案内不足の聞き返しではないため、減点対象から除外する。
  const naturalDurationProgression = Boolean(
    state.inspectionDurationProgressionPending
    && step.key === "explained_duration_and_wait"
    && isInspectionDurationProgressAcknowledgement(text)
  );
  state.inspectionDurationProgressionPending = false;

  const expiryStep = scenario.steps.find((item) => item.key === "explained_available_period");
  const configuredExpiryDate = normalizeScriptedText(scenario.expiryDate || "");
  if (expiryStep && configuredExpiryDate && normalizeScriptedText(text).includes(configuredExpiryDate)) {
    state.inspectionExpiryEvidence = text;
  }

  // 現在工程より後の案内も会話全体の確認済み項目として記憶する。
  // 後工程へ到達した際に、すでに聞いた内容を再質問しないための記録であり、
  // この時点で会話順序を強制的に進めるものではない。
  rememberFutureScriptedAchievements(text, state.scriptStep);

  // 走行距離・作業時間などを案内し忘れても、スタッフが予約日時・予約手続き・
  // 来店時の待ち方へ進もうとした時点で、引取相談を一度だけ開始する。
  // 不足項目は達成扱いにせず、そのまま終話後の採点へ残す。
  if (shouldStartInspectionPickupFallback(text, step)) {
    startInspectionPickupRequest(
      "未確認項目は採点へ残し、引取納車の相談を開始しました。引取希望の理由を確認してください。"
    );
    return;
  }

  // 「今お電話よろしいですか」のような通話可否は、現在の採点工程に
  // 関係なく実際の質問へ明確に回答する。
  if (
    (asksInspectionCallTimingPermission(decisionText)
      || /(?:お?電話|お話).{0,12}(?:よろしい|よろしかった|大丈夫)/.test(normalizeScriptedText(decisionText))
        && asksInspectionCallTimingPermission(text))
    && !hasInspectionAppointmentProposalEvidence(text)
  ) {
    // 車検案内など現在工程の説明と通話可否確認が同じ発話に含まれる場合、
    // 「大丈夫ですよ」と答えても説明済みの工程を失わない。
    const completedCurrentStep = scriptedStepMatches(text, step)
      || (step.key === "thanked_customer" && hasCourtesyExpression(text));
    if (completedCurrentStep) {
      markScriptedStepPassed(step, text);
      state.scriptStep += 1;
      while (
        state.scriptStep < scenario.steps.length
        && state.analyses.some((item) =>
          item.stepKey === scenario.steps[state.scriptStep].key && item.passed
        )
      ) {
        state.scriptStep += 1;
      }
      state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
    }
    state.turn += 1;
    addMessage("customer", "大丈夫ですよ。", {
      audioId: "inspection_confirmed_booking_time_customer"
    });
    els.speechNote.textContent = "通話可能であることを回答しました。現在の会話位置から続けてください。";
    renderProgress();
    return;
  }

  // 平日・土日・曜日の希望を尋ねられた場合は、現在工程の不足確認より
  // 実際の質問への回答を優先する。満了日が未案内でも期限を聞き返さず、
  // 未達項目は採点へ残して会話を進める。
  const dayPreferenceAvailabilityIndex = scenario.steps.findIndex(
    (candidate) => candidate.key === "asked_availability"
  );
  if (!state.proposedAppointment && asksInspectionDayPreference(normalizeScriptedText(decisionText))) {
    const dayPreferenceReplyKey = "inspection-day-preference-answer";
    if (state.questionRepeats[dayPreferenceReplyKey]) {
      els.speechNote.textContent = "土日希望は回答済みです。具体的な月日と時刻の案内を続けてください。";
      continueSpeechInputWithoutCustomerReply("音声入力中です。具体的な日時を案内してください。");
      return;
    }
    state.questionRepeats[dayPreferenceReplyKey] = 1;
    if (dayPreferenceAvailabilityIndex > state.scriptStep) {
      recordSkippedScriptedSteps(
        text,
        state.scriptStep,
        dayPreferenceAvailabilityIndex,
        "曜日希望の質問への回答を優先"
      );
    }
    const availabilityStep = scenario.steps[dayPreferenceAvailabilityIndex];
    markScriptedStepPassed(availabilityStep, text);
    if (dayPreferenceAvailabilityIndex >= state.scriptStep) {
      state.scriptStep = dayPreferenceAvailabilityIndex + 1;
      state.currentState = scenario.steps[state.scriptStep].state;
    }
    state.turn += 1;
    addMessage("customer", "土日がいいです。", {
      audioId: "inspection_day_preference_answer"
    });
    els.speechNote.textContent = "曜日希望へ回答しました。未確認項目へ戻らず会話を続けてください。";
    renderProgress();
    return;
  }

  // 前工程と同じ発話内で実際の都合・希望日を尋ねられた場合は、
  // お礼など前半項目の定型返答より、最後に尋ねられた質問への回答を優先する。
  const availabilityStepIndex = scenario.steps.findIndex(
    (candidate) => candidate.key === "asked_availability"
  );
  const asksGeneralInspectionAvailability = hasInspectionAvailabilityRequest(decisionText)
    && !hasDirectInspectionBookingInvitation(decisionText)
    && !hasInspectionAppointmentProposalEvidence(text);
  if (
    !state.proposedAppointment
    && availabilityStepIndex >= 0
    && asksGeneralInspectionAvailability
  ) {
    if (availabilityStepIndex > state.scriptStep) {
      recordSkippedScriptedSteps(text, state.scriptStep, availabilityStepIndex, "お客様の都合確認を優先");
    }
    const availabilityStep = scenario.steps[availabilityStepIndex];
    markScriptedStepPassed(availabilityStep, text);
    // 都合確認が遅れて行われた場合は現在工程を後戻りさせない。
    // 現在工程または前倒しの質問なら、都合確認の次工程へ進める。
    if (availabilityStepIndex >= state.scriptStep) {
      state.scriptStep = availabilityStepIndex + 1;
      state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
    }
    const availabilityReplyKey = "inspection-general-availability-answer";
    if ((state.questionRepeats[availabilityReplyKey] || 0) > 0) {
      els.speechNote.textContent = "お客様の予約希望は回答済みです。同じ返答を繰り返さず、具体的な日時の提示を待っています。";
      renderProgress();
      continueSpeechInputWithoutCustomerReply("音声入力中です。具体的な入庫日と時刻を案内してください。");
      return;
    }
    const asksExistingPlan = /車検.*(?:予定|決まり|決まって)/.test(normalizeScriptedText(text));
    const postcardAlreadyMentioned = state.transcript.some((message) =>
      message.role === "customer"
      && normalizeScriptedText(message.text).includes("案内のはがきが来ていましたよ")
    );
    const availabilityReply = customerQuestionTurn(availabilityReplyKey, [{
      text: asksExistingPlan && !postcardAlreadyMentioned
        ? "案内のはがきが来ていましたよ。"
        : "お願いしたいんですけど、いつできますか？",
      audioId: asksExistingPlan && !postcardAlreadyMentioned
        ? "inspection_explained_inspection_notice_customer"
        : "inspection_asked_availability_customer"
    }]);
    state.turn += 1;
    addMessage("customer", availabilityReply.text, {
      audioId: availabilityReply.audioId
    });
    els.speechNote.textContent = "お客様の都合確認へ回答しました。車検満了日と入庫可能日を案内してください。";
    renderProgress();
    return;
  }

  // 「代車は必要ですか」「代車はお使いになりますか」のように利用希望を
  // 直接尋ねられた場合は、「はい」ではなく明確に「お願いします。」と答える。
  // 最初に店内待ちが確定済みなら、後から代車へ変更せず最初の待ち方を維持する。
  // この希望は会話状態へ保存し、後続の「ご用意します」で代車手配を確定する。
  if (asksInspectionLoanerNeed(decisionText) || asksInspectionLoanerNeed(text)) {
    if (state.inspectionWaitingMethod === "store") {
      state.turn += 1;
      addMessage("customer", "待っています。", {
        audioId: "inspection_confirmed_waiting_customer"
      });
      els.speechNote.textContent = "店内で待つことが確定済みです。最初に確認した待ち方を維持します。";
      renderProgress();
      return;
    }
    state.inspectionWaitingMethod = state.inspectionWaitingMethod || "loaner";
    state.inspectionLoanerRequested = true;
    const waitingStep = scenario.steps.find((candidate) => candidate.key === "confirmed_waiting");
    markScriptedStepPassed(waitingStep, "お客様が代車利用を希望");
    state.turn += 1;
    const preparationOffer = /(?:用意|準備|手配).*(?:ますか|ましょうか|でしょうか)/.test(normalizeScriptedText(text))
      && !/(?:用意|準備|手配)できます/.test(normalizeScriptedText(text));
    addMessage("customer", preparationOffer ? "代車を用意してもらえますか？" : "お願いします。", {
      audioId: preparationOffer ? "inspection_explained_loaner_retry" : "inspection_booking_invitation_accept_customer"
    });
    els.speechNote.textContent = "代車の利用希望を記憶しました。代車を用意できることを案内してください。";
    renderProgress();
    return;
  }

  // お客様が代車を希望した後の「代車をご用意します」は、工程の位置に
  // かかわらず手配承諾として記憶し、曖昧な「はい」ではなく「お願いします」と返す。
  if (
    (state.inspectionLoanerRequested || state.inspectionLoanerConfirmed)
    && hasInspectionLoanerConfirmation(text, true)
    && !asksVehicleConcernsQuestion
    && !hasInspectionAppointmentProposalEvidence(text)
    && !hasScriptedAppointmentRecapEvidence(text)
  ) {
    state.inspectionLoanerConfirmed = true;
    const loanerStep = scenario.steps.find((candidate) => candidate.key === "explained_loaner");
    const waitingStep = scenario.steps.find((candidate) => candidate.key === "confirmed_waiting");
    if (loanerStep) markScriptedStepPassed(loanerStep, text);
    if (waitingStep) {
      markScriptedStepPassed(
        waitingStep,
        "お客様の代車希望とスタッフの手配承諾で待ち方を確認済み"
      );
    }
    state.turn += 1;
    addMessage("customer", "お願いします。", {
      audioId: "inspection_booking_invitation_accept_customer"
    });
    els.speechNote.textContent = "代車の手配承諾を確認しました。現在の会話位置から続けてください。";
    renderProgress();
    return;
  }

  // 代車利用が先に確定している場合、後から店内待ちを尋ねられても
  // 両方を肯定せず、確定済みの代車希望を明確に返す。
  if (
    state.inspectionWaitingMethod === "loaner"
    && asksInspectionWaitingMethodConfirmation(decisionText)
    && !asksInspectionLoanerNeed(decisionText)
  ) {
    state.turn += 1;
    addMessage("customer", "お願いします。", {
      audioId: "inspection_booking_invitation_accept_customer"
    });
    els.speechNote.textContent = "代車利用が確定済みです。店内待ちへ変更せず、現在の会話位置から続けてください。";
    renderProgress();
    return;
  }

  // 店内待ちが先に確定しているのに代車手配を案内された場合も、
  // 曖昧に了承せず、不要であることを明確にして矛盾を防ぐ。
  if (
    state.inspectionWaitingMethod === "store"
    && hasInspectionLoanerConfirmation(text)
    && !asksVehicleConcernsQuestion
  ) {
    state.turn += 1;
    addMessage("customer", "待っています。", {
      audioId: "inspection_confirmed_waiting_customer"
    });
    els.speechNote.textContent = "店内待ちが確定済みのため、代車手配は受け付けていません。";
    renderProgress();
    return;
  }

  // 「不明点等はございますか」は採点工程の質問ではなく、お客様側の質問有無確認。
  // 単独の「はい。」で質問があるような矛盾を作らず、現在工程を保持して回答する。
  if (asksInspectionForCustomerQuestions(decisionText)) {
    state.turn += 1;
    addMessage("customer", "そのほかは大丈夫です。", {
      audioId: "inspection_additional_service_none_customer"
    });
    els.speechNote.textContent = "お客様からの不明点はありません。現在の会話位置から続けてください。";
    renderProgress();
    return;
  }

  // オイル交換の希望を直接尋ねられた場合は、現在の工程や質問順に左右されず、
  // 「はい」ではなく具体的な追加作業希望を返す。
  // 音声認識が「オイル交換や。追加の作業などはございますか」のように
  // 途中へ句点を入れても、最後の疑問節だけでなく発話全体から希望確認を拾う。
  if (!hasInspectionOilChangeRequest() && asksInspectionOilChangeOffer(text)) {
    const concernStep = scenario.steps.find((candidate) => candidate.key === "asked_vehicle_concerns");
    if (concernStep) markScriptedStepPassed(concernStep, text);
    state.turn += 1;
    addMessage("customer", "オイル交換もお願いしたいです。", {
      audioId: "inspection_asked_vehicle_concerns_customer"
    });
    els.speechNote.textContent = "オイル交換の希望を受け付けました。現在の会話位置から続けてください。";
    renderProgress();
    return;
  }

  // 走行距離は作業時間を判断するための質問なので、予約日時の確定後など
  // どの工程で尋ねられても実際の質問を優先して回答する。お客様がすでに
  // 作業時間を質問済みなら距離だけを答え、未質問なら続けて時間も尋ねる。
  if (asksCurrentMileage(decisionText)) {
    state.inspectionMileageAsked = true;
    if (step.key === "explained_duration_and_wait") {
      state.scriptedPartialReplies[step.key] = {
        text: combinedScriptedReply(text, step),
        missingDetail: "mileageAnswered"
      };
    }
    // お客様が時間を質問済みの場合だけでなく、スタッフが先に90分などを
    // 説明済みの場合も、同じ時間質問を重ねず走行距離だけを回答する。
    // 採点条件は scriptedStepMatches 側で従来どおり判定するため変更しない。
    const durationAlreadyExplained = state.transcript.some((message) =>
      message.role === "staff" && hasSupportedInspectionDuration(message.text)
    ) || hasSupportedInspectionDuration(text);
    const askedDurationAlready = state.inspectionDurationQuestionAsked || durationAlreadyExplained;
    const customerReply = askedDurationAlready
      ? {
          text: "今、3万キロくらいです。",
          audioId: "inspection_current_mileage_customer"
        }
      : {
          text: "今、3万キロくらいです。どれくらい時間がかかるのですか？",
          audioId: "inspection_current_mileage_and_duration_customer"
        };
    state.turn += 1;
    addMessage("customer", customerReply.text, { audioId: customerReply.audioId });
    els.speechNote.textContent = "走行距離は約3万kmです。続けて、作業時間と店内で待てるかをご案内ください。";
    renderProgress();
    return;
  }

  // 車両状態の質問は、工程順にかかわらず質問語を優先して回答する。
  // 一度オイル交換を希望済みなら、同じ希望を繰り返さず他は問題ないと答える。
  if (asksVehicleConcernsQuestion) {
    const concernStep = scenario.steps.find((candidate) => candidate.key === "asked_vehicle_concerns");
    if (concernStep) markScriptedStepPassed(concernStep, text);
    const concernReply = hasInspectionOilChangeRequest()
      ? {
          text: "そのほかは大丈夫です。",
          audioId: "inspection_additional_service_none_customer"
        }
      : {
          text: "オイル交換もお願いしたいです。",
          audioId: "inspection_asked_vehicle_concerns_customer"
        };
    state.turn += 1;
    addMessage("customer", concernReply.text, { audioId: concernReply.audioId });
    els.speechNote.textContent = "車両状態の質問へ回答しました。未確認項目へ戻らず会話を続けてください。";
    renderProgress();
    return;
  }

  // 「その他特別なければ、90分程度です。お待ちになりますか？」のように、
  // 前半へ追加作業の説明があっても、返答は最後の待ち方質問を優先する。
  // 採点証拠は上のrememberFutureScriptedAchievementsで発話全文から保持する。
  if (
    !state.inspectionWaitingMethod
    && asksInspectionWaitingMethodConfirmation(decisionText)
    && !asksInspectionLoanerNeed(decisionText)
  ) {
    state.inspectionWaitingMethod = "loaner";
    state.inspectionLoanerRequested = true;
    const waitingStep = scenario.steps.find((candidate) => candidate.key === "confirmed_waiting");
    markScriptedStepPassed(waitingStep, "お客様が外出の可能性を伝えて代車利用を希望");
    state.turn += 1;
    addMessage("customer", "出かける可能性があるので、一応代車を用意してほしいんですが、できますか？", {
      audioId: "inspection_waiting_followup_loaner_request"
    });
    els.speechNote.textContent = "最後の店内待ち確認へ回答しました。代車を用意できるか案内してください。";
    renderProgress();
    return;
  }

  // 工程順が前後していても、走行距離確認後に作業時間だけが案内された場合は、
  // 中立の「はい。」ではなく不足している店内待ちだけを一度確認する。
  // すでに同じ確認をした後は質問を繰り返さず、マイクを継続する。
  const durationOnlyWithoutWaiting = state.inspectionMileageAsked
    && !state.proposedAppointment
    && hasSupportedInspectionDuration(text)
    && !/(?:待|店内)/.test(normalizeScriptedText(text));
  if (durationOnlyWithoutWaiting && step.key !== "explained_duration_and_wait") {
    const retryKey = "inspection-retry:explained_duration_and_wait:waiting";
    const durationStep = scenario.steps.find(
      (candidate) => candidate.key === "explained_duration_and_wait"
    );
    const priorEvidence = state.scriptedPartialReplies[durationStep?.key]?.text || "";
    if (durationStep) {
      state.scriptedPartialReplies[durationStep.key] = {
        text: `${priorEvidence} ${text}`.trim(),
        missingDetail: "waiting"
      };
    }
    if ((state.questionRepeats[retryKey] || 0) > 0) {
      els.speechNote.textContent = "店内待ちは一度確認済みです。同じ質問を繰り返さず、会話の続きを待っています。";
      renderProgress();
      continueSpeechInputWithoutCustomerReply("音声入力中です。会話の続きを話してください。");
      return;
    }
    const waitingQuestion = customerQuestionTurn(retryKey, [{
      text: "お店で待つことはできますか？",
      audioId: "inspection_duration_wait_missing_retry"
    }]);
    state.turn += 1;
    addMessage("customer", waitingQuestion.text, {
      audioId: waitingQuestion.audioId
    });
    els.speechNote.textContent = "作業時間は確認できました。店内で待てるかを案内してください。";
    renderProgress();
    return;
  }

  // 現在の携帯・電話番号を連絡先としてよいか尋ねられた場合は、3日前の案内が
  // 同じ発話や過去発話にあるかを問わず、質問自体へ明確に回答する。ただし、
  // 3日前の案内がない場合は返答だけを行い、採点項目は未達のまま保持する。
  if (asksInspectionReminderContactDestination(decisionText)) {
    const hasCompleteReminderConfirmation = hasInspectionReminderContactConfirmation(text);
    if (hasCompleteReminderConfirmation) {
      const reminderStepIndex = scenario.steps.findIndex(
        (candidate) => candidate.key === "confirmed_reminder_contact"
      );
      const reminderStep = scenario.steps[reminderStepIndex];
      markScriptedStepPassed(reminderStep, text);
      if (reminderStepIndex === state.scriptStep) {
        state.scriptStep += 1;
        state.currentState = scenario.steps[state.scriptStep]?.state || "CLOSING";
      }
    }
    if (state.inspectionReminderContactAnswered) {
      els.speechNote.textContent = hasCompleteReminderConfirmation
        ? "3日前の連絡先は確認済みです。予約復唱または終話へ進めてください。"
        : "連絡先は回答済みです。現在の会話位置から続けてください。";
      renderProgress();
      continueSpeechInputWithoutCustomerReply("音声入力中です。会話の続きを話してください。");
      return;
    }
    state.inspectionReminderContactAnswered = true;
    state.turn += 1;
    addMessage("customer", "この携帯にお願いします。", {
      audioId: "inspection_confirmed_reminder_contact_customer"
    });
    els.speechNote.textContent = hasCompleteReminderConfirmation
      ? "3日前の確認連絡は、現在おかけの携帯への連絡で確認しました。"
      : "現在おかけの携帯を連絡先として回答しました。3日前の確認連絡は未達のままです。";
    renderProgress();
    return;
  }

  // 予約を先に確定して作業時間工程を通過した後でも、会話全体に証拠が
  // そろえば走行距離・作業時間・店内待ちを採点へ回収する。
  const durationStepIndex = scenario.steps.findIndex(
    (item) => item.key === "explained_duration_and_wait"
  );
  const durationStep = scenario.steps[durationStepIndex];
  if (
    durationStep
    && durationStepIndex < state.scriptStep
    && !state.analyses.some((item) => item.stepKey === durationStep.key && item.passed)
    && scriptedStepMatches(text, durationStep)
  ) {
    markScriptedStepPassed(durationStep, text);
  }

  // 予約日時を確定した後に同じ日時を再提示されても、過去工程へ戻らず
  // 確定済みの予約を維持する。異なる日時が提示された場合も自動変更しない。
  if (
    state.proposedAppointment
    && hasInspectionAppointmentProposalEvidence(text)
    && !hasScriptedAppointmentRecapEvidence(text)
    // 音声認識が複数発話を一つに結合した場合は、日時再提示より
    // 最後に尋ねられた店内待ち・代車の質問への具体的な返答を優先する。
    && !asksInspectionWaitingMethodConfirmation(decisionText)
    && !asksInspectionLoanerNeed(decisionText)
  ) {
    const sameAppointment = confirmedInspectionAppointmentMatches(text);
    state.turn += 1;
    addMessage("customer", "はい。", {
      audioId: "inspection_thanked_customer_retry"
    });
    if (sameAppointment) {
      els.speechNote.textContent = "予約日時は確認済みです。相づち後、予約後の案内を続けてください。";
      renderProgress();
      return;
    }
    els.speechNote.textContent = "予約日時は確定済みです。確定日時は変更せず、相づち後に当日の案内へ進めてください。";
    renderProgress();
    return;
  }

  // 予約確定後、すでに達成済みの本人確認・名乗り・用件案内を再度話しても、
  // AIお客様は新しい会話として応答しない。採点済みの証拠は保持し、マイクだけ再開する。
  const repeatedCoreStep = repeatedInspectionCoreStepAfterAppointment(text);
  if (repeatedCoreStep) {
    els.speechNote.textContent = "予約確定前の確認項目は達成済みです。前工程へ戻らず、会話の続きを話してください。";
    renderProgress();
    continueSpeechInputWithoutCustomerReply("音声入力中です。予約後の案内を続けてください。");
    return;
  }

  // 名乗りを先に済ませた後で本人確認へ戻るなど、冒頭2項目の順序が入れ替わっても
  // 実際に確認できた内容を採点へ反映し、現在工程の「ご用件は何ですか？」へ誤分岐しない。
  const recoveredOpeningStep = recoverEarlierInspectionOpeningStep(text, state.scriptStep);
  if (recoveredOpeningStep) {
    state.turn += 1;
    addMessage("customer", recoveredOpeningStep.customerResponse, {
      audioId: `inspection_${recoveredOpeningStep.key}_customer`
    });
    els.speechNote.textContent = recoveredOpeningStep.key === "introduced_self"
      ? "店舗名・担当者名の名乗りを確認しました。続けて会話を進めてください。"
      : "お客様のお名前を確認できました。続けて会話を進めてください。";
    renderProgress();
    return;
  }

  // 日時確定後に同じ日程・都合を尋ね直されても、過去工程へ戻ったり
  // 一語の「はい」だけで曖昧に答えたりしない。確定済みの予約を維持する。
  if (state.proposedAppointment && asksInspectionAvailabilityAgainAfterAppointment(decisionText)) {
    state.turn += 1;
    addMessage("customer", "お願いします。", {
      audioId: "inspection_booking_invitation_accept_customer"
    });
    els.speechNote.textContent = "予約日時は確定済みです。日時を再確認せず、当日の案内へ進めてください。";
    renderProgress();
    return;
  }

  // スタッフの案内順が前後して、現在位置より前の未達項目を後から説明した場合も、
  // 会話全体からその項目を回収する。現在工程は後戻りさせず、実際に説明された
  // 内容へ自然に返答してから現在位置の続きを待つ。
  const recoveredEarlierStep = recoverEarlierInspectionStep(text, state.scriptStep);
  if (recoveredEarlierStep) {
    state.turn += 1;
    const recoveredEarlierIndex = scenario.steps.findIndex(
      (candidate) => candidate.key === recoveredEarlierStep.key
    );
    const appointmentIndexForRecovery = scenario.steps.findIndex(
      (candidate) => candidate.key === "proposed_appointment"
    );
    const recoveredCoreStepAfterAppointment = Boolean(
      state.proposedAppointment
      && recoveredEarlierIndex >= 0
      && recoveredEarlierIndex < appointmentIndexForRecovery
    );
    const recoveredBookingTimeConfirmation = recoveredEarlierStep.key === "confirmed_booking_time";
    const loanerAlreadyChosen = recoveredEarlierStep.key === "confirmed_waiting"
      && state.inspectionLoanerConfirmed;
    addMessage("customer", recoveredBookingTimeConfirmation
      ? "大丈夫ですよ。"
      : recoveredCoreStepAfterAppointment
        ? "はい。"
        : loanerAlreadyChosen
          ? "分かりました。"
          : recoveredEarlierStep.customerResponse, {
      audioId: recoveredBookingTimeConfirmation
        ? "inspection_confirmed_booking_time_customer"
        : recoveredCoreStepAfterAppointment
          ? "inspection_thanked_customer_retry"
          : loanerAlreadyChosen
            ? "inspection_explained_lock_and_arrival_customer"
            : `inspection_${recoveredEarlierStep.key}_customer`
    });
    els.speechNote.textContent = "順序が前後した案内を確認しました。確認済みの内容へ戻らず、現在の会話位置から続けてください。";
    renderProgress();
    return;
  }

  // 具体的な入庫日または時刻の提案が始まった時点で、未確認の過去工程へ戻らず
  // 日時調整を優先する。日付だけなら時刻、時刻だけなら日付だけを確認する。
  // すでに後工程へ進んでいても日時が未確定なら、完全な日時提案を最優先で確定する。
  const appointmentIndex = scenario.steps.findIndex((item) => item.key === "proposed_appointment");
  if (
    !state.proposedAppointment
    && appointmentIndex >= 0
    && appointmentIndex !== state.scriptStep
    && hasInspectionAppointmentProposalEvidence(text)
  ) {
    if (appointmentIndex > state.scriptStep) {
      recordSkippedStepsBeforeAppointment(text, state.scriptStep, appointmentIndex);
    }
    state.scriptStep = appointmentIndex;
    state.currentState = scenario.steps[appointmentIndex].state;
    handleScriptedStaffReply(text);
    return;
  }

  // 未確認の前工程があっても、スタッフが予約手続きの所要時間を明確に確認した場合は、
  // 実際に聞かれた質問へ回答し、前工程は未達のまま日時調整へ進める。
  const bookingTimeIndex = scenario.steps.findIndex((item) => item.key === "confirmed_booking_time");
  if (
    bookingTimeIndex > state.scriptStep
    && hasExplicitBookingContinuationConfirmation(text)
  ) {
    recordSkippedScriptedSteps(text, state.scriptStep, bookingTimeIndex, "予約手続き確認を優先");
    state.scriptStep = bookingTimeIndex;
    state.currentState = scenario.steps[bookingTimeIndex].state;
    handleScriptedStaffReply(text);
    return;
  }

  // すでに具体的な日時を待つ工程へ進んでいても、スタッフが先に
  // 予約手続き時間の了承確認を行った場合は、その実際の質問を優先する。
  // 日時不足の聞き返しにはせず「大丈夫ですよ。」と回答し、次の発話で
  // 具体的な月日・時刻を提案してもらう。
  if (
    step.key === "proposed_appointment"
    && hasExplicitBookingContinuationConfirmation(text)
  ) {
    const bookingTimeStep = scenario.steps[bookingTimeIndex];
    markScriptedStepPassed(bookingTimeStep, text);
    delete state.scriptedPartialReplies[step.key];
    state.turn += 1;
    addMessage("customer", "大丈夫ですよ。", {
      audioId: "inspection_confirmed_booking_time_customer"
    });
    els.speechNote.textContent = "予約手続き時間を了承しました。続けて、具体的な入庫日と時刻を提案してください。";
    renderProgress();
    return;
  }

  // 持参書類と空荷、ロックナット用具と早めの来店は、実際の電話では
  // 複数の発話に分かれる。途中の相づちを挟んでも現在工程を失わず、
  // 会話全体のスタッフ発話がそろった時点で達成判定する。
  const splitGuidanceKey = state.proposedAppointment
    ? inspectionSplitGuidanceFragmentKey(text)
    : "";
  const splitGuidanceStep = splitGuidanceKey
    ? scenario.steps.find((candidate) => candidate.key === splitGuidanceKey)
    : null;
  const splitGuidancePassed = splitGuidanceKey
    && state.analyses.some((item) => item.stepKey === splitGuidanceKey && item.passed);
  if (
    splitGuidanceStep
    && !splitGuidancePassed
    && !scriptedStepMatches(text, splitGuidanceStep)
  ) {
    els.speechNote.textContent = splitGuidanceKey === "explained_documents"
      ? "持参物の案内を記憶しています。必要書類と空荷の案内を続けてください。"
      : splitGuidanceKey === "explained_lock_and_arrival"
        ? "ロックナット用具または早めの来店案内を記憶しています。案内を続けてください。"
        : "3日前の確認連絡を記憶しています。連絡先の確認を続けてください。";
    renderProgress();
    // 言いかけは上の相づち分岐で処理済み。ここでは完結した分割案内へ
    // 採点対象外の「分かりました。」を返し、MP3終了後にマイクを確実に再開する。
    state.turn += 1;
    addMessage("customer", "分かりました。", {
      audioId: "inspection_explained_lock_and_arrival_customer"
    });
    return;
  }

  // 入庫日時の確定後は、未確認の任意項目へ戻らない。
  // スタッフが先の任意項目を説明した場合は、間の未確認項目を未達のまま通過し、
  // 同じ発話内で実際に確認できた持参品・ロックナット・事前連絡などを記録する。
  const optionalForwardIndex = step.optionalAfterAppointment
    ? findFurthestMatchingOptionalStepIndex(text, state.scriptStep)
    : -1;
  if (optionalForwardIndex > state.scriptStep) {
    recordSkippedScriptedSteps(
      text,
      state.scriptStep,
      optionalForwardIndex,
      "入庫日時確定後に先の確認項目を案内"
    );
    state.scriptStep = optionalForwardIndex;
    state.currentState = scenario.steps[state.scriptStep].state;
    handleScriptedStaffReply(text);
    return;
  }

  // オイル交換希望に対して「その他の追加作業」を再確認された場合は、
  // 現在工程の店内待ち不足よりも実際に聞かれた質問への回答を優先する。
  // 作業時間など現在工程で説明済みの内容は保持し、回答後に同じ工程を継続する。
  if (hasInspectionOilChangeRequest() && asksInspectionAdditionalServiceFollowUp(decisionText)) {
    state.scriptedPartialReplies[step.key] = {
      text: combinedScriptedReply(text, step),
      missingDetail: "additionalServiceReconfirmed"
    };
    state.turn += 1;
    addMessage("customer", "そのほかは大丈夫です。", {
      audioId: "inspection_additional_service_none_customer"
    });
    els.speechNote.textContent = "その他の追加作業はないことを確認しました。現在の案内を続けてください。";
    renderProgress();
    return;
  }

  // 気になる所の確認が予定より早く行われた場合は、その質問へ先に回答する。
  // 現在工程の説明は保持し、車両状態確認は後工程で繰り返さない。
  const concernStepIndex = scenario.steps.findIndex((item) => item.key === "asked_vehicle_concerns");
  const concernStep = scenario.steps[concernStepIndex];
  const askedConcernsEarly = concernStep
    && state.scriptStep < concernStepIndex
    && scriptedStepMatches(text, concernStep);
  if (askedConcernsEarly) {
    if (!state.analyses.some((item) => item.stepKey === concernStep.key && item.passed)) {
      analyzeScriptedStaff(text, concernStep);
    }
    state.scriptedPartialReplies[step.key] = {
      text: combinedScriptedReply(text, step),
      missingDetail: "earlyVehicleConcernAnswered"
    };
    state.turn += 1;
    const earlyConcernResponse = hasInspectionOilChangeRequest()
      ? {
          text: "そのほかは大丈夫です。",
          audioId: "inspection_additional_service_none_customer"
        }
      : {
          text: "オイル交換もお願いしたいです。",
          audioId: "inspection_asked_vehicle_concerns_customer"
        };
    addMessage("customer", earlyConcernResponse.text, {
      audioId: earlyConcernResponse.audioId
    });
    els.speechNote.textContent = hasInspectionOilChangeRequest()
      ? "オイル交換希望は回答済みです。その他の気になる所はないことを確認しました。"
      : "車両の気になる所を確認済みです。オイル交換希望を受け付け、現在の案内を続けてください。";
    renderProgress();
    return;
  }

  if (step.key === "confirmed_identity" && isPhoneGreetingOnly(text)) {
    state.turn += 1;
    addMessage("customer", "はい、もしもし。", {
      audioId: "inspection_phone_greeting_customer"
    });
    els.speechNote.textContent = "電話の挨拶を受けました。続けて、お客様のお名前を確認してください。";
    renderProgress();
    return;
  }

  // 予約手続き時間の了承確認を省略して、具体的な日付・時刻の提案へ進んだ場合は、
  // 省略項目を未達として残しつつ、過去の手続き確認へ戻らず日時調整を続ける。
  if (
    step.key === "confirmed_booking_time"
    && hasInspectionAppointmentCoordinationEvidence(text)
  ) {
    const skippedAnalysis = analyzeScriptedStaff(combinedScriptedReply(text, step), step);
    skippedAnalysis.canAdvance = true;
    skippedAnalysis.blocked = false;
    delete state.scriptedPartialReplies[step.key];
    state.scriptStep += 1;
    state.currentState = scenario.steps[state.scriptStep].state;
    handleScriptedStaffReply(text);
    return;
  }

  const closingIntent = hasScriptedClosingIntent(text);
  const closingIndex = scenario.steps.findIndex((item) => item.key === "closed_politely");
  if (closingIntent && state.proposedAppointment && !isInspectionFinalClosingThanks(text)) {
    state.inspectionClosingPending = true;
  }

  if (closingIntent && !state.proposedAppointment) {
    const recap = normalizeScriptedText(text);
    const appointment = !isPickupInspectionScenario() && !state.inspectionBookingCancelled
      && /ご?予約(?:を)?(?:承りました|お取りしました)/.test(recap)
      && !inspectionAppointmentBeforeAvailableFrom(text)
      ? inspectionAppointmentProposalMatch(text) : null;
    if (appointment) {
      state.proposedAppointment = appointment;
      state.inspectionAppointmentIncomplete = false;
      state.inspectionClosingPending = true;
      rememberFutureScriptedAchievements(text, -1);
      state.turn += 1;
      addMessage("customer", "分かりました。", {audioId:"inspection_explained_lock_and_arrival_customer"});
      renderProgress();
      return;
    }
    const analysis = {
      scripted: true,
      stepKey: step.key,
      expected: "入庫する日付と時間を確定する",
      passed: false,
      canAdvance: false,
      blocked: true,
      confidence: 0.95,
      evidence: []
    };
    analysis[step.key] = false;
    state.analyses.push(analysis);
    state.turn += 1;
    const appointmentQuestion = customerQuestionTurn("inspection-missing-appointment", [
      {
        text: "いつ行けばいいんですか？",
        audioId: "inspection_missing_appointment_angry"
      },
      {
        text: "入庫する日と時間を教えてください。",
        audioId: "inspection_missing_appointment_repeat"
      },
      {
        text: "何月何日の何時に行けばよいですか？",
        audioId: "inspection_missing_appointment_specific"
      }
    ]);
    addMessage("customer", appointmentQuestion.text, {
      audioId: appointmentQuestion.audioId
    });
    els.speechNote.textContent = "入庫に必要な最低限の確認として、予約の日付と時間を確定してください。";
    renderProgress();
    return;
  }

  if (
    closingIntent
    && state.proposedAppointment
    && step.optionalAfterAppointment
    && closingIndex > state.scriptStep
  ) {
    recordOptionalShortcutEvidence(text, state.scriptStep, closingIndex);
    state.turn += 1;
    const closingStep = scenario.steps[closingIndex];
    if (scriptedStepMatches(text, closingStep)) {
      markScriptedStepPassed(closingStep, text);
      state.scriptStep = scenario.steps.length;
      state.ended = true;
      addMessage("customer", closingStep.customerResponse, {
        audioId: `inspection_${closingStep.key}_customer`,
        onCommitted: () => finishRoleplay({ keepCustomerPlayback: true })
      });
      els.speechNote.textContent = "入庫日時が確定しているため、未確認項目へ戻らず終話しました。省略項目は採点結果の改善点に表示されます。";
      renderProgress();
      return;
    }
    state.scriptStep = closingIndex;
    state.currentState = closingStep.state;
    addMessage("customer", "お願いします。", {
      audioId: "inspection_recapped_appointment_customer"
    });
    els.speechNote.textContent = "入庫日時が確定したため、最後の挨拶へ進みました。省略した案内は採点結果の改善点に表示されます。";
    renderProgress();
    return;
  }

  // 日頃のお礼を言い間違えたまま任意進行した後、スタッフが正しく言い直した場合は、
  // その発話を次の車検案内不足として扱わず、前工程のお礼の訂正として回収する。
  // 車検の用件も同時に説明している場合は、通常の複数工程判定へ委ねる。
  const courtesyStep = scenario.steps.find((item) => item.key === "thanked_customer");
  const correctsSkippedCourtesy = step.key === "explained_inspection_notice"
    && hasCourtesyExpression(text)
    && !hasClearInspectionPurposeNotice(text)
    && state.analyses.some((item) => item.stepKey === "thanked_customer" && !item.passed);
  if (correctsSkippedCourtesy && courtesyStep) {
    markScriptedStepPassed(courtesyStep, text);
    delete state.scriptedPartialReplies[step.key];
    state.turn += 1;
    addMessage("customer", courtesyStep.customerResponse, {
      audioId: "inspection_thanked_customer_customer"
    });
    els.speechNote.textContent = "日頃のお礼の言い直しを確認しました。続けて車検のご案内をしてください。";
    renderProgress();
    return;
  }

  const answeredCustomerBookingAvailability = step.key === "confirmed_booking_time"
    && isAffirmativeBookingAvailabilityReply(text)
    && (state.questionRepeats["inspection-retry:confirmed_booking_time:general"] || 0) > 0;
  const combinedText = combinedScriptedReply(text, step);
  const analysis = analyzeScriptedStaff(combinedText, step);
  const shouldStartPickupAfterDuration = shouldStartInspectionPickupAfterDuration(
    step,
    analysis
  );
  if (naturalDurationProgression && !analysis.passed) {
    analysis.noClarificationDeduction = true;
    analysis.evidence.push("予約意思確認後の自然な作業時間質問へ進行");
  }
  const appointmentCompletedWithTimeOnly = shouldUseInspectionTimeOnlyAppointmentResponse(
    text,
    step,
    analysis
  );
  const explainedPurposeWithoutRequiredDetails = step.key === "explained_inspection_notice"
    && !analysis.passed
    && hasClearInspectionPurposeNotice(combinedText);
  if (explainedPurposeWithoutRequiredDetails) {
    // 車種や具体的な時期が不足していても、車検の用件自体が明確なら会話は進める。
    // 採点は未達のまま残し、「ご用件は何ですか？」という矛盾した聞き返しを防ぐ。
    analysis.canAdvance = true;
    analysis.blocked = false;
    analysis.evidence.push("車検の用件を説明（車種・時期は不足）");
  }
  if (answeredCustomerBookingAvailability && !analysis.passed) {
    // AIお客様から「今、このまま予約できますか？」と確認した後の肯定回答は、
    // 予約手続き時間の得点にはせず、会話だけ具体的な日時調整へ進める。
    analysis.canAdvance = true;
    analysis.blocked = false;
    analysis.evidence.push("お客様の予約可否質問へ肯定（予約手続き時間の確認は未達）");
  }
  state.turn += 1;

  if (!analysis.canAdvance) {
    const retry = scriptedRetryForMissingDetails(combinedText, step);
    // 入庫日時は日付不足・時刻不足を合わせて一度だけ確認する。
    // 不足内容が変わっても別の質問として数えず、2回目は未確定のまま先へ進む。
    const retryKey = step.key === "proposed_appointment"
      ? "inspection-retry:proposed_appointment:general"
      : `inspection-retry:${step.key}:${retry.missingDetail || "general"}`;
    const appointmentPartialAdvanced = step.key === "proposed_appointment"
      && hasNewInspectionAppointmentPartial(
        text,
        state.scriptedPartialReplies[step.key]?.text || ""
      );
    // 一般的な日時確認を一度返した後でも、新たに日付または時刻が提示された場合は
    // 同じ質問の繰り返しとは扱わない。部分情報を保持し、残りの一方だけを確認する。
    const alreadyAsked = (state.questionRepeats[retryKey] || 0) > 0
      && !appointmentPartialAdvanced;
    const maySkipRepeatedQuestion = step.key !== "closed_politely";
    const optionalAfterAppointment = Boolean(state.proposedAppointment && step.optionalAfterAppointment);

    // 入庫日時確定後の任意案内は聞き返さない。
    // 日時確定前でも同じ質問を一度行っている場合は、再質問せず未達のまま先へ進む。
    // 具体的な入庫日・時刻も確認は一度だけとし、2回目は予約日時未確定として
    // 後工程へ進む。実際の終話あいさつだけは自動スキップしない。
    if (optionalAfterAppointment || (alreadyAsked && maySkipRepeatedQuestion)) {
      analysis.canAdvance = true;
      analysis.blocked = false;
      analysis.skippedRepeatedQuestion = alreadyAsked;
      analysis.skippedAfterAppointment = optionalAfterAppointment;
      if (step.key === "proposed_appointment" && alreadyAsked) {
        state.inspectionAppointmentIncomplete = true;
        analysis.minimumAppointmentIncomplete = true;
        analysis.noClarificationDeduction = true;
        analysis.evidence.push("入庫日または時刻が一度の確認後も不足（予約日時未確定）");
      }
      delete state.scriptedPartialReplies[step.key];
      state.scriptStep += 1;
      while (
        state.scriptStep < scenario.steps.length
        && state.analyses.some((item) =>
          item.stepKey === scenario.steps[state.scriptStep].key && item.passed
        )
      ) {
        state.scriptStep += 1;
      }
      const reachedEndAfterSkip = state.scriptStep >= scenario.steps.length;
      const finishedAfterSkip = reachedEndAfterSkip && isInspectionFinalClosingThanks(text);
      if (reachedEndAfterSkip && !finishedAfterSkip) {
        state.scriptStep = closingIndex;
      }
      if (finishedAfterSkip) {
        state.ended = true;
      } else {
        state.currentState = scenario.steps[state.scriptStep].state;
      }
      if (
        isPickupInspectionScenario()
        && step.key === "explained_duration_and_wait"
        && !state.inspectionPickupActive
        && !state.inspectionPickupPhase
      ) {
        startInspectionPickupRequest(
          "走行距離・作業時間・店内待ちの不足は採点へ残し、同じ確認を繰り返さず引取納車の相談へ進みました。"
        );
        return;
      }
      const skippedCustomerResponse = step.key === "proposed_appointment"
        ? "分かりました。"
        : "はい。";
      addMessage("customer", skippedCustomerResponse, {
        audioId: step.key === "proposed_appointment"
          ? "inspection_explained_lock_and_arrival_customer"
          : "inspection_thanked_customer_retry",
        onCommitted: finishedAfterSkip
          ? () => finishRoleplay({ keepCustomerPlayback: true })
          : null
      });
      els.speechNote.textContent = step.key === "proposed_appointment"
        ? "入庫日時は未確定です。同じ質問を繰り返さず、未達として採点に反映して次の案内へ進みました。"
        : optionalAfterAppointment
        ? "入庫日時が確定しているため、未確認項目を聞き返さず先へ進みました。"
        : "同じ質問は繰り返さず、未確認項目として採点に反映して先へ進みました。";
      renderProgress();
      return;
    }
    if (retry.missingDetail === "waiting") {
      state.inspectionWaitingRequested = true;
    }
    state.scriptedPartialReplies[step.key] = {
      text: combinedText,
      missingDetail: retry.missingDetail
    };
    const retryQuestion = customerQuestionTurn(
      retryKey,
      naturalScriptedRetryVariants(retry, step)
    );
    addMessage("customer", retryQuestion.text, {
      audioId: retryQuestion.audioId
    });
    els.speechNote.textContent = `警告：案内が不足しています。現在の確認項目: ${step.expected}`;
    renderProgress();
    return;
  }

  delete state.scriptedPartialReplies[step.key];

  let responseStep = step;
  let customerResponseOverride = answeredCustomerBookingAvailability
    ? {
        text: "具体的な日時を教えてください。",
        audioId: "inspection_proposed_appointment_retry"
      }
    : appointmentCompletedWithTimeOnly
    ? {
        text: "では、その時間でお願いします。",
        audioId: "inspection_appointment_single_time_customer"
      }
    : null;
  const followingStep = scenario.steps[state.scriptStep + 1];
  if (
    !analysis.passed
    && scriptedStepCanAdvanceOnFailure(step)
    && followingStep
    && !scriptedStepMatches(combinedText, followingStep)
  ) {
    state.scriptedPartialReplies[followingStep.key] = {
      text: combinedText,
      missingDetail: null
    };
  }
  state.scriptStep += 1;

  // 先に名乗りが済んでから本人確認へ戻った場合は、名乗りを繰り返させない。
  responseStep = advancePastPassedScriptedSteps(responseStep, {
    // 日時提案への承諾は、その後の店内待ち・車両状態が先に確認済みでも
    // 必ずこのターンで返す。確認済み工程は通過するだけにして、
    // 「オイル交換もお願いしたいです。」など過去の返答へ戻さない。
    preserveResponseStep: step.key === "proposed_appointment" && analysis.passed,
    currentEvidence: text
  });

  // スタッフが店内待ちを選択肢として積極的に提案した場合は、
  // 代車を対象外にして予約手続きへ進む。
  // お客様から店内待ちを確認した場合は、外出に備えた代車希望へ進める。
  const waitingBranchLoanerStep = scenario.steps[state.scriptStep];
  if (
    !shouldStartPickupAfterDuration
    && waitingBranchLoanerStep?.key === "explained_loaner"
    && !scriptedStepMatches(combinedText, waitingBranchLoanerStep)
  ) {
    if (
      state.inspectionWaitingRequested
      || asksInspectionWaitingMethodConfirmation(decisionText)
    ) {
      customerResponseOverride = {
        text: "出かける可能性があるので、一応代車を用意してほしいんですが、できますか？",
        audioId: "inspection_waiting_followup_loaner_request"
      };
      state.inspectionWaitingMethod = state.inspectionWaitingMethod || "loaner";
      state.inspectionLoanerRequested = true;
    } else if (hasInspectionWaitingChoiceOffer(combinedText)) {
      markScriptedStepNotApplicable(waitingBranchLoanerStep, "店内待ち提案済み");
      responseStep = waitingBranchLoanerStep;
      state.scriptStep += 1;
    }
  }

  // スタッフが複数項目を一度に話した場合や、直前の発話を補足した場合は、
  // 合わせて実際に満たした連続ステップもまとめて判定する。
  while (state.scriptStep < scenario.steps.length) {
    const nextStep = scenario.steps[state.scriptStep];
    const matchesNextStep = scriptedStepMatches(combinedText, nextStep);
    const hasCombinedCourtesy = nextStep.key === "thanked_customer"
      && hasCourtesyExpression(combinedText);
    if (!matchesNextStep && !hasCombinedCourtesy) break;

    const nextAnalysis = analyzeScriptedStaff(combinedText, nextStep);
    if (!nextAnalysis.canAdvance) break;
    responseStep = nextStep;
    state.scriptStep += 1;
  }

  // お客様が代車を希望し、スタッフが手配を承諾済みなら待ち方は確定済み。
  // 後工程で「店内で待つ」と回答して代車希望と矛盾しないよう、待ち方確認を通過する。
  const resolvedWaitingStep = scenario.steps[state.scriptStep];
  if (resolvedWaitingStep?.key === "confirmed_waiting" && state.inspectionLoanerConfirmed) {
    markScriptedStepPassed(resolvedWaitingStep, "お客様の代車希望とスタッフの手配承諾で待ち方を確認済み");
    state.scriptStep += 1;
  }

  const reachedEnd = state.scriptStep >= scenario.steps.length;
  const finished = reachedEnd && isInspectionFinalClosingThanks(text);
  if (reachedEnd && !finished) {
    state.scriptStep = closingIndex;
  }
  if (finished) {
    state.ended = true;
  } else {
    state.currentState = scenario.steps[state.scriptStep].state;
  }
  const skippedIncompleteStep = responseStep === step
    && !analysis.passed
    && scriptedStepCanAdvanceOnFailure(step)
    && !hasCourtesyExpression(text);
  if (
    !customerResponseOverride
    && hasDirectInspectionBookingInvitation(combinedText)
    && advancedPastScriptedStep(
      startingScriptStep,
      state.scriptStep,
      scenario.steps,
      "asked_availability"
    )
  ) {
    state.inspectionDurationProgressionPending = true;
    customerResponseOverride = nextQuestionVariant("inspection-booking-invitation-accept", [
      {
        text: "お願いします。",
        audioId: "inspection_booking_invitation_accept_customer"
      },
      {
        text: "お願いしようと思っていました。",
        audioId: "inspection_booking_invitation_intent_customer"
      }
    ]);
  }
  if (
    !customerResponseOverride
    && shouldAnswerCombinedInspectionAvailability(
      combinedText,
      startingScriptStep,
      state.scriptStep
    )
  ) {
    customerResponseOverride = {
      text: "お願いしたいんですけど、いつできますか？",
      audioId: "inspection_asked_availability_customer"
    };
  }
  if (
    !customerResponseOverride
    && (asksInspectionCallTimingPermission(decisionText)
      || /(?:お?電話|お話).{0,12}(?:よろしい|よろしかった|大丈夫)/.test(normalizeScriptedText(decisionText))
        && asksInspectionCallTimingPermission(text))
    && !hasInspectionAppointmentProposalEvidence(text)
  ) {
    customerResponseOverride = {
      text: "大丈夫ですよ。",
      audioId: "inspection_confirmed_booking_time_customer"
    };
  }
  if (
    !customerResponseOverride
    && (
      (step.key === "explained_loaner" && analysis.passed)
      || responseStep.key === "confirmed_waiting"
    )
    && hasInspectionLoanerConfirmation(combinedText)
    && !asksInspectionVehicleConcerns(combinedText)
  ) {
    customerResponseOverride = {
      text: "お願いします。",
      audioId: "inspection_booking_invitation_accept_customer"
    };
  }
  if (!customerResponseOverride && responseStep.key === "asked_vehicle_concerns") {
    customerResponseOverride = hasInspectionOilChangeRequest()
      ? {
          text: "そのほかは大丈夫です。",
          audioId: "inspection_additional_service_none_customer"
        }
      : {
          text: "オイル交換もお願いしたいです。",
          audioId: "inspection_asked_vehicle_concerns_customer"
        };
  }
  if (
    !customerResponseOverride
    && ["explained_documents", "explained_lock_and_arrival"].includes(responseStep.key)
  ) {
    customerResponseOverride = {
      text: "分かりました。",
      audioId: "inspection_explained_lock_and_arrival_customer"
    };
  }
  if (!customerResponseOverride && responseStep.key === "thanked_customer"
    && /お世話になって/.test(text) && !/(?:ありがとう|感謝)/.test(text)) {
    customerResponseOverride = { text: "お世話になっております。", audioId: "inspection_introduced_self_customer" };
  }
  // 引取納車対応では、走行距離・作業時間・店内待ちがそろった最初の発話直後を
  // 引取相談の開始点とする。通常車検用の「予約しようかな」や代車分岐より優先し、
  // 同じ発話に後工程の案内が含まれても引取依頼を一度だけ返す。
  if (shouldStartPickupAfterDuration) {
    const pickupDurationResponseStep = scenario.steps.find(
      (candidate) => candidate.key === "explained_duration_and_wait"
    ) || step;
    responseStep = pickupDurationResponseStep;
    customerResponseOverride = {
      text: pickupDurationResponseStep.customerResponse,
      audioId: pickupDurationResponseStep.customerAudioId
    };
  }
  const partialPhaseResponse = skippedIncompleteStep
    ? inspectionPartialPhaseResponse(responseStep, text)
    : null;
  const finalCustomerResponseText = customerResponseOverride?.text
    || partialPhaseResponse?.text
    || (skippedIncompleteStep ? "はい。" : responseStep.customerResponse);
  if (finalCustomerResponseText === 'はい。' && isScriptedQuestion(decisionText)
    && !analysis.passed && !customerResponseOverride && !partialPhaseResponse) {
    // Unknown completed questions are not successful steps or ordinary backchannels.
    state.scriptStep = startingScriptStep;
    state.currentState = scenario.steps[startingScriptStep]?.state || state.currentState;
    state.ended = false;
    const unresolved = unresolvedInspectionReply(text, decisionText);
    addMessage('customer', unresolved.text, unresolved.options);
    renderProgress();
    return;
  }
  if (
    isPickupInspectionScenario()
    && responseStep.key === "explained_duration_and_wait"
    && finalCustomerResponseText === "できれば、車を取りに来てもらえませんか？"
  ) {
    state.inspectionPickupActive = true;
    state.inspectionPickupPhase = "reason";
    state.inspectionPickupOutcome = null;
  }
  if (!state.inspectionWaitingMethod && finalCustomerResponseText === "待っています。") {
    state.inspectionWaitingMethod = "store";
  }
  if (
    !state.inspectionWaitingMethod
    && /(?:代車|代わりのお車)/.test(finalCustomerResponseText)
  ) {
    state.inspectionWaitingMethod = "loaner";
  }
  addMessage("customer", finalCustomerResponseText, {
    audioId: inspectionCustomerResponseAudioId(
      customerResponseOverride,
      partialPhaseResponse,
      responseStep,
      skippedIncompleteStep
    ),
    onCommitted: finished
      ? () => finishRoleplay({ keepCustomerPlayback: true })
      : null
  });
  if (skippedIncompleteStep) {
    els.speechNote.textContent = "未確認項目は未達として採点し、会話を止めず次へ進みました。";
  }
  renderProgress();
}

function appointmentPeriodsMatch(expected, actual) {
  return !expected?.period || expected.period === actual?.period;
}

function inspectionAppointmentRouteMatchesRecap(text) {
  const normalized = normalizeScriptedText(text);
  if (
    scenario?.id !== "vehicle-inspection-pickup-delivery"
    || scenario?.pickupBranchEnabled !== true
  ) return true;
  if (state.inspectionPickupOutcome === "pickup") {
    return /(?:引取|引き取り|取りに伺|自宅.{0,8}伺)/.test(normalized)
      && !/(?:ご来店|来店|店内.{0,8}待)/.test(normalized);
  }
  if (state.inspectionPickupOutcome === "visit") {
    const selectedStore = inspectionVisitStoreSelection();
    if (selectedStore && (!selectedStore.name || inspectionVisitStoreName(text) !== selectedStore.name)) return false;
    return /(?:ご来店|来店|お越し|店内.{0,8}待)/.test(normalized);
  }
  return true;
}

function hasConfirmedInspectionAppointmentRecap(text) {
  const appointment = state.proposedAppointment;
  const customerName = normalizeScriptedText(scenario.customerName || "").replace(/様$/, "");
  const match = inspectionAppointmentProposalMatch(text);
  if (!appointment || !customerName || !match) return false;
  return normalizeScriptedText(text).includes(customerName)
    && match.month === appointment.month
    && match.day === appointment.day
    && match.hour === appointment.hour
    && Number(match.minute || 0) === Number(appointment.minute || 0)
    && appointmentPeriodsMatch(appointment, match)
    && inspectionAppointmentRouteMatchesRecap(text)
    && /(?:ご予約入れさせていただきます|ご予約を入れさせていただきます|ご予約を承ります|車検(?:の方)?(?:を)?(?:させていただきます|受け付けさせていただきます)|お待ちしております|ご来店をお待ち|予約を承りました|予約でございます|予約です|引取.{0,12}伺います|取りに伺います|自宅.{0,8}伺います|(?:引取|引き取り|取りに).{0,12}伺う.{0,12}(?:予約|予定))/.test(normalizeScriptedText(text));
}

function llmReplyCandidates(analysis) {
  const waiting = branchingWaitingCandidate();
  if (waiting) return [waiting];
  if (scenario.id !== "service-12month-visit-promotion" || state.pickupRequested
    || !["INSPECTION_REQUEST_RECEIVED", "SERVICE_TIME_QUESTION", "ADDITIONAL_SERVICE_REQUEST", "ADDITIONAL_SERVICE_RECONFIRMATION"].includes(state.currentState)) return [];
  const candidates = [];
  const add = (id, action) => {
    const item = audioIndex.get(id);
    if (item?.status === "ready" && audioPath(id)) candidates.push({ id, action, text: item.text });
  };
  add(state.additionalServiceAnswered ? scenario.audio.additionalServiceNone : scenario.audio.additionalServiceRequest,
    state.additionalServiceAnswered ? "additional_none" : "additional_request");
  const timeKnown = analysis.explained_service_time || (state.serviceTimeExplained
    && (!state.serviceTimeNeedsReconfirmation || analysis.confirmed_service_time_unchanged));
  if (timeKnown) scenario.audio.pickupRequests.forEach(id => add(id, "request_pickup"));
  else scenario.audio.serviceTimeQuestions.forEach(id => add(id, "ask_time"));
  return candidates;
}

function applyLlmReplySelection(analysis, selection) {
  const candidate = llmReplyCandidates(analysis).find(c => c.id === selection?.id);
  if (!candidate) return null;
  rememberCompletedCheckpoints(analysis);
  if (candidate.action === "waiting_confirmation") {
    return customerTurnFromAudio(candidate.id);
  } else if (candidate.action === "additional_request") {
    if (state.serviceTimeExplained) state.serviceTimeNeedsReconfirmation = true;
    state.additionalServiceAnswered = true;
    state.additionalServiceResumeState = state.currentState;
    state.currentState = "ADDITIONAL_SERVICE_REQUEST";
  } else if (candidate.action === "additional_none") {
    state.additionalServiceReconfirmed = true;
    state.currentState = "ADDITIONAL_SERVICE_RECONFIRMATION";
  } else if (candidate.action === "ask_time") {
    state.currentState = "SERVICE_TIME_QUESTION";
  } else if (candidate.action === "request_pickup") {
    state.currentState = "PICKUP_REQUEST";
    state.pickupRequested = true;
    state.pickupReason = classifyCustomerReason(candidate.text);
    state.additionalServiceResumeState = null;
  }
  return customerTurnFromAudio(candidate.id);
}

function pickupAudioSettings() {
  if (!isPickupInspectionScenario()) return null;
  const assist = window.ROLEPLAY_INTENT_ASSIST;
  if (!assist?.enabled() || !assist.pickupSettings) return null;
  // Snapshot choices on first use; later UI changes must not change this customer's wishes.
  if (!state.pickupAudioMemory) state.pickupAudioMemory = { settings: { ...assist.pickupSettings() } };
  return state.pickupAudioMemory;
}

function inspectionStoreWaitingCandidate(text) {
  if (!isVehicleInspectionScenario() || state.ended || state.scriptStep < 4 || isInspectionFinalClosingThanks(text)
    || ['over60000','120000'].includes(state.inspectionMileageVariant)
    || state.inspectionLoanerRequested || ['loaner','family'].includes(state.inspectionWaitingMethod)) return null;
  const memory = state.pickupAudioMemory;
  if (isPickupInspectionScenario() && (state.inspectionPickupOutcome !== 'visit' && !state.proposedAppointment && !state.inspectionAppointmentCandidate
    || memory?.settings?.waiting && memory.settings.waiting !== 'store' || memory?.family)) return null;
  if (state.inspectionPickupOutcome === 'pickup'
    || state.inspectionPickupActive && state.inspectionPickupPhase !== 'resolved') return null;
  const q = inspectionLastQuestionClause(text);
  const waitingQuestion = normalizeScriptedText(q);
  const offerSource = /^(?:どう(?:され|し)ますか|どのようにいたしましょう)[。！？?]*$/.test(waitingQuestion)
    ? normalizeScriptedText(text) : waitingQuestion;
  const explicitWaitingOffer = /お待ちいただ(?:く|いて|けます).{0,45}(?:いかが|よろしい(?:ですか|でしょうか)|どのようにいたしましょう|どう(?:され|し)ますか)/.test(offerSource)
    && !/(?:待てません|待つことはできません|お待ちいただけません|それとも|どちら|代車|引取)/.test(offerSource);
  if ((!asksInspectionWaitingMethodConfirmation(q) && !hasCompleteInspectionWaitingProposal(text) && !explicitWaitingOffer)
    || /(?:それとも|どちら|どっち|代車|引取)/.test(q)) return null;
  if (isPickupInspectionScenario() && hasCompleteInspectionAppointmentProposal(text)
    && (inspectionAppointmentBeforeAvailableFrom(text)
      || !state.proposedAppointment && memory?.settings?.schedule && memory.settings.schedule !== "accept" && !memory.adjusted)) return null;
  // Use the latest duration explanation, including the current compound utterance.
  const duration = [...state.transcript.filter(m=>m.role==='staff').map(m=>m.text),text]
    .filter(t=>/(?:分|時間|泊|日車検)/.test(normalizeScriptedText(t))).at(-1);
  if (!duration || !hasSupportedInspectionDuration(duration)
    || /(?:泊|夕方|翌日|待てません|待つことはできません|お待ちいただけません)/.test(normalizeScriptedText(duration))) return null;
  const item = audioIndex.get('inspection_duration_accepted_wait_in_store');
  return item?.status === 'ready' ? {id:item.id,text:item.text,action:'inspection_extra'} : null;
}

function pickupExtraCandidates(text) {
  const memory = pickupAudioSettings();
  if (!memory || state.ended || isInspectionFinalClosingThanks(text)
    || isInspectionIncompleteOrNoiseUtterance(text) || hasScriptedAppointmentRecapEvidence(text)) return [];
  const result = [];
  const add = id => {
    const item = audioIndex.get(id);
    if (item?.status === "ready" && audioPath(id)) result.push({id, text:item.text, action:"inspection_extra"});
  };
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (hasCompleteInspectionAppointmentProposal(text)) {
    if (!state.proposedAppointment && !memory.rejected && !inspectionAppointmentBeforeAvailableFrom(text)) {
      if (memory.settings.schedule === "other_date") add("inspection_appointment_other_date_request");
      if (memory.settings.schedule === "later_time") add("inspection_appointment_later_time_request");
    }
    return result;
  }
  if (asksInspectionVehicleConcerns(q) && !/(?:オイル|交換|追加|作業)/.test(q)) add("inspection_vehicle_condition_no_concerns");
  if (hasInspectionOilChangeRequest() && /オイル/.test(q) && isScriptedQuestion(q)
    && !/(?:時間|待|ほか|その他)/.test(q)) add("inspection_oil_change_reconfirmed");
  if (asksInspectionWaitingMethodConfirmation(q) || asksInspectionWaitingChoiceOfferSafe(q)) {
    if (state.inspectionPickupOutcome === "visit" && !inspectionHighMileage()
      && !state.inspectionLoanerRequested && !memory.family && memory.settings.waiting === "store"
      && state.transcript.some(m => m.role === "staff" && hasSupportedInspectionDuration(m.text))) {
      add("inspection_duration_accepted_wait_in_store");
    } else if (state.inspectionPickupOutcome !== "visit" && !state.proposedAppointment
      && (state.inspectionPickupActive || state.inspectionMileageAsked && hasInspectionOilChangeRequest()
        && inspectionWaitingPlanExplained(text))) add("inspection_cannot_wait_pickup_request");
  }
  if (state.inspectionPickupOutcome === "visit" && !inspectionHighMileage()
    && !state.inspectionWaitingMethod && !state.inspectionLoanerRequested
    && memory.settings.waiting === "family" && asksInspectionLoanerNeed(q)) add("inspection_no_loaner_family_pickup");
  if (state.inspectionPickupActive && ["location", "confirmation"].includes(state.inspectionPickupPhase)
    && !memory.location && memory.settings.location === "workplace"
    && asksInspectionPickupLocation(q)) add("inspection_pickup_workplace_request");
  if (state.inspectionPickupOutcome === "pickup" && state.inspectionPickupPhase === "resolved"
    && !memory.delivery && isScriptedQuestion(q) && /(?:納車|返却|お返し|届け)/.test(q)) add("inspection_delivery_home_request");
  return result;
}

function asksInspectionWaitingChoiceOfferSafe(text) {
  return hasInspectionWaitingChoiceOffer(text) && isScriptedQuestion(text);
}

function applyPickupExtra(text, candidate) {
  const memory = state.pickupAudioMemory;
  const id = candidate.id;
  if (/inspection_appointment_(?:other_date|later_time)_request/.test(id)) {
    memory.rejected = { ...inspectionAppointmentProposalMatch(text), kind: memory.settings.schedule };
    state.inspectionAppointmentCandidate = null;
    delete state.scriptedPartialReplies.proposed_appointment;
    delete state.scriptedPartialReplies.inspectionPickupDate;
    // A rejected proposal is not a confirmed appointment or scoring evidence.
  } else {
    rememberFutureScriptedAchievements(text, -1);
    if (id === "inspection_cannot_wait_pickup_request" && !state.inspectionPickupActive) {
      state.inspectionPickupActive = true; state.inspectionPickupPhase = "reason";
    }
    if (id === "inspection_duration_accepted_wait_in_store") {
      state.inspectionWaitingMethod = "store";
      // 来店に合意済みなら、待ち方と一緒に提示された入庫日時も引き継ぐ。
      if (state.inspectionPickupOutcome === "visit") {
        const proposal = inspectionPickupAppointmentReproposal(text)
          || (!state.proposedAppointment && hasCompleteInspectionAppointmentProposal(text)
            ? { text, ...inspectionAppointmentProposalMatch(text) } : null);
        if (proposal && !inspectionAppointmentBeforeAvailableFrom(proposal.text)) {
          state.inspectionAppointmentCandidate = proposal;
          confirmInspectionPickupAppointmentCandidate();
        }
      }
    }
    if (id === "inspection_no_loaner_family_pickup") {
      memory.family = true; state.inspectionWaitingMethod = "family";
      state.inspectionLoanerRequested = false; state.inspectionLoanerConfirmed = false;
    }
    if (id === "inspection_pickup_workplace_request") {
      memory.location = "workplace"; state.inspectionPickupOutcome = "pickup";
      state.inspectionPickupPhase = "confirmation";
    }
    if (id === "inspection_delivery_home_request") memory.delivery = "home";
  }
  state.turn += 1;
  addMessage("customer", candidate.text, {audioId:id}); renderProgress();
  return true;
}

function handlePickupAudioMemory(text) {
  if (!isPickupInspectionScenario() || !state.pickupAudioMemory || isInspectionFinalClosingThanks(text)) return false;
  const memory = state.pickupAudioMemory;
  const q = inspectionLastQuestionClause(text);
  let id;
  if (memory.family && (asksInspectionLoanerNeed(q) || asksInspectionWaitingMethodConfirmation(q))) id = "inspection_no_loaner_family_pickup";
  if (memory.family && /代車.{0,12}(?:用意|準備|手配)/.test(normalizeScriptedText(q))) id = "inspection_no_loaner_family_pickup";
  if (memory.rejected && !memory.adjusted && hasInspectionAppointmentProposalEvidence(text)) {
    const proposal = inspectionAppointmentProposalMatch(text);
    const previous = memory.rejected;
    const sameDate = proposal && Number(proposal.month) === Number(previous.month) && Number(proposal.day) === Number(previous.day);
    const minutes = a => (Number(a.hour) % 12 + (a.period === "午後" ? 12 : Number(a.hour) >= 12 ? 12 : 0)) * 60 + a.minute;
    const acceptable = proposal && (previous.kind === "other_date" ? !sameDate : sameDate && minutes(proposal) > minutes(previous));
    if (acceptable) memory.adjusted = true;
    else id = previous.kind === "other_date" ? "inspection_appointment_other_date_request" : "inspection_appointment_later_time_request";
  }
  if (!id) return false;
  state.turn += 1; addMessage("customer", audioIndex.get(id).text, {audioId:id}); renderProgress();
  return true;
}

function asksInspectionPickupLocation(text) {
  const q = normalizeScriptedText(text);
  return isScriptedQuestion(q) && /(?:どこ|どちら|場所|住所|自宅|職場)/.test(q)
    && /(?:引取|引き取り|取りに|伺|場所|住所|自宅|職場)/.test(q)
    && !/(?:電話|携帯|連絡先|番号|返却|納車|お返し|届け)/.test(q);
}

// A loaner offered as part of a visit invitation does not settle an unresolved
// collection request. Keep this exception out of standalone loaner guidance.
function inspectionVisitWithLoanerContext(text) {
  if (!isPickupInspectionScenario() || state.ended || !state.inspectionPickupActive
    || !['proposal','location','confirmation'].includes(state.inspectionPickupPhase)) return false;
  const n = normalizeScriptedText(text);
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (!/代車.{0,18}(?:用意|手配|準備)/.test(n)
    || !/(?:いかが|よろし|可能|来ていただ|お越しいただ)/.test(q)) return false;
  if (asksCurrentMileage(q) || asksInspectionVehicleConcerns(q)
    || asksInspectionReminderContactDestination(q) || asksInspectionPickupLocation(q)
    || /(?:代車.{0,10}(?:必要|不要|使い|利用)|何時|いつ|何日|返却|返し|納車)/.test(q)) return false;
  return /ドライブがてら/.test(n)
    || /(?:来店|お越し|来ていただ|持って来).{0,25}(?:いかが|可能|いただ|できます)/.test(n)
    || /(?:用意|手配|準備).{0,30}(?:ので|から|ますし).{0,20}(?:来店|お越し|来ていただ|持って来)/.test(n)
    || /(?:取りに|引取|引き取り).{0,48}(?:伺い|伺う|引取).{0,12}できない/.test(n)
      && /代車.{0,20}対応/.test(q);
}

function answerInspectionVisitWithLoaner(text) {
  if (!inspectionVisitWithLoanerContext(text)) return false;
  const item = audioIndex.get('inspection_pickup_still_requested');
  if (!item || !audioPath(item.id)) return false;
  rememberFutureScriptedAchievements(text, -1);
  state.turn += 1;
  addMessage('customer',item.text,{audioId:item.id});
  // Do not invent visit agreement, a loaner request or a confirmed appointment.
  // Later reason-appropriate proposals still use the existing visit branch.
  renderProgress();
  return true;
}

function inspectionSpeechAnalysisCandidates(text) {
  if (inspectionVisitWithLoanerContext(text)) {
    const item = audioIndex.get('inspection_pickup_still_requested');
    return item?.status === 'ready' && audioPath(item.id)
      ? [{id:item.id,action:'inspection_pickup_choice',text:item.text}] : [];
  }
  if (!isVehicleInspectionScenario() || state.ended || isInspectionServiceDismissal(text)) return [];
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  const n = normalizeScriptedText(text);
  if (asksCurrentMileage(q) || asksInspectionVehicleConcerns(q)
    || asksInspectionPickupLocation(q) || asksInspectionReminderContactDestination(q)) return [];
  if (/(?:どちら|どっち|それとも|何時|何日|いつ|どこ)/.test(q)) return [];
  let action, id;
  // Only a final return confirmation, never a new admission proposal or location question.
  const bareConfirmation = /^(?:いかが|よろしい|よろしかった)(?:です|でしょう)か[？?。]*$/;
  const sentences = n.split(/[。！？!?]/).filter(Boolean);
  const returnQuestion = bareConfirmation.test(q)
    ? sentences.at(bareConfirmation.test(sentences.at(-1)) ? -2 : -1) || q : q;
  if (/(?:引き渡し|お渡し|お返し|返却|納車|お届け|お受け取り)/.test(returnQuestion)
    && (/(?:翌日|その日|当日|作業後|終わ|完了|返却|納車)/.test(n)
      || /\d{1,2}(?:日|時)/.test(returnQuestion))
    && /(?:時|日|作業後|終わ)/.test(n)
    && (!inspectionAppointmentDateCandidates(text).length || /お受け取り/.test(returnQuestion))) {
    action = 'inspection_return_confirmation';
    id = /お受け取り/.test(returnQuestion) ? 'inspection_confirmed_booking_time_customer' : state.pickupAudioMemory?.delivery === 'home'
      ? 'inspection_delivery_home_request' : 'inspection_explained_lock_and_arrival_customer';
  } else if (state.inspectionWaitingMethod !== 'store' && /代車/.test(n) && (/(?:代車|そちら|乗っていただ)/.test(q) || /^(?:いかがですか|よろしいでしょうか)[？?。]*$/.test(q)) && /(?:用意|手配|準備|乗っていただ)/.test(n)
    && !/(?:不要|できない|できません|難し|ありません|ない)/.test(q)) {
    action = 'inspection_loaner_offer';
    id = 'inspection_recapped_appointment_customer';
  } else if (state.inspectionPickupActive && (hasExplicitBookingContinuationConfirmation(text)
    || /(?:予約|手続き)/.test(q) && /(?:進め|続け)/.test(q) && /(?:よろしい|いいですか)/.test(q))) {
    action = 'inspection_pending_pickup';
    id = 'inspection_pickup_still_requested';
  } else return [];
  const item = audioIndex.get(id);
  return item?.status === 'ready' && audioPath(id) ? [{id, action, text:item.text}] : [];
}

function applyInspectionSpeechAnalysis(text, selection = null) {
  if (inspectionVisitWithLoanerContext(text)) return answerInspectionVisitWithLoaner(text);
  const candidate = inspectionSpeechAnalysisCandidates(text)[0];
  if (!candidate) return false;
  const topics = {inspection_return_confirmation:'return_confirmation',inspection_loaner_offer:'loaner_offer',inspection_pending_pickup:'booking_procedure'};
  if (selection && (selection.id !== candidate.id || selection.topic !== topics[candidate.action]
    || !['question','request','explanation'].includes(selection.kind)
    || !selection.evidence?.trim() || !text.includes(selection.evidence))) return false;
  // Preserve the admission date and pickup branch. Analysis does not establish a booking.
  if (candidate.action === 'inspection_return_confirmation') {
    state.pickupAudioMemory = state.pickupAudioMemory || {};
    state.pickupAudioMemory.returnSchedule = {text};
  }
  rememberFutureScriptedAchievements(text, -1);
  if (candidate.action === 'inspection_loaner_offer') {
    state.inspectionLoanerRequested = true;
    state.inspectionWaitingMethod = 'loaner';
  }
  state.turn += 1;
  addMessage('customer', candidate.text, {audioId:candidate.id});
  renderProgress();
  return true;
}

function inspectionLlmCandidates(text) {
  const waiting = inspectionStoreWaitingCandidate(text);
  if (waiting) return [waiting];
  const semantic = inspectionSpeechAnalysisCandidates(text);
  if (semantic.length) return semantic;
  if (asksInspectionPickupArrangementConfirmation(text)) {
    const item = audioIndex.get("inspection_pickup_confirmed_customer");
    if (item?.status === "ready" && audioPath(item.id)) return [{id:item.id,action:"inspection_pickup_confirmation",text:item.text}];
  }
  if (isInspectionPickupChoiceQuestion(text)) {
    const item = audioIndex.get(state.inspectionPickupPhase
      ? "inspection_pickup_still_requested" : "inspection_pickup_request_customer");
    if (item?.status === "ready" && audioPath(item.id)) return [{id:item.id,action:"inspection_pickup_choice",text:item.text}];
  }
  const wrongName = inspectionWrongNameAudio(text);
  if (wrongName) {
    const item = audioIndex.get(wrongName);
    if (item?.status === "ready" && audioPath(wrongName)) return [{id:wrongName, action:"inspection_wrong_name", text:item.text}];
  }
  const acknowledgements = inspectionAcknowledgementCandidates(text);
  const extras = pickupExtraCandidates(text);
  if (extras.some(c => c.id === 'inspection_oil_change_reconfirmed')) return extras;
  if (acknowledgements.some(c => ['inspection_ack_consent','inspection_ack_listening'].includes(c.action))) return acknowledgements;
  if (!isVehicleInspectionScenario() || state.ended || isInspectionFinalClosingThanks(text)
    || hasInspectionAppointmentProposalEvidence(text) || hasScriptedAppointmentRecapEvidence(text)
    || isInspectionIncompleteOrNoiseUtterance(text)) return extras;
  const question = inspectionLastQuestionClause(text);
  // Instructions such as unloading luggage need acknowledgement, not a factual-question answer.
  if (!isScriptedQuestion(normalizeScriptedText(question)) && !inspectionPickupReasonQuestion(question)
    && !shouldAnswerInspectionBookingIntent(text)) return extras.length ? extras : inspectionAcknowledgementCandidates(text);
  const candidates = [];
  const add = (id, action) => {
    const item = audioIndex.get(id);
    if (item?.status === "ready" && audioPath(id)) candidates.push({ id, action, text: item.text });
  };
  const durationKnown = state.inspectionDurationQuestionAsked || state.transcript.some(m =>
    m.role === "staff" && hasSupportedInspectionDuration(m.text));
  const mileageId = inspectionHighMileage() ? inspectionMileageReply().audioId
    : durationKnown ? "inspection_current_mileage_customer" : "inspection_current_mileage_and_duration_customer";
  if (asksCurrentMileage(question)) add(mileageId, "inspection_mileage");
  if (asksInspectionVehicleConcerns(question) || asksInspectionAdditionalServiceFollowUp(question)
    || asksInspectionOilChangeOffer(question)) {
    add(hasInspectionOilChangeRequest() ? "inspection_additional_service_none_customer"
      : "inspection_asked_vehicle_concerns_customer", "inspection_work");
  }
  if (asksInspectionReminderContactDestination(question)) {
    add("inspection_confirmed_reminder_contact_customer", "inspection_contact");
  }
  if (isPickupInspectionScenario() && state.inspectionPickupActive) {
    const reason = inspectionPickupReasons.find(r => r.key === state.inspectionPickupReason)
      || inspectionPickupReasons[state.variantSeed % inspectionPickupReasons.length];
    if (inspectionPickupReasonQuestion(question) && !asksCurrentMileage(question)
      && !asksInspectionPickupLocation(question) && !asksInspectionReminderContactDestination(question)
      && !asksInspectionVehicleConcerns(question)) add(reason.audioId, "inspection_reason");
    if (["location", "confirmation"].includes(state.inspectionPickupPhase) && asksInspectionPickupLocation(question)) {
      add(state.pickupAudioMemory?.location === "workplace"
        ? "inspection_pickup_workplace_request" : "inspection_pickup_location_customer", "inspection_location");
    }
  }
  // Unknown phrasing in the booking discussion is classified by the LLM.
  // Eligibility comes from conversation state, not a weekday/booking keyword.
  if (!candidates.length && !extras.length && !state.proposedAppointment
    && !state.inspectionAppointmentCandidate && !state.inspectionPickupActive
    && !inspectionAppointmentDateCandidates(text).length
    && !/\d{1,2}時/.test(normalizeScriptedText(text))) {
    const customers = state.transcript.filter(m => m.role === "customer");
    const accepted = customers.some(m => m.audioId === "inspection_asked_availability_customer"
      || /いつできますか|何時が空いて|何日の予定/.test(m.text));
    const notice = customers.some(m => m.audioId === "inspection_explained_inspection_notice_customer"
      || m.text === "案内のはがきが来ていましたよ。");
    const scheduling = state.transcript.some(m => m.role === "staff" && m.text !== text
      && hasInspectionAppointmentCoordinationEvidence(m.text));
    if (notice && !accepted && !scheduling) {
      add("inspection_asked_availability_customer", "inspection_booking_intent");
    }
    if ((notice || accepted || asksInspectionDayPreference(question))
      && !state.questionRepeats["inspection-day-preference-answer"]) {
      add("inspection_day_preference_answer", "inspection_weekday");
    }
  }
  if (extras.some(c => c.id === "inspection_vehicle_condition_no_concerns")) {
    return [...candidates.filter(c => c.action !== "inspection_work"), ...extras];
  }
  if (extras.some(c => c.id === "inspection_pickup_workplace_request")) {
    return [...candidates.filter(c => c.action !== "inspection_location"), ...extras];
  }
  return candidates.length || extras.length ? [...candidates, ...extras] : inspectionAcknowledgementCandidates(text);
}

function inspectionAllSpeechCandidates(text) {
  const focused = inspectionFocusedCandidates(text);
  if (focused) return focused;
  let specific = inspectionLlmCandidates(text);
  const finalQuestion = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (asksInspectionVehicleConcerns(finalQuestion) && !/(?:オイル|交換|追加|作業)/.test(finalQuestion)) {
    const item = audioIndex.get("inspection_vehicle_condition_no_concerns");
    if (item?.status === "ready") specific = [...specific.filter(c=>c.action !== "inspection_work" && c.id !== item.id),{id:item.id,text:item.text,action:"inspection_extra"}];
  }
  const compoundQuestion = text.split(/[？?。]/).filter(t=>t.trim()).length > 1 && isScriptedQuestion(normalizeScriptedText(inspectionLastQuestionClause(text)));
  if ((!compoundQuestion && specific.length) || state.ended || state.scriptStep < 4
    || isInspectionFinalClosingThanks(text) || hasScriptedAppointmentRecapEvidence(text)
    || inspectionAppointmentDateCandidates(text).length
    || hasInspectionSelfIntroduction(normalizeScriptedText(text))) return specific;
  // For previously unknown wording, the model receives state-safe factual answers.
  // It must classify the actual question before choosing one; no keyword match is required.
  const candidates = [...specific];
  const add = (id, action) => { if (candidates.some(c=>c.id===id)) return; const item = audioIndex.get(id);
    if (item?.status === 'ready' && audioPath(id)) candidates.push({id,action,text:item.text}); };
  add(inspectionHighMileage() ? inspectionMileageReply().audioId : 'inspection_current_mileage_customer','inspection_mileage');
  if (!specific.some(c=>c.id==='inspection_vehicle_condition_no_concerns')) add(hasInspectionOilChangeRequest() ? 'inspection_additional_service_none_customer' : 'inspection_asked_vehicle_concerns_customer','inspection_work');
  add('inspection_confirmed_reminder_contact_customer','inspection_contact');
  if (state.inspectionPickupActive && state.inspectionPickupReason) {
    const reason = inspectionPickupReasons.find(r => r.key === state.inspectionPickupReason);
    if (reason) add(reason.audioId,'inspection_reason');
    if (['location','confirmation'].includes(state.inspectionPickupPhase)) {
      add(state.pickupAudioMemory?.location === 'workplace' ? 'inspection_pickup_workplace_request' : 'inspection_pickup_location_customer','inspection_location');
    }
  }
  return candidates;
}

// Semantic candidates are based on customer facts, not on recognizing the staff's
// wording first. Keep legacy candidates for stateful booking/collection actions.
function inspectionSemanticCandidates(text) {
  if (inspectionMultipleDateChoice(text)) return [];
  if (!isVehicleInspectionScenario() || state.ended || isInspectionFinalClosingThanks(text)) return [];
  if (inspectionAddressConfirmation(text)) return [{id:'inspection_confirmed_booking_time_customer',action:'inspection_ack_consent',text:'大丈夫ですよ。'}];
  const nearby = inspectionNearbyStoreCandidate(text);
  if (nearby) return [{id:nearby,action:'inspection_pickup_choice',text:audioIndex.get(nearby).text}];
  if (inspectionVisitWithLoanerContext(text)) return inspectionSpeechAnalysisCandidates(text);
  const scheduleReply = inspectionSpeechAnalysisCandidates(text);
  if (scheduleReply[0]?.action === "inspection_return_confirmation") return scheduleReply;
  const question = inspectionLastQuestionClause(text);
  if (asksInspectionGlassDamage(question) || asksInspectionOilChangeOffer(question)
    || (/休み/.test(question) && asksInspectionDayPreference(question))
    || (/(?:追加|ご用命|車検以外)/.test(question) && asksInspectionAdditionalServiceFollowUp(question))) {
    return inspectionFocusedCandidates(text) || [];
  }
  const candidates = [];
  const add = (id, action) => {
    const item = audioIndex.get(id);
    if (!candidates.some(c => c.id === id) && item?.status === 'ready' && audioPath(id))
      candidates.push({id, action, text:item.text});
  };
  const durationKnown = state.inspectionDurationQuestionAsked || state.transcript.some(m =>
    m.role === 'staff' && hasSupportedInspectionDuration(m.text));
  add(inspectionHighMileage() ? inspectionMileageReply().audioId
    : durationKnown ? 'inspection_current_mileage_customer' : 'inspection_current_mileage_and_duration_customer', 'inspection_mileage');
  add(hasInspectionOilChangeRequest() ? 'inspection_additional_service_none_customer'
    : 'inspection_asked_vehicle_concerns_customer', 'inspection_work');
  add('inspection_vehicle_condition_no_concerns', 'inspection_extra');
  add('inspection_confirmed_reminder_contact_customer', 'inspection_contact');
  add('inspection_confirmed_identity_customer', 'inspection_identity');
  add('inspection_confirmed_booking_time_customer', 'inspection_call_permission');
  if (!state.proposedAppointment && !state.inspectionAppointmentCandidate && !state.inspectionPickupActive) {
    if (!state.transcript.some(m=>m.role==='customer' && m.audioId==='inspection_asked_availability_customer'))
      add('inspection_asked_availability_customer', 'inspection_booking_intent');
    if (!state.questionRepeats['inspection-day-preference-answer']) add('inspection_day_preference_answer', 'inspection_weekday');
  }
  for (const c of inspectionAllSpeechCandidates(text)) {
    // One distance and one work-request answer, consistent with current facts.
    if (['inspection_mileage','inspection_work'].includes(c.action)) continue;
    add(c.id,c.action);
  }
  return candidates.slice(0,16);
}

function inspectionSemanticSelectionValid(text, selection, candidate) {
  const topics = {inspection_mileage:'mileage',inspection_work:'work',inspection_contact:'contact',
    inspection_identity:'identity',inspection_call_permission:'consent',inspection_weekday:'weekday',
    inspection_booking_intent:'booking_intent'};
  const topic = candidate.id === 'inspection_vehicle_condition_no_concerns' ? 'work' : topics[candidate.action];
  const question = inspectionLastQuestionClause(text);
  const focusTopic = inspectionReplyFocus(text)?.topic;
  const expectedTopic = focusTopic === "call_permission" ? "consent" : focusTopic;
  if (expectedTopic && topic !== expectedTopic) return false;
  const asksBareConsent = /^(?:いかが|よろしい|大丈夫)(?:ですか|でしょうか)[？?。]*$/.test(normalizeScriptedText(question));
  if ((hasCompleteInspectionAppointmentProposal(question) || (asksBareConsent && hasCompleteInspectionAppointmentProposal(text)))
    && !focusTopic) return false;
  if (!topic || !(selection.kind === 'question' || candidate.action === 'inspection_booking_intent' && selection.kind === 'request') || selection.topic !== topic
    || !selection.evidence?.trim() || !text.includes(selection.evidence)) return false;
  const answerTarget = selection.answerTarget ?? selection.evidence;
  if (candidate.action === 'inspection_booking_intent'
    && (/(?:ワンデー|[1一]日車検)/.test(answerTarget)
      || /いつ頃.{0,15}相談/.test(answerTarget)
      || inspectionAppointmentDateCandidates(answerTarget).length)) return false;
  if (!answerTarget.trim() || !text.includes(answerTarget)) return false;
  // Compare quoted spans, not vocabulary. A prior question must not win over the
  // final question, but the model may omit fillers/punctuation in that final span.
  const target = normalizeScriptedText(question).replace(/[。？?！!]+$/,'');
  const quoted = normalizeScriptedText(answerTarget).replace(/[。？?！!]+$/,'');
  return !!quoted && (target.endsWith(quoted) || quoted.endsWith(target));
}

function applyInspectionLlmSelection(text, selection, semanticCandidates = null) {
  if (inspectionMultipleDateChoice(text)) return false;
  const candidate = (semanticCandidates || inspectionAllSpeechCandidates(text)).find(c => c.id === selection?.id);
  if (!candidate) return false;
  if (semanticCandidates && !inspectionSemanticCandidates(text).some(c => c.id === candidate.id)) return false;
  const semantic = semanticCandidates && inspectionSemanticSelectionValid(text,selection,candidate);
  if (semanticCandidates && !semantic && !inspectionAllSpeechCandidates(text).some(c => c.id === candidate.id)) return false;
  if (semanticCandidates && !semantic && ['inspection_mileage','inspection_work','inspection_contact',
    'inspection_identity','inspection_call_permission','inspection_weekday','inspection_booking_intent'].includes(candidate.action)) return false;
  if (!semantic && candidate.action === 'inspection_mileage' && !asksCurrentMileage(inspectionLastQuestionClause(text))
    && !(selection.kind === 'question' && selection.topic === 'mileage'
      && selection.evidence?.trim() && text.includes(selection.evidence))) return false;
  const focus = inspectionReplyFocus(text);
  if (!semantic && focus?.compound && ((!selection?.answerTarget && !focus.topic)
    || selection?.answerTarget && !normalizeScriptedText(selection.answerTarget).includes(normalizeScriptedText(focus.target)))) return false;
  const originalCandidates = inspectionLlmCandidates(text);
  if (!semantic && !focus?.topic && originalCandidates.length && !originalCandidates.some(c=>c.id===candidate.id)
    && (!selection.answerTarget?.trim() || !text.includes(selection.answerTarget)
      || !selection.evidence?.trim() || !text.includes(selection.evidence)
      || selection.kind !== 'question')) return false;
  if (['inspection_return_confirmation','inspection_loaner_offer','inspection_pending_pickup'].includes(candidate.action)) {
    return applyInspectionSpeechAnalysis(text, selection);
  }
  if (candidate.action.startsWith("inspection_ack_")) {
    inspectionAcknowledgementSelection = {text,id:candidate.id};
    try { handleScriptedStaffReply(text); } finally { inspectionAcknowledgementSelection = null; }
    return true;
  }
  if (candidate.action === "inspection_pickup_confirmation") return answerInspectionPickupArrangementConfirmation(text);
  if (candidate.action === "inspection_pickup_choice" && inspectionNearbyStoreCandidate(text)) return answerInspectionNearbyStore(text);
  if (candidate.action === "inspection_pickup_choice") return inspectionVisitWithLoanerContext(text)
    ? answerInspectionVisitWithLoaner(text) : answerInspectionPickupChoice(text);
  if (candidate.action === "inspection_wrong_name") return answerInspectionWrongName(text);
  if (candidate.action === "inspection_extra" && !(semantic && candidate.id === 'inspection_vehicle_condition_no_concerns')) return applyPickupExtra(text, candidate);
  // Score only the original speech. Model choices are never evidence of achievement.
  rememberFutureScriptedAchievements(text, -1);
  const commitState = (message) => {
    if (message?.audioId !== candidate.id || message?.emergencyAudio) return;
    if (candidate.action === 'inspection_identity') {
      const index = scenario.steps.findIndex(s => s.key === 'confirmed_identity');
      if (state.scriptStep === index) {
        state.scriptStep = index + 1;
        state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
      }
    }
    if (["inspection_booking_intent", "inspection_weekday"].includes(candidate.action)) {
      if (candidate.action === "inspection_weekday") state.questionRepeats["inspection-day-preference-answer"] = 1;
      const index = scenario.steps.findIndex(step => step.key === "asked_availability");
      if (index >= state.scriptStep) {
        state.scriptStep = index + 1;
        state.currentState = scenario.steps[state.scriptStep]?.state || state.currentState;
      }
    }
    if (candidate.action === "inspection_mileage") {
      state.inspectionMileageAsked = true;
      if (/どれ(?:くらい|ぐらい).*時間.*かか/.test(message.text)) state.inspectionDurationQuestionAsked = true;
    } else if (candidate.action === "inspection_contact") {
      state.inspectionReminderContactAnswered = true;
    } else if (candidate.action === "inspection_reason") {
      state.inspectionPickupReason = inspectionPickupReasons.find(r => r.audioId === candidate.id).key;
      if (state.inspectionPickupPhase === "reason") state.inspectionPickupPhase = "proposal";
      if (inspectionPickupReasonQuestion(text)) markInspectionPickupMetric("pickup_reason_confirmed", true, text);
    } else if (candidate.action === "inspection_location") {
      // Answer the location without implicitly accepting a pickup or a reservation.
      state.inspectionPickupPhase = "confirmation";
    }
  };
  state.turn += 1;
  addMessage("customer", candidate.text, { audioId: candidate.id, onReplyAccepted:commitState,
    ...(semantic ? {semanticSelection:{id:candidate.id,topic:selection.topic,answerTarget:selection.answerTarget ?? selection.evidence}} : {}) });
  renderProgress();
  return true;
}

function isStaffQuestion(text) {
  const normalized = normalizeScriptedText(text);
  return isScriptedQuestion(normalized) || hasTrailingServiceInquiry(normalized)
    || /(?:教えて|お聞かせ|お伺い)(?:ください|下さ|いただ|できます)/.test(text);
}

function staffQuestionClauses(text) {
  return text.split(/(?<=[。！？?\n])|(?<=か)[、,\s]*(?=(?:あと|それと|それから|また)[、,\s]|(?:あと|それと|それから)(?:代車|走行距離|追加))/)
    .map(clause => clause.trim()).filter(isStaffQuestion);
}

function inspectionCompoundReplies(text) {
  if (state.scriptStep < 4 || hasInspectionAppointmentProposalEvidence(text)
    || isInspectionFinalClosingThanks(text)) return [];
  const questions = staffQuestionClauses(text);
  if (questions.length < 2) return [];
  const replies = new Map();
  for (const answerTarget of questions) {
    let topic, id;
    if (asksCurrentMileage(answerTarget)) {
      topic = "mileage";
      id = inspectionHighMileage() ? inspectionMileageReply().audioId : "inspection_current_mileage_customer";
    } else if (asksInspectionReminderContactDestination(answerTarget)) {
      topic = "contact";
      id = "inspection_confirmed_reminder_contact_customer";
    } else if (asksInspectionLoanerNeed(answerTarget)) {
      if (state.inspectionPickupActive || state.inspectionPickupOutcome === "pickup"
        || state.pickupAudioMemory?.family || pickupAudioSettings()?.waiting === "family"
        || asksInspectionWaitingMethodConfirmation(answerTarget)) return [];
      topic = "loaner";
      id = state.inspectionWaitingMethod === "store" ? "inspection_confirmed_waiting_customer"
        : /(?:用意|準備|手配)/.test(answerTarget) && !/必要/.test(answerTarget)
          ? "inspection_explained_loaner_retry" : "inspection_booking_invitation_accept_customer";
    } else if (inspectionReplyFocus(answerTarget)?.topic === "work") {
      const candidate = inspectionFocusedCandidates(answerTarget)?.[0];
      if (!candidate) return [];
      id = candidate.id;
      topic = asksInspectionGlassDamage(answerTarget) ? "damage"
        : id === "inspection_vehicle_condition_no_concerns" ? "condition" : "work";
    }
    const item = audioIndex.get(id);
    if (!item || !audioPath(id)) return [];
    if (!replies.has(topic)) replies.set(topic, {topic, answerTarget, id, text: item.text});
  }
  return [...replies.values()];
}

function answerInspectionCompoundQuestions(text, replies) {
  const transcript = state.transcript;
  const spoken = [];
  rememberFutureScriptedAchievements(text, -1);
  state.turn += 1;
  const send = (index) => {
    const {topic, answerTarget, id, text: reply} = replies[index];
    addMessage("customer", reply, {audioId: id, answerTarget, deferCustomerPlayback: true,
      onReplyAccepted(message) {
        if (message.audioId !== id || message.emergencyAudio) return;
        if (topic === "mileage") state.inspectionMileageAsked = true;
        if (topic === "contact") state.inspectionReminderContactAnswered = true;
        if (topic === "loaner" && id !== "inspection_confirmed_waiting_customer") {
          state.inspectionWaitingMethod = "loaner";
          state.inspectionLoanerRequested = true;
          markScriptedStepPassed(scenario.steps.find(step => step.key === "confirmed_waiting"), "お客様が代車利用を希望");
        }
      },
      onCommitted(message) {
        if (message.audioSrc) spoken.push(message);
        if (index + 1 < replies.length) return send(index + 1);
        if (!els.audioEnabled?.checked || !spoken.length) return startSpeechInputAfterCustomer();
        const play = (part) => {
          if (state.transcript !== transcript || state.ended) return;
          if (part === spoken.length) {
            setCustomerReplyPending(false);
            return startSpeechInputAfterCustomer();
          }
          playAudio(spoken[part].audioSrc, spoken[part].text, false, () => play(part + 1));
        };
        setCustomerReplyPending(true);
        play(0);
      }
    });
  };
  send(0);
  renderProgress();
}

function inspectionAmbiguousAppointmentTimes(text) {
  const n = normalizeScriptedText(text);
  return hasInspectionAppointmentProposalEvidence(text)
    && extractScheduleTimeOptions(n).length > 1
    && !(state.scriptedPartialReplies.inspectionPickupDate
      && inspectionRepeatedAppointmentTimeAnswer(inspectionAdmissionTimeText(text)))
    && staffQuestionClauses(text).length === 1
    && !/(?:それとも|どちら|どっち|(?:時|半)(?:か|もしくは|または)|いや|失礼|訂正|ではなく|ではなし|やっぱり|改め|難し|空き|空い|埋ま|返却|お返し|お渡し|納車|終了|引取|お届け|預かり|終わ|まで)/.test(n);
}

function inspectionReferenceOnly(text) {
  return /^(?:(?:はい|では|それでは)[、,\s]*)*(?:それ|そちら|その方|そのほう)(?:で|を)(?:お願い(?:します|できますか|してもよろしい)|よろしい|大丈夫)(?:ですか|でしょうか|ますか)?[。！？?]*$/.test(normalizeScriptedText(text));
}

function inspectionNeedsMeaningSelection(text, question, scheduleCandidate) {
  const n = normalizeScriptedText(question);
  const contextualReference = inspectionReferenceOnly(question)
    && state.transcript.some(message => message.role === "customer");
  if ((!isStaffQuestion(question) && !contextualReference) || isInspectionOperationalNoiseUtterance(text)
    || inspectionReplyFocus(text)?.topic || inspectionWrongNameAudio(text)
    || inspectionMultipleDateChoice(text) || isInspectionFinalClosingThanks(text)
    || hasScriptedAppointmentRecapEvidence(text) || hasInspectionAppointmentProposalEvidence(question)
    || inspectionAddressConfirmation(text) || inspectionNearbyStoreCandidate(text)
    || scheduleCandidate || inspectionStoreWaitingCandidate(text)
    || asksInspectionLoanerNeed(question) || asksInspectionWaitingMethodConfirmation(question)
    || isInspectionPickupChoiceQuestion(text) || asksInspectionPickupArrangementConfirmation(text)
    || state.inspectionPickupActive && (inspectionPickupReasonQuestion(question) || asksInspectionPickupLocation(question))) return false;
  if (hasInspectionAppointmentProposalEvidence(text) && /^(?:いかが|よろしい|大丈夫)/.test(n)) return false;
  const step = scenario.steps[state.scriptStep];
  return !step || !scriptedStepMatches(question, step);
}

function handleInspectionLlmReply(text) {
  if (hasInspectionPickupVisitConflict(text)
    || state.inspectionPickupOutcome === "pickup"
      && /(?:来ていただく|来店いただく).{0,12}(?:取りに|引取に|引き取りに)伺う/.test(normalizeScriptedText(text))) {
    return handleScriptedStaffReply(text);
  }
  if (state.proposedAppointment && isInspectionAcknowledgementOnlyAfterAppointment(text)) {
    return handleScriptedStaffReply(text);
  }
  // 来店・代車を一緒に提案されたときは、来店手段の相談を先に済ませる。
  // 来店時に必要な代車だけを尋ねる後続の質問とは区別する。
  const question = inspectionLastQuestionClause(text);
  if (isPickupInspectionScenario() && state.inspectionPickupActive
    && /(?:どこ|どちら)/.test(question) && asksInspectionPickupLocation(question)
    && handleInspectionPickupPriorityReply(text, question, true)) return;
  if (isPickupInspectionScenario() && !state.inspectionPickupPhase && !state.inspectionPickupActive
    && !state.proposedAppointment && !state.inspectionBookingCancelled
    && inspectionDirectArrivalConfirmation(text) && asksInspectionLoanerNeed(question)
    && /(?:来店|お越し|来て)いただ(?:いて|き).{0,45}代車.{0,18}(?:用意|手配|準備)/.test(normalizeScriptedText(text))
    && /(?:乗って|お帰り|帰って)/.test(normalizeScriptedText(question))) {
    rememberFutureScriptedAchievements(text, -1);
    startInspectionPickupRequest("来店と代車の提案に対し、受付方法を相談するため引取希望を伝えました。");
    return;
  }
  const rejected = isPickupInspectionScenario() && state.pickupAudioMemory?.rejected;
  if (rejected?.kind === "later_time" && !state.pickupAudioMemory.adjusted
    && !inspectionAppointmentDateCandidates(text).length && /\d{1,2}時(?!間)/.test(normalizeScriptedText(text))) {
    text = `${rejected.month}月${rejected.day}日 ${text}`;
  }
  const resolver = window.ROLEPLAY_INTENT_ASSIST;
  const scheduleCandidate = inspectionSpeechAnalysisCandidates(text)[0];
  const fallback = () => {
    if (answerInspectionMultipleDateChoice(text)) return;
    if (scheduleCandidate?.action === "inspection_return_confirmation" && applyInspectionSpeechAnalysis(text)) return;
    const waiting = inspectionStoreWaitingCandidate(text);
    if (waiting) return applyPickupExtra(text,waiting);
    if (answerInspectionNearbyStore(text) || answerInspectionAddressConfirmation(text)) return;
    if (answerInspectionServiceDismissal(text) || answerInspectionPartialAppointment(text)
      || answerInspectionTimePreference(text)) return;
    if (!inspectionReplyFocus(text)?.topic && handleInspectionBookingOutcome(text)) return;
    if (!handlePickupAudioMemory(text)) return handleScriptedStaffReply(text);
  };
  const previousReply = state.transcript.findLast(message => message.role === "customer");
  const repeatedClarification = inspectionReferenceOnly(text)
    && ["inspection_confirmed_waiting_retry", "inspection_proposed_appointment_retry"].includes(previousReply?.audioId);
  if (repeatedClarification || inspectionAmbiguousAppointmentTimes(text)) {
    state.turn += 1;
    const item = audioIndex.get(repeatedClarification ? previousReply.audioId : "inspection_proposed_appointment_retry");
    return addMessage("customer", item.text, {audioId: item.id, answerTarget: question});
  }
  const replies = inspectionCompoundReplies(text);
  if (replies.length) {
    resolver?.noteCandidates?.(replies);
    return answerInspectionCompoundQuestions(text, replies);
  }
  if (!resolver?.enabled() || !resolver.select || !inspectionNeedsMeaningSelection(text, question, scheduleCandidate)) return fallback();
  const candidates = inspectionSemanticCandidates(text);
  if (!candidates.length) return fallback();
  resolver.noteCandidates?.(candidates);
  const transcript = state.transcript;
  const activeScenario = scenario;
  const request = { text, live: true, candidates,
    context: { phase: candidates.some(c => c.action === "inspection_wrong_name")
      ? `inspection:identity:${String(scenario.customerName).slice(0, 25)}` : `inspection:${state.inspectionPickupPhase || state.scriptStep}`,
      situation: JSON.stringify({...(inspectionVisitWithLoanerContext(text) ? {proposalContext:'代車提供は来店提案の条件。引取希望は未解決。最後の問いは来店か引取かの選択（waiting）。代車だけへの了承にしない。'} : {}),admission:((a) => a ? {month:a.month,day:a.day,hour:a.hour,minute:a.minute,period:a.period} : null)(state.proposedAppointment || state.inspectionAppointmentCandidate),pickupPending:Boolean(state.inspectionPickupActive),pickupOutcome:state.inspectionPickupOutcome || null,delivery:state.pickupAudioMemory?.delivery || null,loanerRequested:Boolean(state.inspectionLoanerRequested)}),
      additionalAnswered: hasInspectionOilChangeRequest(), timeExplained: state.inspectionDurationQuestionAsked === true },
    history: transcript.slice(0, -1).filter(m => ["staff", "customer"].includes(m.role))
      .slice(-4).map(m => ({ role: m.role, text: m.text.slice(0, 250) })) };
  setCustomerReplyPending(true);
  return Promise.resolve().then(() => resolver.select(request)).catch(() => null).then(selection => {
    if (state.transcript !== transcript || scenario !== activeScenario || state.ended || !state.started) return;
    setCustomerReplyPending(false);
    if (!applyInspectionLlmSelection(text, selection, candidates)) {
      const target = inspectionLastQuestionClause(text);
      const canUseAnalysis = selection?.id === 'rule' && !selection.guard
        && selection.kind === 'question' && selection.evidence?.trim()
        && text.includes(selection.evidence) && selection.answerTarget?.trim()
        && text.includes(selection.answerTarget)
        && normalizeScriptedText(selection.answerTarget) === normalizeScriptedText(target);
      inspectionSemanticContext = canUseAnalysis ? {...selection,text} : null;
      try {
        return fallback();
      } finally { inspectionSemanticContext = null; }
    }
  });
}

// 入庫時刻の回答と終了・返却時刻、予約できない時刻を分離する。
function inspectionAdmissionTimeText(text) {
  const timeText = normalizeKanjiScheduleHours(inspectionAdmissionScheduleText(text));
  return timeText.split(/[。！？!?、,]/).filter(clause => {
    if (!/\d{1,2}時(?!間)/.test(clause)) return true;
    if (/(?:終了|返却|お返し|納車|届け|完了|未定)/.test(clause)) return false;
    return /しか(?:空いて|空きが|予約でき)/.test(clause)
      || !/(?:空いていません|空いておりません|埋ま|いっぱい|満席|できません|難しい|無理)/.test(clause);
  }).join('。');
}

// 同じ時刻の繰り返しと「13時、一時ですね」のような言い直しをまとめる。
function inspectionRepeatedAppointmentTimeAnswer(text) {
  if (/(?:または|もしくは|それとも|どちら|どっち|時(?:半)?か|ではなく|訂正|変更|やっぱり|じゃなく)/.test(text)) return null;
  const clock = /(午前|午後)?(\d{1,2})時(?!間|点)(?:半|\d{1,2}分)?/g;
  const times = [...text.matchAll(clock)];
  if (times.length < 2) return null;
  const first = times[0];
  const hour = Number(first[2]);
  const sameTime = (match) => match[0] === first[0]
    || (hour >= 13 && hour <= 23 && !first[1] && !match[1]
      && Number(match[2]) === hour - 12
      && first[0].slice(first[2].length) === match[0].slice(match[2].length)
      && text.slice(match.index + match[0].length).startsWith("ですね"));
  if (!times.every(sameTime)) return null;
  return text.replace(clock, (match, period, digits, index) => index === first.index ? match : "");
}

// 両車検で同じ日付・時刻の保持を使用し、引取の場所確認には割り込まない。
function inspectionMultipleDateChoice(text) {
  if (!isVehicleInspectionScenario() || state.ended || state.proposedAppointment) return false;
  const n = normalizeScriptedText(text);
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  const choice = n.match(/\d{1,2}月\d{1,2}日(?:か|と|、|\s)*\d{1,2}日/);
  if (!choice || !/(?:どちら|いかが)/.test(q)) return false;
  const dates = inspectionAppointmentDateCandidates(n);
  return dates.length === 2
    && dates[0].index === choice.index
    && dates[1].end === choice.index + choice[0].length
    && !/(?:終了|返却|納車)/.test(n)
    && !asksCurrentMileage(q) && !asksInspectionVehicleConcerns(q) && !asksInspectionLoanerNeed(q);
}
function answerInspectionMultipleDateChoice(text) {
  if (!inspectionMultipleDateChoice(text)) return false;
  state.turn += 1;
  const match = normalizeScriptedText(text).match(/(\d{1,2})月(\d{1,2})日(?:か|と|、|\s)*(\d{1,2})日/);
  const dateText = `${Number(match[1])}月${Math.min(Number(match[2]),Number(match[3]))}日`;
  const id = 'inspection_preferred_earlier_date_customer';
  addMessage('customer','では、早い方の日でお願いします。',{audioId:id,onReplyAccepted: message => {
    // Keep only the date after the registered reply is accepted; never invent a time.
    if (message.audioId !== id || message.emergencyAudio) return;
    state.scriptedPartialReplies.inspectionPickupDate = {text:dateText};
    if (state.inspectionAppointmentCandidate &&
      `${Number(state.inspectionAppointmentCandidate.month)}月${Number(state.inspectionAppointmentCandidate.day)}日` !== dateText)
      state.inspectionAppointmentCandidate = null;
  }});
  renderProgress();
  return true;
}

function answerInspectionPartialAppointment(text) {
  if (!isVehicleInspectionScenario() || state.proposedAppointment
    || state.inspectionBookingCancelled || state.inspectionPickupActive || state.inspectionPickupPhase) return false;
  const q = inspectionLastQuestionClause(text);
  let admission = inspectionAdmissionTimeText(text);
  const partial = state.scriptedPartialReplies.inspectionPickupDate;
  const repeatedTime = partial && inspectionRepeatedAppointmentTimeAnswer(admission);
  if (asksInspectionIdentityConfirmation(q) || asksInspectionCallTimingPermission(q)
    || asksInspectionForCustomerQuestions(q) || asksInspectionPickupLocation(q)
    || asksCurrentMileage(q) || asksInspectionVehicleConcerns(q) || asksInspectionLoanerNeed(q)
    || asksInspectionReminderContactDestination(q) || hasExplicitBookingContinuationConfirmation(repeatedTime || text)) return false;
  if (repeatedTime) admission = repeatedTime;
  // 候補日の直後の時刻回答では、同音の「開いて」も空き案内として扱う。
  const availabilityAnswer = partial && admission.match(/^(?:はい[。.]?)?(?:お時間(?:は|が)?[。.]?)?((?:午前|午後)?\d{1,2}時(?:半|\d{1,2}分)?(?:から|は|なら)?)(?:[空開]いて(?:おり|い)?ます|空き(?:が)?あります)[。.!！]*$/);
  if (availabilityAnswer) admission = availabilityAnswer[1] + "空いております";
  // 「では21日」の月は直前の予約候補だけから補う。所要日数は補わない。
  if (partial && !/\d{1,2}月/.test(admission)
    && /\d{1,2}日(?:は|に|で|の|[月火水木金土日]曜)/.test(admission)
    && !/(?:日車検|日間|日ほど|日程度|泊)/.test(admission)) {
    admission = admission.replace(/(\d{1,2})日/, partial.text.match(/\d{1,2}月/)[0]+'$1日');
  }
  const dates = [...new Set(inspectionAppointmentDateCandidates(admission)
    .map(({month, day}) => `${Number(month)}月${Number(day)}日`))];
  const times = [...admission.matchAll(/\d{1,2}時(?!間)/g)];
  if (!hasInspectionAppointmentProposalEvidence(admission)
    && !(dates.length === 1 && hasInspectionAppointmentProposalEvidence(text))
    && !availabilityAnswer
    && !/\d{1,2}時.*(?:来店|お越し).*(?:ください|お願い)/.test(admission)) return false;
  if (dates.length === 1 && times.length === 0) {
    const candidate = state.inspectionAppointmentCandidate;
    const dateText = dates[0];
    if (candidate && `${Number(candidate.month)}月${Number(candidate.day)}日` !== dateText) {
      state.inspectionAppointmentCandidate = null;
    }
    const repeated = partial?.text === dateText;
    state.scriptedPartialReplies.inspectionPickupDate = {text:dateText};
    rememberFutureScriptedAchievements(text,-1);
    if (isPickupInspectionScenario() && (partial || candidate) && inspectionDirectArrivalConfirmation(q)) {
      startInspectionPickupRequest("来店可否の確認に対し、引取希望を伝えました。");
      return true;
    }
    state.turn += 1;
    addMessage('customer',repeated ? 'はい。' : '何時が空いていますか？',
      {audioId:repeated ? 'inspection_thanked_customer_retry' : 'inspection_appointment_time_missing_retry'});
    renderProgress();
    return true;
  }
  if (dates.length || times.length !== 1 || !partial) return false;
  const combined = `${partial.text} ${admission}`;
  const proposal = inspectionAppointmentProposalMatch(combined);
  if (!proposal || inspectionAppointmentBeforeAvailableFrom(combined)) return false;
  state.inspectionAppointmentCandidate = {text:combined,...proposal};
  rememberFutureScriptedAchievements(combined,-1);
  if (isPickupInspectionScenario() && inspectionDirectArrivalConfirmation(q)) {
    rememberFutureScriptedAchievements(text, -1);
    startInspectionPickupRequest("入庫時刻を保持し、来店可否の確認に引取希望を伝えました。");
    return true;
  }
  if (!isPickupInspectionScenario() && declaresInspectionBookingAvailability(admission)) {
    // 具体時刻で予約可能と伝え、お客様が了承したため、通常車検では予約を確定する。
    state.proposedAppointment = proposal;
    state.inspectionAppointmentIncomplete = false;
    markScriptedStepPassed(scenario.steps.find(step => step.key === "proposed_appointment"), `${partial.text} ${text}`);
    delete state.scriptedPartialReplies.inspectionPickupDate;
  }
  state.turn += 1;
  addMessage('customer','では、その時間でお願いします。',{audioId:'inspection_appointment_single_time_customer'});
  renderProgress();
  return true;
}

function inspectionTimePeriodAvailability(text) {
  const n = normalizeScriptedText(text);
  const result = {morning:null,afternoon:null};
  const periods = [...n.matchAll(/午前(?:中)?|午後/g)];
  periods.forEach((match,index) => {
    const key = match[0].startsWith('午前') ? 'morning' : 'afternoon';
    const clause = n.slice(match.index, periods[index+1]?.index).split(/[。！？!?]/)[0];
    const only = /しか(?:空いて|空きが|予約でき)/.test(clause);
    const unavailable = !only && /(?:いっぱい|満席|埋ま|難し|空いていません|空いておりません|できません|無理)/.test(clause);
    result[key] = !unavailable;
  });
  return result;
}

function answerInspectionTimePreference(text) {
  if (!isVehicleInspectionScenario() || state.proposedAppointment || state.inspectionBookingCancelled) return false;
  const n = normalizeScriptedText(text);
  const q = normalizeScriptedText(inspectionLastQuestionClause(text));
  if (asksInspectionIdentityConfirmation(q) || asksInspectionCallTimingPermission(q)
    || asksInspectionForCustomerQuestions(q) || asksInspectionPickupLocation(q)
    || asksCurrentMileage(q) || asksInspectionVehicleConcerns(q) || asksInspectionLoanerNeed(q)
    || asksInspectionReminderContactDestination(q) || /\d{1,2}時(?!間)/.test(n)) return false;
  if (!isScriptedQuestion(q) || !/(?:お好きな時間|希望.{0,6}時間|時間.{0,6}希望|時間帯|何時.{0,8}(?:希望|都合|よろし)|いつでも.{0,8}(?:お時間|時間)|(?:午前|午後).{0,12}(?:都合|いかが|よろし))/.test(n)
    || /(?:作業時間|所要時間|何時間|終了|返却|何日|曜日|土日|平日)/.test(q)) return false;
  const periods = inspectionTimePeriodAvailability(text);
  const afternoonOnly = periods.afternoon === true && periods.morning !== true;
  if (periods.morning === false && periods.afternoon !== true
    || periods.afternoon === false && periods.morning !== true) return false;
  rememberFutureScriptedAchievements(text,-1);
  state.turn += 1;
  const reply = afternoonOnly ? '午後でお願いします。' : '午前中でお願いします。';
  const audioId = afternoonOnly ? 'inspection_preferred_afternoon_customer' : 'inspection_preferred_morning_customer';
  const ready = Boolean(audioPath(audioId));
  window.ROLEPLAY_INTENT_ASSIST?.noteDecision?.({candidate:reply,reason:ready?'希望時間への回答・登録音声を使用':'希望時間への回答。対応音声が未登録のため非常対応として記録'});
  addMessage('customer',reply,{audioId});
  renderProgress();
  return true;
}

function inspectionDecisionState() {
  return {step:state.scriptStep, mileage:!!state.inspectionMileageAsked,
    durationQuestion:!!state.inspectionDurationQuestionAsked, contact:!!state.inspectionReminderContactAnswered,
    pickupPhase:state.inspectionPickupPhase || '', pickupOutcome:state.inspectionPickupOutcome || '',
    loanerRequested:!!state.inspectionLoanerRequested};
}

function handleReply(event) {
  event.preventDefault();
  if (!state.started || state.ended || state.customerReplyPending) return;
  const text = normalizeLoanerHomophone(els.staffInput.value.trim());
  if (!text) return;
  inspectionDecisionBefore = inspectionDecisionState();

  stopSpeechInput({ preserveSession: true });
  stopCustomerPlayback();
  clearStaffInput();
  addMessage("staff", text);
  window.ROLEPLAY_INTENT_ASSIST?.beginDecision?.({answerTarget: isVehicleInspectionScenario() ? inspectionLastQuestionClause(text) : text});
  if (answerInspectionServiceDismissal(text)) return;
  if (scenario.mode === "staff-led-scripted") {
    return handleInspectionLlmReply(text);
  }
  const analysis = analyzeStaff(text);
  state.turn += 1;

  const resolver = window.ROLEPLAY_INTENT_ASSIST;
  const question = inspectionLastQuestionClause(text);
  const needsMeaning = isStaffQuestion(question) && !isInspectionOperationalNoiseUtterance(text)
    && analysis.decision === "continue" && !analysis.asked_service_request && !analysis.asked_vehicle_concern
    && !hasAffirmativeServiceTime(normalizeScriptedText(question)) && !analysis.next_action_confirmed
    && !analysis.closed_visit && !asksInspectionWaitingMethodConfirmation(question)
    && !hasInspectionWaitingChoiceOffer(question) && !branchingWaitingCandidate();
  const candidates = needsMeaning ? llmReplyCandidates(analysis)
    .filter(candidate => ["additional_request", "additional_none"].includes(candidate.action)) : [];
  if (resolver?.enabled() && resolver.select && candidates.length) {
    const transcript = state.transcript;
    const activeScenario = scenario;
    const request = { text, live: true, candidates,
      context: { phase: state.currentState, additionalAnswered: state.additionalServiceAnswered,
        timeExplained: state.serviceTimeExplained && !state.serviceTimeNeedsReconfirmation },
      history: state.transcript.slice(0, -1).filter(m => ["staff", "customer"].includes(m.role))
        .slice(-4).map(m => ({ role: m.role, text: m.text.slice(0, 250) })) };
    setCustomerReplyPending(true);
    return Promise.resolve().then(() => resolver.select(request)).catch(() => null).then(selection => {
      if (state.transcript !== transcript || scenario !== activeScenario || state.ended || !state.started) return;
      setCustomerReplyPending(false);
      const supported = selection?.kind === "question" && selection.topic === "work"
        && candidates.some(candidate => candidate.id === selection.id)
        && selection.evidence?.trim() && text.includes(selection.evidence)
        && selection.answerTarget?.trim() && text.includes(selection.answerTarget)
        && normalizeScriptedText(question).replace(/[。？?]+$/, "")
          .endsWith(normalizeScriptedText(selection.answerTarget).replace(/[。？?]+$/, ""));
      completeBranchingReply(analysis, null, supported ? selection : null);
    });
  }
  if (resolver?.enabled() && !resolver.select && resolver.resolve && candidates.length) {
    const transcript = state.transcript;
    const activeScenario = scenario;
    setCustomerReplyPending(true);
    return Promise.resolve().then(() => resolver.resolve(text)).catch(() => null).then(intent => {
      // Reset, scenario change, or manual finish invalidates this pending turn.
      if (state.transcript !== transcript || scenario !== activeScenario || state.ended || !state.started) return;
      setCustomerReplyPending(false);
      completeBranchingReply(analysis, intent);
    });
  }
  completeBranchingReply(analysis);
}

function completeBranchingReply(analysis, conversationIntent = null, selection = null) {

  if (analysis.decision === "pickup_accepted_immediately") {
    state.ended = true;
    addMessage("system", "引取を検出しました。ロープレを終了します。", {
      audioId: scenario.audio.pickupDetectedEnd
    });
    finishRoleplay({ keepCustomerPlayback: true });
    return;
  }

  const customer = (selection && applyLlmReplySelection(analysis, selection))
    || nextCustomerMessage(analysis, conversationIntent);
  const finished = state.ended;
  addMessage("customer", customer.text, {
    audioId: customer.audioId,
    onCommitted: finished
      ? () => finishRoleplay({ keepCustomerPlayback: true })
      : null
  });

  renderProgress();
}

function finishRoleplay(options = {}) {
  stopSpeechInput();
  if (!options.keepCustomerPlayback) stopCustomerPlayback();
  if (!state.started) return;
  state.ended = true;
  cancelPendingCustomerReply();
  const result = scoreRoleplay();
  renderResults(result);
  renderConversation();
  renderProgress();
  if (!state.resultSaved && isValidEmployeeCode(state.employeeCode)) {
    state.resultSaved = true;
    const completedAt = new Date().toISOString();
    const startedAtMs = state.startedAt ? Date.parse(state.startedAt) : Date.now();
    queueHistoryRecord("saveResult", {
      employeeCode: state.employeeCode,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      scenarioMode: scenario.mode || "customer-led",
      score: result.score,
      startedAt: state.startedAt || completedAt,
      completedAt,
      durationSeconds: Math.max(0, Math.round((Date.now() - startedAtMs) / 1000)),
      good: result.good,
      improve: result.improve,
      judgements: result.judgements,
      recommendedTalkTitle: result.recommendedTalkTitle || "推奨トーク",
      recommendedTalk: result.recommendedTalk || "",
      transcript: state.transcript.slice(0, 300).map((message) => ({
        role: message.role,
        text: String(message.text || "").slice(0, 1000),
        responseSource: ["llm","adjusted","rule","analyzed"].includes(message.responseSource) ? message.responseSource : "unknown",
        responseReason: String(message.responseReason || "").slice(0,80),
        ...(message.emergencyAudio ? {emergencyAudio:message.emergencyAudio} : {}),
        ...(message.decision ? {decision:message.decision} : {}),
        release: ROLEPLAY_RELEASE
      }))
    });
  }
  if (els.employeeCode) els.employeeCode.disabled = false;
}

function scoreRoleplay() {
  if (scenario.mode === "staff-led-scripted") return scoreScriptedRoleplay();

  const merged = state.analyses.reduce((acc, item) => {
    scenario.scoring.forEach((metric) => {
      acc[metric.key] = Boolean(acc[metric.key] || item[metric.key]);
    });
    acc.accepted_pickup = Boolean(acc.accepted_pickup || item.accepted_pickup);
    acc.pressured_customer = Boolean(acc.pressured_customer || item.pressured_customer);
    acc.refused_pickup = Boolean(acc.refused_pickup || item.refused_pickup);
    acc.proposed_time = Boolean(acc.proposed_time || item.proposed_time);
    acc.proposed_family_visit = Boolean(acc.proposed_family_visit || item.proposed_family_visit);
    return acc;
  }, {});

  const reason = state.pickupReason || state.currentObjection;
  const applicableMetrics = scenario.scoring.filter((metric) => {
    if (metric.requiresVisitBooking) return state.currentState === "VISIT_GUIDANCE" && !merged.accepted_pickup;
    if (metric.key === "proposed_weekend") return reason === "work";
    if (metric.key === "proposed_other_store") {
      return ["distance", "drivingConfidence"].includes(reason);
    }
    return true;
  });
  const metricAchieved = (metric) => {
    if (metric.key === "asked_additional_service") {
      return state.serviceRequestAsked && state.vehicleConcernAsked;
    }
    if (metric.key === "explained_service_time") {
      return isServiceTimeRequirementSatisfied(
        merged.explained_service_time,
        state.serviceTimeNeedsReconfirmation
      );
    }
    if (metric.key === "proposed_other_store" && ["distance", "drivingConfidence"].includes(reason)) {
      return Boolean(merged.proposed_other_store || merged.proposed_family_visit);
    }
    return Boolean(merged[metric.key]);
  };
  const applicablePoints = applicableMetrics.reduce((sum, metric) => sum + metric.points, 0);
  const missedMetrics = applicableMetrics.filter((metric) => !metricAchieved(metric));
  const earnedPoints = applicablePoints - missedMetrics.reduce((sum, metric) => sum + metric.points, 0);
  const baseScore = applicablePoints > 0 ? Math.round((earnedPoints / applicablePoints) * 100) : 0;
  const penalties = [];

  if (merged.accepted_pickup && !merged.explained_visit_benefit) {
    penalties.push({ points: 25, label: "来店メリットを説明する前に引取を確定しました",
      feedback: "来店提案前に引取を確定した可能性があります" });
  }
  if (merged.pressured_customer) {
    penalties.push({ points: 10, label: "来店を強く迫る表現がありました" });
  }
  if (merged.refused_pickup) {
    penalties.push({ points: 10, label: "引取を強く拒否する表現がありました" });
  }
  if (!proposalMatchesCustomerReason(merged)) {
    penalties.push({ points: 15, label: "お客様の事情に合う提案が確認できませんでした",
      feedback: "お客様の事情に合った提案を選ぶ必要があります" });
  }
  const rawScore = baseScore - penalties.reduce((sum, item) => sum + item.points, 0);
  const score = Math.max(0, Math.min(100, rawScore));

  const missedItems = missedMetrics.map((metric) => {
    const action = metric.action || metric.label;
    let detail = `${action}ことを意識すると、より良い応対になります`;
    if (metric.key === "explained_service_time" && state.serviceTimeNeedsReconfirmation) {
      detail = "追加作業を受け付けた後に、変更後の作業時間または時間に変更がないことを再案内しましょう";
    }
    if (metric.key === "asked_additional_service") {
      const missing = [
        ...(!state.serviceRequestAsked ? ["点検以外のご用命"] : []),
        ...(!state.vehicleConcernAsked ? ["お車で気になる点"] : [])
      ];
      detail = `${missing.join("と")}を確認してください`;
    }
    return { label: metric.label, points: metric.points, detail };
  });
  const good = applicableMetrics.filter(metricAchieved)
    .map((metric) => `${metric.action || metric.label}ことができています`);
  const improve = missedItems.map((item) => item.detail);
  penalties.forEach((item) => improve.unshift(item.feedback || item.label));
  const missingMetricKeys = missedMetrics.map((metric) => metric.key);

  return {
    score,
    scoreDetails: { earnedPoints, applicablePoints, baseScore, rawScore, penalties, missedItems },
    good: good.slice(0, 4),
    improve: improve.slice(0, 4),
    recommendedTalkTitle: "次回の改善トーク",
    recommendedTalk: buildImprovementTalk(missingMetricKeys, reason, {
      serviceTimeNeedsReconfirmation: state.serviceTimeNeedsReconfirmation
    }),
    judgements: applicableMetrics.filter((metric) => metric.requiresVisitBooking)
      .map((metric) => `${metric.label}：${metricAchieved(metric) ? "確認済み" : "未確認"}`)
      .concat(state.analyses.map((analysis, index) => {
        const strength = analysis.pickup_acceptance_strength;
        const confidence = Math.round(analysis.confidence * 100);
        return `${index + 1}回目: 引取確定度 ${strength} / 信頼度 ${confidence}%`;
      }))
  };
}

function inspectionConversationMetricAchieved(metricKey) {
  const transcript = Array.isArray(state.transcript) ? state.transcript : [];
  const staffUtterances = transcript
    .filter((message) => message.role === "staff")
    .map((message) => normalizeScriptedText(message.text))
    .filter(Boolean);
  const customerEvidence = normalizeScriptedText(
    transcript
      .filter((message) => message.role === "customer")
      .map((message) => message.text)
      .join(" ")
  );
  const staffEvidence = staffUtterances.join(" ");
  const customerRequestedLoaner = state.inspectionLoanerRequested
    || /(?:代車|代わりのお車|代替車).{0,24}(?:用意|準備|手配|お願い|できますか)/.test(customerEvidence);
  const loanerWasConfirmed = transcript.some((message, index) => {
    if (message.role !== "staff") return false;
    if (hasInspectionLoanerConfirmation(message.text)) return true;
    const previous = transcript[index - 1];
    const previousWasLoanerRequest = previous?.role === "customer"
      && /(?:代車|代わりのお車|代替車).{0,24}(?:用意|準備|手配|お願い|できますか)/.test(
        normalizeScriptedText(previous.text)
      );
    return previousWasLoanerRequest
      && hasInspectionLoanerConfirmation(message.text, true);
  });

  if (metricKey === "pickup_reason_confirmed") {
    return staffUtterances.some((text) => inspectionPickupReasonQuestion(text));
  }
  if (metricKey === "pickup_circumstance_acknowledged") {
    return staffUtterances.some((text) =>
      inspectionPickupAcknowledgesReason(text, state.inspectionPickupReason)
    );
  }
  if (metricKey === "pickup_alternative_proposed") {
    return staffUtterances.some((text) =>
      inspectionPickupProposalEvidence(text, state.inspectionPickupReason).alternative
    );
  }
  if (metricKey === "pickup_choice_preserved") {
    return staffUtterances.some((text) =>
      inspectionPickupProposalEvidence(text, state.inspectionPickupReason).choicePreserved
    );
  }

  if (metricKey === "pickup_next_action") {
    if (!state.proposedAppointment || state.inspectionPickupPhase !== "resolved") return false;
    if (state.inspectionPickupOutcome === "visit") return true;
    if (state.inspectionPickupOutcome !== "pickup") return false;
    return Boolean(state.pickupAudioMemory?.location)
      || /(?:自宅|会社|職場|駐車場|住所)/.test(customerEvidence);
  }

  // 最終採点は会話の順番ではなく、「確認したか・説明したか」を会話全体で判定する。
  // 質問であることが必要な項目は個々の発話で確認し、説明項目だけを発話間で合算する。
  if (metricKey === "confirmed_identity") {
    return staffUtterances.some((text) => asksInspectionIdentityConfirmation(text));
  }
  if (metricKey === "introduced_self") {
    return staffUtterances.some((text) => hasInspectionSelfIntroduction(text));
  }
  if (metricKey === "thanked_customer") {
    return staffUtterances.some((text) => hasCourtesyExpression(text));
  }
  if (metricKey === "explained_inspection_notice") {
    const vehicleName = normalizeScriptedText(scenario.vehicleName || "");
    const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
    return Boolean(vehicleName && expiryDate)
      && staffEvidence.includes(vehicleName)
      && staffEvidence.includes("車検")
      && staffEvidence.includes(expiryDate);
  }
  if (metricKey === "asked_availability") {
    return staffUtterances.some((text) => hasInspectionAvailabilityRequest(text));
  }
  if (metricKey === "explained_available_period") {
    return hasInspectionAvailablePeriodEvidence("");
  }
  if (metricKey === "explained_duration_and_wait") {
    const mileageWasAsked = state.inspectionMileageAsked
      || staffUtterances.some((text) => asksCurrentMileage(text));
    const waitingWasExplained = staffUtterances.some((text) =>
      /(?:待|店内)/.test(text)
      && !/(?:待てません|待つことはできません|お待ちいただけません|店内待ちはできません)/.test(text)
    );
    return mileageWasAsked
      && hasSupportedInspectionDuration(staffEvidence)
      && waitingWasExplained;
  }
  if (metricKey === "explained_loaner") {
    const standardLoanerReservationWasExplained = /(?:代車|代わりのお車|代替車)/.test(staffEvidence)
      && /(?:用意|ご用意|準備|手配)/.test(staffEvidence)
      && /(?:早め|お早め|早期)/.test(staffEvidence)
      && /予約/.test(staffEvidence);
    return standardLoanerReservationWasExplained
      || customerRequestedLoaner && loanerWasConfirmed;
  }
  if (metricKey === "confirmed_booking_time") {
    return staffUtterances.some((text) => hasExplicitBookingContinuationConfirmation(text));
  }
  if (metricKey === "proposed_appointment") {
    return staffUtterances.some((text) =>
      hasInspectionAppointmentProposalEvidence(text)
      && Boolean(inspectionAppointmentProposalMatch(text))
    );
  }
  if (metricKey === "confirmed_waiting") {
    return staffUtterances.some((text) =>
      asksInspectionWaitingMethodConfirmation(text)
      || hasInspectionWaitingChoiceOffer(text)
    ) || (customerRequestedLoaner && loanerWasConfirmed);
  }
  if (metricKey === "asked_vehicle_concerns") {
    return staffUtterances.some((text) => asksInspectionVehicleConcerns(text));
  }
  if (metricKey === "explained_documents") {
    return hasInspectionDocumentGuidance(staffEvidence);
  }
  if (metricKey === "explained_lock_and_arrival") {
    const hasArrivalLeadTime = /(?:10分|十分|15分|十五分)/.test(staffEvidence)
      && /(?:早め|前)/.test(staffEvidence);
    return hasLockNutToolExpression(staffEvidence) && hasArrivalLeadTime;
  }
  if (metricKey === "confirmed_reminder_contact") {
    return hasInspectionReminderContactConfirmation("");
  }
  if (metricKey === "recapped_appointment") {
    return staffUtterances.some((text) => hasConfirmedInspectionAppointmentRecap(text));
  }
  if (metricKey === "closed_politely") {
    return staffUtterances.some((text) => isInspectionFinalClosingThanks(text));
  }
  return false;
}

function inspectionSpecificImprovement(metricKey) {
  const staffUtterances = (Array.isArray(state.transcript) ? state.transcript : [])
    .filter((message) => message.role === "staff")
    .map((message) => normalizeScriptedText(message.text))
    .filter(Boolean);
  const staffEvidence = staffUtterances.join(" ");

  if (metricKey === "explained_lock_and_arrival") {
    const arrival = /(?:10分|十分|15分|十五分)/.test(staffEvidence) && /(?:早め|前)/.test(staffEvidence);
    const tool = hasLockNutToolExpression(staffEvidence);
    if (arrival && !tool) return "ロックナットを使用している場合は専用工具を持参することを、明確に案内してください（早めの来店案内は確認済み）";
    if (tool && !arrival) return "10分または15分前の来店を案内してください（ロックナット用具の案内は確認済み）";
  }

  if (metricKey === "explained_available_period") {
    const expiryDate = normalizeScriptedText(scenario.expiryDate || "");
    const availableFrom = normalizeScriptedText(scenario.availableFrom || "");
    const hasExpiry = Boolean(expiryDate) && staffEvidence.includes(expiryDate);
    const hasAvailableFrom = Boolean(availableFrom)
      && staffUtterances.some((text) => hasInspectionAvailableFromInformation(text));
    if (hasExpiry && !hasAvailableFrom) {
      return `${scenario.availableFrom || "入庫可能日"}以降に作業可能であることを案内すると、より良い応対になります`;
    }
    if (!hasExpiry && hasAvailableFrom) {
      return `${scenario.expiryDate || "車検満了日"}の車検満了日を案内すると、より良い応対になります`;
    }
  }

  if (metricKey === "explained_documents") {
    const hasLuggageArea = /(?:荷物|荷室|トランク|ラゲージ|空荷|荷)/.test(staffEvidence);
    const hasEmptyAction = /(?:空|積|降|下)/.test(staffEvidence);
    const hasEmptyVehicleGuidance = hasLuggageArea && hasEmptyAction;
    const requiredDocuments = [
      ["車検証", staffEvidence.includes("車検証")],
      ["自賠責保険証明書", staffEvidence.includes("自賠責")],
      ["納税証明書", staffEvidence.includes("納税証明")]
    ];
    const missingDocuments = requiredDocuments
      .filter(([, present]) => !present)
      .map(([label]) => label);
    if (hasEmptyVehicleGuidance && missingDocuments.length) {
      return `不足している必要書類（${missingDocuments.join("・")}）を案内すると、より良い応対になります`;
    }
    if (!hasEmptyVehicleGuidance && missingDocuments.length === 0) {
      return "車内・荷室の荷物を降ろし、空の状態で来店することを案内すると、より良い応対になります";
    }
  }

  if (metricKey === "confirmed_reminder_contact") {
    const hasThreeDayReminder = /(?:3日前|三日前)/.test(staffEvidence)
      && /(?:連絡|電話)/.test(staffEvidence);
    const hasContactDestination = staffUtterances.some((text) =>
      asksInspectionReminderContactDestination(text)
    );
    if (hasThreeDayReminder && !hasContactDestination) {
      return "3日前の確認連絡を入れる電話番号を確認すると、より良い応対になります";
    }
    if (!hasThreeDayReminder && hasContactDestination) {
      return "入庫日の3日前に確認連絡を行うことを案内すると、より良い応対になります";
    }
  }

  if (metricKey === "recapped_appointment" && state.proposedAppointment) {
    const appointmentDateTimeWasRecapped = staffUtterances.some((text) =>
      confirmedInspectionAppointmentMatches(text)
    );
    const appointmentRouteWasRecapped = staffUtterances.some((text) =>
      confirmedInspectionAppointmentMatches(text)
      && inspectionAppointmentRouteMatchesRecap(text)
    );
    const customerName = normalizeScriptedText(scenario.customerName || "佐藤");
    const customerNameWasRecapped = customerName
      && staffUtterances.some((text) =>
        confirmedInspectionAppointmentMatches(text)
        && inspectionAppointmentRouteMatchesRecap(text)
        && text.includes(customerName)
      );
    if (appointmentDateTimeWasRecapped && !appointmentRouteWasRecapped) {
      return state.inspectionPickupOutcome === "pickup"
        ? "予約日時を、お客様名と引取で伺うことを添えて復唱すると、より良い応対になります"
        : "予約日時を、お客様名とご来店であることを添えて復唱すると、より良い応対になります";
    }
    if (appointmentRouteWasRecapped && !customerNameWasRecapped) {
      return "予約日時の復唱にお客様名を添えると、より良い応対になります";
    }
  }

  return "";
}

function lastInspectionRecapDateMismatch() {
  return state.analyses.filter(item => item.appointmentRecapCheck).at(-1)?.dateMismatch === true;
}

function inspectionStorageScoringEvidence() {
  if (!isVehicleInspectionScenario()) return {storage:false,nonWaiting:false,loaner:false,completion:false,pickup:false};
  const messages = state.transcript || [];
  let storage = false;
  for (let i=0;i<messages.length;i++) {
    if (messages[i].role !== 'staff') continue;
    const t = normalizeScriptedText(messages[i].text);
    if (!/(?:預かり|預からせ|ワンデー|1日車検|一日車検)/.test(t)
      || /(?:預かりません|預からない|待っている間|お待ちいただく間|店内でお待ち|90分|1時間半)/.test(t)) continue;
    const reply = messages.slice(i+1).find(m=>m.role==='customer' || m.role==='staff');
    if (reply?.role==='customer' && /^(?:はい|お願いします|分かりました|わかりました|大丈夫|では、その)/.test(reply.text)) storage = true;
  }
  const staff = messages.filter(m=>m.role==='staff').map(m=>normalizeScriptedText(m.text));
  const pickup = state.inspectionPickupOutcome === 'pickup';
  const nonWaiting = storage || pickup || ['loaner', 'family'].includes(state.inspectionWaitingMethod);
  const loaner = staff.some(t=>asksInspectionLoanerNeed(t));
  const timedStorageEnd = staff.some(t =>
    /(?:当日|翌日|[0-9]{1,2}月[0-9]{1,2}日)/.test(t)
    && /[0-9]{1,2}時(?:半|[0-9]+分)?(?:ぐらい|ごろ|頃)?まで.{0,12}預か/.test(t)
    && !/(?:未定|決まっていません)/.test(t));
  const sameDayCompletion = staff.some((t,index) => /(?:一日|1日)で.{0,12}(?:終わ|完了)/.test(t)
    && /(?:終わ|完了|届けられ|お届け|返却|お返し).{0,20}\d{1,2}時|\d{1,2}時.{0,20}(?:終わ|完了|届けられ|お届け|返却|お返し)/.test(t)
    && !/(?:未定|翌日|明日|変更|または|それとも|わかりません|分かりません)/.test(t)
    && staff.slice(0,index).some(previous => inspectionAppointmentProposalMatch(previous)
      && /(?:来店|預かり|引取|引き取り|伺)/.test(previous)));
  const completion = timedStorageEnd || sameDayCompletion || staff.some((t,index)=>/(?:終了|終わ|完了|仕上が|お渡し|お返し|返却|お届け|届けられ|お?引き渡し|納車)/.test(t)
    && (/(?:当日|本日|今日|翌日|明日|あした|あさって|明後日|\d{1,2}月\d{1,2}日|\d{1,2}日(?:の|に|は))/.test(t)
      || /その日/.test(t) && staff.slice(0,index).some(previous =>
        inspectionAppointmentProposalMatch(previous) && /(?:来店|入庫|作業|預かり|引取|引き取り|伺)/.test(previous)))
    && t.split(/[。！？!?]/).some(part=>/(?:終了|終わ|完了|仕上が|お渡し|お返し|返却|お届け|届けられ|お?引き渡し|納車)/.test(part) && /\d{1,2}時(?!間)/.test(part))
    && !/(?:未定|わかりません|分かりません|決まっていません)/.test(t));
  return {storage,nonWaiting,loaner,completion,pickup};
}

function inspectionVoluntaryInsuranceGuidance() {
  const staff=state.transcript.filter(m=>m.role==='staff').map(m=>normalizeScriptedText(m.text));
  const insurance=/(?:自動車保険|任意保険)/;
  const bring=/(?:持参|お持ち|持って|ご用意)/;
  const purpose=/(?:契約内容|補償内容|保障内容|保険内容).{0,20}(?:確認|説明|見直し)/;
  let identified=false, brought=false, explained=false;
  for(const t of staff) {
    if(insurance.test(t)) identified=true;
    if(identified && /(?:保険証券|証券)/.test(t) && bring.test(t) && !/(?:不要|必要ありません|持参しなく|持ってこなく)/.test(t)) brought=true;
    if(identified && purpose.test(t) && !/(?:確認しません|説明しません|見直しません)/.test(t)) explained=true;
  }
  return brought && explained;
}

function hasUnclearInspectionDocumentGuidance(text) {
  const normalized = normalizeScriptedText(text);
  return /地場所検証/.test(normalized)
    && /(?:納税証明|持参|お持ち|3点|三点)/.test(normalized);
}

function scoreScriptedRoleplay() {
  const storageEvidence = inspectionStorageScoringEvidence();
  const notApplicableReasons = new Map(
    state.analyses
      .filter((analysis) => analysis.scripted && analysis.notApplicable === true)
      .map((analysis) => [analysis.stepKey, analysis.evidence?.[0]])
  );
  if (typeof isPickupInspectionScenario === "function" && isPickupInspectionScenario()
    && !state.inspectionPickupActive && !state.inspectionPickupReason && !state.inspectionPickupOutcome
    && !(state.transcript || []).some(item => item.role === "customer"
      && /(?:取りに来て|引き取りでお願い|引取を希望)/.test(item.text))) {
    scenario.scoring.filter(metric => metric.key.startsWith("pickup_"))
      .forEach(metric => notApplicableReasons.set(metric.key, "引取相談なし"));
  }
  if (storageEvidence.storage) notApplicableReasons.delete('explained_loaner');
  if (storageEvidence.pickup) notApplicableReasons.delete('explained_lock_and_arrival');
  const applicableScoring = scenario.scoring.filter((metric) => !notApplicableReasons.has(metric.key));
  const optionalAfterAppointmentKeys = new Set(
    (scenario.steps || [])
      .filter((step) => step.optionalAfterAppointment)
      .map((step) => step.key)
  );
  const achieved = {};
  scenario.scoring.forEach((metric) => {
    achieved[metric.key] = state.analyses.some((analysis) => analysis[metric.key] === true)
      || (typeof inspectionConversationMetricAchieved === "function"
        && inspectionConversationMetricAchieved(metric.key));
  });
  if (state.inspectionBookingCancelled) {
    achieved.proposed_appointment = false;
    achieved.recapped_appointment = false;
  }

  if (typeof isPickupInspectionScenario === "function" && isPickupInspectionScenario()
    && state.inspectionPickupActive && !state.proposedAppointment) {
    achieved.proposed_appointment = false;
    achieved.recapped_appointment = false;
  }

  if (typeof inspectionHighMileage === "function" && inspectionHighMileage()) {
    achieved.explained_duration_and_wait = Boolean(state.inspectionMileageAsked && inspectionHighMileagePlanExplained());
    achieved.explained_loaner = inspectionHighMileageLoanerExplained();
    achieved.confirmed_waiting = state.inspectionWaitingMethod === "loaner";
  }
  const recapDateMismatch = state.analyses.filter(item => item.appointmentRecapCheck).at(-1)?.dateMismatch === true;
  if (storageEvidence.storage) achieved.explained_loaner = storageEvidence.loaner;
  if (storageEvidence.pickup) achieved.explained_lock_and_arrival = hasLockNutToolExpression(
    state.transcript.filter(m=>m.role==='staff').map(m=>normalizeScriptedText(m.text)).join(' '));
  const completionMissing = storageEvidence.nonWaiting && !storageEvidence.completion;
  if (recapDateMismatch) achieved.recapped_appointment = false;

  const retries = state.analyses.filter((analysis) =>
    analysis.scripted
    && analysis.blocked
    && analysis.noClarificationDeduction !== true
    && !achieved[analysis.stepKey]
    && !optionalAfterAppointmentKeys.has(analysis.stepKey)
    && !(analysis.stepKey === "proposed_appointment" && !achieved.proposed_appointment)
  );
  const retryCount = retries.length;
  const unansweredQuestions = inspectionUnansweredQuestions();
  const insuranceGuidance = inspectionVoluntaryInsuranceGuidance();
  const insuranceBonus = insuranceGuidance ? 2 : 0;
  const damageChecked = state.transcript.some(m => m.role === "staff" && asksInspectionGlassDamage(m.text));
  const clarificationPenalty = Math.min(20, Math.max(retryCount, unansweredQuestions.length) * 2);
  const earnedPoints = applicableScoring.reduce(
    (sum, metric) => sum + (achieved[metric.key] ? metric.points : 0),
    0
  );
  const applicablePoints = applicableScoring.reduce((sum, metric) => sum + metric.points, 0);
  const baseScore = applicablePoints > 0
    ? Math.round((earnedPoints / applicablePoints) * 100)
    : 0;
  const hasMinimumAppointmentMetric = applicableScoring.some(
    (metric) => metric.key === "proposed_appointment"
  );
  const minimumAppointmentMissing = hasMinimumAppointmentMetric
    && !achieved.proposed_appointment;
  const penalties = [];
  if (minimumAppointmentMissing) {
    penalties.push({ points: 20, label: "具体的な入庫日と時刻が確定していません" });
  }
  if (completionMissing) {
    penalties.push({ points: 5, label: "予定終了日と時刻の案内がそろっていません" });
  }
  if (!damageChecked) {
    penalties.push({ points: 5, label: "ガラス・灯火類の損傷を確認していません" });
  }
  if (clarificationPenalty) {
    const retryLabels = [...new Set(retries.map((item) =>
      scenario.scoring.find((metric) => metric.key === item.stepKey)?.label
    ).filter(Boolean))];
    const reasons = [
      ...(retryCount ? [`案内不足による聞き返し ${retryCount}回${retryLabels.length ? `（${retryLabels.join("・")}）` : ""}`] : []),
      ...(unansweredQuestions.length ? [`未回答 ${unansweredQuestions.length}項目（${unansweredQuestions.map((item) => item.label).join("・")}）`] : [])
    ];
    penalties.push({ points: clarificationPenalty, label: "案内不足・質問への未回答",
      detail: `${reasons.join("。")}。多い方の件数 × 2点（上限20点）` });
  }
  const rawScore = baseScore + insuranceBonus - penalties.reduce((sum, item) => sum + item.points, 0);
  const score = Math.max(0, Math.min(100, rawScore));
  const good = applicableScoring
    .filter((metric) => achieved[metric.key])
    .map((metric) => storageEvidence.pickup && metric.key === 'explained_lock_and_arrival'
      ? 'ロックナット用の専用工具をご案内できています'
      : storageEvidence.storage && metric.key === 'explained_loaner'
        ? '代車の必要性を確認できています'
        : `${metric.action}ことができています`);
  const improvementFor = (metric) => {
    if (recapDateMismatch && metric.key === "recapped_appointment") {
      return "予約時と最終確認の日時が一致していません";
    }
    if (metric.key === 'explained_loaner' && storageEvidence.storage) return '預かり車検に了承いただいた後は、代車が必要か確認してください（代車確認項目は未達）';
    if (metric.key === 'explained_lock_and_arrival' && storageEvidence.pickup) return 'ロックナットを使用している場合の専用工具をご用意いただく案内をしてください（引取納車のため早め来店案内は不要）';
    if (metric.key === "explained_duration_and_wait" && !state.inspectionMileageAsked) {
      return "現在の走行距離を確認し、その結果に応じた作業時間・受付方法を案内してください";
    }
    if (metric.key === "explained_duration_and_wait" && typeof inspectionHighMileage === "function" && inspectionHighMileage()) {
      return state.inspectionMileageVariant === "over60000" ? "6万km超の設定では、ワンデー車検でお預かりすることを案内してください" : "12万kmの設定では、待ち車検ではなくお預かり対応を案内してください";
    }
    if (metric.key === "explained_duration_and_wait" && state.inspectionMileageAsked) {
      return "基本作業時間と店内で待てることを説明することを意識すると、より良い応対になります";
    }
    const specificImprovement = typeof inspectionSpecificImprovement === "function"
      ? inspectionSpecificImprovement(metric.key)
      : "";
    return specificImprovement || `${metric.action}ことを意識すると、より良い応対になります`;
  };
  const scoringLabel = (metric) => {
    if (storageEvidence.pickup && metric.key === "explained_lock_and_arrival") return "ロックナット専用工具の案内";
    if (storageEvidence.storage && metric.key === "explained_loaner") return "代車の必要性確認";
    return metric.label;
  };
  const unclearDocuments = !achieved.explained_documents
    && state.transcript.some(message => message.role === "staff" && hasUnclearInspectionDocumentGuidance(message.text));
  const missedItems = applicableScoring.filter((metric) => !achieved[metric.key]).map((metric) => ({
    key: metric.key,
    label: scoringLabel(metric),
    points: metric.points,
    detail: metric.key === "explained_documents" && unclearDocuments
      ? "必要書類の一部が聞き取り不明でした。「車検証。自賠責の証明書。納税証明書。この3点をお持ちください」と一つずつ区切って案内しましょう。"
      : improvementFor(metric)
  }));
  const improve = missedItems
    .filter((item) => !(recapDateMismatch && item.key === "recapped_appointment"))
    .map((item) => item.detail);
  if (unansweredQuestions.length) improve.unshift('お客様の質問への回答不足：'+unansweredQuestions.map(q=>q.label).join('・')+'（聞き返し減点と重複せず、未回答1項目につき2点・最大20点）');
  if (retryCount > 0) {
    improve.unshift(`案内不足によるお客様の聞き返しが${retryCount}回ありました`);
  }
  if (minimumAppointmentMissing) {
    improve.unshift("具体的な入庫日と来店時間が確定していません（最低条件未達：20点減点）");
  }

  if (recapDateMismatch) {
    improve.unshift("日付の案内が曖昧です。予約時と最終確認の日時が一致していません（予約復唱5点は未達・合計点は対象配点で100点換算）。");
  }

  if (storageEvidence.storage && !storageEvidence.loaner) {
    const index = improve.findIndex(text => text.includes('代車確認項目は未達'));
    if (index >= 0) improve.unshift(...improve.splice(index, 1));
  }
  if (completionMissing) improve.unshift('待ち車検以外では、予定終了日と時刻を説明してください（5点減点）');
  const judgements = scenario.scoring.map((metric) => {
    const attempts = state.analyses.filter((analysis) =>
      analysis.stepKey === metric.key && analysis.notApplicable !== true
    );
    const reason = notApplicableReasons.get(metric.key);
    const status = metric.key === "proposed_appointment" && minimumAppointmentMissing
      ? "要改善（最低条件未達・20点減点）"
      : notApplicableReasons.has(metric.key)
      ? (reason ? "対象外（" + reason + "）" : "対象外")
      : achieved[metric.key] ? "○"
      : metric.key === "explained_documents" && unclearDocuments ? "聞き取り不明（要確認）" : "要改善";
    return `${scoringLabel(metric)}: ${status}${attempts.length > 1 ? `（${attempts.length}回発話）` : ""}`;
  });

  judgements.push(`ガラス・灯火類の損傷確認: ${damageChecked ? '○' : '要改善（5点減点）'}`);
  if (storageEvidence.nonWaiting) judgements.push(`予定終了日時: ${storageEvidence.completion ? '○' : '要改善（5点減点）'}`);
  if (storageEvidence.pickup) judgements.push('10分・15分前来店案内: 対象外（引取納車）');

  return {
    score,
    scoreDetails: { earnedPoints, applicablePoints, baseScore, rawScore, penalties, missedItems,
      bonus: insuranceBonus ? { points: insuranceBonus, label: "任意保険の証券持参と補償内容の確認を案内" } : null },
    good: [...good.slice(0, 4), ...(insuranceGuidance ? ['任意保険の証券持参と契約・補償内容の確認をご案内できています（2点加点・上限100点）'] : [])],
    improve: [...improve.slice(0, 4), ...(!damageChecked ? ['ガラス・灯火類の損傷確認がありません（5点減点）。日時や作業時間を決める前に「フロントガラスやヘッドライト等に割れやヒビはありませんか？」と確認してください。'] : []), ...(!insuranceGuidance ? ['追加アドバイス（減点なし）：自動車保険（任意保険）の保険証券もお持ちいただき、当日に契約内容・補償内容を確認することをご案内しましょう。例：「自動車保険の保険証券もお持ちください。当日、補償内容を確認させていただきます。」'] : [])],
    recommendedTalkTitle: "推奨トーク",
    recommendedTalk: scenario.recommendedTalk + " 車の気になる症状、フロントガラス・灯火類の割れやヒビを確認してから日程をご案内します。来店時刻は『作業開始10時、受付のため9時45分にご来店ください』のように具体的に伝えます。" + (scenario.id === "vehicle-inspection-pickup-delivery" ? " 他店比較には『他店では引取に対応しているとお聞きなのですね。ご来店なら整備士から直接ご説明できますが、引取も含め、どちらをご希望でしょうか』と確認し、引取希望が続く場合は場所と日時の相談へ進みます。" : ""),
    judgements,
    summary: recapDateMismatch
      ? "日付の案内が曖昧です。会話は完了しましたが、確定日時と最終確認が一致しないため予約復唱を未達として減点しました。"
      : minimumAppointmentMissing
      ? "具体的な入庫日と来店時間が未確定です。会話は完了しましたが、予約確定の最低条件未達として大幅減点しました。"
      : score >= 90
      ? "車検誘致の電話応対を、予約確定から事前案内まで正確に完結できています。"
      : score >= 70
        ? "基本の流れはできています。案内漏れを減らすと、より安定した電話応対になります。"
        : "本人確認から予約復唱まで、車検誘致の電話手順を順番に練習しましょう。"
  };
}

function buildImprovementTalk(missingMetricKeys, reason = "work", options = {}) {
  if (!missingMetricKeys.length) {
    return "今回の応対で必要な確認と提案ができています。現在の流れを継続してください。";
  }

  const otherStoreTalk = ["distance", "drivingConfidence"].includes(reason)
    ? "ご自宅から近い店舗のご案内や、ご家族と一緒にご来店いただく方法もございます。"
    : "ご都合に合わせて利用しやすい店舗や方法をご案内できます。";
  const circumstanceTalk = {
    work: "お仕事でご来店が難しいのですね。承知しました。",
    distance: "ご自宅から距離があり、ご来店がご負担なのですね。",
    drivingConfidence: "運転にご不安があり、ご来店が難しいのですね。",
    competitor: "他店の引取サービスも比較されているのですね。",
    misunderstanding: "以前のご案内と違って聞こえたのですね。",
    family: "ご家族と相談されたいのですね。"
  }[reason] || "ご来店が難しいのですね。差し支えなければ、ご事情を教えていただけますか。";
  const talks = {
    acknowledged_request: "ご連絡ありがとうございます。12カ月点検のご依頼ですね。",
    asked_additional_service:
      "12カ月点検のほかに、オイル交換などのご用命や、お車で気になる点はございませんか。",
    explained_service_time: options.serviceTimeNeedsReconfirmation
      ? "オイル交換などの追加作業を含めた作業時間、または作業時間に変更がないことを改めてご案内します。"
      : "点検は、追加整備がなければ1時間程度です。",
    asked_reason: circumstanceTalk,
    explained_visit_benefit:
      "ご来店いただければ、お車を確認しながら点検内容を詳しくご説明できます。",
    proposed_weekend:
      "土日営業日や、お仕事の前後で利用しやすい時間帯も確認できます。",
    proposed_other_store: otherStoreTalk,
    left_choice:
      "ご来店が難しい場合も含め、ご負担の少ない方法を一緒に確認させてください。",
    next_action_confirmed:
      "ご都合のよい曜日や時間帯を教えていただけますか。",
    explained_visit_early_arrival:
      "当日は受付のため、ご予約時刻の15分前にお越しください。",
    explained_visit_lock_nut:
      "ロックナットを使用されている場合は、取り外し用のキーかアダプターをお持ちください。"
  };
  return missingMetricKeys
    .map((key) => talks[key])
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");
}

function proposalMatchesCustomerReason(analysis) {
  const reason = state.pickupReason || state.currentObjection;
  if (!reason) return true;
  if (reason === "work") return Boolean(analysis.proposed_weekend || analysis.proposed_time);
  if (["distance", "drivingConfidence"].includes(reason)) {
    return Boolean(analysis.proposed_other_store || analysis.proposed_family_visit);
  }
  if (reason === "competitor") return Boolean(analysis.explained_visit_benefit);
  if (reason === "misunderstanding") {
    return Boolean(analysis.acknowledged_request && (analysis.asked_reason || analysis.explained_visit_benefit));
  }
  if (reason === "family") return Boolean(analysis.left_choice && analysis.next_action_confirmed);
  return true;
}

function renderResults(result) {
  els.scoreBadge.textContent = "採点済み";
  els.scoreNumber.textContent = `${result.score}`;
  els.scoreSummary.textContent = result.summary || (result.score >= 80
    ? "来店促進の流れがよくできています。"
    : result.score >= 60
      ? "基本はできています。お客様事情の受け止めと次の約束を強めると安定します。"
      : "引取依頼への対応手順をもう一度練習しましょう。");
  if (els.scoreDetails && result.scoreDetails) {
    const { earnedPoints, applicablePoints, baseScore, rawScore, penalties, missedItems, bonus } = result.scoreDetails;
    const deduction = penalties.reduce((sum, item) => sum + item.points, 0);
    const calculation = `基本点 ${baseScore}点（獲得 ${earnedPoints}点／対象配点 ${applicablePoints}点を100点換算）`;
    const bonusText = bonus ? ` ＋ ${bonus.points}点（${bonus.label}）` : "";
    const deductionText = deduction ? ` − ${deduction}点` : "";
    const limitText = rawScore !== result.score
      ? ` → ${result.score}点（0〜100点の範囲に調整）`
      : "";
    els.scoreCalculation.textContent = `${calculation}${bonusText}${deductionText} ＝ ${String(rawScore).replace(/^-/, "−")}点${limitText}`;
    els.scorePenalties.innerHTML = scoreItemListHtml(penalties, "追加減点はありません", (points) => `−${points}点`);
    els.scoreMissedItems.innerHTML = scoreItemListHtml(missedItems, "未達項目はありません", (points) => `配点 ${points}点`);
    els.scoreDetails.hidden = false;
  }
  els.goodList.innerHTML = listHtml(result.good);
  els.improveList.innerHTML = listHtml(result.improve);
  els.judgementList.innerHTML = listHtml(result.judgements);
  els.recommendedTalkTitle.textContent = result.recommendedTalkTitle || "推奨トーク";
  els.recommendedTalk.textContent = result.recommendedTalk;
}

function scoreItemListHtml(items, emptyMessage, formatPoints) {
  if (!items.length) return listHtml([emptyMessage]);
  return items.map(({ label, points, detail }) =>
    `<li><strong>${formatPoints(points)}</strong> ${escapeHtml(label)}`
      + (detail ? `<span>${escapeHtml(detail)}</span>` : "") + "</li>"
  ).join("");
}

function listHtml(items) {
  if (items.length === 0) return "<li>該当なし</li>";
  return items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

function setupSpeech() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    els.micButton.disabled = true;
    els.speechNote.textContent = "このブラウザでは音声入力を利用できません。テキスト入力で練習できます。";
    return;
  }

  speechRecognition = new SpeechRecognition();
  speechRecognition.lang = "ja-JP";
  speechRecognition.interimResults = true;
  speechRecognition.continuous = true;

  let recognitionStartedAt = 0;
  let recognitionReceivedResult = false;
  let rapidEnds = 0;
  let networkFailures = 0;
  const stopFailedRecognition = (reason) => {
    stopSpeechInput();
    els.speechNote.textContent = `${reason} 自動再開を停止しました。入力した文章は残っています。マイクを押して再試行するか、文字入力で続けてください。`;
  };

  const restartRecognition = (retryCount = 0) => {
    if (!speechListening || state.ended) return;
    updateMicButtonPaused();
    els.speechNote.textContent = "音声入力を再開しています。";
    try {
      speechRecognition.start();
      speechRestartTimer = null;
      scheduleSpeechStartWatchdog("音声入力中です。話し終えると自動的に次へ進みます。");
    } catch (error) {
      if (error?.name === "InvalidStateError" && retryCount < 6) {
        speechRestartTimer = window.setTimeout(() => restartRecognition(retryCount + 1), 120);
        return;
      }
      if (error?.name === "InvalidStateError" && speechSessionActive && !state.ended) {
        recoverUnresponsiveSpeech("音声入力中です。話し終えると自動的に次へ進みます。");
        return;
      }
      speechSessionActive = false;
      speechListening = false;
      updateMicButton(false);
      els.speechNote.textContent = "音声入力を再開できませんでした。マイクボタンを押してください。";
    }
  };

  const scheduleRecognitionRestart = () => {
    updateMicButtonPaused();
    if (speechRestartTimer) window.clearTimeout(speechRestartTimer);
    speechRestartTimer = window.setTimeout(() => {
      speechRestartTimer = null;
      if (!speechListening || state.ended) return;
      speechBaseText = els.staffInput.value.trim();
      restartRecognition();
    }, 250);
  };

  speechRecognition.addEventListener("start", () => {
    recognitionStartedAt = Date.now();
    recognitionReceivedResult = false;
    speechRecognitionRunning = true;
    speechRecognitionHasStarted = true;
    clearSpeechStartWatchdog();
    if (!speechListening || state.ended) {
      try {
        speechRecognition.stop();
      } catch (_) {
        // 遅れて届いた開始イベントの停止に失敗しても終了処理へ委ねる。
      }
      return;
    }
    speechStartStalls = 0;
    updateMicButton(true);
    els.speechNote.textContent = "音声入力中です。話し終えると自動的に次へ進みます。";
  });

  speechRecognition.addEventListener("result", (event) => {
    if (!speechListening || state.ended) return;
    recognitionReceivedResult = true;
    rapidEnds = 0;
    networkFailures = 0;
    const text = Array.from(event.results).map((result) => result[0].transcript).join("");
    els.staffInput.value = `${speechBaseText}${speechBaseText && text ? " " : ""}${text}`;
    const latestResult = event.results[event.results.length - 1];
    if (speechDecisionTimer) window.clearTimeout(speechDecisionTimer);
    if (latestResult.isFinal) {
      const fullText = els.staffInput.value.trim();
      els.speechNote.textContent = "発言の完了を確認しています。";
      speechDecisionTimer = window.setTimeout(() => {
        speechDecisionTimer = null;
        if (!speechListening || state.ended) return;
        if (looksLikeCompleteJapaneseSentence(fullText)) {
          stopSpeechInput({ preserveSession: true });
          els.speechNote.textContent = "発言が完了したため、自動的に次へ進みます。";
          els.replyForm.requestSubmit();
        } else {
          // Keep the partial text and microphone active until the utterance is complete.
          els.speechNote.textContent = "発言の続きをお話しください。入力内容は保持しています。";
        }
      }, speechDecisionDelayMs());
    } else {
      els.speechNote.textContent = "音声入力中です。話し終えると自動的に次へ進みます。";
    }
  });

  speechRecognition.addEventListener("end", () => {
    speechRecognitionRunning = false;
    clearSpeechStartWatchdog();
    if (!speechListening || state.ended) {
      if (speechSessionActive && !state.ended) updateMicButtonPaused();
      else updateMicButton(false);
      return;
    }

    rapidEnds = !recognitionReceivedResult && Date.now() - recognitionStartedAt < 2000 ? rapidEnds + 1 : 0;
    if (rapidEnds >= 3) {
      stopFailedRecognition("音声認識が連続してすぐに終了しました。");
      return;
    }
    scheduleRecognitionRestart();
  });

  speechRecognition.addEventListener("error", (event) => {
    speechRecognitionRunning = false;
    clearSpeechStartWatchdog();
    if (event.error === "network" && speechListening && ++networkFailures >= 3) {
      stopFailedRecognition("音声認識サービスへの接続に続けて失敗しました。");
      return;
    }
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      stopSpeechInput();
      els.speechNote.textContent = "マイクの利用が許可されていません。ブラウザの設定を確認してください。";
      return;
    }
    if (event.error === "audio-capture") {
      stopSpeechInput();
      els.speechNote.textContent = "マイクを使用できません。Windowsとブラウザのマイク設定を確認してください。";
      return;
    }
    if (["network", "no-speech", "aborted"].includes(event.error) && speechListening && !state.ended) {
      els.speechNote.textContent = "音声入力を再開しています。";
      scheduleRecognitionRestart();
    }
  });

  els.micButton.addEventListener("click", () => {
    if (speechListening || speechSessionActive || speechInputStartTimer) {
      stopSpeechInput();
      els.speechNote.textContent = "音声入力を停止しました。内容を確認して送信してください。";
      return;
    }

    if (!state.started || state.ended) {
      els.speechNote.textContent = "先にロープレを開始してください。";
      return;
    }

    speechSessionActive = true;
    speechStartStalls = 0;
    rapidEnds = 0;
    networkFailures = 0;
    speechListening = true;
    speechBaseText = els.staffInput.value.trim();
    updateMicButtonPaused();
    els.speechNote.textContent = "音声入力を開始しています。";
    try {
      speechRecognition.start();
      scheduleSpeechStartWatchdog("音声入力中です。話し終えたら停止ボタンか送信を押してください。");
    } catch (_) {
      speechSessionActive = false;
      speechListening = false;
      updateMicButton(false);
    }
  });
}

function updateMicButton(listening) {
  els.micButton.textContent = listening ? "■" : "🎙";
  els.micButton.classList.toggle("is-listening", listening);
  els.micButton.classList.remove("is-paused");
  els.micButton.setAttribute("aria-label", listening ? "音声入力を停止" : "音声入力を開始");
  els.micButton.setAttribute("aria-pressed", listening ? "true" : "false");
}

function updateMicButtonPaused() {
  els.micButton.textContent = "…";
  els.micButton.classList.remove("is-listening");
  els.micButton.classList.add("is-paused");
  els.micButton.setAttribute("aria-label", "音声入力の自動再開待ち");
  els.micButton.setAttribute("aria-pressed", "true");
}

function stopSpeechInput(options = {}) {
  const preserveSession = options.preserveSession === true
    && speechSessionActive
    && state.started
    && !state.ended;
  speechSessionActive = preserveSession;
  if (!preserveSession) speechStartStalls = 0;
  speechListening = false;
  if (speechInputStartTimer) {
    window.clearTimeout(speechInputStartTimer);
    speechInputStartTimer = null;
  }
  if (speechRestartTimer) {
    window.clearTimeout(speechRestartTimer);
    speechRestartTimer = null;
  }
  if (speechDecisionTimer) {
    window.clearTimeout(speechDecisionTimer);
    speechDecisionTimer = null;
  }
  if (speechSessionRecoveryTimer) {
    window.clearTimeout(speechSessionRecoveryTimer);
    speechSessionRecoveryTimer = null;
  }
  clearSpeechStartWatchdog();
  speechRecognitionRunning = false;
  speechBaseText = "";
  if (speechRecognition) {
    try {
      speechRecognition.stop();
    } catch (_) {
      // すでに停止している場合は何もしない
    }
  }
  if (preserveSession) updateMicButtonPaused();
  else updateMicButton(false);
  if (preserveSession) {
    scheduleSpeechSessionRecovery("音声入力を自動再開しました。案内を続けてください。");
  }
}

els.startButton.addEventListener("click", startRoleplay);
els.resetButton.addEventListener("click", startRoleplay);
els.finishButton.addEventListener("click", finishRoleplay);
els.printButton.addEventListener("click", () => window.print());
els.employeeCode?.addEventListener("input", () => {
  const normalized = normalizeEmployeeCode(els.employeeCode.value).slice(0, 6);
  els.employeeCode.value = normalized;
  els.employeeCode.setCustomValidity("");
});
els.progressEnabled?.addEventListener("change", () => {
  localStorage.setItem("roleplayProgressVisible", String(els.progressEnabled.checked));
  renderProgress();
});
els.requiredCustomerSpeech?.addEventListener("click", handleInspectionCheckpointTest);
els.voiceSelect?.addEventListener("change", updateVoiceSelection);
els.interactionDelaySelect?.addEventListener("change", () => {
  localStorage.setItem("roleplayInteractionDelayMs", String(interactionDelayMs()));
});
els.speechDecisionDelaySelect?.addEventListener("change", () => {
  localStorage.setItem("roleplaySpeechDecisionDelayMs", String(speechDecisionDelayMs()));
});
els.replyForm.addEventListener("submit", handleReply);
els.scenarioList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-scenario-id]");
  if (button) selectScenario(button.dataset.scenarioId);
});
els.conversation.addEventListener("click", (event) => {
  const reportButton = event.target.closest("[data-report-audio-index]");
  if (reportButton) {
    const message = state.transcript[Number(reportButton.dataset.reportAudioIndex)];
    if (!state.ended || message?.role !== "customer") return;
    const issues = JSON.parse(localStorage.getItem("roleplayAudioIssues") || "[]");
    const key = `${message.audioId}|${message.text}`;
    if (!issues.some((item) => item.key === key && item.status !== "resolved")) {
      issues.unshift({
        key,
        text: message.text,
        audioId: message.audioId || "未登録",
        audioFile: audioIndex.get(message.audioId)?.file || "音声ファイルなし",
        reason: "会話の矛盾または音声不足",
        createdAt: new Date().toISOString(),
        status: "needed"
      });
      localStorage.setItem("roleplayAudioIssues", JSON.stringify(issues));
    }
    reportButton.textContent = "記録済み";
    reportButton.disabled = true;
    return;
  }
  const button = event.target.closest("[data-audio-index]");
  if (!button || state.customerReplyPending) return;
  const message = state.transcript[Number(button.dataset.audioIndex)];
  if (message?.role === "customer") {
    const shouldRestartMic = message.role === "customer" && state.started && !state.ended;
    if (shouldRestartMic) {
      stopSpeechInput({ preserveSession: true });
    }
    const onFinished = shouldRestartMic ? startSpeechInputAfterCustomer : null;
    if (message.audioSrc) {
      playAudio(message.audioSrc, message.text, true, onFinished);
    } else if (onFinished) {
      onFinished();
    }
  }
});

const savedVoice = localStorage.getItem("roleplayVoice");
if (savedVoice && audioDb.voices?.[savedVoice] && els.voiceSelect) {
  els.voiceSelect.value = savedVoice;
}
const savedInteractionDelay = localStorage.getItem("roleplayInteractionDelayMs")
  || localStorage.getItem("roleplayCustomerReplyDelayMs");
if (
  els.interactionDelaySelect
  && ["200", "300", "500", "800", "1000", "1500"].includes(savedInteractionDelay)
) {
  els.interactionDelaySelect.value = savedInteractionDelay;
}
const savedSpeechDecisionDelay = localStorage.getItem("roleplaySpeechDecisionDelayMs");
if (
  els.speechDecisionDelaySelect
  && ["500", "800", "1000", "1500", "2000", "2500", "3000", "4000"].includes(savedSpeechDecisionDelay)
) {
  els.speechDecisionDelaySelect.value = savedSpeechDecisionDelay;
}
window.addEventListener?.("roleplay-history-status", (event) => {
  if (!els.resultSaveStatus) return;
  const detail = event.detail || {};
  els.resultSaveStatus.textContent = detail.message || "";
  els.resultSaveStatus.className = `result-save-status ${detail.status ? `is-${detail.status}` : ""}`.trim();
});
const savedProgressVisibility = localStorage.getItem("roleplayProgressVisible");
if (els.progressEnabled) {
  els.progressEnabled.checked = savedProgressVisibility !== "false";
}
updateVoiceSelection();
renderScenarioList();
renderProgress();
setupSpeech();
