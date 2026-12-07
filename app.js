import {
  initDB,
  requestPersistence,
  getOne,
  getByIndex,
  putOne,
  deleteOne,
  exportDatabase,
  importDatabase,
  uid
} from './db.js';
import {
  MODE_META,
  PILLAR_TEMPLATES,
  getPillar4LockInfo,
  getTopicEvaluation,
  loadStarterSyllabus
} from './pillars.js';
import { esc, renderView } from './views.js';
import {
  showAddErrorModal,
  handleErrorModalChange,
  handleErrorModalInput,
  handleErrorSubmit,
  handleErrorClick
} from './errors.js';

const state = {
  tab: 'syllabus',
  subjectId: null,
  chapterId: null,
  topicId: null,
  openPillars: {},
  errorFilter: 'active',
  errorSubjectFilter: 'all'
};

const dom = {
  elMain: document.getElementById('app-main'),
  elTitle: document.getElementById('header-title'),
  elSub: document.getElementById('header-subtitle'),
  elBack: document.getElementById('btn-back'),
  elAction: document.getElementById('btn-header-action'),
  elNav: document.getElementById('bottom-nav')
};

const elModalOverlay = document.getElementById('modal-overlay');
const elModalTitle = document.getElementById('modal-title');
const elModalBody = document.getElementById('modal-body');
const elToast = document.getElementById('toast');

let toastTimer = null;

function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.add('hidden'), 2600);
}

function openModal(title, html) {
  elModalTitle.textContent = title;
  elModalBody.innerHTML = html;
  elModalOverlay.classList.remove('hidden');
  const firstInput = elModalBody.querySelector('input:not([type="file"]):not([type="search"]), select');
  if (firstInput) setTimeout(() => firstInput.focus(), 40);
}

function closeModal() {
  elModalOverlay.classList.add('hidden');
  elModalBody.innerHTML = '';
}

function render() {
  return renderView(state, dom);
}

function showAddSubjectModal() {
  openModal('Add Subject', `
    <form id="form-add-subject">
      <div class="field">
        <label for="sub-name">Subject Name</label>
        <input id="sub-name" class="input" type="text" placeholder="e.g., Physics, English, Russian" required />
      </div>
      <div class="field">
        <label for="sub-mode">Subject Mode</label>
        <select id="sub-mode" class="select">
          <option value="conceptual">Conceptual (Physics, Math, CS)</option>
          <option value="memory">Memory (Inorganic Chem, Bio, Russian)</option>
          <option value="expression">Expression (English, Rhetoric, Debates)</option>
        </select>
        <div id="mode-hint" class="mode-hint">${esc(MODE_META.conceptual.hint)}</div>
      </div>
      <button type="submit" class="btn btn-primary">Create Subject</button>
    </form>
  `);
}

function showAddChapterModal() {
  openModal('Add Chapter', `
    <form id="form-add-chapter">
      <div class="field">
        <label for="ch-name">Chapter Name</label>
        <input id="ch-name" class="input" type="text" placeholder="e.g., Rotational Motion" required />
      </div>
      <button type="submit" class="btn btn-primary">Create Chapter</button>
    </form>
  `);
}

function showAddTopicModal() {
  openModal('Add Topic', `
    <form id="form-add-topic">
      <div class="field">
        <label for="top-name">Topic Name</label>
        <input id="top-name" class="input" type="text" placeholder="e.g., Torque & Angular Momentum" required />
      </div>
      <button type="submit" class="btn btn-primary">Create Topic</button>
    </form>
  `);
}

async function deleteTopicCascade(topicId) {
  const [errs, sess] = await Promise.all([
    getByIndex('errors', 'by_topic', topicId),
    getByIndex('sessions', 'by_topic', topicId)
  ]);
  for (const e of errs) await deleteOne('errors', e.id);
  for (const s of sess) await deleteOne('sessions', s.id);
  await deleteOne('topics', topicId);
}

async function deleteChapterCascade(chapterId) {
  const tops = await getByIndex('topics', 'by_chapter', chapterId);
  for (const t of tops) await deleteTopicCascade(t.id);
  await deleteOne('chapters', chapterId);
}

async function deleteSubjectCascade(subjectId) {
  const chs = await getByIndex('chapters', 'by_subject', subjectId);
  for (const c of chs) await deleteChapterCascade(c.id);
  await deleteOne('subjects', subjectId);
}

dom.elBack.addEventListener('click', () => {
  if (state.topicId) state.topicId = null;
  else if (state.chapterId) state.chapterId = null;
  else if (state.subjectId) state.subjectId = null;
  render();
});

