(() => {
  const config = window.ROLEPLAY_LLM_CONFIG;
  const isPublic = config?.public === true;
  if (isPublic && !config.apiBase) return;
  const api = path => (isPublic ? config.apiBase : '') + path;
  // Local trial sessions must not be queued for later production history upload.
  if (!isPublic) {
  window.ROLEPLAY_RESULTS = { recordStart() {}, saveResult() {} };
  const historyStatus = document.querySelector('#resultSaveStatus');
  if (historyStatus) {
    historyStatus.removeAttribute('id');
    historyStatus.textContent = 'ローカル検証用：履歴は保存しません。印刷は利用できます。';
  }
  for (const link of document.querySelectorAll('a[href]')) {
    if (/^\.\/(admin|history|audio-list|judgement-glossary)\.html$/.test(link.getAttribute('href'))) link.remove();
  }
  }
  const panel = document.createElement('section');
  panel.className = 'manager-steps decision-panel';
  const label = document.createElement('label');
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.checked = true;
  toggle.disabled = true;
  label.append(toggle, ' LLMが返答・MP3を選ぶ（3シナリオ対応）');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = '接続設定を確認しています。';
  const remaining = document.createElement('p');
  remaining.setAttribute('role', 'status');
  remaining.textContent = '本日のLLM残り —／50回（全利用者合計）';
  panel.append(label, remaining, status);
  const tracePanel = document.createElement('details');
  tracePanel.id = 'decisionTextDetails';
  const traceTitle = document.createElement('summary');
  traceTitle.textContent = '返答判定の詳細';
  const traceView = document.createElement('pre');
  const traceClear = document.createElement('button');
  traceClear.type = 'button';
  traceClear.textContent = '確認記録を消去';
  tracePanel.append(traceTitle, traceView, traceClear);

  const displayLabel = document.createElement('label');
  const displayToggle = document.createElement('input');
  displayToggle.type = 'checkbox';
  displayToggle.id = 'decisionDisplayToggle';
  displayToggle.setAttribute('role', 'switch');
  displayToggle.setAttribute('aria-controls', tracePanel.id);
  displayToggle.checked = false;
  try { displayToggle.checked = localStorage.getItem('roleplayDecisionDisplay') === 'on'; } catch (_) {}
  displayLabel.append(displayToggle, ' 判定状態を表示（ON／OFF）');
  panel.append(displayLabel, tracePanel);
  let providerBlockedUntil = 0;
  const refreshUsage = async (initial = false) => {
    try {
      const response = await fetch(api('/api/status'));
      if (!response.ok) throw new Error();
      const data = await response.json();
      toggle.disabled = !data.ready;
      if (Number.isInteger(data.used) && Number.isInteger(data.limit) && data.used >= 0 && data.limit > 0) {
        remaining.textContent = `本日のLLM残り ${Math.max(0, data.limit - data.used)}／${data.limit}回（全利用者合計）`;
      } else remaining.textContent = '本日のLLM残り：確認できません';
      if (initial) status.textContent = data.ready ? '' : 'API未接続。既存ルールで練習できます。';
    } catch {
      remaining.textContent = '本日のLLM残り：確認できません';
      if (initial) status.textContent = '接続を確認できません。既存ルールで練習できます。';
    }
  };
  let trace = null;
  const traces = [];
  const labels = {question:'質問',request:'お願い・依頼',explanation:'説明',acknowledgement:'相づち',unclear:'判断不能',
    listening:'説明への相づち',instruction:'依頼の理解',consent:'手続きへの承諾',pickup_confirmation:'引取手配の確認',identity:'本人確認',booking_intent:'入庫意思',weekday:'曜日希望',mileage:'走行距離',work:'車両状態・作業希望',contact:'連絡先',pickup_reason:'引取理由',pickup_location:'引取場所',
    return_confirmation:'作業後の返却確認',loaner_offer:'代車の用意・利用提案',booking_procedure:'引取未解決の手続き確認',delivery_location:'返却場所',duration:'作業時間',waiting:'待ち方',loaner:'代車',appointment:'予約日時',other:'その他'};
  const reasons = {selected:'LLM選択',off:'LLMがOFF',not_configured:'API未接続',not_requested:'LLM呼び出し対象外',daily_limit:'日次上限に到達',provider_limit:'Groqの利用制限',timeout:'応答待ち時間超過',network_error:'通信失敗',service_error:'サーバーエラー',provider_error:'Groq応答エラー',invalid_output:'LLM出力形式の不一致',input_limit:'入力文字数上限',rule:'LLMが判断を保留',topic_mismatch:'話題と音声の不一致',candidate_missing:'候補外の音声',adjusted:'LLM選択と異なる音声をアプリが採用'};
  const setReason = (t,key) => {if(t){t.reason=reasons[key] || '原因を特定できず';if(t.staffMessage)t.staffMessage.responseReason=t.reason;}};
  const renderTrace = () => {
    if (tracePanel.hidden) return;
    traceView.textContent = traces.length ? traces.slice().reverse().map(t => [
      'スタッフ：' + t.text,
      'LLM判定：' + (t.meaning || '未実行（対象外・既存ルール）'),
      '答える対象：' + (t.answerTarget || '—'),
      '返答候補：' + (t.candidateTexts?.join(' ／ ') || '未選定'),
      '前提条件：' + (t.conditions?.join(' ／ ') || '—'),
      '根拠：' + (t.evidence || '—'),
      'LLM選択：' + (t.selected || 'なし'),
      '経路：' + (t.route || '既存ルール／応答待ち'),
      '理由：' + (t.reason || '未記録'),
      '実際の返答：' + (t.reply || '応答待ち'),
      ...(t.intendedReply ? ['本来の返答：' + t.intendedReply] : []),
      '音声ID：' + (t.audioId || '—'),
      '音声再生：' + (t.playback || '未確認'),
      '予約：' + (t.snapshot?.appointment || '未確定'),
      '受付方法・場所：' + (t.snapshot?.route || '未確定')
    ].join('\n')).join('\n\n') : 'このロープレの全発話を記録します。更新すると消えます。音声認識前の録音は保存しません。';
  };
  const resetTrace = () => {
    trace = null;
    traces.length = 0;
    renderTrace();
  };
  const applyDisplay = () => {
    tracePanel.hidden = !displayToggle.checked;
    displayToggle.setAttribute('aria-checked', String(displayToggle.checked));
    renderTrace();
  };
  displayToggle.addEventListener('change', () => {
    applyDisplay();
    try { localStorage.setItem('roleplayDecisionDisplay', displayToggle.checked ? 'on' : 'off'); } catch (_) {}
  });
  traceClear.addEventListener('click', resetTrace);
  applyDisplay();
  const extras = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = '応用編：追加音声の練習条件・9本の試聴';
  extras.append(summary);
  const choice = (title, values) => {
    const label = document.createElement('label');
    label.textContent = title + ' ';
    const select = document.createElement('select');
    for (const [value, text] of values) { const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option); }
    label.append(select); extras.append(label, document.createElement('br')); return select;
  };
  const scheduleChoice = choice('最初の日時提案', [['accept','通常どおり'],['other_date','別の日を希望'],['later_time','同じ日の遅い時間を希望']]);
  const locationChoice = choice('引取場所', [['home','自宅'],['workplace','職場']]);
  const waitingChoice = choice('来店に同意した後の過ごし方', [['store','店内で待つ'],['family','家族の迎え（代車不要）']]);
  const hint = document.createElement('p');
  hint.textContent = '条件は最初のスタッフ発言時に固定します。変更後は「やり直し」で開始してください。引取希望中に店内待ちへ勝手に変更しません。音声はユーザー提供の9本です。';
  extras.append(hint);
  const ids = ['vehicle_condition_no_concerns','oil_change_reconfirmed','cannot_wait_pickup_request','duration_accepted_wait_in_store','appointment_other_date_request','appointment_later_time_request','no_loaner_family_pickup','pickup_workplace_request','delivery_home_request'];
  for (const suffix of ids) {
    const item = window.ROLEPLAY_AUDIO_DB.items.find(i => i.id === 'inspection_' + suffix);
    const row = document.createElement('div');
    const caption = document.createElement('p'); caption.textContent = item.text;
    const audio = document.createElement('audio'); audio.controls = true; audio.preload = 'none'; audio.src = (isPublic ? './audio-ondoku/' : '/roleplay/audio-ondoku/') + item.file;
    audio.addEventListener('play', () => { for (const other of extras.querySelectorAll('audio')) if (other !== audio) other.pause(); });
    row.append(caption, audio); extras.append(row);
  }
  panel.append(extras);
  document.querySelector('.topbar').after(panel);
  window.ROLEPLAY_INTENT_ASSIST = {
    noteCandidates(candidates) {
      if (trace) { trace.candidates = candidates.map(c=>({id:c.id,text:c.text})); trace.candidateTexts = candidates.map(c=>c.text); }
      renderTrace();
    },
    noteDecision(value) {
      if (trace) {
        trace.candidates ||= [];
        if (!trace.candidates.some(c=>c.text === value.candidate)) trace.candidates.push({text:value.candidate});
        trace.candidateTexts = trace.candidates.map(c=>c.text); trace.reason = value.reason;
      }
      renderTrace();
    },
    resetDecision: resetTrace,
    updateDecisionState(value) { if (trace) trace.snapshot = {...value}; renderTrace(); },
    beginDecision(value) {
      if (trace) { trace.answerTarget = value.answerTarget; trace.route = '候補を選定中'; }
      renderTrace();
    },
    traceMessage(message) {
      if (message.role === 'staff') {
        trace = { text: message.text, staffMessage: message };
        setReason(trace,!toggle.checked?'off':toggle.disabled?'not_configured':'not_requested');
        traces.push(trace);

      } else if (message.role === 'customer' && trace) {
        message.responseSource = trace.selectedId ? (trace.selectedId === message.audioId ? 'llm' : 'adjusted') : 'rule';
        message.responseReason = message.responseSource === 'adjusted' ? reasons.adjusted : trace.reason;
        trace.reply = message.text; trace.audioId = message.audioId; trace.audioSrc = message.audioSrc;
        trace.intendedReply = message.emergencyAudio?.intendedText || '';
        if (!trace.candidateTexts?.length) trace.candidateTexts = [trace.intendedReply || message.text];
        if (trace.selectedId && trace.selectedId !== message.audioId) trace.route = 'LLM選択と異なる音声をアプリが採用';
        else if (trace.selectedId) trace.route = 'LLM選択をアプリが採用';
        else trace.route = '既存ルールで返答確定';
        if (trace.intendedReply) {
          trace.route = '非常用の返答で代替';
          trace.reason = message.emergencyAudio.reason === 'answer_target_unresolved' ? '最後の質問への回答を選定できず記録' : '適切な登録音声がないため不足を記録';
          message.responseReason = trace.reason;
        }
        message.decision = {answerTarget:message.decision?.answerTarget || trace.answerTarget || '',
          candidates:(trace.candidates || []).slice(0,16).map(c=>({id:c.id || '',text:c.text || ''})),
          selectedId:trace.selectedId || '', adoptedId:message.audioId || '',
          meaning:trace.meaning || '', evidence:trace.evidence || '', conditions:trace.conditions || [],
          route:trace.route || '', reason:trace.reason || ''};
      }
      renderTrace();
    },
    tracePlayback(src, result) {
      if (trace?.audioSrc === src) { trace.playback = result; renderTrace(); }
    },
    enabled: () => toggle.checked && !toggle.disabled,
    pickupSettings: () => ({ schedule: scheduleChoice.value, location: locationChoice.value, waiting: waitingChoice.value }),
    async select(request) {
      const currentTrace = trace;
      if (currentTrace) { currentTrace.candidates = request.candidates.map(c=>({id:c.id,text:c.text})); currentTrace.candidateTexts = request.candidates.map(c => c.text); currentTrace.route = 'LLM判定中'; renderTrace(); }
      if (request.text.length > 2000) { setReason(currentTrace,'input_limit'); return null; }
      if (Date.now() < providerBlockedUntil) {
        setReason(currentTrace, 'provider_limit');
        status.textContent = 'Groqの利用制限中です。再試行時刻まで既存ルールで応答します。';
        if (currentTrace) { currentTrace.route = '利用制限中 → 既存ルール'; renderTrace(); }
        return null;
      }
      status.textContent = '会話の流れから返答を選んでいます…';
      try {
        const response = await fetch(api('/api/select'), { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request), signal: AbortSignal.timeout(7000) });
        if (!response.ok) {setReason(currentTrace,'service_error');return null;}
        const data = await response.json();
        if (data.llm?.status === 'provider_limit' && Number.isFinite(data.llm.retryAfterSeconds)) {
          providerBlockedUntil = Date.now() + Math.max(1, Math.min(86400, data.llm.retryAfterSeconds)) * 1000;
        }
        if (!toggle.checked) {setReason(currentTrace,'off');return null;}
        const choice = data.llm?.judgement;
        setReason(currentTrace,data.llm?.status !== 'ok' ? data.llm?.status : choice?.rejectedId ? 'topic_mismatch' : choice?.id==='rule' ? 'rule' : request.candidates.some(c=>c.id===choice?.id)?'selected':'candidate_missing');
        if (currentTrace && choice?.id === 'rule' && !request.candidates.length && !choice.rejectedId) {
          currentTrace.reason = '既存ルール対象（選択候補なし・発話分析済み）';
          if (currentTrace.staffMessage) currentTrace.staffMessage.responseReason = currentTrace.reason;
        }
        if (currentTrace && data.llm?.status === 'invalid_output') {
          const details = {truncated:'出力途中で終了',incomplete:'応答未完了',json_syntax:'JSON構文',invalid_focus:'原文引用の不一致',validation:'必須項目・候補・原文根拠の不一致'};
          const detail = details[data.llm.detail];
          if (detail) {
            currentTrace.reason += '（' + detail + '）';
            if (currentTrace.staffMessage) currentTrace.staffMessage.responseReason = currentTrace.reason;
          }
        }
        if (currentTrace) {
          if (currentTrace.staffMessage && data.llm?.status === 'ok' && choice) currentTrace.staffMessage.responseSource = 'analyzed';
          currentTrace.meaning = choice ? (labels[choice.kind] || choice.kind) + ' ／ ' + (labels[choice.topic] || choice.topic) : '判定取得なし';
          currentTrace.evidence = choice?.evidence;
          currentTrace.answerTarget = choice?.answerTarget || currentTrace.answerTarget;
          currentTrace.conditions = choice?.conditions;
          currentTrace.selected = choice?.rejectedId ? choice.rejectedId + '（意味と音声が不一致のため拒否）' : choice?.id || 'なし';
          currentTrace.selectedId = choice?.id !== 'rule' ? choice?.id : null;
          currentTrace.route = choice?.id === 'rule' ? 'LLM保留・不適合 → 既存ルール' : data.llm?.status === 'ok' ? 'アプリ適用待ち' : '既存ルール（' + (data.llm?.status || '応答なし') + '）';
          renderTrace();
        }
        const candidate = request.candidates.find(c => c.id === choice?.id);
        if (data.llm?.status === 'ok' && candidate) {
          status.textContent = `LLM選択：「${candidate.text}」（${(data.elapsedMs / 1000).toFixed(2)}秒）`;
          return { ...choice, id: candidate.id };
        }
        status.textContent = data.llm?.status === 'ok' && choice?.id === 'rule' && !request.candidates.length
          ? '発話を分析しました。この工程は既存ルールで応答します。'
          : data.llm?.status === 'cooldown'
          ? '15秒間隔の利用制限のため、今回は既存ルールで応答します。'
          : `LLM選択を採用できませんでした（${data.llm?.status || '応答なし'}${choice?.id === 'rule' ? '・既存処理を選択' : ''}）。今回は既存ルールで応答します。`;
        // Preserve valid analysis on rule/unsupported candidates for the app's
        // checked fallback; selecting no audio is not the same as no analysis.
        return data.llm?.status === 'ok' && choice?.id === 'rule' ? choice : null;
      } catch (error) {
        setReason(currentTrace,['TimeoutError','AbortError'].includes(error?.name)?'timeout':'network_error');
        if (currentTrace) { currentTrace.route = '通信失敗 → 既存ルール'; renderTrace(); }
        status.textContent = '通信を確認できないため、既存ルールで応答します。'; return null;
      } finally { void refreshUsage(); }
    },
    async resolve(text) {
      if (isPublic) return null;
      if (!text || text.length > 400) return null;
      status.textContent = '発言の意味を確認しています…';
      try {
        const response = await fetch('/api/compare', { method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, live: true }), signal: AbortSignal.timeout(7000) });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (result.llm?.status !== 'ok') {
          const reasons = { cooldown: '30秒間隔の制限', daily_limit: '本日の検証上限', provider_limit: 'APIの利用制限', timeout: '応答時間超過', not_configured: '未接続' };
          status.textContent = `${reasons[result.llm?.status] || '判定を取得できませんでした'}：既存ルールで続けます。`;
          return null;
        }
        if (!toggle.checked) return null;
        const asksService = ['service_request', 'vehicle_concern'].some(key => {
          const item = result.llm.judgement?.[key];
          return item?.verdict === 'yes' && typeof item.evidence === 'string'
            && item.evidence.trim() && text.includes(item.evidence);
        });
        status.textContent = asksService
          ? '作業希望・車両状態の質問を認識し、既存の返答音声を選びました。採点への加点はありません。'
          : '追加作業・車両状態の質問とは判定されなかったため、既存ルールで続けます。';
        return { asksService };
      } catch { status.textContent = '通信を確認できないため、既存ルールで続けます。'; return null; }
      finally { void refreshUsage(); }
    }
  };
  void refreshUsage(true);
  if (window.setInterval) window.setInterval(() => { void refreshUsage(); }, 60000);
})();
