import { isStaffCode, PHASES, SCENARIOS } from '../../score-data.mjs';

const scorePermission = 'https://firestore.googleapis.com/v1/projects/ai-roleplay-editor/databases/(default)/documents/roleplayScorePublishPermission?pageSize=1';
const json = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});
const whole = (value, max = 500) => Number.isInteger(value) && value >= 0 && value <= max;
const points = value => typeof value === 'number' && value >= 0 && value <= 100;
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const month = value => typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);
const label = value => typeof value === 'string' && /^スタッフ [0-9]{2,3}$/.test(value);
const revision = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const fields = (value, keys) => value && typeof value === 'object'
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const list = (value, max, item) => Array.isArray(value) && value.length <= max && value.every(item);
const phases = value => list(value, PHASES.length, phase =>
  fields(phase, ['good','improve']) && whole(phase.good) && whole(phase.improve)) && value.length === PHASES.length;
const scenarios = (value, validate) => list(value, SCENARIOS.length, (entry, index) =>
  entry?.key === SCENARIOS[index].key && validate(entry)) && value.length === SCENARIOS.length;

function validOverview(entry) {
  return fields(entry, ['key','rows','attempts','average','phases','monthly'])
    && whole(entry.attempts) && (entry.attempts ? points(entry.average) : entry.average === null)
    && list(entry.rows, entry.attempts, row =>
      fields(row, ['label','rank','attempts','average']) && label(row.label) && points(row.average)
      && whole(row.rank, 500) && row.rank > 0 && whole(row.attempts, entry.attempts) && row.attempts > 0)
    && phases(entry.phases) && list(entry.monthly, 8, item =>
      fields(item, ['date','score']) && month(item.date) && points(item.score));
}

function validPersonal(entry) {
  if (!fields(entry, ['key','best','latest','change','recent','phases','attempts','rank','average','participants'])
    || !whole(entry.attempts) || !whole(entry.participants) || !phases(entry.phases)
    || !list(entry.recent, Math.min(8, entry.attempts), attempt =>
      fields(attempt, ['date','score']) && date(attempt.date) && whole(attempt.score, 100))) return false;
  if (!entry.attempts) return [entry.best, entry.latest, entry.average, entry.rank, entry.change].every(value => value === null);
  return whole(entry.best, 100) && whole(entry.latest, 100) && points(entry.average)
    && whole(entry.rank, entry.participants) && entry.rank > 0 && entry.recent.length > 0
    && (entry.change === null || (typeof entry.change === 'number' && whole(Math.abs(entry.change), 100)));
}

function validPublication(data) {
  if (!fields(data, ['board','profiles'])) return false;
  const {board, profiles} = data;
  return fields(board, ['audience','revision','firstDate','lastDate','scenarios']) && board.audience === 'everyone'
    && revision(board.revision) && [board.firstDate, board.lastDate].every(value => value === '' || date(value))
    && scenarios(board.scenarios, validOverview)
    && profiles && typeof profiles === 'object' && !Array.isArray(profiles)
    && list(Object.entries(profiles), 500, ([code, profile]) => isStaffCode(code)
      && fields(profile, ['revision','label','scenarios']) && profile.revision === board.revision && label(profile.label)
      && scenarios(profile.scenarios, validPersonal) && profile.scenarios.some(scenario => scenario.attempts > 0));
}

async function parseJson(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, {stream:true});
  }
  try { return JSON.parse(body + decoder.decode()); } catch { return null; }
}

async function mayPublish(request) {
  const authorization = request.headers.get('Authorization');
  if (!authorization || authorization.length > 4096 || !authorization.startsWith('Bearer ')) return false;
  const permission = await fetch(scorePermission, {
    headers:{Authorization:authorization}, redirect:'error', signal:AbortSignal.timeout(8000)
  });
  await permission.body?.cancel();
  if (permission.status >= 500) throw new Error('Score permission service is unavailable');
  return permission.status === 200;
}

export async function handleScores(request, env, path) {
  try {
    const vault = env.SCORES.get(env.SCORES.idFromName('main'));
    if (request.method === 'GET' && path === '/api/scores/overview') return await vault.fetch('https://scores/overview');
    if (request.method !== 'POST' || !['/api/scores/lookup','/api/scores/publish'].includes(path)) {
      return json({error:'not_found'},404);
    }
    if (request.headers.get('Content-Type') !== 'application/json') return json({error:'invalid_input'},415);
    if (path === '/api/scores/publish') {
      if (!await mayPublish(request)) return json({error:'forbidden'},403);
      const data = await parseJson(request, 1024 * 1024);
      if (!validPublication(data)) return json({error:'invalid_publication'},400);
      return await vault.fetch('https://scores/publish',{method:'POST',body:JSON.stringify(data)});
    }

    const client = request.headers.get('CF-Connecting-IP');
    if (!client) return json({error:'unavailable'},503);
    const {success} = await env.SCORE_LOOKUP_LIMIT.limit({key:client});
    if (!success) return json({error:'rate_limited'},429);
    const data = await parseJson(request, 128);
    if (!fields(data, ['code']) || !isStaffCode(data.code)) return json({error:'invalid_input'},400);
    return await vault.fetch('https://scores/lookup',{method:'POST',body:JSON.stringify(data)});
  } catch {
    return json({error:'unavailable'},503);
  }
}

export class RoleplayScoreLookup {
  constructor(state) { this.storage = state.storage; }

  async fetch(request) {
    const {pathname} = new URL(request.url);
    if (request.method === 'POST' && pathname === '/publish') {
      const {board, profiles} = await request.json();
      await this.storage.transaction(async storage => {
        const current = await storage.get('scores');
        if (current?.latest.board.revision === board.revision) return;
        await storage.put('scores', {
          latest:{board:{...board,publishedAt:new Date().toISOString()},profiles},
          previous:current?.latest ?? null
        });
      });
      return json({published:true});
    }

    const current = await this.storage.get('scores');
    if (!current) return json({error:'scores_pending'},404);
    if (request.method === 'GET' && pathname === '/overview') return json(current.latest.board);
    if (request.method !== 'POST' || pathname !== '/lookup') return json({error:'not_found'},404);
    const {code} = await request.json();
    const report = snapshot => snapshot && Object.hasOwn(snapshot.profiles, code)
      ? {board:snapshot.board,profile:snapshot.profiles[code]} : null;
    const latest = report(current.latest);
    if (!latest) return json({error:'no_scores'},404);
    return json({...latest,previous:report(current.previous)});
  }
}
