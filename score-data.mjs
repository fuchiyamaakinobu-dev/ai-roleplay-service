export const SCENARIOS = [
  { key: "service-12month-visit-promotion", name: "12カ月点検・来店促進", short: "12カ月点検" },
  { key: "vehicle-inspection-phone-followup", name: "車検誘致・電話フォロー", short: "車検・電話" },
  { key: "vehicle-inspection-pickup-delivery", name: "車検誘致・引取納車対応", short: "車検・引取納車" }
];

export const PHASES = [
  { name: "受付・導入", match: /本人確認|お客様のお名前|店舗・担当者名|店舗名と担当者名|日頃の|依頼を受け止め/,
    coach: "最初にお客様のお名前を確認し、店名と担当名を伝えてから用件に進みましょう。" },
  { name: "状況・条件の確認", match: /車種.*車検時期|満了日|作業可能日|作業可能である|都合|走行距離|気になる|ご用命|損傷確認|引取.*(?:理由|事情)|事情の受け止め|事情を受け止め/,
    coach: "日時の提案前に、用途に合う確認を一つずつ。引取の希望があれば、理由を聞いて受け止めましょう。" },
  { name: "作業・選択肢の提案", match: /時間.*待|作業時間|所要時間|待ち方|店内で待|ワンデー|代車|予定終了|来店メリット|土日など|他店舗|来店代替案|来店方法|合った提案|選択肢/,
    coach: "作業時間と待ち方を伝えましょう。引取を希望されたときは、ご事情に合う提案を添えて選んでいただきましょう。" },
  { name: "日程・受付方法の確定", match: /予約手続き|具体的な日時|具体的な予約日時|入庫日と来店時間|次の約束|引取場所と日時/,
    coach: "月・日・時刻を具体的に伝え、了承を得ましょう。引取の場合は伺う場所も確認します。" },
  { name: "当日・事前の案内", match: /荷物|必要書類|ロックナット|早着|分前.*来店|3日前.*(?:確認|連絡)/,
    coach: "持参物と早めの来店時刻を確認しましょう。車検の事前連絡は連絡先まで確かめます。" },
  { name: "復唱・終話", match: /復唱|日付の案内が曖昧|終話/,
    coach: "お客様名・月日・時刻・受付方法を復唱し、了承を得てからお礼を伝えましょう。" }
];

const TEST_CODES = new Set(["000000", "999999"]);
const scenarioKeys = new Set(SCENARIOS.map(scenario => scenario.key));
const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit"
});

export function isStaffCode(code) {
  return typeof code === "string" && /^\d{6}$/.test(code) && !TEST_CODES.has(code);
}

function recordTime(record) {
  const time = Date.parse(record.completedAt);
  return Number.isFinite(time) ? time : record.createdAt?.toMillis?.() ?? Date.parse(record.startedAt);
}

function phaseIndex(note) {
  return PHASES.findIndex(phase => phase.match.test(note));
}

function visitGuidanceJudgement(label, status) {
  return /15分前の来店案内|ロックナット用具の持参案内/.test(label)
    && /^(確認済み|未確認)/.test(status);
}

// Record whether each phase received a positive or improvement judgement in the session.
function phaseEvidence(record) {
  const phases = PHASES.map(() => ({ good: false, improve: false }));
  const canonical = new Set();
  for (const judgement of record.judgements || []) {
    const match = String(judgement).match(/^([^：:]+)[：:]\s*(.+)$/);
    if (!match) continue;
    const [, label, status] = match;
    const phase = phaseIndex(label);
    if (phase < 0) continue;
    const good = /^(○|確認済み)/.test(status);
    const improve = /^(要改善|未確認)/.test(status);
    if (!good && !improve) continue;
    if (!visitGuidanceJudgement(label, status)) canonical.add(phase);
    phases[phase].good ||= good;
    phases[phase].improve ||= improve;
  }
  // Older reports and the 12-month flow can store comments without item-level judgements.
  for (const kind of ["good", "improve"]) {
    for (const note of record[kind] || []) {
      if (/^(追加アドバイス|案内不足による)/.test(note)) continue;
      const phase = phaseIndex(note);
      if (phase >= 0 && !canonical.has(phase)) phases[phase][kind] = true;
    }
  }
  return phases;
}

function participantOrder(left, right) {
  return right.sum * left.attempts - left.sum * right.attempts;
}

function pointAverage(sum, attempts) {
  return Math.round((sum * 10) / attempts) / 10;
}

