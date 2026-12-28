import { getAll, uid } from './db.js';
import { MODE_META } from './pillars.js';
import { evaluateTopicTriage, toLocalDateKey } from './reports.js';
import { optimizeExamPillarsWithAI, hasAIKey, renderFinderBadge } from './ai.js';

const EXAMS_STORAGE_KEY = 'mastery_os_exams_v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const PILLAR_KEYS = ['e1', 'e2', 'e3', 'e4'];

const CAL_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';

export const EXAM_PILLAR_META = {
  e1: { code: 'E1', title: 'Schema Fading / Blueprint Rescue', short: 'Rescue' },
  e2: { code: 'E2', title: 'Error & Hypercorrection Purge', short: 'Errors' },
  e3: { code: 'E3', title: 'Interleaved Exam Simulation', short: 'Timed Sim' },
  e4: { code: 'E4', title: 'Stress-Proof Retrieval Lock', short: 'Exam-Eve' }
};

export const EXAM_TEMPLATES = {
  conceptual: {
    e1: [
      { id: 'e1_0', label: 'Study 2–3 core worked examples / derivations, then complete 1 partially solved problem without looking ahead' },
      { id: 'e1_1', label: 'Reproduce 1 standard derivation or problem completely cold and log core formulas + validity limits onto your Trigger Sheet' }
    ],
    e2: [
      { id: 'e2_0', label: 'Re-solve active Error Log traps cold on a separate day (or top 3 recurring boundary/sign traps) until 1 clean solve' },
      { id: 'e2_1', label: 'Audit high-confidence "silly slips" (units, sign conventions, edge conditions where formulas fail)' }
    ],
    e3: [
      { id: 'e3_0', label: 'Solve a timed mixed set of 5–8 exam-level / PYQ problems (interleaving concepts) at strict mark-per-minute pacing' },
      { id: 'e3_1', label: 'Check answer key immediately, diagnose misread principles, and log any new failure into the Error Log' }
    ],
    e4: [
      { id: 'e4_0', label: '3–5 min blank-page cold dump of key formulas, validity conditions & top 3 traps — check Trigger Sheet (no passive rereading)' }
    ]
  },
  memory: {
    e1: [
      { id: 'e1_0', label: 'Condense high-weightage trends, named reactions, or NCERT tables onto a 1-page anchor list' },
      { id: 'e1_1', label: 'Run a blank-page recall dump and re-test missed items immediately until 1 clean pass' }
    ],
    e2: [
      { id: 'e2_0', label: 'Cold-drill active Error Log traps and look-alike contrasts (reagents, exceptions, footnotes) until 100% clean' },
      { id: 'e2_1', label: 'Pair each confusing exception side-by-side with its look-alike trigger' }
    ],
    e3: [
      { id: 'e3_0', label: 'Complete a timed mixed set of PYQs, assertion-reason, and direct-recall questions without peeking' },
      { id: 'e3_1', label: 'Patch every factual slip or misread condition into your Error Log or exception table immediately' }
    ],
    e4: [
      { id: 'e4_0', label: '5-min rapid-fire cold recall of exception tables, named reactions & footnotes — patch only what failed to surface' }
    ]
  },
  expression: {
    e1: [
      { id: 'e1_0', label: 'Lock exact SRSD writing blueprint (format, thesis → counter-argument → closing) or chapter theme + character map' },
      { id: 'e1_1', label: 'Memorize 4–5 high-value quotes, debate pivots, or opening stems and rapidly outline 2 prompts' }
    ],
    e2: [
      { id: 'e2_0', label: 'Audit past draft traps (word-cap overshoots, tone slips, weak thesis) and rewrite 2 weak paragraphs cleanly' },
      { id: 'e2_1', label: 'Run a 10-min sentence-combining & precision drill (tighten bloated prose into exam-sharp lines)' }
    ],
    e3: [
      { id: 'e3_0', label: 'Write 1 full timed exam response against exact Product Goals (word cap, format, audience/tone, quotes)' },
      { id: 'e3_1', label: 'Self-grade strictly against marking rubric (Format, Content, Expression, Word Count) and log any rubric misses' }
    ],
    e4: [
      { id: 'e4_0', label: '3–5 min cold recall of mandatory format templates, memorized quotes/pivots & word-cap guardrails' }
    ]
  }
};

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function subjectCategory(sub) {
  return sub?.category === 'personal' ? 'personal' : 'academics';
}

function getExamMode(subMode) {
  if (subMode === 'memory' || subMode === 'expression') return subMode;
  return 'conceptual';
}

