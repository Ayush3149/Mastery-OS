import { getAll, getOne, getByIndex, putOne, getStorageInfo } from './db.js';
import { MODE_META, getPillar4LockInfo, getTopicEvaluation } from './pillars.js';
import { renderErrorsView } from './errors.js';

export function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function activeErrorCountByTopic(errors) {
  const map = {};
  for (const e of errors) {
    if (!e.archived) map[e.topicId] = (map[e.topicId] || 0) + 1;
  }
  return map;
}

export async function renderView(state, dom) {
  dom.elNav.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.tab);
  });

  if (state.tab === 'syllabus') {
    if (state.topicId) return renderTopicView(state, dom);
    if (state.chapterId) return renderChapterView(state, dom);
    if (state.subjectId) return renderSubjectView(state, dom);
    return renderSubjectsDashboard(dom);
  }
  if (state.tab === 'errors') return renderErrorsView(state, dom);
  if (state.tab === 'review') {
    return renderPlaceholder(dom, 'FSRS Blind Interleaved Review', 'Coming in Pass 3', 'Automatically queues due topics and active Error Log traps across chapters with chapter headers hidden.');
  }
  if (state.tab === 'settings') return renderSettingsView(dom);
}

async function renderSubjectsDashboard(dom) {
  dom.elBack.classList.add('hidden');
  dom.elTitle.textContent = 'Mastery-OS';
  dom.elSub.textContent = '5-Pillar Syllabus Engine';
  dom.elAction.textContent = '+ Subject';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-subject';

  const [subjects, chapters, topics, errors] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors')
  ]);

  const errCounts = activeErrorCountByTopic(errors);
  let masteredTopics = 0;
  let coreCleared = 0;
  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));

  for (const t of topics) {
    const mode = subMap[t.subjectId]?.mode || 'conceptual';
    const ev = getTopicEvaluation(t, mode, errCounts[t.id] || 0);
    if (ev.clearedCore) coreCleared++;
    if (ev.mastered) masteredTopics++;
  }

  let html = `
    <div class="stats-strip">
      <div class="stat-box"><div class="stat-value">${topics.length}</div><div class="stat-label">Topics</div></div>
      <div class="stat-box"><div class="stat-value">${coreCleared}</div><div class="stat-label">P1-P3 Ready</div></div>
      <div class="stat-box"><div class="stat-value">${masteredTopics}</div><div class="stat-label">Mastered</div></div>
    </div>
  `;

  if (subjects.length === 0) {
    html += `
      <div class="empty-state">
        <h2>Your Syllabus Tree is Empty</h2>
        <p>Add your first subject with its Subject Mode, or load a starter layout to test the 5-Pillar gates immediately.</p>
        <div class="stack-btns">
          <button class="btn btn-primary" data-click="open-add-subject">+ Add First Subject</button>
          <button class="btn" data-click="load-starter">Load Starter Syllabus (PCM + CS + English)</button>
        </div>
      </div>
    `;
  } else {
    html += `<div class="section-label">Subjects (${subjects.length})</div><div class="card-list">`;
    for (const sub of subjects) {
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
    return renderSubjectsDashboard(dom);
  }

  const [chapters, topics, errors] = await Promise.all([
    getByIndex('chapters', 'by_subject', subject.id),
    getByIndex('topics', 'by_subject', subject.id),
    getAll('errors')
  ]);
  const errCounts = activeErrorCountByTopic(errors);

  dom.elBack.classList.remove('hidden');
  dom.elTitle.textContent = subject.name;
  dom.elSub.textContent = `${MODE_META[subject.mode]?.label || 'Conceptual'} Mode`;
  dom.elAction.textContent = '+ Chapter';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-chapter';

  let html = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <span class="badge badge-${esc(subject.mode)}">${esc(MODE_META[subject.mode]?.label || 'Conceptual')} Mode</span>
      <button class="btn-ghost-sm danger" data-delete-subject="${esc(subject.id)}">Delete Subject</button>
    </div>
  `;

  if (chapters.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Chapters Yet</h2>
        <p>Add chapters to ${esc(subject.name)} to start tracking topic mastery gates.</p>
        <button class="btn btn-primary" data-click="open-add-chapter">+ Add Chapter</button>
      </div>
    `;
  } else {
    html += `<div class="section-label">Chapters (${chapters.length})</div><div class="card-list">`;
    for (const ch of chapters) {
      const chTops = topics.filter((t) => t.chapterId === ch.id);
      const evals = chTops.map((t) => getTopicEvaluation(t, subject.mode, errCounts[t.id] || 0));
      const pct = evals.length ? Math.round(evals.reduce((a, e) => a + e.pct, 0) / evals.length) : 0;
      const ready = evals.length > 0 && evals.every((e) => e.clearedCore);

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
  const allClearedP3 = evals.length > 0 && evals.every((x) => x.ev.clearedCore);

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
        <p>Every topic cleared Pillars 1-3. Compress this chapter onto a single 1-Page Layer 2 Trigger Sheet and run multi-topic fusion.</p>
        <button class="btn ${chapter.compressionDone ? '' : 'btn-primary'}" data-toggle-compression="${esc(chapter.id)}">
          ${chapter.compressionDone ? 'Trigger Sheet & Fusion Completed' : 'Mark Layer 2 Trigger Sheet Done'}
        </button>
      </div>
    `;
  }

  if (topics.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Topics Yet</h2>
        <p>Break ${esc(chapter.name)} into focused topics so each clears Pre-Work through Pillar 5 cleanly.</p>
        <button class="btn btn-primary" data-click="open-add-topic">+ Add Topic</button>
      </div>
    `;
  } else {
    html += `<div class="section-label">Topics (${topics.length})</div><div class="card-list">`;
    for (const { topic, ev } of evals) {
      const dots = ev.stages.map((s) => {
        const locked = s.key === 'p5' && !ev.p5Unlocked;
        const cls = locked ? 'locked' : s.complete ? 'done' : s.done > 0 ? 'partial' : '';
        return `<span class="p-dot ${cls}">${esc(s.code)}</span>`;
      }).join('');

      html += `
        <div class="card card-clickable" data-open-topic="${esc(topic.id)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(topic.name)}</h3>
              <p class="card-meta">${ev.pct}% complete</p>
            </div>
            ${ev.mastered ? '<span class="badge badge-success">Mastered</span>' : ''}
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
  const [subject, chapter, topic, topicErrors] = await Promise.all([
    getOne('subjects', state.subjectId),
    getOne('chapters', state.chapterId),
    getOne('topics', state.topicId),
    getByIndex('errors', 'by_topic', state.topicId)
  ]);
  if (!subject || !chapter || !topic) {
    state.topicId = null;
    return renderChapterView(state, dom);
  }

  const activeErrCount = topicErrors.filter((e) => !e.archived).length;
  const ev = getTopicEvaluation(topic, subject.mode, activeErrCount);

  if (ev.clearedCore && !topic.coreClearedAt) {
    topic.coreClearedAt = Date.now();
    await putOne('topics', topic);
  }

  if (state.openPillars[topic.id] === undefined) {
    const firstOpen = ev.stages.find((s) => !s.complete && (s.key !== 'p5' || ev.p5Unlocked));
    state.openPillars[topic.id] = firstOpen ? firstOpen.key : 'p1';
  }

  dom.elBack.classList.remove('hidden');
  dom.elTitle.textContent = topic.name;
  dom.elSub.textContent = `${subject.name} · ${chapter.name}`;
  dom.elAction.classList.add('hidden');

  let html = `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top">
        <div>
          <span class="badge badge-${esc(subject.mode)}">${esc(MODE_META[subject.mode]?.label || 'Conceptual')} Mode</span>
          <p class="card-meta" style="margin-top:8px;">
            ${ev.mastered ? 'All 5 mastery pillars cleared.' : ev.p5Unlocked ? 'Pillar 5 unlocked.' : 'Clear Pillars 1, 2, and 3 to unlock Pillar 5.'}
            ${activeErrCount > 0 ? ` · ${activeErrCount} active error${activeErrCount === 1 ? '' : 's'}` : ''}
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
    </div>
    <div class="card-list">
  `;

  for (const stage of ev.stages) {
    const isLocked = stage.key === 'p5' && !ev.p5Unlocked;
    const isOpen = state.openPillars[topic.id] === stage.key;
    const cardCls = isLocked ? 'locked' : stage.complete ? 'done' : '';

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
      }
      html += `</div>`;
    }
    html += `</div>`;
  }

  html += `</div>`;
  dom.elMain.innerHTML = html;
}

function renderPlaceholder(dom, title, badge, desc) {
  dom.elBack.classList.add('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = title;
  dom.elSub.textContent = badge;
  dom.elMain.innerHTML = `
    <div class="empty-state">
      <span class="badge badge-warn" style="margin-bottom:12px;">${esc(badge)}</span>
      <h2>${esc(title)}</h2>
      <p>${esc(desc)}</p>
    </div>
  `;
}

async function renderSettingsView(dom) {
  dom.elBack.classList.add('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = 'System & Backup';
  dom.elSub.textContent = 'Offline IndexedDB Storage';

  const info = await getStorageInfo();
  dom.elMain.innerHTML = `
    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title">Local Storage Status</h3>
      <p class="card-meta" style="margin-top:6px;">
        Storage engine: <strong>IndexedDB (100% On-Device)</strong><br/>
        Persistence lock: <strong>${info.persisted ? 'Protected' : 'Standard Browser Quota'}</strong><br/>
        Space used: <strong>${esc(info.usageMB)} MB</strong>
      </p>
    </div>
    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title">JSON Backup & Restore</h3>
      <p class="card-meta" style="margin:6px 0 14px;">Export your entire syllabus, pillar checks, error logs, and notes anytime as a single JSON file.</p>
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
        [NEXT] Patch C: Academics/Personal Split, Custom Mode & Stat Drill-Downs<br/>
        [NEXT] Pass 2B: Session Runner (Struggle Floor & Word Guardrail)<br/>
        [NEXT] Pass 2C: Dual-Layer Note Vault<br/>
        [NEXT] Pass 3: Offline FSRS & Blind Interleaved Review<br/>
        [NEXT] Pass 4: Standalone Phone PWA Install<br/>
        [NEXT] Pass 5: Gemini BYOK AI Critic & Question Engine
      </p>
    </div>
  `;
}
