import { getAll, getOne, putOne, deleteOne, uid } from './db.js';

const LOCK_MS = 24 * 60 * 60 * 1000;

const TAG_SETS = {
  stem: [
    { value: 'P1', label: 'P1 - Concept / Architecture Gap' },
    { value: 'P2', label: 'P2 - Missed Boundary / Exception' },
    { value: 'P3', label: 'P3 - Fooled by Surface Disguise' }
  ],
  expression: [
    { value: 'Format', label: 'Format - Structure / Word Limit' },
    { value: 'Evidence', label: 'Evidence - Weak Logic / Text' },
    { value: 'Filler', label: 'Filler - Own-Goal / Fluff / Grammar' }
  ]
};

const PLACEHOLDERS = {
  conceptual: {
    trap: 'e.g., Applied formula outside its validity condition',
    question: 'e.g., NCERT Ex 5.3 Q12 / PYQ',
    fix: 'Exact invariant rule or condition check to apply first'
  },
  memory: {
    trap: 'e.g., Reversed periodic or system exception order',
    question: 'e.g., NCERT Table / Ch.3 Drill',
    fix: 'Causal link or contrast anchor to lock this exception'
  },
  expression: {
    trap: 'e.g., Conceded opponent premise or blew 150-word cap',
    question: 'e.g., Debate on AI Regulation / Unseen Passage',
    fix: 'Exact structural pivot or tighter phrasing rule'
  }
};

let modalCache = { subjects: [], chapters: [], topics: [] };

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function tagsForMode(mode) {
  return mode === 'expression' ? TAG_SETS.expression : TAG_SETS.stem;
}

function placeholdersForMode(mode) {
  return PLACEHOLDERS[mode] || PLACEHOLDERS.conceptual;
}

function tagClass(tag) {
  if (tag === 'P1' || tag === 'Format') return 'tag-p1';
  if (tag === 'P2' || tag === 'Evidence') return 'tag-p2';
  return 'tag-p3';
}

function getRemainingLockMs(err) {
  if (err.archived || (err.cleanSolves || 0) !== 1) return 0;
  if (typeof err.lastSolvedAt === 'number') {
    return Math.max(0, (err.lastSolvedAt + LOCK_MS) - Date.now());
  }
  if (err.lastSolvedDate === localToday()) {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    return Math.max(0, nextMidnight - Date.now());
  }
  return 0;
}

