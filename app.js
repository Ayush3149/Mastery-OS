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
import { esc, subjectCategory, renderStatDrilldown, renderView } from './views.js';
import {
  showAddErrorModal,
  handleErrorModalChange,
  handleErrorModalInput,
  handleErrorModalClick,
  handleErrorSubmit,
  handleErrorClick
} from './errors.js';
import {
  showStartSessionModal,
  handleSessionModalChange,
  handleSessionStartSubmit,
  handleSessionClick,
  handleSessionInput,
  handleSessionChange,
  handleSessionModalClick,
  showSessionTopicErrorsModal,
  isSessionNotesLocked,
  updateSessionClockUI
} from './sessions.js';
import {
  showTopicNotesModal,
  showChapterSheetModal,
  handleNotesModalClick,
  handleNotesModalChange,
  handleNotesModalSubmit
} from './notes.js';
import { handleReviewClick, handleReviewChange, handleReviewKeydown } from './review.js';
import { handleReportsClick, handleReportsChange, toLocalDateKey } from './reports.js';
import {
  handleExamsClick,
  handleExamsChange,
  handleExamsInput,
  handleExamsModalClick,
  handleExamsModalChange,
  handleExamsModalSubmit,
  exportExamProfiles,
  importExamProfiles
} from './exams.js';
import {
  handleAISettingsSubmit,
  handleAISettingsClick,
  openProblemFinderModal,
  openStruggleHintModal,
  openDraftCritiqueModal,
  handleAIModalSubmit,
  getSavedProblemErrorPayload,
  exportAIProblemBank,
  importAIProblemBank
} from './ai.js';
import { openSyllabusImportModal } from './syllabus_ai.js';

const nowInit = new Date();

const state = {
  tab: 'syllabus',
  syllabusCategory: 'academics',
  syllabusSubView: null,
  returnContext: null,
  subjectId: null,
  chapterId: null,
  topicId: null,
  openPillars: {},
  statModal: null,
  activeSession: null,
  errorCategory: 'academics',
  errorFilter: 'active',
  errorSubjectFilter: 'all',
  reviewCategory: 'all',
  reviewType: 'mixed',
  reviewSubjectFilter: 'all',
  reviewChapterFilter: 'all',
  reviewQueue: null,
  reportTab: 'calendar',
  reportCategory: 'all',
  reportPeriod: 'weekly',
  reportOffset: 0,
  reportCalYear: nowInit.getFullYear(),
  reportCalMonth: nowInit.getMonth(),
  reportSelectedDate: toLocalDateKey(nowInit.getTime()),
  triageTab: 'audit',
  triageSubject: 'all',
  triageLevel: 'chapters',
  triageTier: 'all',
  activeExamId: null,
  examListTab: 'active',
  examViewTab: 'schedule',
  examTopicSubFilter: 'all',
  examTopicTierFilter: 'all',
  examModalFilter: 'remaining',
  examModalSubFilter: 'all',
  examDraft: null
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
  const firstInput = elModalBody.querySelector('input:not([type="file"]):not([type="search"]):not(.hidden), select');
  if (firstInput) setTimeout(() => firstInput.focus(), 40);
}

function closeModal() {
  state.statModal = null;
  elModalOverlay.classList.add('hidden');
  elModalBody.innerHTML = '';
}

function render() {
  return renderView(state, dom);
}

function showAddSubjectModal() {
  const defaultCat = state.syllabusCategory === 'personal' ? 'personal' : 'academics';
  const defaultMode = defaultCat === 'personal' ? 'custom' : 'conceptual';

  openModal('Add Subject', `
    <form id="form-add-subject">
      <div class="field">
        <label for="sub-name">Subject Name</label>
        <input id="sub-name" class="input" type="text" placeholder="e.g., Physics, English, Russian" required />
      </div>
      <div class="field">
        <label for="sub-category">Section</label>
        <select id="sub-category" class="select">
          <option value="academics" ${defaultCat === 'academics' ? 'selected' : ''}>Academics (Main Syllabus)</option>
          <option value="personal" ${defaultCat === 'personal' ? 'selected' : ''}>Personal (Self-Directed Tracks)</option>
        </select>
      </div>
      <div class="field">
        <label for="sub-mode">Subject Mode</label>
        <select id="sub-mode" class="select">
          <option value="conceptual" ${defaultMode === 'conceptual' ? 'selected' : ''}>Conceptual (Physics, Math, CS)</option>
          <option value="memory" ${defaultMode === 'memory' ? 'selected' : ''}>Memory (Inorganic Chem, Bio, Grammar)</option>
          <option value="expression" ${defaultMode === 'expression' ? 'selected' : ''}>Expression (English, Rhetoric, Debates)</option>
          <option value="custom" ${defaultMode === 'custom' ? 'selected' : ''}>Custom (Self-Defined Milestones)</option>
        </select>
        <div id="mode-hint" class="mode-hint">${esc(MODE_META[defaultMode].hint)}</div>
      </div>
      <button type="submit" class="btn btn-primary">Create Subject</button>
    </form>
  `);
}

