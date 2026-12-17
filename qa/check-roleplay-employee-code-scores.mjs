import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handle, RoleplayScoreLookup } from "../deploy/cloudflare/worker.mjs";
import { buildScoreView, SCENARIOS } from "../score-data.mjs";

const site = "https://example.com";
const api = "https://score-api.example.test/api/scores/";
const saved = new Map();
const storage = {
  get:async key=>saved.get(key),
  put:async (key, value)=>saved.set(key,value),
  transaction:async run=>run(storage)
};
const object = new RoleplayScoreLookup({storage});
let allowed = true;
let checks = 0;
const env = {
  ALLOWED_ORIGIN:site,
  SCORES:{idFromName:name=>name,get:()=>({fetch:(url, init)=>object.fetch(new Request(url,init))})},
  SCORE_LOOKUP_LIMIT:{limit:async ({key})=>{
    assert.equal(key,"192.0.2.5");
    checks += 1;
    return {success:allowed};
  }}
};
const authorizer = globalThis.fetch;
globalThis.fetch = async (url, {headers}) => {
  assert.match(url,/roleplayScorePublishPermission\?pageSize=1$/);
  return new Response("{}", {status:headers.Authorization === "Bearer admin-test-token" ? 200 : 403});
};
const call = (route, data, bearer, origin = site) => handle(new Request(api + route, {
  method:data ? "POST" : "GET",
  headers:{
    Origin:origin, "CF-Connecting-IP":"192.0.2.5", ...(data && {"Content-Type":"application/json"}),
    ...(bearer && {Authorization:"Bearer " + bearer})
  },
  body:data && JSON.stringify(data)
}), env);

function publication(revision, score) {
  const scenarioId = SCENARIOS[0].key;
  const base = {scenarioId, completedAt:"2026-12-14T00:00:00Z", transcript:["保存時だけの発話"]};
  const {board, profiles} = buildScoreView([
    {...base, employeeCode:"100101",score}, {...base, employeeCode:"100102",score:75},
    {...base, employeeCode:"999999",score:100}
  ], null, revision);
  return {board, profiles:Object.fromEntries(profiles)};
}

try {
  const first = publication("1cae714f-71a1-4eb2-a1cd-6d320f4963b2", 80);
  const second = publication("1cae714f-71a1-4eb2-a1cd-6d320f4963b3", 90);
  assert.equal((await call("overview")).status,404);
  assert.equal((await call("publish",first)).status,403);
  assert.equal((await call("publish",first,"staff-test-token")).status,403);
  assert.equal((await call("lookup",{code:"100101"})).status,404);
  assert.equal((await call("lookup",{code:"100101"},"","https://other.example")).status,403);
  assert.equal((await call("publish",{...first,profiles:{...first.profiles,
    "100101":{...first.profiles["100101"],email:"staff@example.test"}}},"admin-test-token")).status,400);
  assert.equal((await call("publish",first,"admin-test-token")).status,200);
  assert.equal((await call("publish",second,"admin-test-token")).status,200);
  assert.equal((await call("publish",second,"admin-test-token")).status,200);
  const published = await call("overview");
  assert.equal(published.headers.get("Cache-Control"),"no-store");
  const overview = await published.json();
  assert.deepEqual(overview.scenarios[0].rows.map(row => row.label).sort(), ["100101", "100102"]);
  assert.doesNotMatch(JSON.stringify(overview), /profiles|保存時だけの発話|transcript/);
  const reply = await call("lookup",{code:"100101"});
  const score = await reply.json();
  assert.equal(reply.status,200);
  assert.equal(score.profile.scenarios[0].latest,90);
  assert.equal(score.previous.profile.scenarios[0].latest,80);
  assert.equal(score.profile.label, "100101");
  assert.doesNotMatch(JSON.stringify(score.profile), /profiles|100102|保存時だけの発話|transcript|email/);
  assert.equal((await call("lookup",{code:"100103"})).status,404);
  assert.equal((await call("lookup",{code:"999999"})).status,400);
  assert.equal((await call("lookup",{code:"100101",pdf:true})).status,400);
  assert.equal((await call("lookup",{code:"1".repeat(150)})).status,400);
  assert.ok(checks > 0);
  allowed = false;
  assert.equal((await call("lookup",{code:"100101"})).status,429);
  assert.doesNotMatch(JSON.stringify([...saved.values()]), /Bearer|staff@example.test|保存時だけの発話|192\.0\.2\.5/);
} finally {
  globalThis.fetch = authorizer;
}
const page = readFileSync(new URL("../scores.html", import.meta.url), "utf8");
const operation = readFileSync(new URL("../scores.mjs", import.meta.url), "utf8");
assert.doesNotMatch(page, /Google|ログイン|ログアウト/);
assert.doesNotMatch(operation, /signInWithPopup|getIdToken|auth\.currentUser/);
console.log("社員コード成績: Googleなし、検索レート制限、管理者のみ公開、前回分の個人票、非公開項目の排除 OK");
