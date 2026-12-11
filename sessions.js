import { getOne, getByIndex, putOne, uid } from './db.js';
import { PILLAR_TEMPLATES, getTopicEvaluation } from './pillars.js';

const GOAL_PLACEHOLDERS = {
  conceptual: 'e.g., Solve 4 friction problems cold without peeking',
  memory: 'e.g., Cold dump exception table and drill 10 contrast traps',
  expression: 'e.g., Draft 150-word debate rebuttal with 3 active vocab words',
  custom: 'e.g., Write and read all 33 Cyrillic letters from memory'
};

const OUTCOME_LABELS = {
  clean: 'Clean Execution',
  breakthrough: 'Breakthrough After Struggle',
  stuck: 'Stuck - Needs Follow-Up'
};

const ALERT_CYCLE = ['sound', 'vibrate', 'silent'];
const ALERT_TEXT = {
  sound: 'Alert: Sound + Vib',
  vibrate: 'Alert: Vibrate Only',
  silent: 'Alert: Silent'
};

let tickTimer = null;
let audioCtx = null;
let wakeLockSentinel = null;
let lastActiveSessionRef = null;

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getPref(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function setPref(key, val) {
  try {
    localStorage.setItem(key, String(val));
  } catch {}
}

function getPillarOptionLabel(mode, stage) {
  const base = `${stage.code} - ${stage.title}`;
  if (stage.key === 'p3' || stage.key === 'p5') return `${base} (Struggle Floor)`;
  return base;
}

function getPillarHeaderLabel(mode, pillarKey) {
  if (pillarKey === 'custom' || mode === 'custom') return 'Custom Milestone Session';
  const tpl = PILLAR_TEMPLATES[mode] || PILLAR_TEMPLATES.conceptual;
  const stage = tpl.find((s) => s.key === pillarKey);
  return stage ? `${stage.code} - ${stage.title}` : pillarKey.toUpperCase();
}

function unlockAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(notes) {
  const ctx = unlockAudio();
  if (!ctx) return;
  try {
    let t = ctx.currentTime + 0.02;
    for (const [freq, dur, gap, gainPeak] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(gainPeak, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      t += dur + gap;
    }
  } catch {}
}

function triggerCue(alertMode, type) {
  if (alertMode === 'silent') return;

  if (navigator.vibrate) {
    if (type === 'warn') navigator.vibrate([70]);
    else if (type === 'floor') navigator.vibrate([120, 80, 120]);
    else if (type === 'target') navigator.vibrate([220, 100, 220, 100, 320]);
  }

  if (alertMode !== 'sound') return;

  if (type === 'warn') {
    playToneSequence([[440, 0.12, 0.05, 0.12]]);
  } else if (type === 'floor') {
    playToneSequence([
      [523.25, 0.16, 0.08, 0.18],
      [659.25, 0.24, 0.05, 0.2]
    ]);
  } else if (type === 'target') {
    playToneSequence([
      [659.25, 0.16, 0.09, 0.24],
      [659.25, 0.16, 0.09, 0.24],
      [880.0, 0.34, 0.05, 0.26]
    ]);
  }
}

async function acquireWakeLock(sess) {
  if (!sess || !sess.keepAwake || sess.paused) return;
  if (!('wakeLock' in navigator)) return;
  try {
    if (wakeLockSentinel) return;
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
  } catch {}
}

async function releaseWakeLock() {
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch {
    wakeLockSentinel = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && lastActiveSessionRef) {
    acquireWakeLock(lastActiveSessionRef);
  }
});

export function countWords(text = '') {
  const trimmed = String(text).trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatClock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getElapsedSec(sess) {
  if (!sess) return 0;
  const ms = sess.paused
    ? sess.accumulatedMs
    : sess.accumulatedMs + (Date.now() - sess.startedAt);
  return Math.max(0, Math.floor(ms / 1000));
}

function buildDurationOptions(pillarKey) {
  if (pillarKey === 'p3') {
    return `
      <option value="300" selected>5 min Struggle Floor (Standard P3)</option>
      <option value="420">7 min Struggle Floor</option>
      <option value="600">10 min Struggle Floor (Strict P3)</option>
    `;
  }
  if (pillarKey === 'p5') {
    return `
      <option value="900" selected>15 min Struggle Floor (Standard P5)</option>
      <option value="1200">20 min Struggle Floor</option>
      <option value="1500">25 min Struggle Floor (Deep P5)</option>
    `;
  }
  return `
    <option value="0" selected>Open Stopwatch (Count Up)</option>
    <option value="900">15 min Target Block</option>
    <option value="1500">25 min Target Block</option>
    <option value="2700">45 min Target Block</option>
  `;
}

function durationFieldLabel(pillarKey) {
  if (pillarKey === 'p3' || pillarKey === 'p5') {
    return 'Strict Struggle Floor (Locked Until Zero)';
  }
  return 'Session Timer Mode';
}

export async function showStartSessionModal(topicId, openModal, showToast) {
  const topic = await getOne('topics', topicId);
  if (!topic) return;
  const [subject, chapter, topicErrors] = await Promise.all([
    getOne('subjects', topic.subjectId),
    getOne('chapters', topic.chapterId),
    getByIndex('errors', 'by_topic', topic.id)
  ]);
  if (!subject || !chapter) return;

  const activeErrs = topicErrors.filter((e) => !e.archived).length;
  const ev = getTopicEvaluation(topic, subject.mode, activeErrs);

  let defaultPillar = 'custom';
  let pillarOptionsHtml = '<option value="custom" selected>Custom Milestone Session</option>';

  if (!ev.isCustom) {
    const firstOpen = ev.stages.find((s) => !s.complete && (s.key !== 'p5' || ev.p5Unlocked));
    defaultPillar = firstOpen ? firstOpen.key : 'p4';
    pillarOptionsHtml = ev.stages.map((s) => {
      const locked = s.key === 'p5' && !ev.p5Unlocked;
      const sel = s.key === defaultPillar ? 'selected' : '';
      const baseLabel = getPillarOptionLabel(subject.mode, s);
      const label = locked ? `${baseLabel} [LOCKED - Clear P1-P3]` : baseLabel;
      return `<option value="${esc(s.key)}" ${sel} ${locked ? 'disabled' : ''}>${esc(label)}</option>`;
    }).join('');
  }

  const isExpression = subject.mode === 'expression';
  const goalPlaceholder = GOAL_PLACEHOLDERS[subject.mode] || GOAL_PLACEHOLDERS.conceptual;

  openModal('Start Study Session', `
    <form id="form-start-session" data-topic-id="${esc(topic.id)}" data-mode="${esc(subject.mode)}">
      <div class="field">
        <label>Topic</label>
        <div class="session-topic-pill">${esc(subject.name)} · ${esc(topic.name)}</div>
      </div>

      <div class="field">
        <label for="sess-pillar">Target Stage</label>
        <select id="sess-pillar" class="select" required>
          ${pillarOptionsHtml}
        </select>
      </div>

      <div class="field">
        <label id="sess-duration-label" for="sess-duration">${esc(durationFieldLabel(defaultPillar))}</label>
        <select id="sess-duration" class="select">
          ${buildDurationOptions(defaultPillar)}
        </select>
      </div>

      ${isExpression ? `
        <div class="field">
          <label for="sess-word-cap">Word-Limit Guardrail</label>
          <select id="sess-word-cap" class="select">
            <option value="150" selected>150 words (Debate / Speech)</option>
            <option value="50">50 words (Notice / Micro-Drill)</option>
            <option value="120">120 words (Short Composition)</option>
            <option value="200">200 words (Extended Essay)</option>
            <option value="custom">Custom Word Limit...</option>
            <option value="0">No Word Cap</option>
          </select>
          <input id="sess-word-cap-custom" class="input hidden" type="number" min="10" max="2000" placeholder="Enter exact max words (e.g., 80)" style="margin-top:8px;" />
        </div>
      ` : ''}

      <div class="field">
        <label for="sess-goal">Concrete Session Target (Optional)</label>
        <input id="sess-goal" class="input" type="text" placeholder="${esc(goalPlaceholder)}" />
      </div>

      <button type="submit" class="btn btn-primary">Begin Session</button>
    </form>
  `);
}

export function handleSessionModalChange(e) {
  if (e.target.id === 'sess-pillar') {
    const key = e.target.value;
    const durSel = document.getElementById('sess-duration');
    const durLbl = document.getElementById('sess-duration-label');
    if (durSel) durSel.innerHTML = buildDurationOptions(key);
    if (durLbl) durLbl.textContent = durationFieldLabel(key);
  } else if (e.target.id === 'sess-word-cap') {
    const customIn = document.getElementById('sess-word-cap-custom');
    if (customIn) {
      customIn.classList.toggle('hidden', e.target.value !== 'custom');
      if (e.target.value === 'custom') customIn.focus();
    }
  }
}

export async function handleSessionStartSubmit(form, state, closeModal, showToast, render) {
  unlockAudio();

  const topicId = form.dataset.topicId;
  const pillarKey = form.querySelector('#sess-pillar').value;
  const durSec = Number(form.querySelector('#sess-duration').value) || 0;
  const goal = form.querySelector('#sess-goal').value.trim();

  const topic = await getOne('topics', topicId);
  if (!topic) return;
  const [subject, chapter, topicErrors] = await Promise.all([
    getOne('subjects', topic.subjectId),
    getOne('chapters', topic.chapterId),
    getByIndex('errors', 'by_topic', topic.id)
  ]);
  if (!subject || !chapter) return;

  const activeErrs = topicErrors.filter((e) => !e.archived).length;
  const ev = getTopicEvaluation(topic, subject.mode, activeErrs);
  if (pillarKey === 'p5' && !ev.p5Unlocked) {
    showToast('Pillar 5 is locked until P1-P3 are cleared.');
    return;
  }

  let wordCap = 0;
  if (subject.mode === 'expression') {
    const capVal = form.querySelector('#sess-word-cap')?.value || '0';
    if (capVal === 'custom') {
      const customNum = parseInt(form.querySelector('#sess-word-cap-custom')?.value || '0', 10);
      if (!customNum || customNum < 10) {
        showToast('Enter a custom word limit of at least 10 words.');
        return;
      }
      wordCap = customNum;
    } else {
      wordCap = parseInt(capVal, 10) || 0;
    }
  }

  const isStruggleFloor = pillarKey === 'p3' || pillarKey === 'p5';
  const savedAlert = getPref('mastery_alert_mode', 'sound');
  const savedWake = getPref('mastery_wake_lock', '1') !== '0';

  state.activeSession = {
    topicId: topic.id,
    subjectId: subject.id,
    chapterId: chapter.id,
    topicName: topic.name,
    subjectName: subject.name,
    chapterName: chapter.name,
    mode: subject.mode,
    pillarKey,
    goal,
    floorSec: isStruggleFloor ? durSec : 0,
    targetSec: isStruggleFloor ? 0 : durSec,
    wordCap,
    startedAt: Date.now(),
    accumulatedMs: 0,
    paused: false,
    alertMode: ALERT_CYCLE.includes(savedAlert) ? savedAlert : 'sound',
    keepAwake: savedWake,
    warnFired: false,
    endFired: false,
    draft: '',
    outcome: 'clean',
    note: ''
  };

  closeModal();
  render();
}

export function renderTopicSessionsBlock(sessions) {
  const sorted = [...sessions].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const totalMin = Math.round(sorted.reduce((sum, s) => sum + (s.durationSec || 0), 0) / 60);

  if (sorted.length === 0) {
    return `
      <div class="section-label">Session Log (0)</div>
      <div class="card">
        <p class="card-meta" style="margin:0;">No study sessions logged on this topic yet. Tap <strong>Run Study Session</strong> above to start a Struggle Floor or timed block.</p>
      </div>
    `;
  }

  const recent = sorted.slice(0, 6);
  let html = `<div class="section-label">Session Log (${sorted.length} · ${totalMin} min total)</div><div class="card-list">`;

  for (const s of recent) {
    const pCode = s.pillarKey === 'custom' ? 'LIST' : (s.pillarKey || 'p1').toUpperCase();
    const outLabel = OUTCOME_LABELS[s.outcome] || 'Logged';
    const outCls = s.outcome === 'stuck' ? 'badge-danger' : s.outcome === 'breakthrough' ? 'badge-warn' : 'badge-success';
    const dt = s.createdAt ? new Date(s.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

    html += `
      <div class="card">
        <div class="card-top">
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <span class="badge">${esc(pCode)}</span>
            <span class="badge ${outCls}">${esc(outLabel)}</span>
            <span class="card-meta" style="margin:0;">${esc(formatClock(s.durationSec || 0))} · ${esc(dt)}</span>
          </div>
          <button type="button" class="btn-ghost-sm danger" data-del-session="${esc(s.id)}">Delete</button>
        </div>
        ${s.wordCap > 0 ? `<p class="card-meta" style="margin:6px 0 0;">Draft: ${s.wordCount || 0} / ${s.wordCap} words</p>` : ''}
        ${s.goal ? `<p class="card-meta" style="margin:6px 0 0;">Target: ${esc(s.goal)}</p>` : ''}
        ${s.note ? `<div class="err-subtext" style="margin-top:6px;">${esc(s.note)}</div>` : ''}
      </div>
    `;
  }

  html += `</div>`;
  return html;
}
export function stopSessionTicker() {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  lastActiveSessionRef = null;
  releaseWakeLock();
}

function getCompleteGateState(sess, elapsedSec) {
  if (sess.floorSec > 0 && elapsedSec < sess.floorSec) {
    const rem = sess.floorSec - elapsedSec;
    return {
      locked: true,
      label: `LOCKED · ${formatClock(rem)} left on Struggle Floor`,
      reason: `Struggle Floor active: stay with the problem for ${formatClock(rem)} more.`
    };
  }
  if (sess.mode === 'expression' && sess.wordCap > 0) {
    const wc = countWords(sess.draft);
    if (wc > sess.wordCap) {
      const over = wc - sess.wordCap;
      return {
        locked: true,
        label: `OVER LIMIT (+${over} words) · Trim Draft`,
        reason: `Word-limit guardrail: trim ${over} word${over === 1 ? '' : 's'} to stay within ${sess.wordCap}.`
      };
    }
  }
  return { locked: false, label: 'Complete & Log Session', reason: '' };
}

export function updateSessionClockUI(state) {
  const sess = state.activeSession;
  const clockEl = document.getElementById('sess-clock');
  if (!sess || !clockEl) {
    stopSessionTicker();
    return;
  }

  const elapsed = getElapsedSec(sess);
  const subEl = document.getElementById('sess-clock-sub');
  const badgeEl = document.getElementById('sess-status-badge');
  const barEl = document.getElementById('sess-progress');
  const completeBtn = document.getElementById('btn-sess-complete');

  if (sess.floorSec > 0) {
    const rem = Math.max(0, sess.floorSec - elapsed);
    const pct = Math.min(100, Math.round((elapsed / sess.floorSec) * 100));
    if (rem > 0) {
      clockEl.textContent = formatClock(rem);
      if (subEl) subEl.textContent = `Struggle floor remaining · Elapsed ${formatClock(elapsed)}`;
      if (badgeEl) {
        badgeEl.textContent = sess.paused ? 'PAUSED' : 'STRUGGLE FLOOR LOCKED';
        badgeEl.className = 'badge badge-warn';
      }
    } else {
      if (!sess.endFired && !sess.paused) {
        sess.endFired = true;
        triggerCue(sess.alertMode, 'floor');
      }
      clockEl.textContent = formatClock(elapsed);
      if (subEl) subEl.textContent = `Struggle floor cleared (${Math.round(sess.floorSec / 60)}m min met)`;
      if (badgeEl) {
        badgeEl.textContent = sess.paused ? 'PAUSED' : 'FLOOR CLEARED';
        badgeEl.className = 'badge badge-success';
      }
    }
    if (barEl) {
      barEl.style.width = `${pct}%`;
      barEl.classList.toggle('complete', rem === 0);
    }
  } else if (sess.targetSec > 0) {
    const rem = Math.max(0, sess.targetSec - elapsed);
    const pct = Math.min(100, Math.round((elapsed / sess.targetSec) * 100));
    if (!sess.paused) {
      if (sess.targetSec >= 180 && rem <= 60 && rem > 0 && !sess.warnFired) {
        sess.warnFired = true;
        triggerCue(sess.alertMode, 'warn');
      }
      if (rem === 0 && !sess.endFired) {
        sess.endFired = true;
        triggerCue(sess.alertMode, 'target');
      }
    }
    clockEl.textContent = rem > 0 ? formatClock(rem) : `+${formatClock(elapsed - sess.targetSec)}`;
    if (subEl) {
      subEl.textContent = rem > 0
        ? `Target remaining · Elapsed ${formatClock(elapsed)}`
        : `Target reached · Total elapsed ${formatClock(elapsed)}`;
    }
    if (badgeEl) {
      badgeEl.textContent = sess.paused ? 'PAUSED' : (rem === 0 ? 'TARGET MET' : 'ACTIVE');
      badgeEl.className = `badge ${rem === 0 ? 'badge-success' : 'badge-conceptual'}`;
    }
    if (barEl) {
      barEl.style.width = `${pct}%`;
      barEl.classList.toggle('complete', rem === 0);
    }
  } else {
    clockEl.textContent = formatClock(elapsed);
    if (subEl) subEl.textContent = 'Open focus stopwatch';
    if (badgeEl) {
      badgeEl.textContent = sess.paused ? 'PAUSED' : 'ACTIVE';
      badgeEl.className = `badge ${sess.paused ? 'badge-warn' : 'badge-conceptual'}`;
    }
  }

  const wcBadge = document.getElementById('sess-wc-badge');
  if (wcBadge && sess.mode === 'expression') {
    const wc = countWords(sess.draft);
    if (sess.wordCap > 0) {
      const over = wc - sess.wordCap;
      wcBadge.textContent = over > 0
        ? `${wc} / ${sess.wordCap} words (+${over} OVER)`
        : `${wc} / ${sess.wordCap} words`;
      wcBadge.className = `badge ${over > 0 ? 'badge-danger' : wc > 0 ? 'badge-success' : ''}`;
    } else {
      wcBadge.textContent = `${wc} word${wc === 1 ? '' : 's'}`;
      wcBadge.className = 'badge';
    }
  }

  if (completeBtn) {
    const gate = getCompleteGateState(sess, elapsed);
    completeBtn.textContent = gate.label;
    completeBtn.classList.toggle('btn-locked', gate.locked);
    completeBtn.classList.toggle('btn-primary', !gate.locked);
  }
}

export function startSessionTicker(state) {
  stopSessionTicker();
  lastActiveSessionRef = state.activeSession;
  acquireWakeLock(state.activeSession);
  updateSessionClockUI(state);
  tickTimer = setInterval(() => updateSessionClockUI(state), 500);
}

export function renderSessionRunner(state, dom) {
  const sess = state.activeSession;
  if (!sess) return;

  dom.elBack.classList.add('hidden');
  dom.elTitle.textContent = sess.topicName;
  dom.elSub.textContent = `${sess.subjectName} · ${getPillarHeaderLabel(sess.mode, sess.pillarKey)}`;
  dom.elAction.textContent = '+ Error';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-error-session';

  const hasBar = sess.floorSec > 0 || sess.targetSec > 0;
  const isExpression = sess.mode === 'expression';
  const notePlaceholder = (sess.pillarKey === 'p3' || sess.pillarKey === 'p5')
    ? 'Log exact dead-end vs. breakthrough insight from this session'
    : 'Key takeaway, bottleneck, or next step from this session';

  const wakeSupported = 'wakeLock' in navigator;
  const wakeText = !wakeSupported
    ? 'Screen: Auto-Sleep'
    : (sess.keepAwake ? 'Screen: Always On' : 'Screen: Auto-Sleep');

  let html = `
    <div class="card sess-clock-card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <span id="sess-status-badge" class="badge badge-warn">ACTIVE</span>
        <span class="badge badge-${esc(sess.mode)}">${esc(sess.pillarKey === 'custom' ? 'CUSTOM' : sess.pillarKey.toUpperCase())}</span>
      </div>

      <div id="sess-clock" class="sess-clock-display">00:00</div>
      <div id="sess-clock-sub" class="sess-clock-sub">Initializing timer...</div>

      ${hasBar ? '<div class="progress-track" style="margin-top:12px;"><div id="sess-progress" class="progress-fill" style="width:0%"></div></div>' : ''}
      ${sess.goal ? `<div class="sess-goal-box"><span class="err-label">Target</span><div class="err-subtext">${esc(sess.goal)}</div></div>` : ''}

      <div class="pill-row" style="margin-top:14px; margin-bottom:0;">
        <button type="button" class="filter-pill ${sess.alertMode !== 'silent' ? 'active' : ''}" data-sess-cycle-alert="1">${esc(ALERT_TEXT[sess.alertMode] || ALERT_TEXT.sound)}</button>
        <button type="button" class="filter-pill ${wakeSupported && sess.keepAwake ? 'active' : ''}" data-sess-toggle-wake="1">${esc(wakeText)}</button>
      </div>

      <div class="sess-ctrl-row">
        <button type="button" class="btn" data-sess-toggle-pause="1">${sess.paused ? 'Resume Timer' : 'Pause Timer'}</button>
        <button type="button" class="btn btn-danger" data-sess-abort="1">Abort</button>
      </div>
    </div>
  `;

  if (isExpression) {
    html += `
      <div class="card" style="margin-top:12px;">
        <div class="card-top" style="margin-bottom:8px;">
          <div class="err-label" style="margin:0;">Timed Draft Pad</div>
          <span id="sess-wc-badge" class="badge">0 words</span>
        </div>
        <textarea id="sess-draft" class="textarea" rows="7" placeholder="Write or paste your timed draft here. Word count updates live.">${esc(sess.draft)}</textarea>
      </div>
    `;
  }

  html += `
    <div class="card" style="margin-top:12px;">
      <div class="field">
        <label for="sess-outcome">Session Outcome</label>
        <select id="sess-outcome" class="select">
          <option value="clean" ${sess.outcome === 'clean' ? 'selected' : ''}>Clean Execution</option>
          <option value="breakthrough" ${sess.outcome === 'breakthrough' ? 'selected' : ''}>Breakthrough After Struggle</option>
          <option value="stuck" ${sess.outcome === 'stuck' ? 'selected' : ''}>Stuck - Needs Follow-Up</option>
        </select>
      </div>

      <div class="field">
        <label for="sess-note">1-Line Session Log (Optional)</label>
        <textarea id="sess-note" class="textarea" rows="2" placeholder="${esc(notePlaceholder)}">${esc(sess.note)}</textarea>
      </div>

      <button type="button" id="btn-sess-complete" class="btn btn-primary" data-sess-complete="1">Complete & Log Session</button>
    </div>
  `;

  dom.elMain.innerHTML = html;
  startSessionTicker(state);
}

export function handleSessionInput(e, state) {
  const sess = state.activeSession;
  if (!sess) return;
  if (e.target.id === 'sess-draft') {
    sess.draft = e.target.value;
    updateSessionClockUI(state);
  } else if (e.target.id === 'sess-note') {
    sess.note = e.target.value;
  }
}

export function handleSessionChange(e, state) {
  const sess = state.activeSession;
  if (!sess) return false;
  if (e.target.id === 'sess-outcome') {
    sess.outcome = e.target.value;
    return true;
  }
  return false;
}

export async function handleSessionClick(e, state, showToast, render) {
  const sess = state.activeSession;
  if (!sess) return false;

  const alertBtn = e.target.closest('[data-sess-cycle-alert]');
  if (alertBtn) {
    unlockAudio();
    const idx = ALERT_CYCLE.indexOf(sess.alertMode);
    sess.alertMode = ALERT_CYCLE[(idx + 1) % ALERT_CYCLE.length];
    setPref('mastery_alert_mode', sess.alertMode);
    alertBtn.textContent = ALERT_TEXT[sess.alertMode];
    alertBtn.classList.toggle('active', sess.alertMode !== 'silent');
    showToast(ALERT_TEXT[sess.alertMode]);
    return true;
  }

  const wakeBtn = e.target.closest('[data-sess-toggle-wake]');
  if (wakeBtn) {
    if (!('wakeLock' in navigator)) {
      showToast('Screen Wake Lock is not supported in this browser.');
      return true;
    }
    sess.keepAwake = !sess.keepAwake;
    setPref('mastery_wake_lock', sess.keepAwake ? '1' : '0');
    if (sess.keepAwake) await acquireWakeLock(sess);
    else await releaseWakeLock();
    wakeBtn.textContent = sess.keepAwake ? 'Screen: Always On' : 'Screen: Auto-Sleep';
    wakeBtn.classList.toggle('active', sess.keepAwake);
    showToast(sess.keepAwake ? 'Screen will stay awake during session.' : 'Screen auto-sleep restored.');
    return true;
  }

  if (e.target.closest('[data-sess-toggle-pause]')) {
    if (sess.paused) {
      sess.startedAt = Date.now();
      sess.paused = false;
      acquireWakeLock(sess);
    } else {
      sess.accumulatedMs += Date.now() - sess.startedAt;
      sess.paused = true;
      releaseWakeLock();
    }
    const btn = e.target.closest('[data-sess-toggle-pause]');
    if (btn) btn.textContent = sess.paused ? 'Resume Timer' : 'Pause Timer';
    updateSessionClockUI(state);
    return true;
  }

  if (e.target.closest('[data-sess-abort]')) {
    if (confirm('Abort this active session without saving it?')) {
      stopSessionTicker();
      state.activeSession = null;
      showToast('Session aborted');
      render();
    }
    return true;
  }

  if (e.target.closest('[data-sess-complete]')) {
    const elapsed = getElapsedSec(sess);
    const gate = getCompleteGateState(sess, elapsed);
    if (gate.locked) {
      showToast(gate.reason);
      return true;
    }

    const wc = sess.mode === 'expression' ? countWords(sess.draft) : 0;
    await putOne('sessions', {
      id: uid('ses'),
      subjectId: sess.subjectId,
      chapterId: sess.chapterId,
      topicId: sess.topicId,
      mode: sess.mode,
      pillarKey: sess.pillarKey,
      goal: sess.goal,
      durationSec: elapsed,
      floorSec: sess.floorSec,
      floorCleared: sess.floorSec > 0 ? elapsed >= sess.floorSec : true,
      wordCap: sess.wordCap,
      wordCount: wc,
      outcome: sess.outcome,
      note: sess.note.trim(),
      createdAt: Date.now()
    });

    stopSessionTicker();
    state.activeSession = null;
    showToast(`Session logged (${formatClock(elapsed)}).`);
    render();
    return true;
  }

  return false;
        }
        
