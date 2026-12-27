import { getAll } from './db.js';
import { MODE_META, getTopicEvaluation } from './pillars.js';
import { getRetrievability } from './fsrs.js';
import { formatClock } from './sessions.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const OUTCOME_LABELS = {
  clean: 'Clean Execution',
  breakthrough: 'Breakthrough',
  stuck: 'Stuck'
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

export function toLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDurationShort(totalSec) {
  const mins = Math.round((totalSec || 0) / 60);
  if (mins <= 0) return '0m';
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs === 0) return `${mins}m`;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatMinutesShort(mins) {
  return formatDurationShort(Math.round(mins) * 60);
}

function getPeriodRange(period, offset = 0) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const todayEnd = todayStart + DAY_MS - 1;

  if (period === 'weekly') {
    const dayIdx = (now.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIdx + offset * 7);
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6, 23, 59, 59, 999);
    const fmt = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const label = `${fmt(startDate)} – ${fmt(endDate)}, ${endDate.getFullYear()}`;
    let elapsedDays = 7;
    if (offset === 0) elapsedDays = dayIdx + 1;
    else if (offset > 0) elapsedDays = 0;
    return {
      startMs: startDate.getTime(),
      endMs: endDate.getTime(),
      label,
      subLabel: offset === 0 ? 'Current Week (Mon–Sun)' : 'Calendar Week (Mon–Sun)',
      elapsedDays
    };
  }

  if (period === 'yearly') {
    const year = now.getFullYear() + offset;
    const startDate = new Date(year, 0, 1, 0, 0, 0, 0);
    const endDate = new Date(year, 11, 31, 23, 59, 59, 999);
    const totalDays = Math.round((endDate.getTime() - startDate.getTime() + 1) / DAY_MS);
    let elapsedDays = totalDays;
    if (offset === 0) elapsedDays = Math.max(1, Math.floor((todayEnd - startDate.getTime()) / DAY_MS) + 1);
    else if (offset > 0) elapsedDays = 0;
    return {
      startMs: startDate.getTime(),
      endMs: endDate.getTime(),
      label: String(year),
      subLabel: offset === 0 ? 'Year to Date' : 'Full Year',
      elapsedDays
    };
  }

  // monthly
  const startDate = new Date(now.getFullYear(), now.getMonth() + offset, 1, 0, 0, 0, 0);
  const endDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0, 23, 59, 59, 999);
  const totalDays = endDate.getDate();
  let elapsedDays = totalDays;
  if (offset === 0) elapsedDays = now.getDate();
  else if (offset > 0) elapsedDays = 0;
  return {
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
    label: `${MONTH_NAMES[startDate.getMonth()]} ${startDate.getFullYear()}`,
    subLabel: offset === 0 ? 'Current Month' : 'Calendar Month',
    elapsedDays
  };
}

function summarizeOutcomes(list) {
  const out = { clean: 0, breakthrough: 0, stuck: 0, totalSec: 0 };
  for (const s of list) {
    out.totalSec += s.durationSec || 0;
    if (s.outcome === 'breakthrough') out.breakthrough++;
    else if (s.outcome === 'stuck') out.stuck++;
    else out.clean++;
  }
  return out;
}

function renderOutcomeBar(counts) {
  const total = counts.clean + counts.breakthrough + counts.stuck;
  if (total === 0) {
    return `<p class="card-meta" style="margin:6px 0 0;">No sessions logged in this period.</p>`;
  }
  const cPct = Math.round((counts.clean / total) * 100);
  const bPct = Math.round((counts.breakthrough / total) * 100);
  const sPct = Math.max(0, 100 - cPct - bPct);

  return `
    <div class="outcome-bar-track">
      ${counts.clean ? `<div class="outcome-seg clean" style="width:${cPct}%"></div>` : ''}
      ${counts.breakthrough ? `<div class="outcome-seg breakthrough" style="width:${bPct}%"></div>` : ''}
      ${counts.stuck ? `<div class="outcome-seg stuck" style="width:${sPct}%"></div>` : ''}
    </div>
    <div class="outcome-legend">
      <span><i class="cal-dot clean"></i>Clean: <strong>${counts.clean}</strong> (${cPct}%)</span>
      <span><i class="cal-dot breakthrough"></i>Breakthrough: <strong>${counts.breakthrough}</strong> (${bPct}%)</span>
      <span><i class="cal-dot stuck"></i>Stuck: <strong>${counts.stuck}</strong> (${sPct}%)</span>
    </div>
  `;
}

