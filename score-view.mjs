import { SCENARIOS, PHASES, feedbackPhases, isStaffCode } from "./score-data.mjs";

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function table(headers, rows, className) {
  const node = element("table", undefined, className);
  const head = document.createElement("thead");
  const heading = head.insertRow();
  for (const label of headers) {
    const cell = element("th", label);
    cell.scope = "col";
    heading.append(cell);
  }
  node.append(head);
  const body = node.createTBody();
  for (const {values, highlighted} of rows) {
    const row = body.insertRow();
    if (highlighted) row.className = "is-me";
    for (const value of values) row.append(element("td", value));
  }
  const wrapper = element("div", undefined, "table-wrap");
  wrapper.append(node);
  return wrapper;
}

function svgElement(tag, attributes, content) {
  const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value);
  if (content !== undefined) item.textContent = content;
  return item;
}

function dateLabel(date) {
  return date.slice(5).replace(/^0/, "").replace("-0", "/").replace("-", "/");
}

function chart(recent, average, monthly = false) {
  const figure = element("figure", undefined, "trend");
  figure.append(element("h3", monthly ? "全体の月別平均点" : "直近の得点推移"));
  const svg = svgElement("svg", { viewBox: "0 0 500 152", role: "img" });
  svg.setAttribute("aria-label", recent.map(attempt => attempt.date + " " + attempt.score + "点").join("、"));
  const vertical = score => 123 - score * 1.04;
  for (const score of [0, 50, 100]) {
    const y = vertical(score);
    svg.append(svgElement("line", {x1: 35, y1: y, x2: 475, y2: y, class: "trend-axis"}));
    svg.append(svgElement("text", {x: 29, y: y + 4, "text-anchor": "end", class: "trend-text"}, score));
  }
  if (average !== null) {
    const y = vertical(average);
    svg.append(svgElement("line", {x1: 35, y1: y, x2: 475, y2: y, class: "trend-baseline"}));
  }
  const coordinates = recent.map(({score}, index) => ({
    x: recent.length === 1 ? 255 : 46 + index * 418 / (recent.length - 1),
    y: vertical(score)
  }));
  const points = coordinates.map(({x, y}) => x + "," + y).join(" ");
  svg.append(svgElement("polyline", {points, class: "trend-line"}));
  coordinates.forEach(({x, y}, index) => {
    svg.append(svgElement("circle", {cx: x, cy: y, r: 4, class: "trend-dot"}));
    svg.append(svgElement("text", {x, y: y - 8, "text-anchor": "middle", class: "trend-score"}, recent[index].score));
    const date = recent[index].date;
    svg.append(svgElement("text", {x, y: 143, "text-anchor": "middle", class: "trend-text"},
      monthly ? date.slice(2).replace("-", "/") : dateLabel(date)));
  });
  figure.append(svg, element("figcaption", monthly
    ? "2人以上の採点がある月を最大8カ月表示。破線は集計期間の全体平均 " + average.toFixed(1) + "点。"
    : average === null
    ? "100点満点。左から実施順。"
    : "左から実施順。破線は全体の平均 " + average.toFixed(1) + "点。"));
  return figure;
}

function metricCards(attempt) {
  const cards = element("div", undefined, "cards");
  const delta = attempt.change === null ? "初回" : (attempt.change > 0 ? "+" : "") + attempt.change + "点";
  for (const [label, value] of [["平均", attempt.average.toFixed(1) + "点"], ["自己最高", attempt.best + "点"], ["前回から", delta]]) {
    const card = element("div", undefined, "card");
    card.append(element("span", label), element("strong", value));
    cards.append(card);
  }
  return cards;
}

function coachingText(attempt, phase) {
  if (attempt.key === SCENARIOS[0].key) {
    if (phase === 0) return "点検のご依頼を受け止め、追加のご用命とお車で気になる点を一つずつ確認しましょう。";
    if (phase === 1) return "点検以外のご用命とお車の症状を確認しましょう。引取希望が出たら、ご事情も聞きましょう。";
    if (phase === 5) return "お客様と決めた来店日時を復唱してから、お礼を伝えましょう。";
  }
  return PHASES[phase].coach;
}

function firstPhaseFeedback(attempt, group = false) {
  const panel = element("div", undefined, "feedback");
  const {strength, improve} = feedbackPhases(attempt.phases);
  const praise = strength === null ? "良かった点の記録はまだありません。"
    : (group ? "全体の強み　" : "続けたい強み　") + PHASES[strength].name + "（" + attempt.phases[strength].good + "回）";
  panel.append(element("p", praise, "strength"));
  if (improve !== null) {
    panel.append(element("p", (group ? "全体の改善ポイント　" : "次の練習　")
      + PHASES[improve].name + "（改善の記録 " + attempt.phases[improve].improve + "回）", "improve"),
      element("p", coachingText(attempt, improve)));
  } else {
    panel.append(element("p", group ? "改善点の記録はまだありません。"
      : "次の練習　同じ流れでもう一度練習して、得点の変化を確かめましょう。"));
  }
  return panel;
}

