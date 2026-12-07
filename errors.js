import { getAll, getOne, putOne, deleteOne, uid } from './db.js';

const TAG_SETS = {
  stem: [
    { value: 'P1', label: 'P1 · Concept / Architecture Gap', cls: 'tag-p1' },
    { value: 'P2', label: 'P2 · Missed Boundary / Exception', cls: 'tag-p2' },
    { value: 'P3', label: 'P3 · Fooled by Surface Disguise', cls: 'tag-p3' }
  ],
  expression: [
    { value: 'Format', label: 'Format · Structure / Word Limit', cls: 'tag-p1' },
    { value: 'Evidence', label: 'Evidence · Weak Logic / Text', cls: 'tag-p2' },
    { value: 'Filler', label: 'Filler · Own-Goal / Fluff / Grammar', cls: 'tag-p3' }
  ]
};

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
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function tagsForMode(mode) {
  return mode === 'expression' ? TAG_SETS.expression : TAG_SETS.stem;
}

function tagClass(tag) {
  if (tag === 'P1' || tag === 'Format') return 'tag-p1';
  if (tag === 'P2' || tag === 'Evidence') return 'tag-p2';
  return 'tag-p3';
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
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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

  const activeAll = errors.filter((e) => !e.archived);
  const retiredAll = errors.filter((e) => e.archived);

  // Find dominant error tag among active mistakes
  const counts = {};
  for (const e of activeAll) counts[e.tag] = (counts[e.tag] || 0) + 1;
  const topLeak = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'None';

  dom.elSub.textContent = `${activeAll.length} active · ${retiredAll.length} retired`;

  const today = localToday();
  let list = state.errorFilter === 'archived' ? retiredAll : activeAll;
  if (state.errorSubjectFilter !== 'all') {
    list = list.filter((e) => e.subjectId === state.errorSubjectFilter);
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  let html = `
    <div class="stats-strip">
      <div class="stat-box"><div class="stat-value">${activeAll.length}</div><div class="stat-label">Active</div></div>
      <div class="stat-box"><div class="stat-value">${retiredAll.length}</div><div class="stat-label">Retired 2/2</div></div>
      <div class="stat-box"><div class="stat-value">${esc(topLeak)}</div><div class="stat-label">Top Leak</div></div>
    </div>

    <div class="pill-row">
      <button class="filter-pill ${state.errorFilter === 'active' ? 'active' : ''}" data-err-filter="active">Active (${activeAll.length})</button>
      <button class="filter-pill ${state.errorFilter === 'archived' ? 'active' : ''}" data-err-filter="archived">Retired 2/2 (${retiredAll.length})</button>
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
    html += `
      <div class="empty-state">
        <h2>${state.errorFilter === 'archived' ? 'No Retired Errors Yet' : 'No Active Errors'}</h2>
        <p>${state.errorFilter === 'archived'
          ? 'Mistakes move here only after you solve them cold on two separate days.'
          : 'Log mistakes from Pillar 2–5 practice with the exact trap that fooled you.'}</p>
        ${state.errorFilter === 'active' ? '<button class="btn btn-primary" data-err-open-add="1">+ Log First Error</button>' : ''}
      </div>
    `;
  } else {
    html += `<div class="card-list">`;
    for (const err of list) {
      const subName = subMap[err.subjectId]?.name || 'Subject';
      const topName = topMap[err.topicId]?.name || 'Topic';
      const solves = err.cleanSolves || 0;
      const lockedToday = !err.archived && solves === 1 && err.lastSolvedDate === today;

      html += `
        <div class="card">
          <div class="card-top">
            <div style="min-width:0;">
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                <span class="badge ${tagClass(err.tag)}">${esc(err.tag)}</span>
                <span class="badge ${err.archived ? 'badge-success' : 'badge-warn'}">${solves}/2 Clean</span>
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
              <button class="btn ${lockedToday ? '' : 'btn-primary'}" data-err-solve="${esc(err.id)}">
                ${lockedToday ? '🔒 Wait Until Tomorrow (1/2)' : `✓ Solved Cold (${solves}/2 → ${solves + 1}/2)`}
              </button>
              ${solves > 0 ? `<button class="btn btn-danger" data-err-reset="${esc(err.id)}">Missed Again (Reset 0/2)</button>` : ''}
            ` : `
              <button class="btn" data-err-reset="${esc(err.id)}">Reopen to Active (0/2)</button>
            `}
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  dom.elMain.innerHTML = html;
}

export async function showAddErrorModal(openModal, showToast, preselectedTopicId = null) {
  const [subjects, chapters, topics] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics')
  ]);

  if (topics.length === 0) {
    showToast('Add a subject, chapter & topic in Syllabus first');
    return;
  }

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));

  const sortedTopics = [...topics].sort((a, b) => {
    const sa = subMap[a.subjectId]?.name || '';
    const sb = subMap[b.subjectId]?.name || '';
    return sa.localeCompare(sb) || a.name.localeCompare(b.name);
  });

  const initialTopic = sortedTopics.find((t) => t.id === preselectedTopicId) || sortedTopics[0];
  const initialMode = subMap[initialTopic.subjectId]?.mode || 'conceptual';
  const initialTags = tagsForMode(initialMode);

  openModal('Log Diagnostic Error', `
    <form id="form-add-error">
      <div class="field">
        <label for="err-topic">Topic</label>
        <select id="err-topic" class="select" required>
          ${sortedTopics.map((t) => {
            const sub = subMap[t.subjectId];
            const ch = chMap[t.chapterId];
            const label = `${sub?.name || 'Subject'} · ${ch?.name || 'Chapter'} — ${t.name}`;
            const sel = t.id === initialTopic.id ? 'selected' : '';
            return `<option value="${esc(t.id)}" data-mode="${esc(sub?.mode || 'conceptual')}" ${sel}>${esc(label)}</option>`;
          }).join('')}
        </select>
      </div>

      <div class="field">
        <label for="err-tag">Broken Pillar / Failure Tag</label>
        <select id="err-tag" class="select" required>
          ${initialTags.map((tg) => `<option value="${esc(tg.value)}">${esc(tg.label)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="err-trap">1-Line Trap / What Fooled You (Required)</label>
        <input id="err-trap" class="input" type="text" placeholder="e.g., Applied conservation of energy despite non-conservative friction" required />
      </div>

      <div class="field">
        <label for="err-question">Question / Source (Optional)</label>
        <input id="err-question" class="input" type="text" placeholder="e.g., HC Verma Ch.5 Q24 or Debate on AI Regulation" />
      </div>

      <div class="field">
        <label for="err-fix">Breakthrough / Correct Rule (Optional)</label>
        <textarea id="err-fix" class="textarea" rows="2" placeholder="What exact trigger or fix stops this mistake next time?"></textarea>
      </div>

      <div class="field">
        <label for="err-photo">Whiteboard / Notebook Photo (Optional, Stored Offline)</label>
        <input id="err-photo" class="input" type="file" accept="image/*" />
      </div>

      <button type="submit" class="btn btn-primary">Save to Error Log (0/2)</button>
    </form>
  `);
}

export function syncErrorTagOptions(topicSelect) {
  const tagSelect = document.getElementById('err-tag');
  if (!tagSelect) return;
  const opt = topicSelect.options[topicSelect.selectedIndex];
  const mode = opt?.dataset.mode || 'conceptual';
  const tags = tagsForMode(mode);
  tagSelect.innerHTML = tags.map((tg) => `<option value="${esc(tg.value)}">${esc(tg.label)}</option>`).join('');
}

export async function handleErrorSubmit(form, closeModal, showToast, render) {
  const topicId = form.querySelector('#err-topic').value;
  const tag = form.querySelector('#err-tag').value;
  const trap = form.querySelector('#err-trap').value.trim();
  const question = form.querySelector('#err-question').value.trim();
  const fix = form.querySelector('#err-fix').value.trim();
  const file = form.querySelector('#err-photo').files?.[0];

  if (!topicId || !trap) return;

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
    lastSolvedDate: null,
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
    showAddErrorModal(openModal, showToast);
    return true;
  }

  const solveBtn = e.target.closest('[data-err-solve]');
  if (solveBtn) {
    const err = await getOne('errors', solveBtn.dataset.errSolve);
    if (!err) return true;
    const today = localToday();
    if ((err.cleanSolves || 0) === 1 && err.lastSolvedDate === today) {
      showToast('Anti-cheat lock: solve cold again tomorrow for 2/2.');
      return true;
    }
    err.cleanSolves = (err.cleanSolves || 0) + 1;
    err.lastSolvedDate = today;
    if (err.cleanSolves >= 2) {
      err.archived = true;
      showToast('Error retired cleanly (2/2)!');
    } else {
      showToast('1/2 logged. Re-test cold on another day to retire.');
    }
    await putOne('errors', err);
    render();
    return true;
  }

  const resetBtn = e.target.closest('[data-err-reset]');
  if (resetBtn) {
    const err = await getOne('errors', resetBtn.dataset.errReset);
    if (!err) return true;
    err.cleanSolves = 0;
    err.lastSolvedDate = null;
    err.archived = false;
    await putOne('errors', err);
    showToast('Reset to 0/2 active');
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
  