export async function renderReportsView(state, dom) {
  const tab = state.reportTab === 'reports' ? 'reports' : 'calendar';
  const cat = state.reportCategory || 'all';

  const [subjects, chapters, topics, errors, sessions] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors'),
    getAll('sessions')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const topMap = Object.fromEntries(topics.map((t) => [t.id, t]));

  const inCat = (subId) => {
    if (cat === 'all') return true;
    return subjectCategory(subMap[subId]) === cat;
  };

  const scopedSubs = subjects.filter((s) => cat === 'all' || subjectCategory(s) === cat);
  const scopedChs = chapters.filter((c) => inCat(c.subjectId));
  const scopedTopics = topics.filter((t) => inCat(t.subjectId));
  const scopedErrors = errors.filter((e) => inCat(e.subjectId));
  const scopedSessions = sessions.filter((s) => inCat(s.subjectId));

  dom.elBack.classList.remove('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = tab === 'calendar' ? 'Session Calendar' : 'Progress Reports';
  dom.elSub.textContent = cat === 'all' ? 'All Sections' : (cat === 'personal' ? 'Personal Tracks' : 'Academics');

  let html = `
    <div class="pill-row">
      <button type="button" class="filter-pill ${tab === 'calendar' ? 'active' : ''}" data-rep-tab="calendar">Calendar</button>
      <button type="button" class="filter-pill ${tab === 'reports' ? 'active' : ''}" data-rep-tab="reports">Reports (W / M / Y)</button>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${cat === 'all' ? 'active' : ''}" data-rep-cat="all">All</button>
      <button type="button" class="filter-pill ${cat === 'academics' ? 'active' : ''}" data-rep-cat="academics">Academics</button>
      <button type="button" class="filter-pill ${cat === 'personal' ? 'active' : ''}" data-rep-cat="personal">Personal</button>
    </div>
  `;

  if (tab === 'calendar') {
    html += buildCalendarHtml(state, scopedSessions, subMap, chMap, topMap);
  } else {
    html += buildReportsHtml(state, scopedSubs, scopedChs, scopedTopics, scopedErrors, scopedSessions, subMap, chMap);
  }

  dom.elMain.innerHTML = html;
}

function buildCalendarHtml(state, scopedSessions, subMap, chMap, topMap) {
  const now = new Date();
  const todayKey = toLocalDateKey(now.getTime());

  if (typeof state.reportCalYear !== 'number' || typeof state.reportCalMonth !== 'number') {
    state.reportCalYear = now.getFullYear();
    state.reportCalMonth = now.getMonth();
  }
  if (!state.reportSelectedDate) {
    state.reportSelectedDate = todayKey;
  }

  const year = state.reportCalYear;
  const month = state.reportCalMonth;
  const monthStart = new Date(year, month, 1, 0, 0, 0, 0).getTime();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthEnd = new Date(year, month, daysInMonth, 23, 59, 59, 999).getTime();

  const byDay = {};
  const monthSessions = [];
  for (const s of scopedSessions) {
    if (!s.createdAt) continue;
    const key = toLocalDateKey(s.createdAt);
    if (!byDay[key]) byDay[key] = [];
    byDay[key].push(s);
    if (s.createdAt >= monthStart && s.createdAt <= monthEnd) {
      monthSessions.push(s);
    }
  }

  const monthCounts = summarizeOutcomes(monthSessions);
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();
  const isFutureMonth = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth());
  const elapsedDays = isFutureMonth ? 0 : (isCurrentMonth ? now.getDate() : daysInMonth);
  const totalMins = monthCounts.totalSec / 60;
  const dailyAvg = elapsedDays > 0 ? totalMins / elapsedDays : 0;
  const weeklyAvg = elapsedDays > 0
    ? (elapsedDays >= 7 ? totalMins / (elapsedDays / 7) : totalMins)
    : 0;

  const firstOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  let cellsHtml = '';
  for (let i = 0; i < firstOffset; i++) {
    cellsHtml += `<div class="cal-cell empty"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const daySess = byDay[key] || [];
    const c = summarizeOutcomes(daySess);
    const mins = Math.round(c.totalSec / 60);
    const isToday = key === todayKey;
    const isSel = key === state.reportSelectedDate;

    cellsHtml += `
      <button type="button" class="cal-cell ${daySess.length ? 'has-data' : ''} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" data-cal-day="${esc(key)}">
        <span class="cal-num">${day}</span>
        ${daySess.length ? `
          <span class="cal-mins">${mins > 0 ? `${mins}m` : '&lt;1m'}</span>
          <span class="cal-dots">
            ${c.clean ? '<i class="cal-dot clean"></i>' : ''}
            ${c.breakthrough ? '<i class="cal-dot breakthrough"></i>' : ''}
            ${c.stuck ? '<i class="cal-dot stuck"></i>' : ''}
          </span>
        ` : ''}
      </button>
    `;
  }

  const selectedSessions = (byDay[state.reportSelectedDate] || [])
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const selCounts = summarizeOutcomes(selectedSessions);
  const selParts = state.reportSelectedDate.split('-').map(Number);
  const selDateLabel = selParts.length === 3
    ? new Date(selParts[0], selParts[1] - 1, selParts[2]).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    : state.reportSelectedDate;

  let html = `
    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${esc(formatDurationShort(monthCounts.totalSec))}</div>
        <div class="stat-label">Month Total</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${esc(formatMinutesShort(dailyAvg))}</div>
        <div class="stat-label">Daily Avg</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${esc(formatMinutesShort(weeklyAvg))}</div>
        <div class="stat-label">Weekly Avg</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div class="cal-nav">
        <button type="button" class="btn-ghost-sm" data-cal-nav="-1">&larr; Prev</button>
        <div class="cal-month-title">${esc(MONTH_NAMES[month])} ${year}</div>
        <div style="display:flex; gap:6px;">
          ${!isCurrentMonth || state.reportSelectedDate !== todayKey ? '<button type="button" class="btn-ghost-sm" data-cal-today="1">Today</button>' : ''}
          <button type="button" class="btn-ghost-sm" data-cal-nav="1">Next &rarr;</button>
        </div>
      </div>

      <div class="cal-weekdays">
        ${WEEKDAYS.map((w) => `<div>${w}</div>`).join('')}
      </div>
      <div class="cal-grid">
        ${cellsHtml}
      </div>

      <div class="outcome-legend" style="margin-top:12px; padding-top:10px; border-top:1px solid var(--border);">
        <span><i class="cal-dot clean"></i>Clean (${monthCounts.clean})</span>
        <span><i class="cal-dot breakthrough"></i>Breakthrough (${monthCounts.breakthrough})</span>
        <span><i class="cal-dot stuck"></i>Stuck (${monthCounts.stuck})</span>
      </div>
    </div>

    <div class="section-label">${esc(selDateLabel)} · ${selectedSessions.length} session${selectedSessions.length === 1 ? '' : 's'} (${esc(formatDurationShort(selCounts.totalSec))})</div>
  `;

  if (selectedSessions.length === 0) {
    html += `
      <div class="card">
        <p class="card-meta" style="margin:0;">No study sessions logged on this date.</p>
      </div>
    `;
  } else {
    html += `<div class="card-list">`;
    for (const s of selectedSessions) {
      const subName = subMap[s.subjectId]?.name || 'Subject';
      const chName = chMap[s.chapterId]?.name || 'Chapter';
      const topName = topMap[s.topicId]?.name || 'Topic';
      const pCode = s.pillarKey === 'custom' ? 'LIST' : (s.pillarKey || 'p1').toUpperCase();
      const outLabel = OUTCOME_LABELS[s.outcome] || 'Clean Execution';
      const outCls = s.outcome === 'stuck' ? 'badge-danger' : s.outcome === 'breakthrough' ? 'badge-warn' : 'badge-success';
      const timeStr = s.createdAt ? new Date(s.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';

      html += `
        <div class="card">
          <div class="card-top">
            <div style="min-width:0;">
              <div class="card-meta" style="margin:0 0 4px;">${esc(subName)} · ${esc(chName)}${timeStr ? ` · ${esc(timeStr)}` : ''}</div>
              <h3 class="card-title">${esc(topName)}</h3>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              ${topMap[s.topicId] ? `<button type="button" class="btn-ghost-sm" data-rep-open-topic="${esc(s.topicId)}" data-rep-sub="${esc(s.subjectId)}" data-rep-ch="${esc(s.chapterId)}">Open</button>` : ''}
              <button type="button" class="btn-ghost-sm danger" data-del-session="${esc(s.id)}">Delete</button>
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-top:8px;">
            <span class="badge">${esc(pCode)}</span>
            <span class="badge ${outCls}">${esc(outLabel)}</span>
            <span class="card-meta" style="margin:0;">${esc(formatClock(s.durationSec || 0))}</span>
            ${s.wordCap > 0 ? `<span class="card-meta" style="margin:0;">· ${s.wordCount || 0}/${s.wordCap} words</span>` : ''}
          </div>
          ${s.goal ? `<p class="card-meta" style="margin:6px 0 0;">Target: ${esc(s.goal)}</p>` : ''}
          ${s.note ? `<div class="err-subtext" style="margin-top:6px;">${esc(s.note)}</div>` : ''}
        </div>
      `;
    }
    html += `</div>`;
  }

  return html;
}

function buildReportsHtml(state, scopedSubs, scopedChs, scopedTopics, scopedErrors, scopedSessions, subMap, chMap) {
  const period = ['weekly', 'monthly', 'yearly'].includes(state.reportPeriod) ? state.reportPeriod : 'weekly';
  const offset = typeof state.reportOffset === 'number' ? state.reportOffset : 0;
  const range = getPeriodRange(period, offset);

  const periodSessions = scopedSessions.filter((s) => s.createdAt && s.createdAt >= range.startMs && s.createdAt <= range.endMs);
  const counts = summarizeOutcomes(periodSessions);
  const totalMins = counts.totalSec / 60;
  const dailyAvg = range.elapsedDays > 0 ? totalMins / range.elapsedDays : 0;
  const weeklyAvg = range.elapsedDays > 0
    ? (range.elapsedDays >= 7 ? totalMins / (range.elapsedDays / 7) : totalMins)
    : 0;

  // Time per pillar
  const pillarOrder = ['p1', 'p2', 'p3', 'p4', 'p5', 'custom'];
  const pillarLabels = { p1: 'P1 · Foundation', p2: 'P2 · Application', p3: 'P3 · Struggle', p4: 'P4 · Spaced Review', p5: 'P5 · Synthesis', custom: 'Custom Milestones' };
  const pillarSec = { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, custom: 0 };
  for (const s of periodSessions) {
    const key = pillarSec[s.pillarKey] !== undefined ? s.pillarKey : 'custom';
    pillarSec[key] += s.durationSec || 0;
  }

  // Syllabus delta gained in this period via checkDates & masteredAt
  const errCountsByTopic = {};
  for (const e of scopedErrors) {
    if (!e.archived) errCountsByTopic[e.topicId] = (errCountsByTopic[e.topicId] || 0) + 1;
  }

  let totalChecksGained = 0;
  let totalTopicFracGained = 0;
  let topicsMasteredInPeriod = 0;
  let coreClearedInPeriod = 0;

  const subDelta = {};
  const chDelta = {};

  for (const t of scopedTopics) {
    const sub = subMap[t.subjectId];
    if (!sub) continue;
    const ev = getTopicEvaluation(t, sub.mode, errCountsByTopic[t.id] || 0);
    const allTasks = ev.stages.flatMap((st) => st.tasks || []);
    const cd = t.checkDates || {};
    let gainedHere = 0;
    for (const task of allTasks) {
      const ts = cd[task.id];
      if (t.checks?.[task.id] && ts && ts >= range.startMs && ts <= range.endMs) {
        gainedHere++;
      }
    }
    const frac = allTasks.length > 0 ? gainedHere / allTasks.length : 0;
    const masteredNow = !!(t.masteredAt && t.masteredAt >= range.startMs && t.masteredAt <= range.endMs);
    const coreNow = !!(t.coreClearedAt && t.coreClearedAt >= range.startMs && t.coreClearedAt <= range.endMs);

    totalChecksGained += gainedHere;
    totalTopicFracGained += frac;
    if (masteredNow) topicsMasteredInPeriod++;
    if (coreNow) coreClearedInPeriod++;

    if (!subDelta[t.subjectId]) subDelta[t.subjectId] = { topics: 0, frac: 0, checks: 0, mastered: 0, sec: 0 };
    subDelta[t.subjectId].topics++;
    subDelta[t.subjectId].frac += frac;
    subDelta[t.subjectId].checks += gainedHere;
    if (masteredNow) subDelta[t.subjectId].mastered++;

    if (!chDelta[t.chapterId]) chDelta[t.chapterId] = { chapterId: t.chapterId, subjectId: t.subjectId, topics: 0, frac: 0, checks: 0, mastered: 0 };
    chDelta[t.chapterId].topics++;
    chDelta[t.chapterId].frac += frac;
    chDelta[t.chapterId].checks += gainedHere;
    if (masteredNow) chDelta[t.chapterId].mastered++;
  }

  for (const s of periodSessions) {
    if (!subDelta[s.subjectId]) subDelta[s.subjectId] = { topics: 0, frac: 0, checks: 0, mastered: 0, sec: 0 };
    subDelta[s.subjectId].sec += s.durationSec || 0;
  }

  const overallSyllabusPctGained = scopedTopics.length > 0
    ? Math.round((totalTopicFracGained / scopedTopics.length) * 1000) / 10
    : 0;

  const errsLoggedInPeriod = scopedErrors.filter((e) => e.createdAt && e.createdAt >= range.startMs && e.createdAt <= range.endMs).length;
  const errsRetiredInPeriod = scopedErrors.filter((e) => e.retiredAt && e.retiredAt >= range.startMs && e.retiredAt <= range.endMs).length;

  const subRows = scopedSubs
    .map((sub) => {
      const d = subDelta[sub.id] || { topics: 0, frac: 0, checks: 0, mastered: 0, sec: 0 };
      const pctGain = d.topics > 0 ? Math.round((d.frac / d.topics) * 1000) / 10 : 0;
      return { sub, ...d, pctGain };
    })
    .filter((r) => r.checks > 0 || r.sec > 0 || r.mastered > 0)
    .sort((a, b) => b.pctGain - a.pctGain || b.sec - a.sec);

  const chRows = Object.values(chDelta)
    .filter((c) => c.checks > 0 || c.mastered > 0)
    .map((c) => ({
      ...c,
      ch: chMap[c.chapterId],
      sub: subMap[c.subjectId],
      pctGain: c.topics > 0 ? Math.round((c.frac / c.topics) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.pctGain - a.pctGain || b.checks - a.checks)
    .slice(0, 10);

  let html = `
    <div class="pill-row">
      <button type="button" class="filter-pill ${period === 'weekly' ? 'active' : ''}" data-rep-period="weekly">Weekly</button>
      <button type="button" class="filter-pill ${period === 'monthly' ? 'active' : ''}" data-rep-period="monthly">Monthly</button>
      <button type="button" class="filter-pill ${period === 'yearly' ? 'active' : ''}" data-rep-period="yearly">Yearly</button>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div class="cal-nav" style="margin-bottom:0;">
        <button type="button" class="btn-ghost-sm" data-rep-offset="-1">&larr; Prev</button>
        <div style="text-align:center;">
          <div class="cal-month-title">${esc(range.label)}</div>
          <div class="card-meta" style="margin:2px 0 0;">${esc(range.subLabel)}</div>
        </div>
        <div style="display:flex; gap:6px;">
          ${offset !== 0 ? '<button type="button" class="btn-ghost-sm" data-rep-offset-reset="1">Now</button>' : ''}
          <button type="button" class="btn-ghost-sm" data-rep-offset="1">Next &rarr;</button>
        </div>
      </div>
    </div>

    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${esc(formatDurationShort(counts.totalSec))}</div>
        <div class="stat-label">Study Time</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${esc(formatMinutesShort(dailyAvg))}</div>
        <div class="stat-label">Daily Avg</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">+${overallSyllabusPctGained}%</div>
        <div class="stat-label">Syllabus Gain</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <div class="card-top" style="margin-bottom:6px;">
        <h3 class="card-title">Session Execution Quality (${periodSessions.length})</h3>
        ${period !== 'weekly' ? `<span class="badge">~${esc(formatMinutesShort(weeklyAvg))}/wk</span>` : ''}
      </div>
      ${renderOutcomeBar(counts)}
    </div>

    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title" style="margin-bottom:10px;">Time by Pillar</h3>
      ${counts.totalSec === 0 ? '<p class="card-meta" style="margin:0;">No timed sessions recorded in this period.</p>' : `
        <div class="pillar-bar-list">
          ${pillarOrder.map((key) => {
            const sec = pillarSec[key];
            if (sec <= 0 && key === 'custom') return '';
            const pct = counts.totalSec > 0 ? Math.round((sec / counts.totalSec) * 100) : 0;
            return `
              <div class="pillar-bar-row">
                <div class="pillar-bar-top">
                  <span>${esc(pillarLabels[key])}</span>
                  <span><strong>${esc(formatDurationShort(sec))}</strong> (${pct}%)</span>
                </div>
                <div class="progress-track" style="margin-top:4px;">
                  <div class="progress-fill ${key === 'p3' || key === 'p5' ? 'complete' : ''}" style="width:${pct}%"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>

    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title" style="margin-bottom:8px;">Milestones & Error Throughput</h3>
      <div class="stats-strip" style="margin-bottom:0;">
        <div class="stat-box">
          <div class="stat-value">${totalChecksGained}</div>
          <div class="stat-label">Tasks Ticked</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${topicsMasteredInPeriod}</div>
          <div class="stat-label">Mastered</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${errsRetiredInPeriod}/${errsLoggedInPeriod}</div>
          <div class="stat-label">Err Ret / Log</div>
        </div>
      </div>
      ${coreClearedInPeriod > 0 ? `<p class="card-meta" style="margin:10px 0 0;"><strong>${coreClearedInPeriod}</strong> topic${coreClearedInPeriod === 1 ? '' : 's'} cleared P1–P3 core gates in this period.</p>` : ''}
    </div>
  `;

  html += `<div class="section-label">Subject Breakdown (${subRows.length})</div>`;
  if (subRows.length === 0) {
    html += `<div class="card" style="margin-bottom:14px;"><p class="card-meta" style="margin:0;">No syllabus checks or study sessions logged in this period.</p></div>`;
  } else {
    html += `<div class="card-list" style="margin-bottom:14px;">`;
    for (const row of subRows) {
      html += `
        <div class="card">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(row.sub.name)}</h3>
              <p class="card-meta">${esc(formatDurationShort(row.sec))} · ${row.checks} task${row.checks === 1 ? '' : 's'} ticked${row.mastered ? ` · ${row.mastered} mastered` : ''}</p>
            </div>
            <span class="badge ${row.pctGain > 0 ? 'badge-success' : ''}">+${row.pctGain}%</span>
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  if (chRows.length > 0) {
    html += `<div class="section-label">Top Chapter Gains (${chRows.length})</div><div class="card-list">`;
    for (const row of chRows) {
      html += `
        <div class="card card-clickable" data-rep-open-chapter="${esc(row.chapterId)}" data-rep-sub="${esc(row.subjectId)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(row.ch?.name || 'Chapter')}</h3>
              <p class="card-meta">${esc(row.sub?.name || 'Subject')} · ${row.checks} check${row.checks === 1 ? '' : 's'}${row.mastered ? ` · ${row.mastered} mastered` : ''}</p>
            </div>
            <span class="badge badge-success">+${row.pctGain}%</span>
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  return html;
}

// ---------- EXAM TRIAGE MODE ----------

function evaluateTopicTriage(topic, sub, ch, topicErrs, topicSess) {
  const activeErrs = topicErrs.filter((e) => !e.archived);
  const activeErrCount = activeErrs.length;
  const totalRelapses = activeErrs.reduce((sum, e) => sum + (e.relapseCount || 0), 0);
  const ev = getTopicEvaluation(topic, sub.mode, activeErrCount);

  const r = getRetrievability(topic.fsrs);
  const rPct = r !== null ? Math.round(r * 100) : null;

  const latestSess = topicSess.length
    ? [...topicSess].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0]
    : null;
  const lastStuck = latestSess?.outcome === 'stuck';

  let score = rPct !== null ? (ev.pct * 0.65 + rPct * 0.35) : ev.pct;
  const errPenalty = Math.min(35, activeErrCount * 10 + totalRelapses * 8);
  score -= errPenalty;
  if (lastStuck) score -= 10;
  score = Math.max(0, Math.min(100, Math.round(score)));

  let tier = 'moderate';
  if (score < 50 || totalRelapses >= 2 || (rPct !== null && rPct < 60)) {
    tier = 'weak';
  } else if (score >= 80 && activeErrCount === 0 && (rPct === null || rPct >= 75) && !lastStuck) {
    tier = 'strong';
  }

  const reasons = [];
  reasons.push(`${ev.pct}% syllabus`);
  if (rPct !== null) reasons.push(`${rPct}% retention`);
  if (activeErrCount > 0) reasons.push(`${activeErrCount} active err${activeErrCount === 1 ? '' : 's'}`);
  if (totalRelapses > 0) reasons.push(`${totalRelapses} relapse${totalRelapses === 1 ? '' : 's'}`);
  if (lastStuck) reasons.push('last session stuck');

  return {
    topic,
    sub,
    ch,
    ev,
    score,
    tier,
    rPct,
    activeErrCount,
    totalRelapses,
    lastStuck,
    reasons
  };
}

export async function renderTriageView(state, dom) {
  const cat = state.triageCategory || 'academics';
  const level = state.triageLevel === 'topics' ? 'topics' : 'chapters';
  const tierFilter = state.triageTier || 'all';

  const [subjects, chapters, topics, errors, sessions] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors'),
    getAll('sessions')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));

  const catSubs = subjects.filter((s) => cat === 'all' || subjectCategory(s) === cat);
  const catSubIds = new Set(catSubs.map((s) => s.id));
  const subFilter = (state.triageSubject && state.triageSubject !== 'all' && catSubIds.has(state.triageSubject))
    ? state.triageSubject
    : 'all';
  state.triageSubject = subFilter;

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

  const scopedTopics = topics.filter((t) => catSubIds.has(t.subjectId) && (subFilter === 'all' || t.subjectId === subFilter));
  const topicEvals = scopedTopics
    .filter((t) => subMap[t.subjectId])
    .map((t) => evaluateTopicTriage(t, subMap[t.subjectId], chMap[t.chapterId], errsByTopic[t.id] || [], sessByTopic[t.id] || []));

  const scopedChs = chapters.filter((c) => catSubIds.has(c.subjectId) && (subFilter === 'all' || c.subjectId === subFilter));
  const chapterEvals = scopedChs
    .filter((c) => subMap[c.subjectId])
    .map((ch) => {
      const sub = subMap[ch.subjectId];
      const chTopics = topicEvals.filter((x) => x.topic.chapterId === ch.id);
      if (chTopics.length === 0) {
        return {
          ch,
          sub,
          score: 0,
          tier: 'weak',
          topicCount: 0,
          weakCount: 0,
          activeErrCount: 0,
          totalRelapses: 0,
          reasons: ['No topics added yet']
        };
      }
      const avgScore = Math.round(chTopics.reduce((sum, x) => sum + x.score, 0) / chTopics.length);
      const weakCount = chTopics.filter((x) => x.tier === 'weak').length;
      const activeErrCount = chTopics.reduce((sum, x) => sum + x.activeErrCount, 0);
      const totalRelapses = chTopics.reduce((sum, x) => sum + x.totalRelapses, 0);
      const rVals = chTopics.map((x) => x.rPct).filter((v) => v !== null);
      const avgR = rVals.length ? Math.round(rVals.reduce((a, b) => a + b, 0) / rVals.length) : null;

      let tier = 'moderate';
      if (avgScore < 50 || weakCount >= Math.ceil(chTopics.length / 2)) {
        tier = 'weak';
      } else if (avgScore >= 80 && weakCount === 0 && activeErrCount === 0) {
        tier = 'strong';
      }

      const reasons = [`${chTopics.length} topic${chTopics.length === 1 ? '' : 's'}`];
      if (weakCount > 0) reasons.push(`${weakCount} weak`);
      if (avgR !== null) reasons.push(`${avgR}% avg R`);
      if (activeErrCount > 0) reasons.push(`${activeErrCount} active err${activeErrCount === 1 ? '' : 's'}`);
      if (totalRelapses > 0) reasons.push(`${totalRelapses} relapse${totalRelapses === 1 ? '' : 's'}`);
      if (ch.compressionDone) reasons.push('Sheet done');

      return {
        ch,
        sub,
        score: avgScore,
        tier,
        topicCount: chTopics.length,
        weakCount,
        activeErrCount,
        totalRelapses,
        reasons
      };
    });

  const activeItems = level === 'topics' ? topicEvals : chapterEvals;
  const weakItems = activeItems.filter((x) => x.tier === 'weak');
  const modItems = activeItems.filter((x) => x.tier === 'moderate');
  const strongItems = activeItems.filter((x) => x.tier === 'strong');

  const filtered = (tierFilter === 'all' ? activeItems : activeItems.filter((x) => x.tier === tierFilter))
    .slice()
    .sort((a, b) => a.score - b.score || b.activeErrCount - a.activeErrCount);

  dom.elBack.classList.remove('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = 'Exam Triage';
  dom.elSub.textContent = 'Weakest-First Readiness Audit';

  let html = `
    <div class="stats-strip">
      <div class="stat-box triage-stat-weak">
        <div class="stat-value">${weakItems.length}</div>
        <div class="stat-label">Weak</div>
      </div>
      <div class="stat-box triage-stat-mod">
        <div class="stat-value">${modItems.length}</div>
        <div class="stat-label">Moderate</div>
      </div>
      <div class="stat-box triage-stat-strong">
        <div class="stat-value">${strongItems.length}</div>
        <div class="stat-label">Strong</div>
      </div>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${cat === 'academics' ? 'active' : ''}" data-tri-cat="academics">Academics</button>
      <button type="button" class="filter-pill ${cat === 'personal' ? 'active' : ''}" data-tri-cat="personal">Personal</button>
      <button type="button" class="filter-pill ${cat === 'all' ? 'active' : ''}" data-tri-cat="all">All</button>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${level === 'chapters' ? 'active' : ''}" data-tri-level="chapters">By Chapter (${chapterEvals.length})</button>
      <button type="button" class="filter-pill ${level === 'topics' ? 'active' : ''}" data-tri-level="topics">By Topic (${topicEvals.length})</button>
    </div>

    ${catSubs.length > 0 ? `
      <div class="field" style="margin-bottom:10px;">
        <select id="triage-subject-filter" class="select">
          <option value="all" ${subFilter === 'all' ? 'selected' : ''}>All Subjects</option>
          ${catSubs.map((s) => `<option value="${esc(s.id)}" ${subFilter === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
    ` : ''}

    <div class="pill-row">
      <button type="button" class="filter-pill ${tierFilter === 'all' ? 'active' : ''}" data-tri-tier="all">All (${activeItems.length})</button>
      <button type="button" class="filter-pill ${tierFilter === 'weak' ? 'active' : ''}" data-tri-tier="weak">Weak (${weakItems.length})</button>
      <button type="button" class="filter-pill ${tierFilter === 'moderate' ? 'active' : ''}" data-tri-tier="moderate">Moderate (${modItems.length})</button>
      <button type="button" class="filter-pill ${tierFilter === 'strong' ? 'active' : ''}" data-tri-tier="strong">Strong (${strongItems.length})</button>
    </div>
  `;

  if (filtered.length === 0) {
    html += `
      <div class="empty-state">
        <h2>Nothing in This Tier</h2>
        <p>${activeItems.length === 0
          ? 'Add subjects, chapters, and topics in your syllabus to populate Exam Triage.'
          : 'Switch tier filters above to inspect other readiness groups.'}</p>
      </div>
    `;
    dom.elMain.innerHTML = html;
    return;
  }

  html += `<div class="card-list">`;
  for (const item of filtered) {
    const tierBadge = item.tier === 'weak'
      ? '<span class="badge badge-danger">WEAK</span>'
      : item.tier === 'strong'
        ? '<span class="badge badge-success">STRONG</span>'
        : '<span class="badge badge-warn">MODERATE</span>';

    if (level === 'chapters') {
      html += `
        <div class="card card-clickable triage-card-${esc(item.tier)}" data-rep-open-chapter="${esc(item.ch.id)}" data-rep-sub="${esc(item.sub.id)}">
          <div class="card-top">
            <div style="min-width:0;">
              <div class="card-meta" style="margin:0 0 4px;">${esc(item.sub.name)} · ${esc(MODE_META[item.sub.mode]?.label || 'Conceptual')}</div>
              <h3 class="card-title">${esc(item.ch.name)}</h3>
              <p class="card-meta" style="margin-top:4px;">${esc(item.reasons.join(' · '))}</p>
            </div>
            <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex-shrink:0;">
              ${tierBadge}
              <span class="triage-score">${item.score}/100</span>
            </div>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${item.tier === 'strong' ? 'complete' : ''}" style="width:${item.score}%"></div>
          </div>
        </div>
      `;
    } else {
      html += `
        <div class="card card-clickable triage-card-${esc(item.tier)}" data-rep-open-topic="${esc(item.topic.id)}" data-rep-sub="${esc(item.sub.id)}" data-rep-ch="${esc(item.topic.chapterId)}">
          <div class="card-top">
            <div style="min-width:0;">
              <div class="card-meta" style="margin:0 0 4px;">${esc(item.sub.name)} · ${esc(item.ch?.name || 'Chapter')}</div>
              <h3 class="card-title">${esc(item.topic.name)}</h3>
              <p class="card-meta" style="margin-top:4px;">${esc(item.reasons.join(' · '))}</p>
            </div>
            <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex-shrink:0;">
              ${tierBadge}
              <span class="triage-score">${item.score}/100</span>
            </div>
          </div>
          <div class="progress-track" style="margin-bottom:10px;">
            <div class="progress-fill ${item.tier === 'strong' ? 'complete' : ''}" style="width:${item.score}%"></div>
          </div>
          <div style="display:flex; justify-content:flex-end;">
            <button type="button" class="btn-ghost-sm" data-start-session="${esc(item.topic.id)}">Run Session</button>
          </div>
        </div>
      `;
    }
  }
  html += `</div>`;

  dom.elMain.innerHTML = html;
}

export function handleReportsChange(e, state, render) {
  if (e.target.id === 'triage-subject-filter') {
    state.triageSubject = e.target.value;
    render();
    return true;
  }
  return false;
}

export function handleReportsClick(e, state, render) {
  if (e.target.closest('[data-start-session], [data-del-session], [data-locked-msg]')) {
    return false;
  }

  const subViewBtn = e.target.closest('[data-open-subview]');
  if (subViewBtn) {
    state.returnContext = null;
    state.syllabusSubView = subViewBtn.dataset.openSubview;
    render();
    return true;
  }

  const repTab = e.target.closest('[data-rep-tab]');
  if (repTab) {
    state.reportTab = repTab.dataset.repTab;
    render();
    return true;
  }

  const repCat = e.target.closest('[data-rep-cat]');
  if (repCat) {
    state.reportCategory = repCat.dataset.repCat;
    render();
    return true;
  }

  const calNav = e.target.closest('[data-cal-nav]');
  if (calNav) {
    const delta = Number(calNav.dataset.calNav);
    const d = new Date(state.reportCalYear, state.reportCalMonth + delta, 1);
    state.reportCalYear = d.getFullYear();
    state.reportCalMonth = d.getMonth();
    state.reportSelectedDate = toLocalDateKey(d.getTime());
    render();
    return true;
  }

  if (e.target.closest('[data-cal-today]')) {
    const now = new Date();
    state.reportCalYear = now.getFullYear();
    state.reportCalMonth = now.getMonth();
    state.reportSelectedDate = toLocalDateKey(now.getTime());
    render();
    return true;
  }

  const calDay = e.target.closest('[data-cal-day]');
  if (calDay) {
    state.reportSelectedDate = calDay.dataset.calDay;
    render();
    return true;
  }

  const repPeriod = e.target.closest('[data-rep-period]');
  if (repPeriod) {
    state.reportPeriod = repPeriod.dataset.repPeriod;
    state.reportOffset = 0;
    render();
    return true;
  }

  const repOffset = e.target.closest('[data-rep-offset]');
  if (repOffset) {
    state.reportOffset = (state.reportOffset || 0) + Number(repOffset.dataset.repOffset);
    render();
    return true;
  }

  if (e.target.closest('[data-rep-offset-reset]')) {
    state.reportOffset = 0;
    render();
    return true;
  }

  const triCat = e.target.closest('[data-tri-cat]');
  if (triCat) {
    state.triageCategory = triCat.dataset.triCat;
    state.triageSubject = 'all';
    render();
    return true;
  }

  const triLevel = e.target.closest('[data-tri-level]');
  if (triLevel) {
    state.triageLevel = triLevel.dataset.triLevel;
    render();
    return true;
  }

  const triTier = e.target.closest('[data-tri-tier]');
  if (triTier) {
    state.triageTier = triTier.dataset.triTier;
    render();
    return true;
  }

  const openTop = e.target.closest('[data-rep-open-topic]');
  if (openTop) {
    state.returnContext = state.syllabusSubView
      ? { subView: state.syllabusSubView, kind: 'topic', topicId: openTop.dataset.repOpenTopic }
      : null;
    state.syllabusSubView = null;
    state.tab = 'syllabus';
    state.subjectId = openTop.dataset.repSub;
    state.chapterId = openTop.dataset.repCh;
    state.topicId = openTop.dataset.repOpenTopic;
    render();
    return true;
  }

  const openCh = e.target.closest('[data-rep-open-chapter]');
  if (openCh) {
    state.returnContext = state.syllabusSubView
      ? { subView: state.syllabusSubView, kind: 'chapter', chapterId: openCh.dataset.repOpenChapter }
      : null;
    state.syllabusSubView = null;
    state.tab = 'syllabus';
    state.subjectId = openCh.dataset.repSub;
    state.chapterId = openCh.dataset.repOpenChapter;
    state.topicId = null;
    render();
    return true;
  }

  return false;
}
