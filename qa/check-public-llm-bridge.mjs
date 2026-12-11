import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const nodes=[],urls=[];
const node=tag=>{const n={tag,style:{},events:{},children:[],setAttribute(){},append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},after(){},addEventListener(name,fn){this.events[name]=fn;}};nodes.push(n);return n;};
const saved=new Map();
const localStorage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)};
const results={saveResult(){},recordStart(){}};
let used=0, refresh, simulated=null;
const window={ROLEPLAY_RESULTS:results,ROLEPLAY_LLM_CONFIG:{public:true,apiBase:'https://api.example.com'},setInterval(fn,ms){assert.equal(ms,60000);refresh=fn;}};
const c=vm.createContext({window,localStorage,document:{createElement:node,querySelector:s=>{assert.equal(s,'.topbar');return node('root')},querySelectorAll:()=>{throw Error('public links must be preserved')}},AbortSignal,
 fetch:async url=>{if(!url.endsWith('/status') && simulated){if(typeof simulated==='object')return {ok:true,json:async()=>simulated};if(simulated==='network')throw Error('offline');if(simulated==='timeout')throw Object.assign(Error('timeout'),{name:'TimeoutError'});return {ok:true,json:async()=>({llm:{status:simulated}})};}urls.push(url);if(!url.endsWith('/status'))used++;return {ok:true,json:async()=>url.endsWith('/status')?{ready:true,used,limit:50}:{llm:{status:'ok',judgement:{id:'distance',kind:'question',topic:'mileage',evidence:'何キロ',answerTarget:'何キロ',conditions:[]}}}}}});