function phaseTotals(entries) {
  const phases = PHASES.map(() => ({ good: 0, improve: 0 }));
  for (const {record} of entries) {
    phaseEvidence(record).forEach((evidence, index) => {
      phases[index].good += Number(evidence.good);
      phases[index].improve += Number(evidence.improve);
    });
  }
  return phases;
}

function monthlyAverages(entries) {
  const totals = new Map();
  for (const {record, time} of entries) {
    const month = dateFormat.format(time).slice(0, 7);
    if (!totals.has(month)) totals.set(month, { sum: 0, attempts: 0, staff: new Set() });
    const total = totals.get(month);
    total.sum += record.score;
    total.attempts += 1;
    total.staff.add(record.employeeCode);
  }
  return [...totals].filter(([, total]) => total.staff.size > 1).slice(-8)
    .map(([date, {sum, attempts}]) => ({date, score: pointAverage(sum, attempts)}));
}

function personSummary(entries) {
  const scores = entries.map(entry => entry.record.score);
  return {
    best: scores.length ? Math.max(...scores) : null,
    latest: scores.at(-1) ?? null,
    change: scores.length > 1 ? scores.at(-1) - scores.at(-2) : null,
    recent: entries.slice(-8).map(({record, time}) => ({ date: dateFormat.format(time), score: record.score })),
    phases: phaseTotals(entries)
  };
}

export function buildScoreView(records, staffCodes, revision) {
  const valid = records.flatMap(record => {
    const time = recordTime(record);
    if (!isStaffCode(record.employeeCode) || !scenarioKeys.has(record.scenarioId)
      || !Number.isInteger(record.score) || record.score < 0 || record.score > 100
      || !Number.isFinite(time)) return [];
    return [{ record, time }];
  }).sort((a, b) => a.time - b.time);

  const codes = [...new Set(valid.map(entry => entry.record.employeeCode))];
  const random = crypto.getRandomValues(new Uint32Array(codes.length));
  for (let index = codes.length - 1; index > 0; index -= 1) {
    const swap = random[index] % (index + 1);
    [codes[index], codes[swap]] = [codes[swap], codes[index]];
  }
  const labels = new Map(codes.map((code, index) => [code, "スタッフ " + String(index + 1).padStart(2, "0")]));
  const profiles = new Map([...new Set(staffCodes ?? codes)].filter(isStaffCode).map(code => [
    code, { revision, label: labels.get(code) || "", scenarios: [] }
  ]));

  const scenarios = SCENARIOS.map(({key}) => {
    const entries = valid.filter(entry => entry.record.scenarioId === key);
    const byCode = new Map();
    for (const entry of entries) {
      const {employeeCode} = entry.record;
      if (!byCode.has(employeeCode)) byCode.set(employeeCode, []);
      byCode.get(employeeCode).push(entry);
    }
    const participants = [...byCode].map(([code, attempts]) => ({
      code, attempts: attempts.length, sum: attempts.reduce((sum, entry) => sum + entry.record.score, 0)
    })).sort(participantOrder);

    const ranks = new Map();
    const rows = participants.map((participant, index) => {
      const previous = participants[index - 1];
      const rank = previous && participantOrder(previous, participant) === 0
        ? ranks.get(previous.code).rank : index + 1;
      const row = { label: labels.get(participant.code), rank, attempts: participant.attempts,
        average: pointAverage(participant.sum, participant.attempts) };
      ranks.set(participant.code, row);
      return row;
    });
    for (const [code, profile] of profiles) {
      const personal = byCode.get(code) || [];
      profile.scenarios.push({ key, ...personSummary(personal), attempts: personal.length,
        rank: ranks.get(code)?.rank ?? null, average: ranks.get(code)?.average ?? null,
        participants: participants.length });
    }
    const total = participants.reduce((sum, row) => sum + row.sum, 0);
    return { key, rows, attempts: entries.length, average: entries.length ? pointAverage(total, entries.length) : null,
      phases: phaseTotals(entries), monthly: monthlyAverages(entries) };
  });

  return {
    board: {
      revision,
      audience: "everyone",
      firstDate: valid.length ? dateFormat.format(valid[0].time) : "",
      lastDate: valid.length ? dateFormat.format(valid.at(-1).time) : "",
      scenarios
    },
    profiles
  };
}

export function feedbackPhases(phases) {
  const mostFrequent = (kind) => phases.reduce((best, phase, index) =>
    phase[kind] > (best === null ? 0 : phases[best][kind]) ? index : best, null);
  return { strength: mostFrequent("good"), improve: mostFrequent("improve") };
}