dom.elAction.addEventListener('click', () => {
  const act = dom.elAction.dataset.action;
  if (act === 'add-subject') showAddSubjectModal();
  if (act === 'add-chapter') showAddChapterModal();
  if (act === 'add-topic') showAddTopicModal();
  if (act === 'add-error') {
    const subId = state.errorSubjectFilter !== 'all' ? state.errorSubjectFilter : null;
    showAddErrorModal(openModal, showToast, { subjectId: subId });
  }
});

dom.elNav.addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-btn');
  if (!btn) return;
  const target = btn.dataset.tab;
  if (target === 'syllabus' && state.tab === 'syllabus') {
    state.subjectId = null;
    state.chapterId = null;
    state.topicId = null;
  }
  state.tab = target;
  render();
});

document.getElementById('btn-modal-close').addEventListener('click', closeModal);
elModalOverlay.addEventListener('click', (e) => {
  if (e.target === elModalOverlay) closeModal();
});

elModalBody.addEventListener('change', (e) => {
  if (e.target.id === 'sub-mode') {
    const hint = document.getElementById('mode-hint');
    if (hint) hint.textContent = MODE_META[e.target.value]?.hint || '';
  }
  handleErrorModalChange(e);
});

elModalBody.addEventListener('input', (e) => {
  handleErrorModalInput(e);
});
elModalBody.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'form-add-subject') {
    const name = document.getElementById('sub-name').value.trim();
    const mode = document.getElementById('sub-mode').value;
    if (!name) return;
    await putOne('subjects', { id: uid('sub'), name, mode, createdAt: Date.now() });
    closeModal();
    showToast(`Added ${name}`);
    render();
  } else if (e.target.id === 'form-add-chapter') {
    const name = document.getElementById('ch-name').value.trim();
    if (!name) return;
    await putOne('chapters', {
      id: uid('ch'),
      subjectId: state.subjectId,
      name,
      compressionDone: false,
      triggerSheet: '',
      createdAt: Date.now()
    });
    closeModal();
    showToast(`Added ${name}`);
    render();
  } else if (e.target.id === 'form-add-topic') {
    const name = document.getElementById('top-name').value.trim();
    if (!name) return;
    await putOne('topics', {
      id: uid('top'),
      subjectId: state.subjectId,
      chapterId: state.chapterId,
      name,
      checks: {},
      coreClearedAt: null,
      notes: { skeleton: '', boundaries: '', triggers: '' },
      fsrs: null,
      createdAt: Date.now()
    });
    closeModal();
    showToast(`Added ${name}`);
    render();
  } else if (e.target.id === 'form-add-error') {
    await handleErrorSubmit(e.target, closeModal, showToast, render);
  }
});

dom.elMain.addEventListener('click', async (e) => {
  if (await handleErrorClick(e, state, openModal, showToast, render)) return;

  const lockedEl = e.target.closest('[data-locked-msg]');
  if (lockedEl) {
    showToast(lockedEl.dataset.lockedMsg);
    return;
  }

  const jumpErr = e.target.closest('[data-jump-errors]');
  if (jumpErr) {
    state.errorSubjectFilter = jumpErr.dataset.jumpErrors;
    state.errorFilter = 'active';
    state.tab = 'errors';
    return render();
  }

  const logTopicErr = e.target.closest('[data-log-topic-error]');
  if (logTopicErr) {
    return showAddErrorModal(openModal, showToast, { topicId: logTopicErr.dataset.logTopicError });
  }

  const openSub = e.target.closest('[data-open-subject]');
  if (openSub) {
    state.subjectId = openSub.dataset.openSubject;
    state.chapterId = null;
    state.topicId = null;
    return render();
  }

  const openCh = e.target.closest('[data-open-chapter]');
  if (openCh) {
    state.chapterId = openCh.dataset.openChapter;
    state.topicId = null;
    return render();
  }

  const openTop = e.target.closest('[data-open-topic]');
  if (openTop) {
    state.topicId = openTop.dataset.openTopic;
    return render();
  }

  const togglePillar = e.target.closest('[data-toggle-pillar]');
  if (togglePillar && state.topicId) {
    const key = togglePillar.dataset.togglePillar;
    state.openPillars[state.topicId] = state.openPillars[state.topicId] === key ? null : key;
    return render();
  }

  const toggleComp = e.target.closest('[data-toggle-compression]');
  if (toggleComp) {
    const ch = await getOne('chapters', toggleComp.dataset.toggleCompression);
    if (ch) {
      ch.compressionDone = !ch.compressionDone;
      await putOne('chapters', ch);
      showToast(ch.compressionDone ? 'Chapter Trigger Sheet marked done' : 'Marked incomplete');
      render();
    }
    return;
  }

  const delSub = e.target.closest('[data-delete-subject]');
  if (delSub) {
    if (confirm('Delete this subject and all its chapters/topics?')) {
      await deleteSubjectCascade(delSub.dataset.deleteSubject);
      state.subjectId = null;
      showToast('Subject deleted');
      render();
    }
    return;
  }

  const delCh = e.target.closest('[data-delete-chapter]');
  if (delCh) {
    if (confirm('Delete this chapter and all its topics?')) {
      await deleteChapterCascade(delCh.dataset.deleteChapter);
      state.chapterId = null;
      showToast('Chapter deleted');
      render();
    }
    return;
  }

  const delTop = e.target.closest('[data-delete-topic]');
  if (delTop) {
    if (confirm('Delete this topic?')) {
      await deleteTopicCascade(delTop.dataset.deleteTopic);
      state.topicId = null;
      showToast('Topic deleted');
      render();
    }
    return;
  }

  const clickBtn = e.target.closest('[data-click]');
  if (clickBtn) {
    const cmd = clickBtn.dataset.click;
    if (cmd === 'open-add-subject') return showAddSubjectModal();
    if (cmd === 'open-add-chapter') return showAddChapterModal();
    if (cmd === 'open-add-topic') return showAddTopicModal();
    if (cmd === 'load-starter') {
      await loadStarterSyllabus();
      showToast('Starter syllabus loaded');
      return render();
    }
    if (cmd === 'export-json') {
      const payload = await exportDatabase();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mastery-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup exported');
      return;
    }
    if (cmd === 'trigger-import-json') {
      const input = document.getElementById('input-import-file');
      if (input) input.click();
    }
  }
});