vm.runInContext(fs.readFileSync(new URL('../audio-db.js',import.meta.url),'utf8'),c);
vm.runInContext(fs.readFileSync(new URL('../lab/roleplay-bridge.js',import.meta.url),'utf8'),c);
await new Promise(r=>setImmediate(r));
assert.equal(window.ROLEPLAY_RESULTS,results);
const toggle=nodes.find(n=>n.type==='checkbox');
assert.equal(toggle.checked,true);
assert.equal(window.ROLEPLAY_INTENT_ASSIST.enabled(),true);
const remaining=nodes.find(n=>n.textContent?.includes('本日のLLM残り'));
assert.match(remaining.textContent,/50／50回/);
const staff={role:'staff',text:'何キロ'};window.ROLEPLAY_INTENT_ASSIST.traceMessage(staff);
const selection=await window.ROLEPLAY_INTENT_ASSIST.select({text:'何キロ',candidates:[{id:'distance',text:'3万キロ'},{id:'other',text:'オイル交換もお願いします。'}]});
const details=nodes.find(n=>n.id==='decisionTextDetails');
const traceView=details.children.find(n=>n.tag==='pre');
const displayToggle=nodes.find(n=>n.id==='decisionDisplayToggle');
assert.equal(nodes.some(n=>n.id==='decisionFlowView' || n.id==='decisionHistoryView' || n.className?.includes('decision-flow')),false);
assert.equal(displayToggle.checked,false);
assert.equal(details.hidden,true);
displayToggle.checked=false;displayToggle.events.change();
assert.equal(details.hidden,true);
assert.equal(saved.get('roleplayDecisionDisplay'),'off');
assert.equal(window.ROLEPLAY_INTENT_ASSIST.enabled(),true);
displayToggle.checked=true;displayToggle.events.change();
assert.equal(details.hidden,false);
assert.ok(!details.open,'判定スイッチを入れても詳細は折りたたんでおく');
assert.equal(saved.get('roleplayDecisionDisplay'),'on');
assert.match(traceView.textContent,/スタッフ：何キロ/);
assert.match(traceView.textContent,/返答候補：3万キロ/);
window.ROLEPLAY_INTENT_ASSIST.updateDecisionState({appointment:'候補・未確定：9月17日 10時0分',route:'引取 ／ 場所未確定'});
assert.match(traceView.textContent,/候補・未確定/);
window.ROLEPLAY_INTENT_ASSIST.updateDecisionState({appointment:'確定：9月17日 10時0分',route:'引取 ／ 自宅'});
assert.match(traceView.textContent,/引取 ／ 自宅/);
assert.equal(selection.kind,'question');assert.equal(selection.topic,'mileage');assert.equal(selection.answerTarget,'何キロ');assert.equal(selection.conditions.length,0);
assert.equal(staff.responseSource,'analyzed');
const accepted={role:'customer',text:'3万キロ',audioId:'distance'};
window.ROLEPLAY_INTENT_ASSIST.traceMessage(accepted);
assert.equal(accepted.responseSource,'llm');
assert.equal(accepted.decision.adoptedId,'distance');
assert.equal(accepted.decision.candidates[1].id,'other');
assert.match(traceView.textContent,/返答候補：3万キロ ／ オイル交換もお願いします。/);
assert.match(traceView.textContent,/実際の返答：3万キロ/);
const adjusted={role:'customer',text:'別返答',audioId:'different'};
window.ROLEPLAY_INTENT_ASSIST.traceMessage(adjusted);
assert.equal(adjusted.responseSource,'adjusted');
assert.equal(adjusted.decision.selectedId,'distance');
assert.equal(adjusted.decision.adoptedId,'different');
assert.match(traceView.textContent,/実際の返答：別返答/);
window.ROLEPLAY_INTENT_ASSIST.traceMessage({role:'staff',text:'次の質問'});
const fallback={role:'customer',text:'はい',audioId:'ack'};window.ROLEPLAY_INTENT_ASSIST.traceMessage(fallback);assert.equal(fallback.responseSource,'rule');
await new Promise(r=>setImmediate(r));
assert.deepEqual(urls,['https://api.example.com/api/status','https://api.example.com/api/select','https://api.example.com/api/status']);
assert.match(remaining.textContent,/49／50回/);
toggle.checked=false;
used=50;refresh();await new Promise(r=>setImmediate(r));
assert.match(remaining.textContent,/0／50回/);
assert.equal(toggle.checked,false,'Refresh preserves manual OFF');
used=0;refresh();await new Promise(r=>setImmediate(r));
assert.match(remaining.textContent,/50／50回/,'Server day reset updates display');
assert.ok(nodes.filter(n=>n.tag==='audio').every(n=>n.src.startsWith('./audio-ondoku/')));
assert.ok(!nodes.some(n=>n.textContent?.includes('ONにすると')));
assert.equal(await window.ROLEPLAY_INTENT_ASSIST.resolve('test'),null);
toggle.checked=true;
for(const [status,expected] of [['daily_limit','日次上限に到達'],['provider_limit','Groqの利用制限'],['network','通信失敗'],['timeout','応答待ち時間超過']]){
 simulated=status;const m={role:'staff',text:'質問'};window.ROLEPLAY_INTENT_ASSIST.traceMessage(m);
 await window.ROLEPLAY_INTENT_ASSIST.select({text:'質問',candidates:[]});
 const reply={role:'customer',text:'はい',audioId:'ack'};window.ROLEPLAY_INTENT_ASSIST.traceMessage(reply);
 assert.equal(m.responseReason,expected);assert.equal(reply.responseReason,expected);
}
toggle.checked=false;const off={role:'staff',text:'質問'};window.ROLEPLAY_INTENT_ASSIST.traceMessage(off);assert.equal(off.responseReason,'LLMがOFF');
window.ROLEPLAY_INTENT_ASSIST.traceMessage({role:'customer',text:'はい。',audioId:'inspection_thanked_customer_retry',emergencyAudio:{intendedText:'午前中でお願いします。',reason:'missing_registered_audio'}});
assert.match(traceView.textContent,/本来の返答：午前中でお願いします。/);
assert.match(traceView.textContent,/実際の返答：はい。/);
assert.match(traceView.textContent,/非常用の返答で代替/);
toggle.checked=true;
simulated={llm:{status:'ok',judgement:{id:'rule',kind:'question',topic:'mileage',evidence:'数字',answerTarget:'数字を教えてください',conditions:[]}}};
window.ROLEPLAY_INTENT_ASSIST.traceMessage({role:'staff',text:'数字を教えてください'});
const heldAnalysis=await window.ROLEPLAY_INTENT_ASSIST.select({text:'数字を教えてください',candidates:[]});
assert.equal(heldAnalysis.id,'rule');assert.equal(heldAnalysis.topic,'mileage');assert.equal(heldAnalysis.answerTarget,'数字を教えてください');
const recovered={role:'customer',text:'3万キロ',audioId:'distance'};window.ROLEPLAY_INTENT_ASSIST.traceMessage(recovered);
assert.equal(recovered.responseSource,'rule');assert.equal(recovered.decision.evidence,'数字');
simulated=null;
console.log('公開画面: 履歴保存維持・リンク維持・公開API接続・相対音声パス OK');
saved.set('roleplayDecisionDisplay','off');
vm.runInContext(fs.readFileSync(new URL('../lab/roleplay-bridge.js',import.meta.url),'utf8'),c);
assert.equal(nodes.filter(n=>n.id==='decisionDisplayToggle').at(-1).checked,false);
assert.equal(nodes.filter(n=>n.id==='decisionTextDetails').at(-1).hidden,true);
console.log('判定表示: ON/OFF・保存・再読込復元・LLM設定独立 OK');

