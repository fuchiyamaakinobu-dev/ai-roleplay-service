import assert from 'node:assert/strict';
import fs from 'node:fs';
import {session} from './check-inspection-llm-selection.mjs';
import {validSelection,validateSelection} from '../lab/selection-core.mjs';
for(const id of ['service-12month-visit-promotion','vehicle-inspection-phone-followup','vehicle-inspection-pickup-delivery'])for(const text of ['ありがとうございます。','佐藤様、9月30日10時にご来店の予約です。','少々お待ちください。']){
 let calls=0;const s=session(id,async req=>{calls++;assert.ok(validSelection(req));assert.equal(req.text,text);return validateSelection({kind:'explanation',topic:'other',evidence:text,id:'rule'},req);});
 s.run("renderResults=()=>{};state.currentState='INSPECTION_REQUEST_RECEIVED';");
 await s.say(text);assert.equal(calls,0,id+'/'+text);assert.equal(s.run('state.customerReplyPending'),false);
}
const unknown='オドメーターの数字を教えていただけます？';
let input;const s=session('vehicle-inspection-pickup-delivery',async req=>{input=req;return validateSelection({kind:'question',topic:'mileage',evidence:unknown,id:req.candidates.find(c=>c.action==='inspection_mileage').id},req);});
await s.say(unknown);assert.ok(input.candidates.some(c=>c.action==='inspection_mileage'));assert.match(s.run('state.transcript.at(-1).text'),/3万/);
assert.equal(s.run('state.proposedAppointment'),null);
const req={text:'ありがとうございます。',live:true,context:{phase:'inspection:0',additionalAnswered:false,timeExplained:false},history:[],candidates:[]};
assert.ok(validSelection(req));assert.equal(validateSelection({kind:'acknowledgement',topic:'other',evidence:req.text,id:'rule'},req).id,'rule');
assert.throws(()=>validateSelection({kind:'question',topic:'mileage',evidence:req.text,id:'invented'},req));
assert.equal(validSelection({...req,text:'あ'.repeat(2001)}),false);
for(const mode of ['off','failure']){
 let calls=0;
 const f=session('vehicle-inspection-pickup-delivery',async()=>{calls++;throw Error('network')});
 if(mode==='off')f.run('window.ROLEPLAY_INTENT_ASSIST.enabled=()=>false');
 await f.say('現在の走行距離は何キロですか？');
 assert.match(f.run('state.transcript.at(-1).text'),/3万/);
 assert.equal(calls,0);
 await f.say(unknown);
 assert.equal(calls,mode==='off'?0:1);
 assert.equal(f.run('state.customerReplyPending'),false);
 assert.equal(f.run('state.proposedAppointment'),null);
}

const app=fs.readFileSync(new URL('../app.js', import.meta.url),'utf8');
async function inspectionTurn(id, text) {
 let calls=0;
 const s=session(id, async()=>{calls++;return {id:'rule'};});
 s.run(app.slice(app.indexOf('function addMessage('),app.indexOf('function renderConversation(')));
 s.run(`interactionDelayMs=()=>0;renderConversation=()=>{};
 els.audioEnabled.checked=true;state.playbacks=[];state.micRestarts=0;
 playAudio=(src,text,showMissing,finish)=>state.playbacks.push({src,finish});
 startSpeechInputAfterCustomer=()=>state.micRestarts++;`);
 await s.say(text);
 assert.equal(calls,0,text);
 return s;
}
for(const id of ['vehicle-inspection-phone-followup','vehicle-inspection-pickup-delivery']){
 const work='追加整備のご希望はありますか？';
 const loaner='代車は必要ですか？';
 const compound=await inspectionTurn(id,work+' あと、'+loaner);
 assert.equal(compound.run('state.transcript.filter(m=>m.role==="customer").map(m=>m.audioId).join(",")'),
   'inspection_asked_vehicle_concerns_customer,inspection_booking_invitation_accept_customer');
 assert.equal(compound.run('state.transcript.filter(m=>m.role==="customer").map(m=>m.decision.answerTarget).join("|")'),
   work+'|あと、'+loaner);
 assert.equal(compound.run('state.playbacks.length'),1);
 assert.equal(compound.run('state.customerReplyPending'),true);
 assert.equal(compound.run('state.micRestarts'),0);
 compound.run('state.playbacks[0].finish()');
 assert.equal(compound.run('state.playbacks.length'),2);
 assert.equal(compound.run('state.micRestarts'),0);
 compound.run('state.playbacks[1].finish()');
 assert.equal(compound.run('state.micRestarts'),1);
 assert.equal(compound.run('state.customerReplyPending'),false);
 assert.equal(compound.run('state.inspectionLoanerRequested'),true);
 assert.equal(compound.run('state.proposedAppointment'),null);
 const repeated=await inspectionTurn(id,loaner+' お車をお預かりする間、代車は使われますか？');
 assert.equal(repeated.run('state.transcript.filter(m=>m.role==="customer").length'),1);
 const explanation=await inspectionTurn(id,'代車はご用意できます。'+work);
 assert.equal(explanation.run('state.transcript.at(-1).audioId'),'inspection_asked_vehicle_concerns_customer');
 assert.equal(explanation.run('Boolean(state.inspectionLoanerRequested)'),false);
 const times=await inspectionTurn(id,'9月17日の10時で、夕方5時でよろしいですか？');
 assert.equal(times.run('state.transcript.at(-1).audioId'),'inspection_proposed_appointment_retry');
 await times.say('それでお願いします。');
 assert.equal(times.run('state.transcript.at(-1).audioId'),'inspection_proposed_appointment_retry');
 assert.equal(times.run('state.inspectionAppointmentCandidate'),null);
 assert.equal(times.run('state.proposedAppointment'),null);
}
let referenceRequest;
const contextual=session('vehicle-inspection-phone-followup',async request=>{
 referenceRequest=request;
 return {id:'rule'};
});
contextual.run("state.transcript.push({role:'customer',text:'お願いしたいんですけど、いつできますか？',audioId:'inspection_asked_availability_customer'});");
await contextual.say('それでお願いします。');
assert.equal(referenceRequest?.text,'それでお願いします。');
assert.match(referenceRequest.history.at(-1).text,/いつできますか/);
assert.equal(contextual.run('state.proposedAppointment'),null);
console.log('LLMの選択呼び出し: 明確な発話はルール・未知の言い換え・重複質問・複数音声・説明の区別・曖昧な時刻・旧API互換・OFF/失敗 OK');
