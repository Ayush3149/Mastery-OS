import { getAll, getOne, getByIndex, putOne, getStorageInfo } from './db.js';
import { MODE_META, getPillar4LockInfo, getTopicEvaluation } from './pillars.js';
import { renderErrorsView } from './errors.js';
import { renderSessionRunner, renderTopicSessionsBlock, stopSessionTicker } from './sessions.js';
import { renderTopicNotesCard, renderChapterSheetCard } from './notes.js';
import { renderReviewView } from './review.js';
import { renderReportsView, renderTriageView } from './reports.js';
import { renderExamPlannerView } from './exams.js';
import { renderAISettingsCard, renderFinderBadge } from './ai.js';
import { isCardDue, getRetrievability } from './fsrs.js';

export function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function subjectCategory(sub) {
  return sub?.category === 'personal' ? 'personal' : 'academics';
}

function activeErrorCountByTopic(errors) {
  const map = {};
  for (const e of errors) {
    if (!e.archived) map[e.topicId] = (map[e.topicId] || 0) + 1;
  }
  return map;
}

function buildStatsStrip(scopeType, scopeId, topics, subMap, errCounts) {
  let coreCleared = 0;
  let mastered = 0;
  for (const t of topics) {
    const mode = subMap[t.subjectId]?.mode || 'conceptual';
    const ev = getTopicEvaluation(t, mode, errCounts[t.id] || 0);
    if (ev.clearedCore) coreCleared++;
    if (ev.mastered) mastered++;
  }

  return `
    <div class="stats-strip">
      <button type="button" class="stat-box stat-btn" data-open-stat="all" data-stat-scope="${esc(scopeType)}" data-stat-id="${esc(scopeId)}">
        <div class="stat-value">${topics.length}</div>
        <div class="stat-label">Topics</div>
      </button>
      <button type="button" class="stat-box stat-btn" data-open-stat="core" data-stat-scope="${esc(scopeType)}" data-stat-id="${esc(scopeId)}">
        <div class="stat-value">${coreCleared}</div>
        <div class="stat-label">P1-P3 Ready</div>
      </button>
      <button type="button" class="stat-box stat-btn" data-open-stat="mastered" data-stat-scope="${esc(scopeType)}" data-stat-id="${esc(scopeId)}">
        <div class="stat-value">${mastered}</div>
        <div class="stat-label">Mastered</div>
      </button>
    </div>
  `;
}

export async function renderStatDrilldown(opts, openModal) {
  const [subjects, chapters, topics, errors] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const errCounts = activeErrorCountByTopic(errors);

  const isSubjectScope = opts.scopeType === 'subject';
  const scopedTopics = isSubjectScope
    ? topics.filter((t) => t.subjectId === opts.scopeId)
    : topics.filter((t) => subjectCategory(subMap[t.subjectId]) === opts.scopeId);

  const scopeTitle = isSubjectScope
    ? (subMap[opts.scopeId]?.name || 'Subject')
    : (opts.scopeId === 'personal' ? 'Personal' : 'Academics');

  const evaluated = scopedTopics.map((t) => {
    const mode = subMap[t.subjectId]?.mode || 'conceptual';
    return {
      topic: t,
      sub: subMap[t.subjectId],
      ch: chMap[t.chapterId],
      ev: getTopicEvaluation(t, mode, errCounts[t.id] || 0)
    };
  });

  const metricLabel = opts.metric === 'core'
    ? 'P1-P3 Ready'
    : opts.metric === 'mastered'
      ? 'Mastered'
      : 'All Topics';

  const isDoneFn = (x) => (opts.metric === 'core' ? x.ev.clearedCore : x.ev.mastered);
  const doneList = evaluated.filter(isDoneFn).sort((a, b) => b.ev.pct - a.ev.pct);
  const remList = evaluated.filter((x) => !isDoneFn(x)).sort((a, b) => b.ev.pct - a.ev.pct);

  const showToggle = opts.metric !== 'all';
  const activeFilter = opts.viewFilter === 'remaining' ? 'remaining' : 'done';
  const displayList = !showToggle
    ? evaluated.sort((a, b) => b.ev.pct - a.ev.pct)
    : (activeFilter === 'remaining' ? remList : doneList);

  let html = '';
  if (showToggle) {
    html += `
      <div class="pill-row">
        <button type="button" class="filter-pill ${activeFilter === 'done' ? 'active' : ''}" data-stat-filter="done">Done (${doneList.length})</button>
        <button type="button" class="filter-pill ${activeFilter === 'remaining' ? 'active' : ''}" data-stat-filter="remaining">Remaining (${remList.length})</button>
      </div>
    `;
  }

  if (displayList.length === 0) {
    const emptyMsg = !showToggle
      ? 'No topics added in this section yet.'
      : activeFilter === 'done'
        ? `No topics have cleared ${metricLabel} here yet.`
        : `Every topic here has cleared ${metricLabel}.`;
    html += `<div class="picker-empty">${esc(emptyMsg)}</div>`;
  } else {
    html += `<div class="drill-list">`;
    for (const item of displayList) {
      const meta = isSubjectScope
        ? (item.ch?.name || 'Chapter')
        : `${item.sub?.name || 'Subject'} · ${item.ch?.name || 'Chapter'}`;
      html += `
        <button type="button" class="drill-item" data-jump-topic="${esc(item.topic.id)}" data-jump-sub="${esc(item.topic.subjectId)}" data-jump-ch="${esc(item.topic.chapterId)}">
          <div style="min-width:0;">
            <div class="drill-item-title">${esc(item.topic.name)}</div>
            <div class="drill-item-meta">${esc(meta)}</div>
          </div>
          <span class="badge ${item.ev.mastered ? 'badge-success' : item.ev.clearedCore ? 'badge-warn' : ''}">${item.ev.pct}%</span>
        </button>
      `;
    }
    html += `</div>`;
  }

  openModal(`${scopeTitle} · ${metricLabel}`, html);
}