saved.set('roleplayDecisionDisplay','on');
vm.runInContext(fs.readFileSync(new URL('../lab/roleplay-bridge.js',import.meta.url),'utf8'),c);
assert.equal(nodes.filter(n=>n.id==='decisionDisplayToggle').at(-1).checked,true);
const archivedDetails=nodes.filter(n=>n.id==='decisionTextDetails').at(-1);
const archive=archivedDetails.children.find(n=>n.tag==='pre');
assert.equal(archivedDetails.hidden,false);
const audit=window.ROLEPLAY_INTENT_ASSIST;
audit.resetDecision();
for(let i=0;i<25;i++){
 audit.traceMessage({role:'staff',text:'履歴確認'+i});
 audit.noteCandidates([{id:'a',text:'採用回答'+i},{id:'b',text:'未採用回答'+i}]);
 audit.noteDecision({candidate:'最終補足'+i,reason:'確認'});
 const message={role:'customer',text:'採用回答'+i,audioId:'a'};audit.traceMessage(message);
 assert.equal(message.decision.candidates.length,3);
 audit.updateDecisionState({appointment:'予約'+i,route:'場所'+i});
}
assert.equal(archive.textContent.split('\n\n').length,25);
const firstRecord=archive.textContent.split('\n\n').at(-1);
assert.match(firstRecord,/履歴確認0/);
assert.match(firstRecord,/未採用回答0/);
assert.match(firstRecord,/予約0/);
assert.doesNotMatch(firstRecord,/予約24/);
const currentToggle=nodes.filter(n=>n.id==='decisionDisplayToggle').at(-1);
currentToggle.checked=false;currentToggle.events.change();assert.equal(archivedDetails.hidden,true);
audit.traceMessage({role:'staff',text:'詳細を閉じている間の発話'});
currentToggle.checked=true;currentToggle.events.change();
assert.equal(archive.textContent.split('\n\n').length,26);
assert.match(archive.textContent,/詳細を閉じている間の発話/);
audit.resetDecision();
assert.doesNotMatch(archive.textContent,/履歴確認/);
console.log('全発話履歴: 25発話・未採用保持・候補上書き防止・当時状態・表示切替・リセット OK');

let selectionRequests=0;
const previousFetch=c.fetch;
c.fetch=async (...args)=>{if(args[0].endsWith('/select'))selectionRequests++;return previousFetch(...args);};
simulated={llm:{status:'provider_limit',retryAfterSeconds:60}};
audit.traceMessage({role:'staff',text:'制限テスト'});
await audit.select({text:'制限テスト',candidates:[]});
const requestsBefore=selectionRequests;
audit.traceMessage({role:'staff',text:'待機中の発話'});
assert.equal(await audit.select({text:'待機中の発話',candidates:[]}),null);
assert.equal(selectionRequests,requestsBefore,'Retry-After中に再送しない');
assert.equal(audit.enabled(),true,'利用者のLLM設定を変更しない');
c.Date={now:()=>Date.now()+61000};
simulated={llm:{status:'ok',judgement:{id:'rule',kind:'explanation',topic:'other',evidence:'再開',answerTarget:'再開',conditions:[]}}};
const resumed={role:'staff',text:'再開'};audit.traceMessage(resumed);
await audit.select({text:'再開',candidates:[]});
assert.equal(selectionRequests,requestsBefore+1,'待機期限後は再試行できる');
assert.match(resumed.responseReason,/選択候補なし/);
console.log('Groq利用制限: 指定待機時間中の再送抑止・ルール復帰 OK');

const appSource=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const conversation={innerHTML:'',scrollHeight:150};
const transcript=['analyzed','llm','adjusted','rule'].map((responseSource,index)=>({
  role:index===0?'staff':'customer',
  text:'練習の発話'+index,
  responseSource,
  responseReason:'表示されない判定理由'
}));
const start=appSource.indexOf('function renderConversation()');
const end=appSource.indexOf('function stopCustomerPlayback()',start);
const finishStart=appSource.indexOf('function finishRoleplay(');
const finishEnd=appSource.indexOf('function scoreRoleplay()',finishStart);
const preview=vm.createContext({
  els:{conversation},state:{started:true,ended:false,transcript},
  isVehicleInspectionScenario:()=>false,escapeHtml:text=>text,
  stopSpeechInput(){},stopCustomerPlayback(){},cancelPendingCustomerReply(){},
  scoreRoleplay:()=>({}),renderResults(){},renderProgress(){},isValidEmployeeCode:()=>false
});
vm.runInContext(appSource.slice(start,end)+appSource.slice(finishStart,finishEnd)+'\nrenderConversation();',preview);
assert.doesNotMatch(conversation.innerHTML,/response-source|LLM|既存ルール|判定理由/);
assert.match(conversation.innerHTML,/スタッフ/);
assert.match(conversation.innerHTML,/AIお客様/);
assert.match(conversation.innerHTML,/data-audio-index/);
assert.doesNotMatch(conversation.innerHTML,/data-report-audio-index|矛盾・音声不足を記録/);
for(const message of transcript)assert.ok(conversation.innerHTML.includes(message.text));
assert.equal(conversation.scrollTop,150);
vm.runInContext('finishRoleplay();',preview);
assert.equal(preview.state.ended,true);
assert.equal((conversation.innerHTML.match(/data-report-audio-index=/g)||[]).length,3);
assert.equal((conversation.innerHTML.match(/data-audio-index=/g)||[]).length,3);
vm.runInContext('state.ended=false;renderConversation();',preview);
assert.doesNotMatch(conversation.innerHTML,/data-report-audio-index/);
console.log('会話欄: 判定ラベル非表示・練習中は再生・採点後は報告可能 OK');