dom.elMain.addEventListener('change', async (e) => {
  if (e.target.id === 'err-subject-filter') {
    state.errorSubjectFilter = e.target.value;
    return render();
  }

  if (e.target.matches('[data-check-task]') && state.topicId) {
    if (!e.target.checked && e.target.dataset.confirmUncheck === '1') {
      if (!confirm('Uncheck this completed Pillar 4 milestone? (Your P1-P3 timer stays intact.)')) {
        e.target.checked = true;
        return;
      }
    }

    const taskId = e.target.dataset.checkTask;
    const pillarKey = e.target.dataset.pillarKey;
    const [topic, subject, topicErrors] = await Promise.all([
      getOne('topics', state.topicId),
      getOne('subjects', state.subjectId),
      getByIndex('errors', 'by_topic', state.topicId)
    ]);
    if (!topic || !subject) return;

    const activeErrCount = topicErrors.filter((x) => !x.archived).length;
    const before = getTopicEvaluation(topic, subject.mode, activeErrCount);

    if (e.target.checked && pillarKey === 'p4') {
      const tpl = PILLAR_TEMPLATES[subject.mode] || PILLAR_TEMPLATES.conceptual;
      const p4 = tpl.find((p) => p.key === 'p4');
      const taskObj = p4?.tasks.find((t) => t.id === taskId);
      if (taskObj) {
        const lock = getPillar4LockInfo(topic, taskObj, before.clearedCore);
        if (lock.locked) {
          e.target.checked = false;
          showToast(lock.reason);
          return;
        }
      }
    }

    topic.checks = topic.checks || {};
    topic.checks[taskId] = e.target.checked;

    const after = getTopicEvaluation(topic, subject.mode, activeErrCount);
    if (after.clearedCore && !topic.coreClearedAt) {
      topic.coreClearedAt = Date.now();
    }
    await putOne('topics', topic);

    if (!before.p5Unlocked && after.p5Unlocked) {
      showToast('P1-P3 cleared. Pillar 5 unlocked and Pillar 4 timers started.');
    } else if (!before.mastered && after.mastered) {
      showToast('Topic mastered.');
    }
    return render();
  }

  if (e.target.id === 'input-import-file') {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm('Importing a backup replaces all current local data. Continue?')) {
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      await importDatabase(JSON.parse(text));
      state.subjectId = null;
      state.chapterId = null;
      state.topicId = null;
      showToast('Backup restored successfully');
      render();
    } catch (err) {
      showToast(err.message || 'Failed to import backup');
    }
  }
});

async function boot() {
  try {
    await initDB();
    await requestPersistence();
    await render();
  } catch (err) {
    dom.elMain.innerHTML = `<div class="card"><h3>Boot Error</h3><p class="card-meta">${esc(err.message || String(err))}</p></div>`;
  }
}

boot();
    