function parseLocalDate(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function diffDays(fromKey, toKey) {
  const a = parseLocalDate(fromKey);
  const b = parseLocalDate(toKey);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function addDaysKey(dateKey, delta) {
  const d = parseLocalDate(dateKey);
  if (!d) return dateKey;
  d.setDate(d.getDate() + delta);
  return toLocalDateKey(d.getTime());
}

function clampDateKey(key, minKey, maxKey) {
  if (key < minKey) return minKey;
  if (key > maxKey) return maxKey;
  return key;
}

function formatDateNice(dateKey, todayKey) {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDaysKey(todayKey, 1)) return 'Tomorrow';
  if (dateKey === addDaysKey(todayKey, -1)) return 'Yesterday';
  const d = parseLocalDate(dateKey);
  if (!d) return dateKey;
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatDateShort(dateKey) {
  const d = parseLocalDate(dateKey);
  if (!d) return 'Not set';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function buildDateHint(dateKey, todayKey) {
  if (!dateKey) return 'No date set';
  const dLeft = diffDays(todayKey, dateKey);
  const gap = computeCepedaGap(dLeft);
  if (dLeft < 0) return `${formatDateShort(dateKey)} · Past date`;
  if (dLeft === 0) return `${formatDateShort(dateKey)} · Exam today`;
  return `${formatDateShort(dateKey)} · ${dLeft}d left · G=${gap}d`;
}

function triggerDateInputPicker(inputId) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  if (typeof inp.showPicker === 'function') {
    try {
      inp.showPicker();
      return;
    } catch {}
  }
  inp.focus();
  inp.click();
}

function updateModalInPlace(title, html) {
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (!titleEl || !bodyEl) return false;
  const scrollTop = bodyEl.scrollTop;
  titleEl.textContent = title;
  bodyEl.innerHTML = html;
  bodyEl.scrollTop = scrollTop;
  return true;
}

export function computeCepedaGap(daysLeft) {
  if (daysLeft === null || daysLeft <= 2) return 0;
  if (daysLeft <= 7) return Math.max(1, Math.round(0.30 * daysLeft));
  if (daysLeft <= 21) return Math.round(0.22 * daysLeft);
  return Math.min(7, Math.max(5, Math.round(0.18 * daysLeft)));
}

export function loadExamProfiles() {
  try {
    const raw = localStorage.getItem(EXAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveExamProfiles(profiles) {
  try {
    localStorage.setItem(EXAMS_STORAGE_KEY, JSON.stringify(profiles));
  } catch {}
}

export function exportExamProfiles() {
  return loadExamProfiles();
}

export function importExamProfiles(profiles) {
  if (!Array.isArray(profiles)) return;
  saveExamProfiles(profiles);
}

export function openNewExamDraft(state) {
  state.activeExamId = null;
  state.examDraft = {
    isNew: true,
    id: null,
    name: '',
    dailyCap: 5,
    subjectDates: {},
    selectedTopics: []
  };
  state.examViewTab = 'setup';
}

export function getExamTasks(subMode, pillarKey) {
  const mode = getExamMode(subMode);
  return EXAM_TEMPLATES[mode]?.[pillarKey] || EXAM_TEMPLATES.conceptual[pillarKey] || [];
}

function isPillarDone(topicState, subMode, pillarKey) {
  const tasks = getExamTasks(subMode, pillarKey);
  if (!tasks.length) return true;
  const checks = topicState?.checks || {};
  return tasks.every((t) => !!checks[t.id]);
}

function computeTopicProgress(topicState, subMode) {
  const pillars = topicState?.pillars || [];
  let done = 0;
  let total = 0;
  const checks = topicState?.checks || {};
  for (const pk of pillars) {
    const tasks = getExamTasks(subMode, pk);
    total += tasks.length;
    for (const t of tasks) {
      if (checks[t.id]) done++;
    }
  }
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, pct };
}

export function computeRecommendedPillars(triageInfo, daysLeft = 14) {
  const d = daysLeft === null ? 14 : daysLeft;
  if (triageInfo.tier === 'weak') {
    return d >= 4 ? ['e1', 'e2', 'e3', 'e4'] : ['e1', 'e2', 'e4'];
  }
  if (triageInfo.tier === 'moderate') {
    return ['e2', 'e3', 'e4'];
  }
  const hasErrors = triageInfo.activeErrCount > 0 || triageInfo.totalRelapses > 0;
  return hasErrors ? ['e2', 'e3', 'e4'] : ['e3', 'e4'];
}

function summarizeProfile(profile, ctx, todayKey) {
  const { subMap, triageMap } = ctx;
  const selectedIds = (profile.selectedTopics || []).filter((id) => triageMap[id] && profile.topics?.[id]);
  let totalTasks = 0;
  let doneTasks = 0;
  let totalPillars = 0;
  let donePillars = 0;
  let overdueCount = 0;
  let todayCount = 0;
  let missingDateCount = 0;
  const examSubsUsed = new Set();

  for (const topId of selectedIds) {
    const tri = triageMap[topId];
    const sub = subMap[tri.sub.id];
    const tState = profile.topics[topId];
    examSubsUsed.add(sub.id);

    const prog = computeTopicProgress(tState, sub.mode);
    totalTasks += prog.total;
    doneTasks += prog.done;

    const examKey = profile.subjectDates?.[sub.id] || '';
    if (!examKey) missingDateCount++;

    for (const pk of tState.pillars || []) {
      totalPillars++;
      if (isPillarDone(tState, sub.mode, pk)) {
        donePillars++;
        continue;
      }
      const dateKey = tState.schedule?.[pk];
      if (!dateKey) continue;
      if (dateKey < todayKey) overdueCount++;
      else if (dateKey === todayKey) todayCount++;
    }
  }

  const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const countdownChips = [...examSubsUsed]
    .map((sid) => {
      const sub = subMap[sid];
      const dateKey = profile.subjectDates?.[sid] || '';
      const d = dateKey ? diffDays(todayKey, dateKey) : null;
      return { sub, dateKey, d, gap: computeCepedaGap(d) };
    })
    .sort((a, b) => (a.d ?? 9999) - (b.d ?? 9999));

  const nextExam = countdownChips.find((c) => c.d !== null && c.d >= 0) || null;
  const earliestExams = nextExam
    ? countdownChips.filter((c) => c.d === nextExam.d)
    : [];
  const allPassed = countdownChips.length > 0 && countdownChips.every((c) => c.d !== null && c.d < 0);

  return {
    selectedIds,
    topicCount: selectedIds.length,
    totalTasks,
    doneTasks,
    totalPillars,
    donePillars,
    overdueCount,
    todayCount,
    missingDateCount,
    pct,
    countdownChips,
    nextExam,
    earliestExams,
    allPassed
  };
}

function buildBackwardsSchedule(profile, triageMap, subMap, todayKey = toLocalDateKey()) {
  const dailyCap = Math.max(2, Math.min(12, Number(profile.dailyCap) || 5));
  const dayLoad = {};
  const addLoad = (k) => { dayLoad[k] = (dayLoad[k] || 0) + 1; };

  const pendingBlocks = [];
  let passedCount = 0;
  let missingDateCount = 0;

  for (const topId of profile.selectedTopics || []) {
    const tri = triageMap[topId];
    if (!tri) continue;
    const tState = profile.topics[topId];
    if (!tState) continue;
    const sub = subMap[tri.sub.id];
    const examKey = profile.subjectDates?.[sub.id] || '';
    const uncheckedPillars = (tState.pillars || []).filter((pk) => !isPillarDone(tState, sub.mode, pk));
    if (!uncheckedPillars.length) continue;

    if (!examKey) {
      missingDateCount++;
      tState.schedule = {};
      continue;
    }

    const dLeft = diffDays(todayKey, examKey);
    if (dLeft < 0) {
      passedCount++;
      continue;
    }

    tState.schedule = tState.schedule || {};
    const nextSched = {};
    for (const pk of tState.pillars || []) {
      if (isPillarDone(tState, sub.mode, pk) && tState.schedule[pk]) {
        nextSched[pk] = tState.schedule[pk];
      }
    }
    tState.schedule = nextSched;

    pendingBlocks.push({ topId, tri, sub, examKey, dLeft, uncheckedPillars });
  }

  pendingBlocks.sort((a, b) => a.dLeft - b.dLeft || a.tri.score - b.tri.score);

  const pickSlotWithCap = (targetKey, minKey, maxKey) => {
    const clamped = clampDateKey(targetKey, minKey, maxKey);
    if ((dayLoad[clamped] || 0) < dailyCap) {
      addLoad(clamped);
      return clamped;
    }
    let cursor = clamped;
    while (cursor > minKey) {
      cursor = addDaysKey(cursor, -1);
      if ((dayLoad[cursor] || 0) < dailyCap) {
        addLoad(cursor);
        return cursor;
      }
    }
    cursor = clamped;
    while (cursor < maxKey) {
      cursor = addDaysKey(cursor, 1);
      if ((dayLoad[cursor] || 0) < dailyCap) {
        addLoad(cursor);
        return cursor;
      }
    }
    let bestKey = clamped;
    let bestLoad = dayLoad[clamped] || 0;
    cursor = minKey;
    let guard = 0;
    while (cursor <= maxKey && guard < 120) {
      const ld = dayLoad[cursor] || 0;
      if (ld < bestLoad) {
        bestLoad = ld;
        bestKey = cursor;
      }
      cursor = addDaysKey(cursor, 1);
      guard++;
    }
    addLoad(bestKey);
    return bestKey;
  };

  let scheduledBlockCount = 0;

  for (const item of pendingBlocks) {
    const { topId, examKey, dLeft, uncheckedPillars } = item;
    const tState = profile.topics[topId];
    const has = (pk) => uncheckedPillars.includes(pk);

    if (dLeft <= 1) {
      for (const pk of uncheckedPillars) {
        tState.schedule[pk] = todayKey;
        addLoad(todayKey);
        scheduledBlockCount++;
      }
      continue;
    }

    const eveKey = addDaysKey(examKey, -1);
    const G = computeCepedaGap(dLeft);
    const preEveMax = addDaysKey(eveKey, -1);

    if (has('e4')) {
      if (dLeft === 2) {
        tState.schedule.e4 = eveKey;
        addLoad(eveKey);
      } else {
        const dayBeforeEve = addDaysKey(eveKey, -1);
        const e4Min = dayBeforeEve > todayKey ? dayBeforeEve : todayKey;
        tState.schedule.e4 = pickSlotWithCap(eveKey, e4Min, eveKey);
      }
      scheduledBlockCount++;
    }

    let e3Key = null;
    if (has('e3')) {
      const rawE3 = addDaysKey(eveKey, -Math.max(1, G));
      const maxE3 = dLeft >= 3 ? preEveMax : eveKey;
      e3Key = pickSlotWithCap(rawE3, todayKey, maxE3);
      tState.schedule.e3 = e3Key;
      scheduledBlockCount++;
    }

    let e2Key = null;
    if (has('e2')) {
      let rawE2;
      let maxE2 = preEveMax;
      if (e3Key && e3Key > todayKey) {
        rawE2 = addDaysKey(e3Key, -Math.max(1, G));
        maxE2 = addDaysKey(e3Key, -1);
      } else if (e3Key) {
        rawE2 = todayKey;
        maxE2 = todayKey;
      } else {
        rawE2 = addDaysKey(eveKey, -Math.max(1, G));
      }
      e2Key = pickSlotWithCap(rawE2, todayKey, maxE2);
      tState.schedule.e2 = e2Key;
      scheduledBlockCount++;
    }

    if (has('e1')) {
      let rawE1 = todayKey;
      let maxE1 = preEveMax;
      if (e2Key && e2Key > todayKey) {
        rawE1 = addDaysKey(e2Key, -1);
        maxE1 = addDaysKey(e2Key, -1);
      } else if (e3Key && e3Key > todayKey) {
        rawE1 = addDaysKey(e3Key, -1);
        maxE1 = addDaysKey(e3Key, -1);
      }
      tState.schedule.e1 = pickSlotWithCap(rawE1, todayKey, maxE1);
      scheduledBlockCount++;
    }
  }

  profile.updatedAt = Date.now();
  return { scheduledBlockCount, missingDateCount, passedCount };
}

function ensureTopicsAssigned(profile, triageMap, subMap, todayKey = toLocalDateKey()) {
  profile.topics = profile.topics || {};
  const selectedSet = new Set(profile.selectedTopics || []);

  for (const tid of Object.keys(profile.topics)) {
    if (!selectedSet.has(tid)) delete profile.topics[tid];
  }

  for (const topId of profile.selectedTopics || []) {
    const tri = triageMap[topId];
    if (!tri) continue;
    const examKey = profile.subjectDates?.[tri.sub.id] || '';
    const dLeft = examKey ? diffDays(todayKey, examKey) : null;
    const existing = profile.topics[topId];
    if (!existing) {
      profile.topics[topId] = {
        pillars: computeRecommendedPillars(tri, dLeft),
        assignmentSource: 'auto',
        aiReason: '',
        checks: {},
        checkDates: {},
        schedule: {}
      };
    } else if (existing.assignmentSource === 'auto' && !Object.values(existing.checks || {}).some(Boolean)) {
      existing.pillars = computeRecommendedPillars(tri, dLeft);
    }
  }
}

async function loadAcademicContext() {
  const [subjects, chapters, topics, errors, sessions] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors'),
    getAll('sessions')
  ]);

  const acadSubs = subjects.filter((s) => subjectCategory(s) === 'academics');
  const acadSubIds = new Set(acadSubs.map((s) => s.id));
  const subMap = Object.fromEntries(acadSubs.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.filter((c) => acadSubIds.has(c.subjectId)).map((c) => [c.id, c]));

  const errsByTopic = {};
  for (const e of errors) {
    if (!errsByTopic[e.topicId]) errsByTopic[e.topicId] = [];
    errsByTopic[e.topicId].push(e);
  }
  const sessByTopic = {};
  for (const s of sessions) {
    if (!sessByTopic[s.topicId]) sessByTopic[s.topicId] = [];
    sessByTopic[s.topicId].push(s);
  }

  const acadTopics = topics.filter((t) => acadSubIds.has(t.subjectId) && subMap[t.subjectId]);
  const triageMap = {};
  for (const t of acadTopics) {
    triageMap[t.id] = evaluateTopicTriage(
      t,
      subMap[t.subjectId],
      chMap[t.chapterId],
      errsByTopic[t.id] || [],
      sessByTopic[t.id] || []
    );
  }

  return {
    acadSubs,
    chapters: chapters.filter((c) => acadSubIds.has(c.subjectId)),
    acadTopics,
    subMap,
    chMap,
    triageMap,
    errsByTopic
  };
}

function interleaveDayBlocks(blocks) {
  const buckets = {};
  for (const b of blocks) {
    const k = b.sub.id;
    if (!buckets[k]) buckets[k] = [];
    buckets[k].push(b);
  }
  const pillarRank = { e4: 0, e2: 1, e1: 2, e3: 3 };
  for (const list of Object.values(buckets)) {
    list.sort((a, b) => (pillarRank[a.pillarKey] ?? 9) - (pillarRank[b.pillarKey] ?? 9) || a.tri.score - b.tri.score);
  }
  const keys = Object.keys(buckets).sort((a, b) => (buckets[a][0].dLeft ?? 999) - (buckets[b][0].dLeft ?? 999));
  const out = [];
  let added = true;
  while (added) {
    added = false;
    for (const k of keys) {
      if (buckets[k].length) {
        out.push(buckets[k].shift());
        added = true;
      }
    }
  }
  return out;
}

function renderTaskCheckboxes(topId, subMode, pillarKey, topicState, isModal = false) {
  const tasks = getExamTasks(subMode, pillarKey);
  const checks = topicState?.checks || {};
  const attr = isModal ? 'data-exam-modal-check="1"' : 'data-exam-check="1"';
  return tasks.map((t) => {
    const checked = !!checks[t.id];
    return `
      <label class="task-row exam-task-row ${checked ? 'checked' : ''}">
        <input type="checkbox" ${attr} data-exam-top="${esc(topId)}" data-exam-task="${esc(t.id)}" ${checked ? 'checked' : ''} />
        <div class="task-body">
          <span class="task-text">${esc(t.label)}</span>
        </div>
      </label>
    `;
  }).join('');
}

async function renderExamPillarsModal(state, openModal, preserveScroll = false) {
  const profiles = loadExamProfiles();
  const profile = profiles.find((p) => p.id === state.activeExamId);
  if (!profile) return;

  const ctx = await loadAcademicContext();
  const { acadSubs, subMap, chMap, triageMap } = ctx;
  const todayKey = toLocalDateKey();

  const selectedIds = (profile.selectedTopics || []).filter((id) => triageMap[id] && profile.topics?.[id]);
  const usedSubIds = new Set(selectedIds.map((id) => triageMap[id].sub.id));
  const usedSubs = acadSubs.filter((s) => usedSubIds.has(s.id));

  let subFilter = state.examModalSubFilter || 'all';
  if (subFilter !== 'all' && !usedSubIds.has(subFilter)) subFilter = 'all';
  state.examModalSubFilter = subFilter;

  const entries = [];
  for (const topId of selectedIds) {
    const tri = triageMap[topId];
    const sub = subMap[tri.sub.id];
    if (subFilter !== 'all' && sub.id !== subFilter) continue;
    const ch = chMap[tri.topic.chapterId];
    const tState = profile.topics[topId];
    const checks = tState.checks || {};
    const cDates = tState.checkDates || {};

    for (const pk of tState.pillars || []) {
      const tasks = getExamTasks(sub.mode, pk);
      const doneTasks = tasks.filter((t) => !!checks[t.id]).length;
      const done = tasks.length > 0 && doneTasks === tasks.length;
      const latestCheckTs = done
        ? Math.max(0, ...tasks.map((t) => cDates[t.id] || 0))
        : 0;
      entries.push({
        topId,
        tri,
        sub,
        ch,
        tState,
        pk,
        tasks,
        doneTasks,
        totalTasks: tasks.length,
        done,
        schedDate: tState.schedule?.[pk] || '',
        latestCheckTs
      });
    }
  }

  const remaining = entries.filter((x) => !x.done).sort((a, b) => {
    const ad = a.schedDate || '9999-99-99';
    const bd = b.schedDate || '9999-99-99';
    if (ad !== bd) return ad.localeCompare(bd);
    return a.tri.score - b.tri.score;
  });
  const completed = entries.filter((x) => x.done).sort((a, b) => b.latestCheckTs - a.latestCheckTs);

  let tab = state.examModalFilter || 'remaining';
  if (!['remaining', 'completed', 'all'].includes(tab)) tab = 'remaining';
  state.examModalFilter = tab;

  const shown = tab === 'completed' ? completed : tab === 'all' ? [...remaining, ...completed] : remaining;
  const title = `${profile.name} · Pillars (${completed.length}/${entries.length})`;

  let html = `
    <div class="pill-row">
      <button type="button" class="filter-pill ${tab === 'remaining' ? 'active' : ''}" data-emodal-filter="remaining">Remaining (${remaining.length})</button>
      <button type="button" class="filter-pill ${tab === 'completed' ? 'active' : ''}" data-emodal-filter="completed">Completed (${completed.length})</button>
      <button type="button" class="filter-pill ${tab === 'all' ? 'active' : ''}" data-emodal-filter="all">All (${entries.length})</button>
    </div>
  `;

  if (usedSubs.length > 1) {
    html += `
      <div class="field" style="margin-bottom:10px;">
        <select id="exam-modal-sub-filter" class="select">
          <option value="all" ${subFilter === 'all' ? 'selected' : ''}>All Subjects in Plan</option>
          ${usedSubs.map((s) => `<option value="${esc(s.id)}" ${subFilter === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
    `;
  }

  if (shown.length === 0) {
    const emptyMsg = tab === 'completed'
      ? 'No pillars completed yet in this filter.'
      : tab === 'remaining'
        ? 'Every pillar in this filter is completed.'
        : 'No pillars assigned yet.';
    html += `<div class="picker-empty">${esc(emptyMsg)}</div>`;
  } else {
    html += `<div class="exam-modal-list">`;
    for (const item of shown) {
      const pMeta = EXAM_PILLAR_META[item.pk];
      let metaRight = '';
      if (item.done) {
        const dt = item.latestCheckTs
          ? new Date(item.latestCheckTs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
          : '';
        metaRight = `<span class="badge badge-success">${dt ? `Done ${esc(dt)}` : 'Done'}</span>`;
      } else {
        const isOver = item.schedDate && item.schedDate < todayKey;
        const lbl = item.schedDate ? formatDateNice(item.schedDate, todayKey) : 'No Date';
        metaRight = `<span class="badge ${isOver ? 'badge-danger' : 'badge-warn'}">${item.doneTasks}/${item.totalTasks} · ${esc(lbl)}</span>`;
      }

      html += `
        <details class="exam-modal-item ${item.done ? 'done' : ''}">
          <summary class="exam-modal-summary">
            <div style="min-width:0;">
              <div class="exam-modal-title-line">
                <span class="badge badge-conceptual">${esc(pMeta.code)}</span>
                <span class="exam-modal-topic">${esc(item.tri.topic.name)}</span>
              </div>
              <div class="drill-item-meta">${esc(item.sub.name)} · ${esc(item.ch?.name || 'Chapter')} · ${esc(pMeta.short)}</div>
            </div>
            <div style="flex-shrink:0;">${metaRight}</div>
          </summary>
          <div class="exam-modal-body">
            ${renderTaskCheckboxes(item.topId, item.sub.mode, item.pk, item.tState, true)}
            <div class="exam-card-footer">
              <button type="button" class="btn-ghost-sm" data-exam-open-topic="${esc(item.topId)}" data-exam-sub="${esc(item.sub.id)}" data-exam-ch="${esc(item.tri.topic.chapterId)}">Open Main 5 Pillars</button>
              <span class="card-meta" style="margin:0;">${item.doneTasks}/${item.totalTasks} tasks</span>
            </div>
          </div>
        </details>
      `;
    }
    html += `</div>`;
  }

  if (preserveScroll && updateModalInPlace(title, html)) return;
  openModal(title, html);
}

async function renderQuickDatesModal(profileId, openModal) {
  const profiles = loadExamProfiles();
  const profile = profiles.find((p) => p.id === profileId);
  if (!profile) return;

  const ctx = await loadAcademicContext();
  const todayKey = toLocalDateKey();
  const selectedSet = new Set(profile.selectedTopics || []);
  const activeSubIds = new Set(ctx.acadTopics.filter((t) => selectedSet.has(t.id)).map((t) => t.subjectId));
  const dateSubs = ctx.acadSubs.filter((s) => activeSubIds.has(s.id));

  if (!dateSubs.length) {
    openModal('Edit Exam Dates', '<div class="picker-empty">Select topics in Datesheet & Edit first.</div>');
    return;
  }

  const html = `
    <form id="form-exam-quick-dates" data-exam-id="${esc(profile.id)}">
      <p class="card-meta" style="margin:0 0 12px;">Tap the calendar button or date box to set each subject's exam date. Saving automatically recalculates Cepeda spacing and rebuilds the schedule.</p>
      <div class="exam-date-list" style="margin-bottom:14px;">
        ${dateSubs.map((s) => {
          const val = profile.subjectDates?.[s.id] || '';
          const inpId = `qdate-inp-${s.id}`;
          return `
            <div class="exam-date-row">
              <div style="min-width:0;">
                <div class="drill-item-title">${esc(s.name)}</div>
                <div id="qdate-hint-${esc(s.id)}" class="drill-item-meta">${esc(buildDateHint(val, todayKey))}</div>
              </div>
              <div class="exam-date-ctrl">
                <input id="${esc(inpId)}" type="date" class="input exam-date-input" data-qdate-sub="${esc(s.id)}" value="${esc(val)}" />
                <button type="button" class="btn-cal-pick" data-open-date-picker="${esc(inpId)}" aria-label="Pick date for ${esc(s.name)}">${CAL_ICON_SVG}<span>Pick</span></button>
                <button type="button" class="btn-ghost-sm danger ${val ? '' : 'hidden'}" data-qdate-clear="${esc(s.id)}" data-target-input="${esc(inpId)}">Clear</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
      <button type="submit" class="btn btn-primary">Save Dates & Rebuild Schedule</button>
    </form>
  `;

  openModal(`${profile.name} · Edit Dates`, html);
}

export async function renderExamPlannerView(state, dom) {
  const profiles = loadExamProfiles();
  const ctx = await loadAcademicContext();
  const todayKey = toLocalDateKey();

  dom.elBack.classList.remove('hidden');
  dom.elAction.classList.add('hidden');

  if (!ctx.acadSubs.length || !ctx.acadTopics.length) {
    dom.elTitle.textContent = 'Exam Planner';
    dom.elSub.textContent = 'Academics Only · E1–E4 + Datesheet';
    dom.elMain.innerHTML = `
      <div class="pill-row">
        <button type="button" class="filter-pill" data-tri-tab="audit">Readiness Audit</button>
        <button type="button" class="filter-pill active" data-tri-tab="planner">Exam Planner (E1–E4)</button>
      </div>
      <div class="empty-state">
        <h2>Add Academic Syllabus First</h2>
        <p>Exam Planner is strictly for your Academic subjects (Conceptual, Memory, and Expression). Add at least one Academic subject, chapter, and topic to build an exam datesheet.</p>
      </div>
    `;
    return;
  }

  if (state.examDraft?.isNew) {
    dom.elTitle.textContent = 'New Exam Plan';
    dom.elSub.textContent = 'Pick Syllabus & Datesheet';

    dom.elMain.innerHTML = `
      <div class="exam-open-bar">
        <button type="button" class="btn-ghost-sm" data-exam-open-hub="1">&larr; All Exam Plans</button>
        <span class="card-meta" style="margin:0;">Step 1: Setup</span>
      </div>
      ${buildSetupHtml(state, ctx, todayKey, null)}
    `;
    return;
  }

  const openProfile = state.activeExamId
    ? profiles.find((p) => p.id === state.activeExamId) || null
    : null;
  if (!openProfile && state.activeExamId) {
    state.activeExamId = null;
  }

  if (!openProfile) {
    dom.elTitle.textContent = 'Exam Plans';
    dom.elSub.textContent = 'Academics · E1–E4 + Datesheet';
    dom.elMain.innerHTML = buildHubHtml(state, profiles, ctx, todayKey);
    return;
  }

  const tab = ['schedule', 'topics', 'setup'].includes(state.examViewTab) ? state.examViewTab : 'schedule';
  state.examViewTab = tab;

  if (tab === 'setup' && (!state.examDraft || state.examDraft.id !== openProfile.id)) {
    state.examDraft = {
      isNew: false,
      id: openProfile.id,
      name: openProfile.name,
      dailyCap: openProfile.dailyCap || 5,
      subjectDates: { ...(openProfile.subjectDates || {}) },
      selectedTopics: [...(openProfile.selectedTopics || [])]
    };
  }

  dom.elTitle.textContent = openProfile.name;
  dom.elSub.textContent = openProfile.archived ? 'Archived Exam Plan' : 'Isolated E1–E4 · Cepeda Datesheet';

  let html = `
    <div class="exam-open-bar">
      <button type="button" class="btn-ghost-sm" data-exam-open-hub="1">&larr; All Exam Plans</button>
      <span class="badge ${openProfile.archived ? '' : 'badge-conceptual'}">${openProfile.archived ? 'Archived' : 'Active Plan'}</span>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${tab === 'schedule' ? 'active' : ''}" data-exam-tab="schedule">Schedule</button>
      <button type="button" class="filter-pill ${tab === 'topics' ? 'active' : ''}" data-exam-tab="topics">Syllabus & Pillars</button>
      <button type="button" class="filter-pill ${tab === 'setup' ? 'active' : ''}" data-exam-tab="setup">Datesheet & Edit</button>
    </div>
  `;

  if (tab === 'setup') {
    html += buildSetupHtml(state, ctx, todayKey, openProfile);
  } else if (tab === 'topics') {
    html += buildTopicsHtml(state, openProfile, ctx, todayKey);
  } else {
    html += buildScheduleHtml(openProfile, ctx, todayKey);
  }

  dom.elMain.innerHTML = html;
}

function buildHubHtml(state, profiles, ctx, todayKey) {
  const activePlans = profiles.filter((p) => !p.archived);
  const archivedPlans = profiles.filter((p) => p.archived);
  const listTab = (state.examListTab === 'archived' && archivedPlans.length > 0) ? 'archived' : 'active';
  state.examListTab = listTab;

  const shownPlans = (listTab === 'archived' ? archivedPlans : activePlans)
    .map((profile) => ({ profile, summary: summarizeProfile(profile, ctx, todayKey) }))
    .sort((a, b) => {
      const ad = a.summary.nextExam ? a.summary.nextExam.d : 9999;
      const bd = b.summary.nextExam ? b.summary.nextExam.d : 9999;
      if (ad !== bd) return ad - bd;
      return (b.profile.updatedAt || b.profile.createdAt || 0) - (a.profile.updatedAt || a.profile.createdAt || 0);
    });

  let html = `
    <div class="pill-row">
      <button type="button" class="filter-pill" data-tri-tab="audit">Readiness Audit</button>
      <button type="button" class="filter-pill active" data-tri-tab="planner">Exam Planner (E1–E4)</button>
    </div>
  `;

  if (profiles.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Exam Plans Yet</h2>
        <p>Create a dedicated plan for any upcoming test (like <em>Unit Test 2</em> or <em>Class 11 Finals</em>). Exam checkboxes stay completely separate from your main 5 Pillars.</p>
        <div class="stack-btns">
          <button type="button" class="btn btn-primary" data-exam-new="1">+ Create First Exam Plan</button>
        </div>
      </div>
    `;
    return html;
  }

  html += `
    <div class="exam-hub-cta">
      <button type="button" class="btn btn-primary" data-exam-new="1">+ Create New Exam Plan</button>
    </div>
  `;

  if (archivedPlans.length > 0) {
    html += `
      <div class="pill-row">
        <button type="button" class="filter-pill ${listTab === 'active' ? 'active' : ''}" data-exam-list-tab="active">Active Plans (${activePlans.length})</button>
        <button type="button" class="filter-pill ${listTab === 'archived' ? 'active' : ''}" data-exam-list-tab="archived">Archived (${archivedPlans.length})</button>
      </div>
    `;
  }

  if (shownPlans.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Active Exam Plans</h2>
        <p>Create a new plan above, or restore a previous exam from <strong>Archived</strong>.</p>
      </div>
    `;
    return html;
  }

  html += `<div class="section-label">${listTab === 'archived' ? 'Archived' : 'Your Exam Plans'} (${shownPlans.length})</div><div class="card-list">`;

  for (const { profile, summary } of shownPlans) {
    let statusBadge = '<span class="badge">No Dates Set</span>';
    if (profile.archived) {
      statusBadge = '<span class="badge">Archived</span>';
    } else if (summary.nextExam) {
      const cls = summary.nextExam.d <= 2 ? 'badge-danger' : summary.nextExam.d <= 7 ? 'badge-warn' : 'badge-conceptual';
      const label = summary.nextExam.d === 0
        ? (summary.earliestExams.length > 1 ? `${summary.earliestExams.length} Exams TODAY` : `${summary.nextExam.sub.name} Exam TODAY`)
        : (summary.earliestExams.length > 1 ? `${summary.earliestExams.length} Exams in ${summary.nextExam.d}d` : `${summary.nextExam.sub.name} in ${summary.nextExam.d}d`);
      statusBadge = `<span class="badge ${cls}">${esc(label)}</span>`;
    } else if (summary.allPassed) {
      statusBadge = '<span class="badge badge-success">Dates Passed</span>';
    }

    const chipPreview = summary.countdownChips.slice(0, 4);
    const extraChips = Math.max(0, summary.countdownChips.length - chipPreview.length);

    html += `
      <div class="card card-clickable exam-hub-card" data-exam-hub-open="${esc(profile.id)}">
        <div class="card-top">
          <div style="min-width:0;">
            <h3 class="card-title">${esc(profile.name)}</h3>
            <p class="card-meta" style="margin-top:4px;">
              ${summary.topicCount} topic${summary.topicCount === 1 ? '' : 's'} · ${summary.donePillars}/${summary.totalPillars} pillars · ${summary.pct}%
            </p>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:5px; flex-shrink:0;">
            ${statusBadge}
            ${!profile.archived && summary.overdueCount > 0 ? `<span class="badge badge-danger">${summary.overdueCount} Overdue</span>` : !profile.archived && summary.todayCount > 0 ? `<span class="badge badge-warn">${summary.todayCount} To Study Today</span>` : ''}
          </div>
        </div>

        ${chipPreview.length > 0 ? `
          <div class="exam-chip-row" style="margin-top:10px;">
            ${chipPreview.map((c) => {
              const txt = c.d === null ? `${c.sub.name}: —` : c.d < 0 ? `${c.sub.name}: Done` : c.d === 0 ? `${c.sub.name}: Exam Today` : `${c.sub.name}: ${c.d}d`;
              return `<span class="exam-mini-chip">${esc(txt)}</span>`;
            }).join('')}
            ${extraChips > 0 ? `<span class="exam-mini-chip">+${extraChips} more</span>` : ''}
          </div>
        ` : ''}

        <div class="progress-track" style="margin-top:10px;">
          <div class="progress-fill ${summary.pct === 100 ? 'complete' : ''}" style="width:${summary.pct}%"></div>
        </div>

        <div class="exam-hub-footer">
          ${profile.archived ? `
            <div style="display:flex; gap:10px;">
              <button type="button" class="btn-ghost-sm" data-exam-restore="${esc(profile.id)}">Restore</button>
              <button type="button" class="btn-ghost-sm danger" data-exam-delete="${esc(profile.id)}">Delete</button>
            </div>
          ` : `
            <span class="card-meta" style="margin:0;">Tap to open schedule & checklists</span>
          `}
          <span class="exam-open-link">Open &rarr;</span>
        </div>
      </div>
    `;
  }

  html += `</div>`;
  return html;
}

function buildScheduleHtml(profile, ctx, todayKey) {
  const { subMap, chMap, triageMap } = ctx;
  const summary = summarizeProfile(profile, ctx, todayKey);
  const selectedIds = summary.selectedIds;

  if (!selectedIds.length) {
    return `
      <div class="empty-state">
        <h2>No Topics Selected</h2>
        <p>Open <strong>Datesheet & Edit</strong> to pick your exam syllabus topics and enter subject exam dates.</p>
        <button type="button" class="btn btn-primary" data-exam-tab="setup">Open Datesheet & Edit</button>
      </div>
    `;
  }

  const overdueBlocks = [];
  const byDate = {};

  for (const topId of selectedIds) {
    const tri = triageMap[topId];
    const sub = subMap[tri.sub.id];
    const tState = profile.topics[topId];
    const examKey = profile.subjectDates?.[sub.id] || '';
    const dLeft = examKey ? diffDays(todayKey, examKey) : null;

    for (const pk of tState.pillars || []) {
      if (isPillarDone(tState, sub.mode, pk)) continue;
      const dateKey = tState.schedule?.[pk];
      if (!dateKey) continue;
      const block = { topId, tri, sub, ch: chMap[tri.topic.chapterId], tState, pillarKey: pk, dateKey, examKey, dLeft };
      if (dateKey < todayKey) {
        overdueBlocks.push(block);
      } else {
        if (!byDate[dateKey]) byDate[dateKey] = [];
        byDate[dateKey].push(block);
      }
    }
  }

  const nextExamVal = !summary.nextExam
    ? '—'
    : summary.nextExam.d === 0
      ? 'TODAY'
      : `${summary.nextExam.d}d`;
  const nextExamLabel = !summary.nextExam
    ? 'Next Exam'
    : summary.earliestExams.length > 1
      ? `Next: ${summary.earliestExams.length} Exams`
      : `Exam: ${summary.nextExam.sub.name.slice(0, 9)}`;

  let html = `
    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${summary.pct}%</div>
        <div class="stat-label">Exam Done</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${esc(nextExamVal)}</div>
        <div class="stat-label">${esc(nextExamLabel)}</div>
      </div>
      <button type="button" class="stat-box stat-btn exam-stat-btn" data-exam-open-pillars="${esc(profile.id)}">
        <div class="stat-value">${summary.donePillars}/${summary.totalPillars}</div>
        <div class="stat-label">Pillars ▸</div>
      </button>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="card-top" style="margin-bottom:8px;">
        <h3 class="card-title">Datesheet & Cepeda Spacing</h3>
        <div style="display:flex; gap:10px; align-items:center; flex-shrink:0;">
          <button type="button" class="btn-ghost-sm" data-exam-edit-dates="${esc(profile.id)}">Edit Dates</button>
          <button type="button" class="btn-ghost-sm" data-exam-rebalance="${esc(profile.id)}">Rebalance</button>
        </div>
      </div>
      <div class="exam-chip-row">
        ${summary.countdownChips.map((c) => {
          if (c.d === null) {
            return `<span class="badge">${esc(c.sub.name)}: No Date</span>`;
          }
          if (c.d < 0) {
            return `<span class="badge badge-success">${esc(c.sub.name)}: Passed</span>`;
          }
          const cls = c.d <= 2 ? 'badge-danger' : c.d <= 7 ? 'badge-warn' : 'badge-conceptual';
          const tag = c.d === 0 ? 'Exam Today' : c.d === 1 ? '1d (Eve Lock)' : `${c.d}d (G=${c.gap}d)`;
          return `<span class="badge ${cls}">${esc(c.sub.name)}: ${esc(tag)}</span>`;
        }).join('')}
      </div>
      <div class="progress-track" style="margin-top:10px;">
        <div class="progress-fill ${summary.pct === 100 ? 'complete' : ''}" style="width:${summary.pct}%"></div>
      </div>
      ${summary.missingDateCount > 0 ? `<p class="card-meta" style="margin:8px 0 0; color:#FCD34D;">${summary.missingDateCount} topic${summary.missingDateCount === 1 ? '' : 's'} missing an exam date — tap <strong>Edit Dates</strong> to schedule them.</p>` : ''}
    </div>
  `;

  if (overdueBlocks.length > 0) {
    html += `
      <div class="banner" style="margin-bottom:12px;">
        <h3>${overdueBlocks.length} Overdue Pillar${overdueBlocks.length === 1 ? '' : 's'}</h3>
        <p>You missed earlier scheduled slots. Tap <strong>Rebalance Remaining Days</strong> to redistribute unchecked pillars across your remaining datesheet cleanly.</p>
        <button type="button" class="btn btn-primary" data-exam-rebalance="${esc(profile.id)}">Rebalance Remaining Days</button>
      </div>
    `;
  }

  const futureDates = Object.keys(byDate).sort();
  if (futureDates.length === 0 && overdueBlocks.length === 0) {
    if (summary.donePillars === summary.totalPillars && summary.totalPillars > 0) {
      html += `
        <div class="empty-state">
          <h2>Exam Prep Cleared</h2>
          <p>Every assigned E1–E4 pillar in <strong>${esc(profile.name)}</strong> is checked off. Your main Mastery 5 Pillars remain unchanged.</p>
          <button type="button" class="btn" data-exam-open-pillars="${esc(profile.id)}">View Completed Pillars (${summary.donePillars})</button>
        </div>
      `;
    } else {
      html += `
        <div class="empty-state">
          <h2>No Upcoming Slots</h2>
          <p>Make sure exam dates are set, then tap <strong>Build Schedule</strong>.</p>
          <div class="stack-btns">
            <button type="button" class="btn" data-exam-edit-dates="${esc(profile.id)}">Edit Dates</button>
            <button type="button" class="btn btn-primary" data-exam-rebalance="${esc(profile.id)}">Build Schedule</button>
          </div>
        </div>
      `;
    }
    return html;
  }

  const renderBlockCard = (b, isOverdue = false) => {
    const pMeta = EXAM_PILLAR_META[b.pillarKey];
    const isEve = b.examKey && b.dateKey === addDaysKey(b.examKey, -1);
    const eveWarn = (b.dLeft !== null && b.dLeft <= 1 && b.pillarKey === 'e1')
      || (isEve && b.pillarKey === 'e1');
    const tierCls = b.tri.tier === 'weak' ? 'badge-danger' : b.tri.tier === 'strong' ? 'badge-success' : 'badge-warn';
    const supportsAI = ['e1', 'e2', 'e3'].includes(b.pillarKey);

    return `
      <div class="card exam-block-card triage-card-${esc(b.tri.tier)}">
        <div class="card-top">
          <div style="min-width:0;">
            <div class="card-meta" style="margin:0 0 4px;">${esc(b.sub.name)} · ${esc(b.ch?.name || 'Chapter')}${isOverdue ? ` · Was ${esc(formatDateNice(b.dateKey, todayKey))}` : ''}</div>
            <h3 class="card-title">${esc(b.tri.topic.name)}</h3>
          </div>
          <span class="badge ${tierCls}">${esc(b.tri.tier.toUpperCase())}</span>
        </div>

        <div class="exam-badge-line">
          <span class="badge badge-conceptual">${esc(pMeta.code)} · ${esc(pMeta.title)}</span>
          ${isEve && b.pillarKey === 'e4' ? '<span class="badge badge-danger">EXAM-EVE LOCK</span>' : ''}
          ${eveWarn ? '<span class="badge badge-warn">Exam-Eve: Skip if tight on time</span>' : ''}
          ${b.tState.assignmentSource === 'manual' ? '<span class="badge">Manual</span>' : b.tState.assignmentSource === 'ai' ? '<span class="badge badge-success">AI</span>' : ''}
        </div>

        <div class="exam-tasks-wrap">
          ${renderTaskCheckboxes(b.topId, b.sub.mode, b.pillarKey, b.tState)}
        </div>

        ${supportsAI ? `
          <div class="ai-pillar-row">
            <button type="button" class="btn-ai-chip" data-ai-finder="1" data-ai-top="${esc(b.topId)}" data-ai-pillar="${esc(b.pillarKey)}" data-ai-scope="exam">AI Problems / Search${renderFinderBadge('exam', b.topId, b.pillarKey)}</button>
          </div>
        ` : ''}

        <div class="exam-card-footer">
          <button type="button" class="btn-ghost-sm" data-exam-open-topic="${esc(b.topId)}" data-exam-sub="${esc(b.sub.id)}" data-exam-ch="${esc(b.tri.topic.chapterId)}">Open Main 5 Pillars</button>
          <button type="button" class="btn-ghost-sm" data-exam-jump-topics="${esc(b.sub.id)}">Customize Pillars</button>
        </div>
      </div>
    `;
  };

  if (overdueBlocks.length > 0) {
    html += `<div class="section-label">Overdue (${overdueBlocks.length})</div><div class="card-list" style="margin-bottom:14px;">`;
    for (const b of interleaveDayBlocks(overdueBlocks)) html += renderBlockCard(b, true);
    html += `</div>`;
  }

  for (const dateKey of futureDates) {
    const dayBlocks = interleaveDayBlocks(byDate[dateKey]);
    const label = formatDateNice(dateKey, todayKey);
    const isToday = dateKey === todayKey;
    const isExpanded = isToday || (futureDates[0] === dateKey && !byDate[todayKey]);

    if (isExpanded) {
      html += `<div class="section-label">${esc(label)} · ${esc(dateKey)} (${dayBlocks.length} pillar${dayBlocks.length === 1 ? '' : 's'})</div><div class="card-list" style="margin-bottom:14px;">`;
      for (const b of dayBlocks) html += renderBlockCard(b, false);
      html += `</div>`;
    } else {
      html += `
        <details class="exam-day-group" style="margin-bottom:10px;">
          <summary class="exam-day-summary">
            <span><strong>${esc(label)}</strong> · ${esc(dateKey)}</span>
            <span class="badge">${dayBlocks.length} block${dayBlocks.length === 1 ? '' : 's'}</span>
          </summary>
          <div class="card-list" style="margin-top:8px;">
            ${dayBlocks.map((b) => renderBlockCard(b, false)).join('')}
          </div>
        </details>
      `;
    }
  }

  return html;
}

function buildTopicsHtml(state, profile, ctx, todayKey) {
  const { acadSubs, subMap, chMap, triageMap } = ctx;
  const subFilter = state.examTopicSubFilter || 'all';
  const tierFilter = state.examTopicTierFilter || 'all';

  const selectedIds = (profile.selectedTopics || []).filter((id) => triageMap[id] && profile.topics?.[id]);
  const usedSubIds = new Set(selectedIds.map((id) => triageMap[id].sub.id));
  const usedSubs = acadSubs.filter((s) => usedSubIds.has(s.id));

  const effectiveSub = (subFilter !== 'all' && usedSubIds.has(subFilter)) ? subFilter : 'all';
  state.examTopicSubFilter = effectiveSub;

  const items = selectedIds
    .map((id) => ({ id, tri: triageMap[id], sub: subMap[triageMap[id].sub.id], tState: profile.topics[id] }))
    .filter((x) => effectiveSub === 'all' || x.sub.id === effectiveSub)
    .filter((x) => tierFilter === 'all' || x.tri.tier === tierFilter)
    .sort((a, b) => a.tri.score - b.tri.score);

  let html = `
    <div class="card" style="margin-bottom:12px;">
      <div class="card-top" style="gap:10px; flex-wrap:wrap;">
        <div style="min-width:0;">
          <h3 class="card-title">Per-Topic Pillar Assignments</h3>
          <p class="card-meta" style="margin:4px 0 0;">Toggle E1–E4 manually, or let Gemini optimize pillars from your live Mastery & Error Log stats.</p>
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; flex-shrink:0;">
          <button type="button" class="btn-ai-chip" data-exam-ai-optimize="${esc(profile.id)}">Optimize with AI</button>
          <button type="button" class="btn-ghost-sm" data-exam-reset-auto="${esc(profile.id)}">Reset Auto</button>
        </div>
      </div>
    </div>

    <div class="field" style="margin-bottom:10px;">
      <select id="exam-topic-sub-filter" class="select">
        <option value="all" ${effectiveSub === 'all' ? 'selected' : ''}>All Exam Subjects (${selectedIds.length} topics)</option>
        ${usedSubs.map((s) => {
          const cnt = selectedIds.filter((id) => triageMap[id].sub.id === s.id).length;
          return `<option value="${esc(s.id)}" ${effectiveSub === s.id ? 'selected' : ''}>${esc(s.name)} (${cnt})</option>`;
        }).join('')}
      </select>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${tierFilter === 'all' ? 'active' : ''}" data-exam-tier="all">All</button>
      <button type="button" class="filter-pill ${tierFilter === 'weak' ? 'active' : ''}" data-exam-tier="weak">Weak</button>
      <button type="button" class="filter-pill ${tierFilter === 'moderate' ? 'active' : ''}" data-exam-tier="moderate">Moderate</button>
      <button type="button" class="filter-pill ${tierFilter === 'strong' ? 'active' : ''}" data-exam-tier="strong">Strong</button>
    </div>
  `;

  if (!items.length) {
    html += `<div class="empty-state"><h2>No Matching Topics</h2><p>Change your filter or select more topics in <strong>Datesheet & Edit</strong>.</p></div>`;
    return html;
  }

  html += `<div class="card-list">`;
  for (const item of items) {
    const { id: topId, tri, sub, tState } = item;
    const ch = chMap[tri.topic.chapterId];
    const prog = computeTopicProgress(tState, sub.mode);
    const tierCls = tri.tier === 'weak' ? 'badge-danger' : tri.tier === 'strong' ? 'badge-success' : 'badge-warn';
    const srcBadge = tState.assignmentSource === 'ai'
      ? '<span class="badge badge-success">AI</span>'
      : tState.assignmentSource === 'manual'
        ? '<span class="badge">Manual</span>'
        : '<span class="badge badge-conceptual">Auto</span>';

    html += `
      <div class="card triage-card-${esc(tri.tier)}">
        <div class="card-top">
          <div style="min-width:0;">
            <div class="card-meta" style="margin:0 0 4px;">${esc(sub.name)} · ${esc(ch?.name || 'Chapter')} · ${esc(MODE_META[sub.mode]?.label || 'Conceptual')}</div>
            <h3 class="card-title">${esc(tri.topic.name)}</h3>
            <p class="card-meta" style="margin:4px 0 0;">Standing: ${tri.score}/100 · ${esc(tri.reasons.join(' · '))}</p>
          </div>
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex-shrink:0;">
            <span class="badge ${tierCls}">${esc(tri.tier.toUpperCase())}</span>
            ${srcBadge}
          </div>
        </div>

        ${tState.aiReason ? `<p class="card-meta" style="margin:6px 0 0; color:#93C5FD;">AI note: ${esc(tState.aiReason)}</p>` : ''}

        <div class="exam-pillar-toggles">
          ${PILLAR_KEYS.map((pk) => {
            const active = (tState.pillars || []).includes(pk);
            const done = active && isPillarDone(tState, sub.mode, pk);
            return `<button type="button" class="exam-ptoggle ${active ? 'active' : ''} ${done ? 'done' : ''}" data-exam-ptoggle="1" data-exam-top="${esc(topId)}" data-exam-pk="${pk}">${EXAM_PILLAR_META[pk].code}: ${esc(EXAM_PILLAR_META[pk].short)}</button>`;
          }).join('')}
        </div>

        <details class="review-details" style="margin-top:8px;">
          <summary>Exam Checklist (${prog.done}/${prog.total} done · ${prog.pct}%)</summary>
          <div style="margin-top:8px;">
            ${(tState.pillars || []).map((pk) => {
              const schedDate = tState.schedule?.[pk];
              const dateTag = schedDate ? formatDateNice(schedDate, todayKey) : 'Unscheduled';
              const supportsAI = ['e1', 'e2', 'e3'].includes(pk);
              return `
                <div class="exam-sub-pillar">
                  <div class="exam-sub-pillar-head">
                    <span><strong>${EXAM_PILLAR_META[pk].code}</strong> · ${esc(EXAM_PILLAR_META[pk].title)}</span>
                    <span class="card-meta" style="margin:0;">${esc(dateTag)}</span>
                  </div>
                  ${renderTaskCheckboxes(topId, sub.mode, pk, tState)}
                  ${supportsAI ? `
                    <div class="ai-pillar-row" style="border-top:none; padding-top:4px;">
                      <button type="button" class="btn-ai-chip" data-ai-finder="1" data-ai-top="${esc(topId)}" data-ai-pillar="${esc(pk)}" data-ai-scope="exam">AI Problems / Search${renderFinderBadge('exam', topId, pk)}</button>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </details>

        <div class="exam-card-footer">
          <button type="button" class="btn-ghost-sm" data-exam-open-topic="${esc(topId)}" data-exam-sub="${esc(sub.id)}" data-exam-ch="${esc(tri.topic.chapterId)}">Open Main 5 Pillars</button>
          <span class="card-meta" style="margin:0;">${prog.pct}% exam-ready</span>
        </div>
      </div>
    `;
  }
  html += `</div>`;
  return html;
}

function buildSetupHtml(state, ctx, todayKey, existingProfile) {
  const { acadSubs, chapters, acadTopics } = ctx;
  const draft = state.examDraft || { isNew: true, id: null, name: '', dailyCap: 5, subjectDates: {}, selectedTopics: [] };
  const selectedSet = new Set(draft.selectedTopics || []);

  const activeSubIds = new Set(
    acadTopics.filter((t) => selectedSet.has(t.id)).map((t) => t.subjectId)
  );
  const dateSubs = acadSubs.filter((s) => activeSubIds.has(s.id));

  let html = `
    <div class="card" style="margin-bottom:12px;">
      <h3 class="card-title" style="margin-bottom:10px;">${draft.isNew ? 'Plan Details' : 'Edit Plan Details'}</h3>
      <div class="field">
        <label for="exam-name-input">Exam Name</label>
        <input id="exam-name-input" class="input" type="text" placeholder="e.g., Class 11 Finals or Unit Test 2" value="${esc(draft.name)}" />
      </div>
      <div class="field" style="margin-bottom:0;">
        <label for="exam-daily-cap">Target Daily Load (Pillar Blocks / Day)</label>
        <select id="exam-daily-cap" class="select">
          ${[2, 3, 4, 5, 6, 8, 10, 12].map((n) => `<option value="${n}" ${Number(draft.dailyCap) === n ? 'selected' : ''}>${n} pillar blocks / day</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <h3 class="card-title" style="margin-bottom:6px;">Datesheet</h3>
      <p class="card-meta" style="margin:0 0 10px;">Tap <strong>Pick</strong> (or the date box) to set each subject's exam date. Spacing scales automatically with Cepeda's temporal ridgeline.</p>
      ${dateSubs.length === 0 ? `<p class="card-meta" style="margin:0;">Select at least one topic below to unlock subject exam date inputs.</p>` : `
        <div class="exam-date-list">
          ${dateSubs.map((s) => {
            const val = draft.subjectDates?.[s.id] || '';
            const inpId = `draft-date-inp-${s.id}`;
            return `
              <div class="exam-date-row">
                <div style="min-width:0;">
                  <div class="drill-item-title">${esc(s.name)}</div>
                  <div class="drill-item-meta">${esc(buildDateHint(val, todayKey))}</div>
                </div>
                <div class="exam-date-ctrl">
                  <input id="${esc(inpId)}" type="date" class="input exam-date-input" data-draft-date="${esc(s.id)}" value="${esc(val)}" />
                  <button type="button" class="btn-cal-pick" data-open-date-picker="${esc(inpId)}" aria-label="Pick date for ${esc(s.name)}">${CAL_ICON_SVG}<span>Pick</span></button>
                  ${val ? `<button type="button" class="btn-ghost-sm danger" data-draft-clear-date="${esc(s.id)}">Clear</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="card-top" style="margin-bottom:8px;">
        <h3 class="card-title">Select Exam Syllabus (${selectedSet.size} topic${selectedSet.size === 1 ? '' : 's'})</h3>
      </div>
      <div class="exam-tree">
        ${acadSubs.map((s) => {
          const subChs = chapters.filter((c) => c.subjectId === s.id);
          const subTopics = acadTopics.filter((t) => t.subjectId === s.id);
          const subSelCount = subTopics.filter((t) => selectedSet.has(t.id)).length;
          const allSubSel = subTopics.length > 0 && subSelCount === subTopics.length;
          return `
            <details class="exam-tree-sub" ${subSelCount > 0 ? 'open' : ''}>
              <summary class="exam-tree-summary">
                <span><strong>${esc(s.name)}</strong> <span class="card-meta" style="margin:0;">(${subSelCount}/${subTopics.length})</span></span>
                <button type="button" class="btn-ghost-sm" data-draft-sub-all="${esc(s.id)}">${allSubSel ? 'Clear' : 'All'}</button>
              </summary>
              <div class="exam-tree-body">
                ${subChs.length === 0 ? '<p class="card-meta" style="margin:4px 0;">No chapters in this subject yet.</p>' : subChs.map((ch) => {
                  const chTops = subTopics.filter((t) => t.chapterId === ch.id);
                  if (!chTops.length) return '';
                  const chSelCount = chTops.filter((t) => selectedSet.has(t.id)).length;
                  const allChSel = chSelCount === chTops.length;
                  return `
                    <div class="exam-tree-ch">
                      <div class="exam-tree-ch-head">
                        <span>${esc(ch.name)} (${chSelCount}/${chTops.length})</span>
                        <button type="button" class="btn-ghost-sm" data-draft-ch-all="${esc(ch.id)}">${allChSel ? 'Clear' : 'All'}</button>
                      </div>
                      ${chTops.map((t) => `
                        <label class="exam-pick-row">
                          <input type="checkbox" data-draft-topic="${esc(t.id)}" ${selectedSet.has(t.id) ? 'checked' : ''} />
                          <span>${esc(t.name)}</span>
                        </label>
                      `).join('')}
                    </div>
                  `;
                }).join('')}
              </div>
            </details>
          `;
        }).join('')}
      </div>
    </div>

    <div class="stack-btns">
      <button type="button" class="btn btn-primary" data-exam-save-draft="1">${draft.isNew ? 'Create Plan & Build Schedule' : 'Save Changes & Rebuild Schedule'}</button>
      <button type="button" class="btn" data-exam-cancel-draft="1">Cancel</button>
    </div>
  `;

  if (!draft.isNew && existingProfile) {
    html += `
      <div class="card exam-danger-zone">
        <div class="err-label" style="margin-bottom:8px;">Plan Actions</div>
        <div class="btn-row-2">
          <button type="button" class="btn" data-exam-archive="${esc(existingProfile.id)}">${existingProfile.archived ? 'Restore Plan' : 'Archive Plan'}</button>
          <button type="button" class="btn btn-danger" data-exam-delete="${esc(existingProfile.id)}">Delete Plan</button>
        </div>
      </div>
    `;
  }

  return html;
}

export function handleExamsInput(e, state) {
  if (e.target.id === 'exam-name-input' && state.examDraft) {
    state.examDraft.name = e.target.value;
  }
}

export async function handleExamsChange(e, state, showToast, render) {
  if (e.target.id === 'exam-topic-sub-filter') {
    state.examTopicSubFilter = e.target.value;
    render();
    return true;
  }

  if (e.target.id === 'exam-daily-cap' && state.examDraft) {
    state.examDraft.dailyCap = Number(e.target.value) || 5;
    return true;
  }

  if (e.target.matches('[data-draft-date]') && state.examDraft) {
    const sid = e.target.dataset.draftDate;
    if (e.target.value) state.examDraft.subjectDates[sid] = e.target.value;
    else delete state.examDraft.subjectDates[sid];
    render();
    return true;
  }

  if (e.target.matches('[data-draft-topic]') && state.examDraft) {
    const tid = e.target.dataset.draftTopic;
    const set = new Set(state.examDraft.selectedTopics || []);
    if (e.target.checked) set.add(tid);
    else set.delete(tid);
    state.examDraft.selectedTopics = [...set];
    render();
    return true;
  }

  if (e.target.matches('[data-exam-check]')) {
    const topId = e.target.dataset.examTop;
    const taskId = e.target.dataset.examTask;
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === state.activeExamId);
    if (!profile || !profile.topics?.[topId]) return true;

    const tState = profile.topics[topId];
    tState.checks = tState.checks || {};
    tState.checkDates = tState.checkDates || {};
    if (e.target.checked) {
      tState.checks[taskId] = true;
      tState.checkDates[taskId] = Date.now();
    } else {
      delete tState.checks[taskId];
      delete tState.checkDates[taskId];
    }
    profile.updatedAt = Date.now();
    saveExamProfiles(profiles);
    render();
    return true;
  }

  return false;
}

export async function handleExamsClick(e, state, openModal, showToast, render) {
  if (e.target.closest('[data-tri-tab], [data-ai-finder]')) return false;

  const optBtn = e.target.closest('[data-exam-ai-optimize]');
  if (optBtn) {
    if (!hasAIKey()) {
      showToast('Add your free Gemini API key in Settings first.');
      return true;
    }
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === optBtn.dataset.examAiOptimize);
    if (!profile) return true;

    const origText = optBtn.textContent;
    optBtn.disabled = true;
    optBtn.textContent = 'Optimizing...';
    try {
      const ctx = await loadAcademicContext();
      const todayKey = toLocalDateKey();
      ensureTopicsAssigned(profile, ctx.triageMap, ctx.subMap, todayKey);
      const res = await optimizeExamPillarsWithAI(profile, { ...ctx, todayKey });
      buildBackwardsSchedule(profile, ctx.triageMap, ctx.subMap, todayKey);
      saveExamProfiles(profiles);
      showToast(`AI optimized ${res.updatedCount} topic${res.updatedCount === 1 ? '' : 's'} & rebuilt schedule.`);
      render();
    } catch (err) {
      showToast(err.message || 'AI optimization failed.');
      optBtn.disabled = false;
      optBtn.textContent = origText;
    }
    return true;
  }

  const pickBtn = e.target.closest('[data-open-date-picker]');
  if (pickBtn) {
    triggerDateInputPicker(pickBtn.dataset.openDatePicker);
    return true;
  }

  const clearDraftDate = e.target.closest('[data-draft-clear-date]');
  if (clearDraftDate && state.examDraft) {
    delete state.examDraft.subjectDates[clearDraftDate.dataset.draftClearDate];
    render();
    return true;
  }

  if (e.target.closest('[data-exam-open-pillars]')) {
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === state.activeExamId);
    if (!profile) return true;
    const ctx = await loadAcademicContext();
    const summary = summarizeProfile(profile, ctx, toLocalDateKey());
    state.examModalSubFilter = 'all';
    state.examModalFilter = (summary.donePillars === summary.totalPillars && summary.totalPillars > 0)
      ? 'completed'
      : 'remaining';
    await renderExamPillarsModal(state, openModal, false);
    return true;
  }

  const editDatesBtn = e.target.closest('[data-exam-edit-dates]');
  if (editDatesBtn) {
    await renderQuickDatesModal(editDatesBtn.dataset.examEditDates, openModal);
    return true;
  }

  const restoreBtn = e.target.closest('[data-exam-restore]');
  if (restoreBtn) {
    e.stopPropagation();
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === restoreBtn.dataset.examRestore);
    if (!profile) return true;
    profile.archived = false;
    profile.updatedAt = Date.now();
    saveExamProfiles(profiles);
    if (!profiles.some((p) => p.archived)) state.examListTab = 'active';
    showToast('Exam restored to Active Plans.');
    render();
    return true;
  }

  const delBtn = e.target.closest('[data-exam-delete]');
  if (delBtn) {
    e.stopPropagation();
    if (!confirm('Delete this exam plan permanently? (Main Mastery syllabus is unaffected.)')) return true;
    const next = loadExamProfiles().filter((p) => p.id !== delBtn.dataset.examDelete);
    saveExamProfiles(next);
    if (state.activeExamId === delBtn.dataset.examDelete) state.activeExamId = null;
    state.examDraft = null;
    if (!next.some((p) => p.archived)) state.examListTab = 'active';
    showToast('Exam plan deleted.');
    render();
    return true;
  }

  const archBtn = e.target.closest('[data-exam-archive]');
  if (archBtn) {
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === archBtn.dataset.examArchive);
    if (!profile) return true;
    profile.archived = !profile.archived;
    profile.updatedAt = Date.now();
    saveExamProfiles(profiles);
    state.examDraft = null;
    if (profile.archived) {
      state.activeExamId = null;
      state.examListTab = 'active';
      showToast('Exam archived — view anytime in Archived.');
    } else {
      showToast('Exam restored to Active Plans.');
    }
    render();
    return true;
  }

  const hubOpen = e.target.closest('[data-exam-hub-open]');
  if (hubOpen) {
    state.activeExamId = hubOpen.dataset.examHubOpen;
    state.examViewTab = 'schedule';
    state.examDraft = null;
    render();
    return true;
  }

  if (e.target.closest('[data-exam-open-hub]')) {
    state.activeExamId = null;
    state.examDraft = null;
    state.examViewTab = 'schedule';
    render();
    return true;
  }

  const listTabBtn = e.target.closest('[data-exam-list-tab]');
  if (listTabBtn) {
    state.examListTab = listTabBtn.dataset.examListTab;
    render();
    return true;
  }

  const openTop = e.target.closest('[data-exam-open-topic]');
  if (openTop) {
    state.returnContext = { subView: 'triage', kind: 'topic', topicId: openTop.dataset.examOpenTopic };
    state.syllabusSubView = null;
    state.tab = 'syllabus';
    state.subjectId = openTop.dataset.examSub;
    state.chapterId = openTop.dataset.examCh;
    state.topicId = openTop.dataset.examOpenTopic;
    render();
    return true;
  }

  const jumpTopics = e.target.closest('[data-exam-jump-topics]');
  if (jumpTopics) {
    state.examTopicSubFilter = jumpTopics.dataset.examJumpTopics;
    state.examViewTab = 'topics';
    render();
    return true;
  }

  const examTab = e.target.closest('[data-exam-tab]');
  if (examTab) {
    state.examViewTab = examTab.dataset.examTab;
    state.examDraft = null;
    render();
    return true;
  }

  if (e.target.closest('[data-exam-new]')) {
    openNewExamDraft(state);
    render();
    return true;
  }

  if (e.target.closest('[data-exam-cancel-draft]')) {
    const wasNew = !!state.examDraft?.isNew;
    state.examDraft = null;
    if (wasNew) state.activeExamId = null;
    else state.examViewTab = 'schedule';
    render();
    return true;
  }

  const tierBtn = e.target.closest('[data-exam-tier]');
  if (tierBtn) {
    state.examTopicTierFilter = tierBtn.dataset.examTier;
    render();
    return true;
  }

  const subAllBtn = e.target.closest('[data-draft-sub-all]');
  if (subAllBtn && state.examDraft) {
    e.preventDefault();
    e.stopPropagation();
    const sid = subAllBtn.dataset.draftSubAll;
    const ctx = await loadAcademicContext();
    const ids = ctx.acadTopics.filter((t) => t.subjectId === sid).map((t) => t.id);
    const set = new Set(state.examDraft.selectedTopics || []);
    const allSel = ids.length > 0 && ids.every((id) => set.has(id));
    for (const id of ids) {
      if (allSel) set.delete(id);
      else set.add(id);
    }
    state.examDraft.selectedTopics = [...set];
    render();
    return true;
  }

  const chAllBtn = e.target.closest('[data-draft-ch-all]');
  if (chAllBtn && state.examDraft) {
    e.preventDefault();
    e.stopPropagation();
    const cid = chAllBtn.dataset.draftChAll;
    const ctx = await loadAcademicContext();
    const ids = ctx.acadTopics.filter((t) => t.chapterId === cid).map((t) => t.id);
    const set = new Set(state.examDraft.selectedTopics || []);
    const allSel = ids.length > 0 && ids.every((id) => set.has(id));
    for (const id of ids) {
      if (allSel) set.delete(id);
      else set.add(id);
    }
    state.examDraft.selectedTopics = [...set];
    render();
    return true;
  }

  if (e.target.closest('[data-exam-save-draft]') && state.examDraft) {
    const draft = state.examDraft;
    const name = (draft.name || '').trim();
    if (!name) {
      showToast('Enter an exam name first.');
      document.getElementById('exam-name-input')?.focus();
      return true;
    }
    if (!draft.selectedTopics?.length) {
      showToast('Select at least one topic for this exam.');
      return true;
    }

    const profiles = loadExamProfiles();
    const ctx = await loadAcademicContext();
    let profile;

    if (draft.isNew) {
      profile = {
        id: uid('exm'),
        name,
        archived: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        dailyCap: Number(draft.dailyCap) || 5,
        subjectDates: { ...draft.subjectDates },
        selectedTopics: [...draft.selectedTopics],
        topics: {}
      };
      profiles.unshift(profile);
      state.activeExamId = profile.id;
      state.examListTab = 'active';
    } else {
      profile = profiles.find((p) => p.id === draft.id);
      if (!profile) return true;
      profile.name = name;
      profile.dailyCap = Number(draft.dailyCap) || 5;
      profile.subjectDates = { ...draft.subjectDates };
      profile.selectedTopics = [...draft.selectedTopics];
    }

    ensureTopicsAssigned(profile, ctx.triageMap, ctx.subMap);
    const res = buildBackwardsSchedule(profile, ctx.triageMap, ctx.subMap);
    saveExamProfiles(profiles);

    state.examDraft = null;
    state.examViewTab = 'schedule';
    showToast(`Schedule built (${res.scheduledBlockCount} pillar block${res.scheduledBlockCount === 1 ? '' : 's'})`);
    render();
    return true;
  }

  const rebBtn = e.target.closest('[data-exam-rebalance]');
  if (rebBtn) {
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === rebBtn.dataset.examRebalance);
    if (!profile) return true;
    const ctx = await loadAcademicContext();
    ensureTopicsAssigned(profile, ctx.triageMap, ctx.subMap);
    const res = buildBackwardsSchedule(profile, ctx.triageMap, ctx.subMap);
    saveExamProfiles(profiles);
    showToast(`Rebalanced ${res.scheduledBlockCount} remaining pillar block${res.scheduledBlockCount === 1 ? '' : 's'}.`);
    render();
    return true;
  }

  const resetAutoBtn = e.target.closest('[data-exam-reset-auto]');
  if (resetAutoBtn) {
    if (!confirm('Reset every topic’s E1–E4 pillars back to offline auto-assignment? (Checkboxes stay intact.)')) return true;
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === resetAutoBtn.dataset.examResetAuto);
    if (!profile) return true;
    const ctx = await loadAcademicContext();
    const todayKey = toLocalDateKey();
    for (const topId of profile.selectedTopics || []) {
      const tri = ctx.triageMap[topId];
      if (!tri || !profile.topics?.[topId]) continue;
      const examKey = profile.subjectDates?.[tri.sub.id] || '';
      const dLeft = examKey ? diffDays(todayKey, examKey) : null;
      profile.topics[topId].pillars = computeRecommendedPillars(tri, dLeft);
      profile.topics[topId].assignmentSource = 'auto';
      profile.topics[topId].aiReason = '';
    }
    buildBackwardsSchedule(profile, ctx.triageMap, ctx.subMap, todayKey);
    saveExamProfiles(profiles);
    showToast('All pillars reset to auto & schedule rebuilt.');
    render();
    return true;
  }

  const pToggle = e.target.closest('[data-exam-ptoggle]');
  if (pToggle) {
    const topId = pToggle.dataset.examTop;
    const pk = pToggle.dataset.examPk;
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === state.activeExamId);
    if (!profile || !profile.topics?.[topId]) return true;
    const tState = profile.topics[topId];
    const current = new Set(tState.pillars || []);
    if (current.has(pk)) {
      if (current.size <= 1) {
        showToast('Keep at least 1 exam pillar assigned on this topic.');
        return true;
      }
      current.delete(pk);
    } else {
      current.add(pk);
    }
    tState.pillars = PILLAR_KEYS.filter((k) => current.has(k));
    tState.assignmentSource = 'manual';
    const ctx = await loadAcademicContext();
    buildBackwardsSchedule(profile, ctx.triageMap, ctx.subMap);
    saveExamProfiles(profiles);
    render();
    return true;
  }

  return false;
}

export async function handleExamsModalClick(e, state, openModal, closeModal, render) {
  const pickBtn = e.target.closest('[data-open-date-picker]');
  if (pickBtn) {
    triggerDateInputPicker(pickBtn.dataset.openDatePicker);
    return true;
  }

  const clearBtn = e.target.closest('[data-qdate-clear]');
  if (clearBtn) {
    const sid = clearBtn.dataset.qdateClear;
    const inp = document.getElementById(clearBtn.dataset.targetInput);
    if (inp) inp.value = '';
    const hint = document.getElementById(`qdate-hint-${sid}`);
    if (hint) hint.textContent = 'No date set';
    clearBtn.classList.add('hidden');
    return true;
  }

  const filterBtn = e.target.closest('[data-emodal-filter]');
  if (filterBtn) {
    state.examModalFilter = filterBtn.dataset.emodalFilter;
    await renderExamPillarsModal(state, openModal, true);
    return true;
  }

  const openTop = e.target.closest('[data-exam-open-topic]');
  if (openTop) {
    state.returnContext = { subView: 'triage', kind: 'topic', topicId: openTop.dataset.examOpenTopic };
    state.syllabusSubView = null;
    state.tab = 'syllabus';
    state.subjectId = openTop.dataset.examSub;
    state.chapterId = openTop.dataset.examCh;
    state.topicId = openTop.dataset.examOpenTopic;
    closeModal();
    render();
    return true;
  }

  return false;
}

export async function handleExamsModalChange(e, state, openModal, render) {
  if (e.target.id === 'exam-modal-sub-filter') {
    state.examModalSubFilter = e.target.value;
    await renderExamPillarsModal(state, openModal, true);
    return true;
  }

  if (e.target.matches('[data-qdate-sub]')) {
    const sid = e.target.dataset.qdateSub;
    const val = e.target.value || '';
    const hint = document.getElementById(`qdate-hint-${sid}`);
    if (hint) hint.textContent = buildDateHint(val, toLocalDateKey());
    const clearBtn = document.querySelector(`[data-qdate-clear="${sid}"]`);
    if (clearBtn) clearBtn.classList.toggle('hidden', !val);
    return true;
  }

  if (e.target.matches('[data-exam-modal-check]')) {
    const topId = e.target.dataset.examTop;
    const taskId = e.target.dataset.examTask;
    const profiles = loadExamProfiles();
    const profile = profiles.find((p) => p.id === state.activeExamId);
    if (!profile || !profile.topics?.[topId]) return true;

    const tState = profile.topics[topId];
    tState.checks = tState.checks || {};
    tState.checkDates = tState.checkDates || {};
    if (e.target.checked) {
      tState.checks[taskId] = true;
      tState.checkDates[taskId] = Date.now();
    } else {
      delete tState.checks[taskId];
      delete tState.checkDates[taskId];
    }
    profile.updatedAt = Date.now();
    saveExamProfiles(profiles);
    await renderExamPillarsModal(state, openModal, true);
    render();
    return true;
  }

  return false;
}

export async function handleExamsModalSubmit(form, state, closeModal, showToast, render) {
  if (form.id !== 'form-exam-quick-dates') return false;
  const profileId = form.dataset.examId;
  const profiles = loadExamProfiles();
  const profile = profiles.find((p) => p.id === profileId);
  if (!profile) return true;

  profile.subjectDates = profile.subjectDates || {};
  form.querySelectorAll('[data-qdate-sub]').forEach((inp) => {
    const sid = inp.dataset.qdateSub;
    if (inp.value) profile.subjectDates[sid] = inp.value;
    else delete profile.subjectDates[sid];
  });

  const ctx = await loadAcademicContext();
  ensureTopicsAssigned(profile, ctx.triageMap, ctx.subMap);
  const res = buildBackwardsSchedule(profile, ctx.triageMap, ctx.subMap);
  saveExamProfiles(profiles);

  closeModal();
  showToast(`Dates updated · ${res.scheduledBlockCount} block${res.scheduledBlockCount === 1 ? '' : 's'} scheduled.`);
  render();
  return true;
}