export async function renderView(state, dom) {
  dom.elNav.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.tab);
  });

  if (state.activeSession) {
    return renderSessionRunner(state, dom);
  }
  stopSessionTicker();

  if (state.tab === 'syllabus') {
    if (state.syllabusSubView === 'reports') return renderReportsView(state, dom);
    if (state.syllabusSubView === 'triage') {
      if (state.triageTab === 'planner') return renderExamPlannerView(state, dom);
      return renderTriageView(state, dom);
    }
    if (state.topicId) return renderTopicView(state, dom);
    if (state.chapterId) return renderChapterView(state, dom);
    if (state.subjectId) return renderSubjectView(state, dom);
    return renderSubjectsDashboard(state, dom);
  }
  if (state.tab === 'errors') return renderErrorsView(state, dom);
  if (state.tab === 'review') return renderReviewView(state, dom);
  if (state.tab === 'settings') return renderSettingsView(dom);
}

async function renderSubjectsDashboard(state, dom) {
  const cat = state.syllabusCategory === 'personal' ? 'personal' : 'academics';

  const [subjects, chapters, topics, errors] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors')
  ]);

  const acadSubs = subjects.filter((s) => subjectCategory(s) === 'academics');
  const persSubs = subjects.filter((s) => subjectCategory(s) === 'personal');
  const catSubs = cat === 'personal' ? persSubs : acadSubs;
  const catSubIds = new Set(catSubs.map((s) => s.id));
  const catTopics = topics.filter((t) => catSubIds.has(t.subjectId));

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const errCounts = activeErrorCountByTopic(errors);

  dom.elBack.classList.add('hidden');
  dom.elTitle.textContent = 'Mastery-OS';
  dom.elSub.textContent = `${cat === 'personal' ? 'Personal Tracks' : 'Academics'} · ${catSubs.length} subject${catSubs.length === 1 ? '' : 's'}`;
  dom.elAction.textContent = '+ Subject';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-subject';

  let html = `
    <div class="pill-row">
      <button type="button" class="filter-pill ${cat === 'academics' ? 'active' : ''}" data-syl-cat="academics">Academics (${acadSubs.length})</button>
      <button type="button" class="filter-pill ${cat === 'personal' ? 'active' : ''}" data-syl-cat="personal">Personal (${persSubs.length})</button>
    </div>
    ${buildStatsStrip('category', cat, catTopics, subMap, errCounts)}
    <div class="btn-row-2" style="margin-bottom:8px;">
      <button type="button" class="btn dash-tool-btn" data-open-subview="reports">Calendar & Reports</button>
      <button type="button" class="btn dash-tool-btn" data-open-subview="triage">Exam Triage</button>
    </div>
    <div style="margin-bottom:14px;">
      <button type="button" class="btn ai-import-cta" data-open-ai-syllabus="1">AI Import Syllabus (PDF / CBSE)</button>
    </div>
  `;

  if (catSubs.length === 0) {
    html += `
      <div class="empty-state">
        <h2>${cat === 'personal' ? 'No Personal Tracks Yet' : 'Your Academic Syllabus is Empty'}</h2>
        <p>${cat === 'personal'
          ? 'Add independent tracks like Russian, coding projects, or reading with either a 5-Pillar mode or Custom milestones.'
          : 'Add your school subjects manually, import directly from an official CBSE / NCERT PDF with AI, or load a starter layout.'}</p>
        <div class="stack-btns">
          <button class="btn btn-primary" data-click="open-add-subject">+ Add ${cat === 'personal' ? 'Personal Track' : 'Academic Subject'}</button>
          ${cat === 'academics' ? '<button class="btn" data-click="load-starter">Load Starter Syllabus (PCM + CS + English)</button>' : ''}
        </div>
      </div>
    `;
  } else {
    const sectionHeading = `${cat === 'personal' ? 'Personal' : 'Academics'} · ${catSubs.length} Subject${catSubs.length === 1 ? '' : 's'}`;
    html += `<div class="section-label">${sectionHeading}</div><div class="card-list">`;
    for (const sub of catSubs) {
      const subChs = chapters.filter((c) => c.subjectId === sub.id);
      const subTops = topics.filter((t) => t.subjectId === sub.id);
      const avgPct = subTops.length
        ? Math.round(subTops.reduce((sum, t) => sum + getTopicEvaluation(t, sub.mode, errCounts[t.id] || 0).pct, 0) / subTops.length)
        : 0;
      const modeLabel = MODE_META[sub.mode]?.label || 'Conceptual';

      html += `
        <div class="card card-clickable" data-open-subject="${esc(sub.id)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(sub.name)}</h3>
              <p class="card-meta">${subChs.length} chapter${subChs.length === 1 ? '' : 's'} · ${subTops.length} topic${subTops.length === 1 ? '' : 's'} · ${avgPct}%</p>
            </div>
            <span class="badge badge-${esc(sub.mode)}">${esc(modeLabel)}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${avgPct === 100 ? 'complete' : ''}" style="width:${avgPct}%"></div>
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }
  dom.elMain.innerHTML = html;
}

async function renderSubjectView(state, dom) {
  const subject = await getOne('subjects', state.subjectId);
  if (!subject) {
    state.subjectId = null;
    return renderSubjectsDashboard(state, dom);
  }

  const [chapters, topics, errors] = await Promise.all([
    getByIndex('chapters', 'by_subject', subject.id),
    getByIndex('topics', 'by_subject', subject.id),
    getAll('errors')
  ]);
  const errCounts = activeErrorCountByTopic(errors);
  const subMap = { [subject.id]: subject };
  const cat = subjectCategory(subject);

  dom.elBack.classList.remove('hidden');
  dom.elTitle.textContent = subject.name;
  dom.elSub.textContent = `${cat === 'personal' ? 'Personal' : 'Academics'} · ${MODE_META[subject.mode]?.label || 'Conceptual'} Mode`;
  dom.elAction.textContent = '+ Chapter';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-chapter';

  let html = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:12px;">
      <span class="badge badge-${esc(subject.mode)}">${esc(MODE_META[subject.mode]?.label || 'Conceptual')} Mode</span>
      <div class="topic-actions">
        <button class="btn-ghost-sm" data-toggle-sub-cat="${esc(subject.id)}">Move to ${cat === 'personal' ? 'Academics' : 'Personal'}</button>
        <button class="btn-ghost-sm danger" data-delete-subject="${esc(subject.id)}">Delete</button>
      </div>
    </div>
    ${buildStatsStrip('subject', subject.id, topics, subMap, errCounts)}
    <div style="margin-bottom:14px;">
      <button type="button" class="btn ai-import-cta" data-open-ai-syllabus-sub="${esc(subject.id)}">AI Import Chapter / Syllabus (PDF)</button>
    </div>
  `;

  if (chapters.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Chapters Yet</h2>
        <p>Add chapters manually or upload a chapter / CBSE syllabus PDF above to extract chapters and topics automatically.</p>
        <button class="btn btn-primary" data-click="open-add-chapter">+ Add Chapter</button>
      </div>
    `;
  } else {
    html += `<div class="section-label">Chapters (${chapters.length})</div><div class="card-list">`;
    for (const ch of chapters) {
      const chTops = topics.filter((t) => t.chapterId === ch.id);
      const evals = chTops.map((t) => getTopicEvaluation(t, subject.mode, errCounts[t.id] || 0));
      const pct = evals.length ? Math.round(evals.reduce((a, e) => a + e.pct, 0) / evals.length) : 0;
      const ready = subject.mode !== 'custom' && evals.length > 0 && evals.every((e) => e.clearedCore);

      html += `
        <div class="card card-clickable" data-open-chapter="${esc(ch.id)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(ch.name)}</h3>
              <p class="card-meta">${chTops.length} topic${chTops.length === 1 ? '' : 's'} · ${pct}% overall</p>
            </div>
            ${ch.compressionDone ? '<span class="badge badge-success">Sheet Done</span>' : ready ? '<span class="badge badge-warn">Compress Ready</span>' : ''}
          </div>
          <div class="progress-track">
            <div class="progress-fill ${pct === 100 ? 'complete' : ''}" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }
  dom.elMain.innerHTML = html;
}

async function renderChapterView(state, dom) {
  const [subject, chapter, errors] = await Promise.all([
    getOne('subjects', state.subjectId),
    getOne('chapters', state.chapterId),
    getAll('errors')
  ]);
  if (!subject || !chapter) {
    state.chapterId = null;
    return renderSubjectView(state, dom);
  }

  const errCounts = activeErrorCountByTopic(errors);
  const topics = await getByIndex('topics', 'by_chapter', chapter.id);
  const evals = topics.map((t) => ({ topic: t, ev: getTopicEvaluation(t, subject.mode, errCounts[t.id] || 0) }));
  const allClearedP3 = subject.mode !== 'custom' && evals.length > 0 && evals.every((x) => x.ev.clearedCore);

  dom.elBack.classList.remove('hidden');
  dom.elTitle.textContent = chapter.name;
  dom.elSub.textContent = `${subject.name} · ${MODE_META[subject.mode]?.label || 'Conceptual'}`;
  dom.elAction.textContent = '+ Topic';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-topic';

  let html = `
    <div style="display:flex; justify-content:flex-end; margin-bottom:12px;">
      <button class="btn-ghost-sm danger" data-delete-chapter="${esc(chapter.id)}">Delete Chapter</button>
    </div>
  `;

  if (allClearedP3) {
    html += `
      <div class="banner ${chapter.compressionDone ? 'done' : ''}">
        <h3>${chapter.compressionDone ? 'Chapter Compression Cleared' : 'Chapter Compression Unlocked'}</h3>
        <p>Every topic cleared Pillars 1-3. Compress this chapter onto the 1-Page Layer 2 Trigger Sheet below and run multi-topic fusion.</p>
        <button class="btn ${chapter.compressionDone ? '' : 'btn-primary'}" data-toggle-compression="${esc(chapter.id)}">
          ${chapter.compressionDone ? 'Trigger Sheet & Fusion Completed' : 'Mark Layer 2 Trigger Sheet Done'}
        </button>
      </div>
    `;
  }

  html += renderChapterSheetCard(chapter);

  if (topics.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Topics Yet</h2>
        <p>Break ${esc(chapter.name)} into focused topics so progress is clean and measurable.</p>
        <button class="btn btn-primary" data-click="open-add-topic">+ Add Topic</button>
      </div>
    `;
  } else {
    html += `<div class="section-label">Topics (${topics.length})</div><div class="card-list">`;
    for (const { topic, ev } of evals) {
      let dots = '';
      if (ev.isCustom) {
        const s = ev.stages[0];
        const cls = s.tasks.length > 0 && s.complete ? 'done' : s.done > 0 ? 'partial' : '';
        dots = `<span class="p-dot ${cls}">${s.done}/${s.tasks.length} Milestones</span>`;
        if (s.activeErrorCount > 0) {
          dots += `<span class="p-dot locked">${s.activeErrorCount} Active Err</span>`;
        }
      } else {
        dots = ev.stages.map((s) => {
          const locked = s.key === 'p5' && !ev.p5Unlocked;
          const cls = locked ? 'locked' : s.complete ? 'done' : s.done > 0 ? 'partial' : '';
          return `<span class="p-dot ${cls}">${esc(s.code)}</span>`;
        }).join('');
      }

      const r = getRetrievability(topic.fsrs);
      const dueBadge = topic.fsrs && isCardDue(topic.fsrs)
        ? '<span class="badge badge-warn">Review Due</span>'
        : r !== null
          ? `<span class="badge">${Math.round(r * 100)}% R</span>`
          : '';

      html += `
        <div class="card card-clickable" data-open-topic="${esc(topic.id)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(topic.name)}</h3>
              <p class="card-meta">${ev.pct}% complete</p>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
              ${dueBadge}
              ${ev.mastered ? '<span class="badge badge-success">Mastered</span>' : ''}
            </div>
          </div>
          <div class="pillar-dots">${dots}</div>
        </div>
      `;
    }
    html += `</div>`;
  }
  dom.elMain.innerHTML = html;
}

async function renderTopicView(state, dom) {
  const [subject, chapter, topic, topicErrors, topicSessions] = await Promise.all([
    getOne('subjects', state.subjectId),
    getOne('chapters', state.chapterId),
    getOne('topics', state.topicId),
    getByIndex('errors', 'by_topic', state.topicId),
    getByIndex('sessions', 'by_topic', state.topicId)
  ]);
  if (!subject || !chapter || !topic) {
    state.topicId = null;
    return renderChapterView(state, dom);
  }

  const activeErrCount = topicErrors.filter((e) => !e.archived).length;
  const ev = getTopicEvaluation(topic, subject.mode, activeErrCount);

  if (!ev.isCustom && ev.clearedCore && !topic.coreClearedAt) {
    topic.coreClearedAt = Date.now();
    await putOne('topics', topic);
  }

  dom.elBack.classList.remove('hidden');
  dom.elTitle.textContent = topic.name;
  dom.elSub.textContent = `${subject.name} · ${chapter.name}`;
  dom.elAction.classList.add('hidden');

  const summaryText = ev.isCustom
    ? (ev.stages[0].tasks.length === 0
      ? 'Add custom milestones below to build your own track.'
      : ev.mastered
        ? 'All custom milestones cleared.'
        : `${ev.stages[0].done} of ${ev.stages[0].tasks.length} milestones completed.`)
    : (ev.mastered
      ? 'All 5 mastery pillars cleared.'
      : ev.p5Unlocked
        ? 'Pillar 5 unlocked.'
        : 'Clear Pillars 1, 2, and 3 to unlock Pillar 5.');

  const r = getRetrievability(topic.fsrs);
  const fsrsText = topic.fsrs
    ? ` · FSRS ${r !== null ? `${Math.round(r * 100)}% R` : ''} (S=${topic.fsrs.stability}d)`
    : '';

  let html = `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top">
        <div>
          <span class="badge badge-${esc(subject.mode)}">${esc(MODE_META[subject.mode]?.label || 'Conceptual')} Mode</span>
          <p class="card-meta" style="margin-top:8px;">
            ${summaryText}${activeErrCount > 0 ? ` · ${activeErrCount} active error${activeErrCount === 1 ? '' : 's'}` : ''}${esc(fsrsText)}
          </p>
        </div>
        <div class="topic-actions">
          <button class="btn-ghost-sm" data-log-topic-error="${esc(topic.id)}">+ Error</button>
          <button class="btn-ghost-sm danger" data-delete-topic="${esc(topic.id)}">Delete</button>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${ev.pct === 100 ? 'complete' : ''}" style="width:${ev.pct}%"></div>
      </div>
      <div class="btn-row-2" style="margin-top:12px;">
        <button type="button" class="btn btn-primary" data-start-session="${esc(topic.id)}">Run Session</button>
        <button type="button" class="btn" data-open-topic-notes="${esc(topic.id)}">Note Vault</button>
      </div>
    </div>
  `;

  if (ev.isCustom) {
    const customStage = ev.stages[0];
    html += `
      <div class="card">
        <div class="section-label" style="margin-top:0;">Custom Milestones (${customStage.done}/${customStage.tasks.length})</div>
        <form id="form-add-custom-task" class="inline-add-row">
          <input id="custom-task-input" class="input" type="text" placeholder="Add milestone (e.g., Master Cyrillic vowels)" required />
          <button type="submit" class="btn btn-primary btn-inline">Add</button>
        </form>
    `;

    if (customStage.tasks.length === 0) {
      html += `<div class="picker-empty" style="padding:14px 4px;">No milestones yet. Define your own steps above.</div>`;
    } else {
      for (const task of customStage.tasks) {
        const checked = !!(topic.checks && topic.checks[task.id]);
        html += `
          <div class="custom-task-row ${checked ? 'checked' : ''}">
            <label class="custom-task-label">
              <input type="checkbox" data-check-task="${esc(task.id)}" data-pillar-key="custom" ${checked ? 'checked' : ''} />
              <span class="task-text">${esc(task.label)}</span>
            </label>
            <button type="button" class="btn-ghost-sm danger" data-del-custom-task="${esc(task.id)}">Remove</button>
          </div>
        `;
      }
    }

    if (activeErrCount > 0) {
      html += `
        <div class="task-auto-row">
          <div class="task-body">
            <span class="task-text">Retire active errors for this topic (${activeErrCount} remaining)</span>
            <div class="task-status locked">AUTO-TRACKED - Clears at 2/2 in Error Log</div>
          </div>
          <button type="button" class="btn-ghost-sm" data-jump-errors="${esc(subject.id)}">Open Log</button>
        </div>
      `;
    }

    html += `</div>${renderTopicNotesCard(topic, chapter, subject.mode)}${renderTopicSessionsBlock(topicSessions)}`;
    dom.elMain.innerHTML = html;
    return;
  }

  if (state.openPillars[topic.id] === undefined) {
    const firstOpen = ev.stages.find((s) => !s.complete && (s.key !== 'p5' || ev.p5Unlocked));
    state.openPillars[topic.id] = firstOpen ? firstOpen.key : 'p1';
  }

  html += `<div class="card-list">`;
  for (const stage of ev.stages) {
    const isLocked = stage.key === 'p5' && !ev.p5Unlocked;
    const isOpen = state.openPillars[topic.id] === stage.key;
    const cardCls = isLocked ? 'locked' : stage.complete ? 'done' : '';
    const supportsAI = ['p2', 'p3', 'p5'].includes(stage.key);

    html += `
      <div class="pillar-card ${cardCls}">
        <button class="pillar-head" data-toggle-pillar="${esc(stage.key)}">
          <div class="pillar-head-left">
            <span class="pillar-code">${esc(stage.code)}</span>
            <div>
              <div class="pillar-name">${esc(stage.title)}</div>
              <div class="pillar-sub">${esc(stage.sub)}</div>
            </div>
          </div>
          <span class="pillar-count">${isLocked ? 'LOCKED' : `${stage.done}/${stage.total}`}</span>
        </button>
    `;

    if (isOpen) {
      html += `<div class="pillar-body">`;
      if (isLocked) {
        const missing = ['p1', 'p2', 'p3']
          .filter((k) => !ev.stages.find((s) => s.key === k).complete)
          .map((k) => k.toUpperCase())
          .join(', ');
        html += `<div class="lock-notice">Prerequisite Gate: Complete ${esc(missing)} before starting Pillar 5.</div>`;
      } else {
        for (const task of stage.tasks) {
          const checked = !!(topic.checks && topic.checks[task.id]);
          const lock = stage.key === 'p4'
            ? getPillar4LockInfo(topic, task, ev.clearedCore)
            : { locked: false, reason: '' };
          const isTaskLocked = !checked && lock.locked;
          const confirmAttr = stage.key === 'p4' && checked ? 'data-confirm-uncheck="1"' : '';
          const statusHtml = stage.key === 'p4'
            ? (checked
              ? '<div class="task-status done">COMPLETED</div>'
              : isTaskLocked
                ? `<div class="task-status locked">${esc(lock.reason)}</div>`
                : '<div class="task-status ready">DUE NOW</div>')
            : '';

          if (isTaskLocked) {
            html += `
              <div class="task-row locked" data-locked-msg="${esc(lock.reason)}">
                <input type="checkbox" disabled />
                <div class="task-body">
                  <span class="task-text">${esc(task.label)}</span>
                  ${statusHtml}
                </div>
              </div>
            `;
          } else {
            html += `
              <label class="task-row ${checked ? 'checked' : ''}">
                <input type="checkbox" data-check-task="${esc(task.id)}" data-pillar-key="${esc(stage.key)}" ${confirmAttr} ${checked ? 'checked' : ''} />
                <div class="task-body">
                  <span class="task-text">${esc(task.label)}</span>
                  ${statusHtml}
                </div>
              </label>
            `;
          }
        }

        if (stage.key === 'p4' && activeErrCount > 0) {
          html += `
            <div class="task-auto-row">
              <div class="task-body">
                <span class="task-text">Retire active errors for this topic (${activeErrCount} remaining)</span>
                <div class="task-status locked">AUTO-TRACKED - Clears at 2/2 in Error Log</div>
              </div>
              <button type="button" class="btn-ghost-sm" data-jump-errors="${esc(subject.id)}">Open Log</button>
            </div>
          `;
        }

        if (supportsAI) {
          html += `
            <div class="ai-pillar-row">
              <button type="button" class="btn-ai-chip" data-ai-finder="1" data-ai-top="${esc(topic.id)}" data-ai-pillar="${esc(stage.key)}" data-ai-scope="mastery">AI Problems / Search${renderFinderBadge('mastery', topic.id, stage.key)}</button>
            </div>
          `;
        }
      }
      html += `</div>`;
    }
    html += `</div>`;
  }

  html += `</div>${renderTopicNotesCard(topic, chapter, subject.mode)}${renderTopicSessionsBlock(topicSessions)}`;
  dom.elMain.innerHTML = html;
}

async function renderSettingsView(dom) {
  dom.elBack.classList.add('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = 'System & Backup';
  dom.elSub.textContent = 'Offline Storage & Gemini BYOK AI';

  const info = await getStorageInfo();
  dom.elMain.innerHTML = `
    ${renderAISettingsCard()}
    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title">Local Storage Status</h3>
      <p class="card-meta" style="margin-top:6px;">
        Storage engine: <strong>IndexedDB (On-Device)</strong><br/>
        Persistence lock: <strong>${info.persisted ? 'Protected' : 'Standard Browser Quota'}</strong><br/>
        Space used: <strong>${esc(info.usageMB)} MB</strong>
      </p>
    </div>
    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title">JSON Backup & Restore</h3>
      <p class="card-meta" style="margin:6px 0 14px;">Export your entire syllabus, pillar checks, FSRS data, error logs, notes, exam profiles, and saved AI problems anytime as a single JSON file. Your Gemini API key is never included in exports.</p>
      <div class="stack-btns">
        <button class="btn btn-primary" data-click="export-json">Export JSON Backup</button>
        <button class="btn" data-click="trigger-import-json">Import JSON Backup</button>
        <input id="input-import-file" type="file" accept=".json,application/json" class="hidden" />
      </div>
    </div>
    <div class="card">
      <h3 class="card-title">Build Progress</h3>
      <p class="card-meta" style="margin-top:6px;">
        [DONE] Pass 1: Syllabus Tree, Subject Modes, Pillar Gates & JSON Backup<br/>
        [DONE] Pass 2A: Diagnostic Error Log (2/2 Strict Timer & Relapse Tracking)<br/>
        [DONE] Patch B: Strict Pillar 4 Timers & Auto Error Gate<br/>
        [DONE] Patch C: Academics/Personal Split, Custom Mode & Stat Drill-Downs<br/>
        [DONE] Pass 2B: Session Runner (Struggle Floor, Word Guardrail & Bell Cues)<br/>
        [DONE] Pass 2C: Dual-Layer Note Vault & In-Session Tools<br/>
        [DONE] Patch 2D: Camera Capture, Note Photos & Stuck Outcome Gate<br/>
        [DONE] Pass 3: Offline FSRS-5 & Blind Interleaved Review (Scoped & Full)<br/>
        [DONE] Custom Upgrades: Error Split, Session Calendar/Reports & Readiness Audit<br/>
        [DONE] Exam Mode: Plans Hub, E1–E4 Pillars & Cepeda Datesheet Scheduler<br/>
        [DONE] Pass 5: Gemini BYOK AI (Problems, Critique, OCR, Exam Override & PDF Syllabus Import)<br/>
        [NEXT] Pass 4: Standalone Offline PWA Install
      </p>
    </div>
  `;
}
