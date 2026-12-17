import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildScoreView, feedbackPhases, isStaffCode, SCENARIOS } from "../score-data.mjs";

const [service, standard, pickup] = SCENARIOS.map(item => item.key);
const run = (employeeCode, score, day, overrides = {}) => ({
  employeeCode, score, scenarioId: standard, completedAt: day,
  transcript: [{ role: "staff", text: "非公開の発話" }],
  ...overrides
});
const revision = "1cae714f-71a1-4eb2-a1cd-6d320f4963b2";
const data = [
  run("100001", 90, "2026-12-03T16:00:00Z", { judgements: ["本人確認: ○", "予約復唱: 要改善（2回発話）"] }),
  run("100001", 80, "2026-12-02T16:00:00Z", { judgements: ["当日・事前: 対象外", "荷物・必要書類: 対象外"] }),
  run("100002", 85, "2026-12-02T18:00:00Z"),
  run("100003", 81, "2026-12-02T18:00:00Z"),
  run("100001", 76, "2026-12-01T12:00:00Z", { scenarioId: service,
    judgements: ["15分前の来店案内：確認済み", "ロックナット用具の持参案内：未確認"],
    good: ["依頼を受け止めることができています"],
    improve: ["引取希望の事情を受け止めることを意識すると、より良い応対になります"] }),
  run("000000", 100, "2026-12-09T12:00:00Z"),
  run("999999", 100, "2026-12-09T12:00:00Z", { scenarioId: pickup }),
  run("100004", 101, "2026-12-09T12:00:00Z"),
  run("100004", 80, "bad date")
];
const { board, profiles } = buildScoreView(data, ["100001", "100004", "100001", "999999"], revision);
assert.equal(board.audience, "everyone");
assert.equal(board.firstDate, "2026-12-01");
assert.equal(board.lastDate, "2026-12-04");
assert.deepEqual(board.scenarios[1].rows.map(({rank, average}) => [rank, average]), [[1, 85], [1, 85], [3, 81]]);
assert.equal(board.scenarios[1].average, 84);
assert.deepEqual(board.scenarios[1].monthly, [{ date: "2026-12", score: 84 }]);
assert.deepEqual(board.scenarios[0].monthly, [], "一人だけが採点した月の平均点は公開しない");
assert.deepEqual(feedbackPhases(board.scenarios[1].phases), {strength: 0, improve: 5});
assert.equal(board.scenarios[2].rows.length, 0);
assert.equal(profiles.size, 2);
assert.equal(profiles.get("100004").scenarios[1].attempts, 0);
assert.equal(profiles.has("100002"), false, "未登録コードの個人票は診断結果に含めない");
assert.equal(isStaffCode("000000"), false);
const personal = profiles.get("100001");
assert.equal(personal.scenarios[1].change, 10);
assert.deepEqual(personal.scenarios[1].recent.map(entry => entry.date), ["2026-12-03", "2026-12-04"]);
assert.deepEqual(feedbackPhases(personal.scenarios[1].phases), { strength: 0, improve: 5 });
assert.equal(personal.scenarios[1].phases[4].improve, 0, "対象外に改善は付けない");
assert.equal(personal.scenarios[0].phases[0].good, 1);
assert.equal(personal.scenarios[0].phases[1].improve, 1);
assert.deepEqual(personal.scenarios[0].phases[4], { good: 1, improve: 1 });
const shared = JSON.stringify(board);
assert.deepEqual(board.scenarios[1].rows.map(row => row.label).sort(), ["100001", "100002", "100003"]);
assert.doesNotMatch(shared, /非公開の発話|employeeCode|judgements|transcript|recent|2026-12-03/);
assert.doesNotMatch(JSON.stringify(personal), /非公開の発話|transcript/);
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.match(index, /href="\.\/scores\.html" target="_blank" rel="noopener">成績を見る/);
const scores = readFileSync(new URL("../scores.html", import.meta.url), "utf8");
assert.doesNotMatch(scores, /accessForm|archiveForm|管理者設定/);
assert.match(scores, /id="employeeCode"/);
const admin = readFileSync(new URL("../admin.html", import.meta.url), "utf8");
assert.match(admin, /href="\.\/scores-admin\.html">成績管理/);
console.log("スタッフ成績: 社員コードでのランキング表示・月別平均・フェーズ評価・個人票への導線 OK");