function showAddChapterModal() {
  openModal('Add Chapter', `
    <form id="form-add-chapter">
      <div class="field">
        <label for="ch-name">Chapter / Unit Name</label>
        <input id="ch-name" class="input" type="text" placeholder="e.g., Rotational Motion or Cyrillic Script" required />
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
  if (state.activeSession) return;
  if (state.syllabusSubView) {
    if (state.syllabusSubView === 'triage' && state.triageTab === 'planner' && (state.examDraft?.isNew || state.activeExamId)) {
      state.examDraft = null;
      state.activeExamId = null;
      state.examViewTab = 'schedule';
      return render();
    }
    state.syllabusSubView = null;
    state.returnContext = null;
    state.examDraft = null;
    return render();
  }
  if (state.returnContext) {
    const rc = state.returnContext;
    if (rc.kind === 'topic' && state.topicId === rc.topicId) {
      state.syllabusSubView = rc.subView;
      state.subjectId = null;
      state.chapterId = null;
      state.topicId = null;
      state.returnContext = null;
      return render();
    }
    if (rc.kind === 'chapter' && !state.topicId && state.chapterId === rc.chapterId) {
      state.syllabusSubView = rc.subView;
      state.subjectId = null;
      state.chapterId = null;
      state.topicId = null;
      state.returnContext = null;
      return render();
    }
  }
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
    showAddErrorModal(openModal, showToast, { subjectId: subId, category: state.errorCategory });
  }
  if (act === 'add-error-session' && state.activeSession) {
    showAddErrorModal(openModal, showToast, { topicId: state.activeSession.topicId });
  }
  if (act === 'quit-review' && state.reviewQueue) {
    if (state.reviewQueue.index >= state.reviewQueue.items.length || confirm('Leave this blind review session? Graded cards stay saved.')) {
      state.reviewQueue = null;
      render();
    }
  }
});

dom.elNav.addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-btn');
  if (!btn) return;
  if (state.activeSession) {
    showToast('Finish or abort your active session first.');
    return;
  }
  const target = btn.dataset.tab;
  state.returnContext = null;
  if (target === 'syllabus' && state.tab === 'syllabus') {
    state.syllabusSubView = null;
    state.activeExamId = null;
    state.examDraft = null;
    state.subjectId = null;
    state.chapterId = null;
    state.topicId = null;
  }
  if (target === 'review' && state.tab === 'review' && state.reviewQueue && state.reviewQueue.index >= state.reviewQueue.items.length) {
    state.reviewQueue = null;
  }
  state.tab = target;
  render();
});

document.addEventListener('keydown', (e) => {
  if (!elModalOverlay.classList.contains('hidden')) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  handleReviewKeydown(e, state, showToast, render);
});

document.getElementById('btn-modal-close').addEventListener('click', closeModal);
elModalOverlay.addEventListener('click', (e) => {
  if (e.target === elModalOverlay) closeModal();
});

elModalBody.addEventListener('click', async (e) => {
  if (await handleNotesModalClick(e, state, openModal, () => updateSessionClockUI(state), showToast)) return;
  if (await handleSessionModalClick(e, state, openModal, showToast)) return;
  if (await handleExamsModalClick(e, state, openModal, closeModal, render)) return;
  if (await handleErrorModalClick(e, showToast)) return;

  const probToErr = e.target.closest('[data-prob-to-error]');
  if (probToErr) {
    const payload = getSavedProblemErrorPayload(probToErr.dataset.probToError);
    if (!payload) {
      showToast('Could not load saved problem.');
      return;
    }
    return showAddErrorModal(openModal, showToast, {
      topicId: payload.topicId || undefined,
      question: payload.question
    });
  }

  const revealBtn = e.target.closest('[data-reveal-fix]');
  if (revealBtn) {
    if (state.activeSession && isSessionNotesLocked(state.activeSession)) {
      showToast('Fix locked until your Struggle Floor hits 00:00.');
      return;
    }
    const box = document.getElementById(`fix-box-${revealBtn.dataset.revealFix}`);
    if (box) {
      const showing = box.classList.contains('hidden');
      box.classList.toggle('hidden');
      revealBtn.textContent = showing ? 'Hide Breakthrough / Fix' : 'Reveal Breakthrough / Fix';
    }
    return;
  }

  const thumb = e.target.closest('[data-toggle-thumb]');
  if (thumb) {
    thumb.classList.toggle('expanded');
    return;
  }

  const statFilter = e.target.closest('[data-stat-filter]');
  if (statFilter && state.statModal) {
    state.statModal.viewFilter = statFilter.dataset.statFilter;
    return renderStatDrilldown(state.statModal, openModal);
  }

  const jumpTop = e.target.closest('[data-jump-topic]');
  if (jumpTop) {
    state.syllabusSubView = null;
    state.returnContext = null;
    state.tab = 'syllabus';
    state.subjectId = jumpTop.dataset.jumpSub;
    state.chapterId = jumpTop.dataset.jumpCh;
    state.topicId = jumpTop.dataset.jumpTopic;
    closeModal();
    return render();
  }
});

elModalBody.addEventListener('change', async (e) => {
  if (e.target.id === 'sub-mode') {
    const hint = document.getElementById('mode-hint');
    if (hint) hint.textContent = MODE_META[e.target.value]?.hint || '';
  }
  if (await handleExamsModalChange(e, state, openModal, render)) return;
  await handleErrorModalChange(e, showToast);
  handleSessionModalChange(e);
  await handleNotesModalChange(e, showToast);
});

elModalBody.addEventListener('input', (e) => {
  handleErrorModalInput(e);
});

elModalBody.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (await handleNotesModalSubmit(e.target, closeModal, showToast, render)) return;
  if (await handleExamsModalSubmit(e.target, state, closeModal, showToast, render)) return;
  if (await handleAIModalSubmit(e.target, showToast)) return;

  if (e.target.id === 'form-add-subject') {
    const name = document.getElementById('sub-name').value.trim();
    const category = document.getElementById('sub-category').value;
    const mode = document.getElementById('sub-mode').value;
    if (!name) return;
    await putOne('subjects', { id: uid('sub'), name, category, mode, createdAt: Date.now() });
    state.syllabusCategory = category;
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
      checkDates: {},
      customTasks: [],
      coreClearedAt: null,
      masteredAt: null,
      notes: { skeleton: '', boundaries: '', triggers: '' },
      fsrs: null,
      createdAt: Date.now()
    });
    closeModal();
    showToast(`Added ${name}`);
    render();
  } else if (e.target.id === 'form-add-error') {
    await handleErrorSubmit(e.target, closeModal, showToast, render);
  } else if (e.target.id === 'form-start-session') {
    await handleSessionStartSubmit(e.target, state, closeModal, showToast, render);
  }
});

dom.elMain.addEventListener('input', (e) => {
  handleSessionInput(e, state);
  handleExamsInput(e, state);
});

dom.elMain.addEventListener('submit', async (e) => {
  if (e.target.id === 'form-ai-settings') {
    e.preventDefault();
    await handleAISettingsSubmit(e.target, showToast, render);
    return;
  }

  if (e.target.id === 'form-add-custom-task' && state.topicId) {
    e.preventDefault();
    const input = document.getElementById('custom-task-input');
    const label = input?.value.trim();
    if (!label) return;
    const topic = await getOne('topics', state.topicId);
    if (!topic) return;
    topic.customTasks = Array.isArray(topic.customTasks) ? topic.customTasks : [];
    topic.customTasks.push({ id: uid('ct'), label });
    await putOne('topics', topic);
    showToast('Milestone added');
    render();
  }
});

dom.elMain.addEventListener('click', async (e) => {
  if (e.target.closest('[data-sess-open-notes]') && state.activeSession) {
    await showTopicNotesModal(state.activeSession.topicId, openModal, {
      session: state.activeSession,
      locked: isSessionNotesLocked(state.activeSession),
      activeTab: 'topic'
    });
    updateSessionClockUI(state);
    return;
  }

  if (e.target.closest('[data-sess-open-errors]') && state.activeSession) {
    return showSessionTopicErrorsModal(state, openModal);
  }

  if (e.target.closest('[data-sess-ai-hint]') && state.activeSession) {
    return openStruggleHintModal(
      state.activeSession,
      isSessionNotesLocked(state.activeSession),
      openModal,
      showToast
    );
  }

  if (e.target.closest('[data-sess-ai-critique]') && state.activeSession) {
    return openDraftCritiqueModal(state.activeSession, openModal, showToast);
  }

  if (e.target.closest('[data-open-ai-syllabus]')) {
    return openSyllabusImportModal(
      { category: state.syllabusCategory },
      openModal,
      closeModal,
      showToast,
      render
    );
  }

  const aiSylSubBtn = e.target.closest('[data-open-ai-syllabus-sub]');
  if (aiSylSubBtn) {
    return openSyllabusImportModal(
      { subjectId: aiSylSubBtn.dataset.openAiSyllabusSub, category: state.syllabusCategory },
      openModal,
      closeModal,
      showToast,
      render
    );
  }

  const aiFinderBtn = e.target.closest('[data-ai-finder]');
  if (aiFinderBtn) {
    return openProblemFinderModal({
      topicId: aiFinderBtn.dataset.aiTop,
      pillarKey: aiFinderBtn.dataset.aiPillar,
      scope: aiFinderBtn.dataset.aiScope || 'mastery',
      locked: !!(state.activeSession && isSessionNotesLocked(state.activeSession))
    }, openModal);
  }

  if (await handleAISettingsClick(e, showToast, render)) return;
  if (await handleSessionClick(e, state, showToast, render)) return;
  if (await handleExamsClick(e, state, openModal, showToast, render)) return;
  if (handleReportsClick(e, state, render)) return;
  if (await handleReviewClick(e, state, showToast, render)) return;
  if (await handleErrorClick(e, state, openModal, showToast, render)) return;

  const openNotesBtn = e.target.closest('[data-open-topic-notes]');
  if (openNotesBtn) {
    return showTopicNotesModal(openNotesBtn.dataset.openTopicNotes, openModal, {
      session: null,
      locked: false,
      activeTab: 'topic'
    });
  }

  const openSheetBtn = e.target.closest('[data-open-chapter-sheet]');
  if (openSheetBtn) {
    return showChapterSheetModal(openSheetBtn.dataset.openChapterSheet, openModal);
  }

  const startSessBtn = e.target.closest('[data-start-session]');
  if (startSessBtn) {
    return showStartSessionModal(startSessBtn.dataset.startSession, openModal, showToast);
  }

  const delSessBtn = e.target.closest('[data-del-session]');
  if (delSessBtn) {
    if (confirm('Delete this logged session?')) {
      await deleteOne('sessions', delSessBtn.dataset.delSession);
      showToast('Session deleted');
      render();
    }
    return;
  }

  const catBtn = e.target.closest('[data-syl-cat]');
  if (catBtn) {
    state.syllabusCategory = catBtn.dataset.sylCat;
    return render();
  }

  const statBtn = e.target.closest('[data-open-stat]');
  if (statBtn) {
    state.statModal = {
      metric: statBtn.dataset.openStat,
      scopeType: statBtn.dataset.statScope,
      scopeId: statBtn.dataset.statId,
      viewFilter: 'done'
    };
    return renderStatDrilldown(state.statModal, openModal);
  }

  const toggleSubCat = e.target.closest('[data-toggle-sub-cat]');
  if (toggleSubCat) {
    const sub = await getOne('subjects', toggleSubCat.dataset.toggleSubCat);
    if (sub) {
      sub.category = subjectCategory(sub) === 'personal' ? 'academics' : 'personal';
      await putOne('subjects', sub);
      state.syllabusCategory = sub.category;
      showToast(`Moved to ${sub.category === 'personal' ? 'Personal' : 'Academics'}`);
      render();
    }
    return;
  }

  const delCustomTask = e.target.closest('[data-del-custom-task]');
  if (delCustomTask && state.topicId) {
    if (!confirm('Remove this milestone?')) return;
    const taskId = delCustomTask.dataset.delCustomTask;
    const topic = await getOne('topics', state.topicId);
    if (!topic) return;
    topic.customTasks = (topic.customTasks || []).filter((t) => t.id !== taskId);
    if (topic.checks) delete topic.checks[taskId];
    if (topic.checkDates) delete topic.checkDates[taskId];
    await putOne('topics', topic);
    showToast('Milestone removed');
    return render();
  }

  const lockedEl = e.target.closest('[data-locked-msg]');
  if (lockedEl) {
    showToast(lockedEl.dataset.lockedMsg);
    return;
  }

  const jumpErr = e.target.closest('[data-jump-errors]');
  if (jumpErr) {
    const subId = jumpErr.dataset.jumpErrors;
    const sub = await getOne('subjects', subId);
    state.returnContext = null;
    state.errorCategory = subjectCategory(sub);
    state.errorSubjectFilter = subId;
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
    state.returnContext = null;
    state.subjectId = openSub.dataset.openSubject;
    state.chapterId = null;
    state.topicId = null;
    return render();
  }

  const openCh = e.target.closest('[data-open-chapter]');
  if (openCh) {
    state.returnContext = null;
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
      state.returnContext = null;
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
      if (state.returnContext?.kind === 'chapter' && state.returnContext.chapterId === state.chapterId) {
        state.syllabusSubView = state.returnContext.subView;
        state.subjectId = null;
        state.chapterId = null;
        state.topicId = null;
        state.returnContext = null;
      } else {
        state.chapterId = null;
      }
      showToast('Chapter deleted');
      render();
    }
    return;
  }

  const delTop = e.target.closest('[data-delete-topic]');
  if (delTop) {
    if (confirm('Delete this topic?')) {
      await deleteTopicCascade(delTop.dataset.deleteTopic);
      if (state.returnContext?.kind === 'topic' && state.returnContext.topicId === state.topicId) {
        state.syllabusSubView = state.returnContext.subView;
        state.subjectId = null;
        state.chapterId = null;
        state.topicId = null;
        state.returnContext = null;
      } else {
        state.topicId = null;
      }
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
      payload.examProfiles = exportExamProfiles();
      payload.aiProblemBank = exportAIProblemBank();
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
  if (handleSessionChange(e, state)) return;
  if (await handleExamsChange(e, state, showToast, render)) return;
  if (handleReportsChange(e, state, render)) return;
  if (handleReviewChange(e, state, render)) return;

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
    topic.checkDates = topic.checkDates || {};
    topic.checks[taskId] = e.target.checked;
    if (e.target.checked) {
      topic.checkDates[taskId] = Date.now();
    } else {
      delete topic.checkDates[taskId];
    }

    const after = getTopicEvaluation(topic, subject.mode, activeErrCount);
    if (!after.isCustom && after.clearedCore && !topic.coreClearedAt) {
      topic.coreClearedAt = Date.now();
    }
    if (after.mastered && !topic.masteredAt) {
      topic.masteredAt = Date.now();
    } else if (!after.mastered && topic.masteredAt) {
      topic.masteredAt = null;
    }
    await putOne('topics', topic);

    if (after.isCustom) {
      if (!before.mastered && after.mastered) showToast('All custom milestones completed.');
    } else if (!before.p5Unlocked && after.p5Unlocked) {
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
      const parsed = JSON.parse(await file.text());
      const { examProfiles, aiProblemBank, ...dbOnly } = parsed;
      await importDatabase(dbOnly);
      if (Array.isArray(examProfiles)) {
        importExamProfiles(examProfiles);
      }
      if (aiProblemBank && typeof aiProblemBank === 'object' && !Array.isArray(aiProblemBank)) {
        importAIProblemBank(aiProblemBank);
      }
      state.syllabusSubView = null;
      state.returnContext = null;
      state.subjectId = null;
      state.chapterId = null;
      state.topicId = null;
      state.reviewQueue = null;
      state.reviewSubjectFilter = 'all';
      state.reviewChapterFilter = 'all';
      state.errorSubjectFilter = 'all';
      state.triageSubject = 'all';
      state.activeExamId = null;
      state.examListTab = 'active';
      state.examDraft = null;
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