export function periodLabel(board) {
  return board.firstDate ? board.firstDate + " 〜 " + board.lastDate : "採点履歴なし";
}

export function renderRanking(container, boardEntry, ownLabel) {
  container.replaceChildren();
  if (!boardEntry.rows.length) {
    container.append(element("p", "このシナリオの採点結果はまだありません。", "muted"));
    return;
  }
  const participantHeading = boardEntry.rows.every(row => isStaffCode(row.label)) ? "社員コード" : "参加者";
  container.append(table(["順位", participantHeading, "平均", "練習回数"], boardEntry.rows.map(row => ({
    values: [row.rank + "位", row.label + (ownLabel === row.label ? "（あなた）" : ""),
      row.average.toFixed(1) + "点", row.attempts + "回"],
    highlighted: ownLabel === row.label
  })), "ranking-table"));
}

function phaseNote() {
  return element("p", "良＝良かった点、改＝改善点が記録された回数。1回に両方付くことがあり、未記録は達成を示しません。", "muted");
}

export function renderOverview(container, boardEntry) {
  container.replaceChildren();
  if (!boardEntry.attempts) {
    container.append(element("p", "このシナリオの採点結果はまだありません。", "muted"));
    return;
  }
  container.append(element("p", boardEntry.rows.length + "人  ｜  採点 " + boardEntry.attempts
    + "回  ｜  全体平均 " + boardEntry.average.toFixed(1) + "点", "rank-number"),
  firstPhaseFeedback(boardEntry, true));
  if (boardEntry.monthly.length) {
    container.append(chart(boardEntry.monthly, boardEntry.average, true));
  } else {
    container.append(element("p", "月別平均点は、同じ月に2人以上の採点があると表示します。", "muted trend"));
  }

  const phases = element("div", undefined, "phase-bars");
  phases.append(element("h3", "会話フェーズごとの評価記録"));
  for (const [index, {good, improve}] of boardEntry.phases.entries()) {
    const row = element("div", undefined, "phase-bar");
    const label = element("span", PHASES[index].name);
    const bars = element("span", undefined, "phase-meter");
    for (const [count, kind] of [[good, "strength"], [improve, "improve"]]) {
      const track = element("span", undefined, kind);
      const bar = element("span");
      bar.style.width = (100 * count / boardEntry.attempts) + "%";
      track.append(bar);
      bars.append(track);
    }
    bars.setAttribute("aria-hidden", "true");
    row.append(label, bars, element("span", "良 " + good + "回　改 " + improve + "回", "phase-count"));
    phases.append(row);
  }
  container.append(phases, phaseNote());
}

export function renderPersonal(container, attempt, boardEntry) {
  container.replaceChildren();
  container.append(metricCards(attempt));
  const rank = element("p", boardEntry.rows.length + "人中 " + attempt.rank + "位 　|　 " + attempt.attempts + "回", "rank-number");
  const next = boardEntry.rows.findLast(row => row.rank < attempt.rank);
  container.append(rank);
  if (next && next.average > attempt.average) {
    container.append(element("p", "一つ上の順位との平均点差 " + (next.average - attempt.average).toFixed(1) + "点", "muted"));
  }
  container.append(chart(attempt.recent, boardEntry.average),
    element("h3", "会話フェーズごとの評価記録"),
    table(["フェーズ", "良かった点", "改善点"], PHASES.map((phase, index) => ({
      values: [phase.name, attempt.phases[index].good + "回", attempt.phases[index].improve + "回"]
    })), "phases-table"), phaseNote(), firstPhaseFeedback(attempt));
}

export function renderPrint(container, code, profile, board, selected) {
  const attempt = profile.scenarios.find(entry => entry.key === selected);
  const boardEntry = board.scenarios.find(entry => entry.key === selected);
  const scenario = SCENARIOS.find(entry => entry.key === selected);
  container.replaceChildren(
    element("p", "AI接客ロープレ  ｜  スタッフ本人用", "eyebrow"),
    element("h1", "ロープレ成績と次回の練習"),
    element("p", "社員コード " + code + "  ｜  " + periodLabel(board), "muted"),
    element("h2", "シナリオ別成績と順位"),
    table(["シナリオ", "回数", "平均", "直近", "順位"], profile.scenarios.map((entry, index) => ({
      values: entry.attempts ? [SCENARIOS[index].short, entry.attempts + "回", entry.average.toFixed(1) + "点",
        entry.latest + "点", entry.participants + "人中 " + entry.rank + "位"] : [SCENARIOS[index].short, "—", "—", "—", "—"]
    }))),
    element("h2", scenario.short + "の成績"),
    metricCards(attempt), chart(attempt.recent, boardEntry.average),
    element("h2", "会話フェーズごとの評価記録"),
    table(["フェーズ", ...SCENARIOS.map(item => item.short)], PHASES.map((phase, index) => ({
      values: [phase.name, ...profile.scenarios.map(entry => {
        if (!entry.attempts) return "—";
        const {good, improve} = entry.phases[index];
        return "良 " + good + "  /  改 " + improve;
      })]
    })), "phases-table"),
    phaseNote(), firstPhaseFeedback(attempt)
  );
}