function formatRemaining(ms) {
  const totalMin = Math.ceil(ms / 60000);
  if (totalMin <= 1) return '1m';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export async function renderErrorsView(state, dom) {
  dom.elBack.classList.add('hidden');
  dom.elTitle.textContent = 'Diagnostic Error Log';
  dom.elAction.textContent = '+ Error';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-error';

  const [errors, subjects, topics] = await Promise.all([
    getAll('errors'),
    getAll('subjects'),
    getAll('topics')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const topMap = Object.fromEntries(topics.map((t) => [t.id, t]));

  if (state.errorSubjectFilter !== 'all' && !subMap[state.errorSubjectFilter]) {
    state.errorSubjectFilter = 'all';
  }

  const scoped = state.errorSubjectFilter === 'all'
    ? errors
    : errors.filter((e) => e.subjectId === state.errorSubjectFilter);

  const activeList = scoped.filter((e) => !e.archived);
  const recurringList = scoped.filter((e) => (e.relapseCount || 0) >= 1);
  const retiredList = scoped.filter((e) => e.archived);

  const counts = {};
  for (const e of activeList) counts[e.tag] = (counts[e.tag] || 0) + 1;
  const mainGap = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'None';

  const scopeName = state.errorSubjectFilter === 'all'
    ? 'All Subjects'
    : (subMap[state.errorSubjectFilter]?.name || 'Subject');
  dom.elSub.textContent = `${scopeName} · ${activeList.length} active · ${retiredList.length} retired`;

  let list = activeList;
  if (state.errorFilter === 'recurring') {
    list = [...recurringList].sort((a, b) => (b.relapseCount || 0) - (a.relapseCount || 0) || (b.createdAt || 0) - (a.createdAt || 0));
  } else if (state.errorFilter === 'archived') {
    list = [...retiredList].sort((a, b) => (b.lastSolvedAt || b.createdAt || 0) - (a.lastSolvedAt || a.createdAt || 0));
  } else {
    list = [...activeList].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  let html = `
    <div class="stats-strip">
      <div class="stat-box"><div class="stat-value">${activeList.length}</div><div class="stat-label">Active</div></div>
      <div class="stat-box"><div class="stat-value">${retiredList.length}</div><div class="stat-label">Retired 2/2</div></div>
      <div class="stat-box"><div class="stat-value">${esc(mainGap)}</div><div class="stat-label">Main Gap</div></div>
    </div>

    <div class="pill-row-3">
      <button class="filter-pill ${state.errorFilter === 'active' ? 'active' : ''}" data-err-filter="active">Active (${activeList.length})</button>
      <button class="filter-pill ${state.errorFilter === 'recurring' ? 'active' : ''}" data-err-filter="recurring">Recurring (${recurringList.length})</button>
      <button class="filter-pill ${state.errorFilter === 'archived' ? 'active' : ''}" data-err-filter="archived">Retired (${retiredList.length})</button>
    </div>
  `;

  if (subjects.length > 1) {
    html += `
      <div class="field" style="margin-bottom:14px;">
        <select id="err-subject-filter" class="select">
          <option value="all" ${state.errorSubjectFilter === 'all' ? 'selected' : ''}>All Subjects</option>
          ${subjects.map((s) => `<option value="${esc(s.id)}" ${state.errorSubjectFilter === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
    `;
  }

  if (list.length === 0) {
    const emptyTitle = state.errorFilter === 'archived'
      ? 'No Retired Errors Yet'
      : state.errorFilter === 'recurring'
        ? 'No Recurring Relapses'
        : 'No Active Errors';
    const emptyDesc = state.errorFilter === 'archived'
      ? 'Mistakes retire here only after two clean cold solves separated by 24 hours.'
      : state.errorFilter === 'recurring'
        ? 'Errors you miss again during re-testing are tracked here, ranked by relapse count.'
        : 'Log mistakes from Pillar 2–5 practice with the exact trap that fooled you.';

    html += `
      <div class="empty-state">
        <h2>${emptyTitle}</h2>
        <p>${emptyDesc}</p>
        ${state.errorFilter === 'active' ? '<button class="btn btn-primary" data-err-open-add="1">+ Log Error</button>' : ''}
      </div>
    `;
  } else {
    html += `<div class="card-list">`;
    for (const err of list) {
      const subName = subMap[err.subjectId]?.name || 'Subject';
      const topName = topMap[err.topicId]?.name || 'Topic';
      const solves = err.cleanSolves || 0;
      const relapses = err.relapseCount || 0;
      const remMs = getRemainingLockMs(err);
      const isLocked = remMs > 0;

      html += `
        <div class="card">
          <div class="card-top">
            <div style="min-width:0;">
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                <span class="badge ${tagClass(err.tag)}">${esc(err.tag)}</span>
                <span class="badge ${err.archived ? 'badge-success' : 'badge-warn'}">${solves}/2 Clean</span>
                ${relapses > 0 ? `<span class="badge badge-danger">${relapses} Relapse${relapses === 1 ? '' : 's'}</span>` : ''}
              </div>
              <p class="card-meta" style="margin:0;">${esc(subName)} · ${esc(topName)}</p>
            </div>
            <button class="btn-ghost-sm danger" data-err-delete="${esc(err.id)}">Delete</button>
          </div>

          <div class="err-block">
            <div class="err-label">Trap / What Fooled You</div>
            <div class="err-text">${esc(err.trap)}</div>
          </div>

          ${err.question ? `<div class="err-block"><div class="err-label">Question / Source</div><div class="err-subtext">${esc(err.question)}</div></div>` : ''}
          ${err.fix ? `<div class="err-block"><div class="err-label">Breakthrough / Fix</div><div class="err-subtext">${esc(err.fix)}</div></div>` : ''}
          ${err.imageData ? `<img class="err-thumb" src="${err.imageData}" alt="Attached work" data-err-view-img="${esc(err.id)}" />` : ''}

          <div class="err-actions">
            ${!err.archived ? `
              <button class="btn ${isLocked ? 'btn-locked' : 'btn-primary'}" data-err-solve="${esc(err.id)}">
                ${isLocked ? `LOCKED · ${formatRemaining(remMs)} left (1/2)` : `Solved Cold (${solves}/2 -> ${solves + 1}/2)`}
              </button>
              <div class="${solves === 1 ? 'err-action-row' : ''}">
                ${solves === 1 ? `<button class="btn" data-err-undo="${esc(err.id)}">Undo to 0/2</button>` : ''}
                <button class="btn btn-danger" data-err-relapse="${esc(err.id)}">Missed Again</button>
              </div>
            ` : `
              <div class="err-action-row">
                <button class="btn" data-err-undo="${esc(err.id)}">Undo to 1/2</button>
                <button class="btn btn-danger" data-err-relapse="${esc(err.id)}">Relapsed (0/2)</button>
              </div>
            `}
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  dom.elMain.innerHTML = html;
}
function buildTopicOptions(subjectId, query = '', selectedTopicId = null) {
  const chMap = Object.fromEntries(modalCache.chapters.map((c) => [c.id, c]));
  const sub = modalCache.subjects.find((s) => s.id === subjectId);
  const q = query.trim().toLowerCase();

  const filtered = modalCache.topics
    .filter((t) => t.subjectId === subjectId)
    .filter((t) => {
      if (!q) return true;
      const chName = chMap[t.chapterId]?.name || '';
      return t.name.toLowerCase().includes(q) || chName.toLowerCase().includes(q);
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  if (filtered.length === 0) {
    const msg = q
      ? `No topics matching "${query.trim()}"`
      : `No topics in ${sub?.name || 'this subject'} — add one in Syllabus`;
    return `<option value="" disabled selected>${esc(msg)}</option>`;
  }

  return filtered.map((t) => {
    const chName = chMap[t.chapterId]?.name || 'Chapter';
    const sel = t.id === selectedTopicId ? 'selected' : '';
    return `<option value="${esc(t.id)}" ${sel}>${esc(chName)} — ${esc(t.name)}</option>`;
  }).join('');
}

function syncModalForSubject(subjectId, query = '', selectedTopicId = null) {
  const sub = modalCache.subjects.find((s) => s.id === subjectId);
  const mode = sub?.mode || 'conceptual';
  const tags = tagsForMode(mode);
  const ph = placeholdersForMode(mode);

  const tagSel = document.getElementById('err-tag');
  const topSel = document.getElementById('err-topic');
  const trapIn = document.getElementById('err-trap');
  const qIn = document.getElementById('err-question');
  const fixIn = document.getElementById('err-fix');

  if (tagSel) {
    tagSel.innerHTML = tags.map((tg) => `<option value="${esc(tg.value)}">${esc(tg.label)}</option>`).join('');
  }
  if (topSel) {
    topSel.innerHTML = buildTopicOptions(subjectId, query, selectedTopicId);
  }
  if (trapIn) trapIn.placeholder = ph.trap;
  if (qIn) qIn.placeholder = ph.question;
  if (fixIn) fixIn.placeholder = ph.fix;
}

export async function showAddErrorModal(openModal, showToast, opts = {}) {
  const [subjects, chapters, topics] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics')
  ]);

  if (subjects.length === 0) {
    showToast('Add a subject and topic in Syllabus first');
    return;
  }

  modalCache = { subjects, chapters, topics };

  const preTopic = opts.topicId ? topics.find((t) => t.id === opts.topicId) : null;
  let initialSubjectId = preTopic?.subjectId
    || (opts.subjectId && subjects.some((s) => s.id === opts.subjectId) ? opts.subjectId : null)
    || subjects[0].id;

  const initialSub = subjects.find((s) => s.id === initialSubjectId) || subjects[0];
  const initialMode = initialSub.mode || 'conceptual';
  const initialTags = tagsForMode(initialMode);
  const ph = placeholdersForMode(initialMode);

  openModal('Log Diagnostic Error', `
    <form id="form-add-error">
      <div class="field">
        <label for="err-subject">Subject</label>
        <select id="err-subject" class="select" required>
          ${subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === initialSubjectId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="err-topic-search">Topic</label>
        <input id="err-topic-search" class="input" type="search" placeholder="Search topics in ${esc(initialSub.name)}..." style="margin-bottom:8px;" />
        <select id="err-topic" class="select" required>
          ${buildTopicOptions(initialSubjectId, '', preTopic?.id || null)}
        </select>
      </div>

      <div class="field">
        <label for="err-tag">Gap Tag</label>
        <select id="err-tag" class="select" required>
          ${initialTags.map((tg) => `<option value="${esc(tg.value)}">${esc(tg.label)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="err-trap">1-Line Trap / What Fooled You (Required)</label>
        <input id="err-trap" class="input" type="text" placeholder="${esc(ph.trap)}" required />
      </div>

      <div class="field">
        <label for="err-question">Question / Source (Optional)</label>
        <input id="err-question" class="input" type="text" placeholder="${esc(ph.question)}" />
      </div>

      <div class="field">
        <label for="err-fix">Breakthrough / Correct Rule (Optional)</label>
        <textarea id="err-fix" class="textarea" rows="2" placeholder="${esc(ph.fix)}"></textarea>
      </div>

      <div class="field">
        <label for="err-photo">Whiteboard / Notebook Photo (Optional, Stored Offline)</label>
        <input id="err-photo" class="input" type="file" accept="image/*" />
      </div>

      <button type="submit" class="btn btn-primary">Save to Error Log (0/2)</button>
    </form>
  `);
}

export function handleErrorModalChange(e) {
  if (e.target.id !== 'err-subject') return;
  const subjectId = e.target.value;
  const sub = modalCache.subjects.find((s) => s.id === subjectId);
  const searchEl = document.getElementById('err-topic-search');
  if (searchEl) {
    searchEl.value = '';
    searchEl.placeholder = `Search topics in ${sub?.name || 'subject'}...`;
  }
  syncModalForSubject(subjectId, '', null);
}

export function handleErrorModalInput(e) {
  if (e.target.id !== 'err-topic-search') return;
  const subSel = document.getElementById('err-subject');
  const topSel = document.getElementById('err-topic');
  if (!subSel || !topSel) return;
  topSel.innerHTML = buildTopicOptions(subSel.value, e.target.value, null);
}

export async function handleErrorSubmit(form, closeModal, showToast, render) {
  const topicId = form.querySelector('#err-topic').value;
  const tag = form.querySelector('#err-tag').value;
  const trap = form.querySelector('#err-trap').value.trim();
  const question = form.querySelector('#err-question').value.trim();
  const fix = form.querySelector('#err-fix').value.trim();
  const file = form.querySelector('#err-photo').files?.[0];

  if (!topicId) {
    showToast('Select a valid topic first (add one in Syllabus if empty)');
    return;
  }
  if (!trap) return;

  const topic = await getOne('topics', topicId);
  if (!topic) return;
  const subject = await getOne('subjects', topic.subjectId);

  let imageData = null;
  if (file) {
    try {
      imageData = await compressImage(file);
    } catch {
      showToast('Photo skipped (invalid image)');
    }
  }

  await putOne('errors', {
    id: uid('err'),
    subjectId: topic.subjectId,
    chapterId: topic.chapterId,
    topicId: topic.id,
    mode: subject?.mode || 'conceptual',
    tag,
    trap,
    question,
    fix,
    imageData,
    cleanSolves: 0,
    lastSolvedAt: null,
    prevSolvedAt: null,
    relapseCount: 0,
    archived: false,
    fsrs: null,
    createdAt: Date.now()
  });

  closeModal();
  showToast('Error logged (0/2)');
  render();
}

export async function handleErrorClick(e, state, openModal, showToast, render) {
  const filterBtn = e.target.closest('[data-err-filter]');
  if (filterBtn) {
    state.errorFilter = filterBtn.dataset.errFilter;
    render();
    return true;
  }

  if (e.target.closest('[data-err-open-add]')) {
    const subId = state.errorSubjectFilter !== 'all' ? state.errorSubjectFilter : null;
    showAddErrorModal(openModal, showToast, { subjectId: subId });
    return true;
  }

  const solveBtn = e.target.closest('[data-err-solve]');
  if (solveBtn) {
    const err = await getOne('errors', solveBtn.dataset.errSolve);
    if (!err) return true;
    const remMs = getRemainingLockMs(err);
    if (remMs > 0) {
      showToast(`Locked: ${formatRemaining(remMs)} remaining before 2/2 check.`);
      return true;
    }
    const solves = err.cleanSolves || 0;
    if (solves === 0) {
      err.cleanSolves = 1;
      err.prevSolvedAt = null;
      err.lastSolvedAt = Date.now();
      showToast('1/2 logged. Re-test cold after 24h to retire.');
    } else {
      err.prevSolvedAt = err.lastSolvedAt || null;
      err.cleanSolves = 2;
      err.lastSolvedAt = Date.now();
      err.archived = true;
      showToast('Error retired cleanly (2/2).');
    }
    await putOne('errors', err);
    render();
    return true;
  }

  const undoBtn = e.target.closest('[data-err-undo]');
  if (undoBtn) {
    const err = await getOne('errors', undoBtn.dataset.errUndo);
    if (!err) return true;
    if (err.archived) {
      err.archived = false;
      err.cleanSolves = 1;
      err.lastSolvedAt = err.prevSolvedAt || null;
      err.prevSolvedAt = null;
      showToast('Reverted to 1/2 (no relapse logged).');
    } else if ((err.cleanSolves || 0) === 1) {
      err.cleanSolves = 0;
      err.lastSolvedAt = null;
      err.lastSolvedDate = null;
      showToast('Reverted to 0/2 (no relapse logged).');
    }
    await putOne('errors', err);
    render();
    return true;
  }

  const relapseBtn = e.target.closest('[data-err-relapse]');
  if (relapseBtn) {
    const err = await getOne('errors', relapseBtn.dataset.errRelapse);
    if (!err) return true;
    err.cleanSolves = 0;
    err.lastSolvedAt = null;
    err.lastSolvedDate = null;
    err.prevSolvedAt = null;
    err.archived = false;
    err.relapseCount = (err.relapseCount || 0) + 1;
    await putOne('errors', err);
    showToast(`Relapse logged (${err.relapseCount} total). Reset to 0/2.`);
    render();
    return true;
  }

  const delBtn = e.target.closest('[data-err-delete]');
  if (delBtn) {
    if (confirm('Delete this error log entry permanently?')) {
      await deleteOne('errors', delBtn.dataset.errDelete);
      showToast('Error deleted');
      render();
    }
    return true;
  }

  const imgEl = e.target.closest('[data-err-view-img]');
  if (imgEl) {
    const err = await getOne('errors', imgEl.dataset.errViewImg);
    if (err?.imageData) {
      openModal('Attached Work', `<img class="modal-img" src="${err.imageData}" alt="Attached work" />`);
    }
    return true;
  }

  return false;
      }
