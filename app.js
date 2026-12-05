import {
  initDB,
  requestPersistence,
  getStorageInfo,
  getAll,
  getOne,
  getByIndex,
  putOne,
  deleteOne,
  exportDatabase,
  importDatabase,
  uid
} from './db.js';

/* ---------- Subject Mode Pillar Blueprints ---------- */
const MODE_META = {
  conceptual: {
    label: 'Conceptual',
    hint: 'Best for Physics, Math, CS. Uses derivations, faded examples, invariant triggers, and productive failure.'
  },
  memory: {
    label: 'Memory',
    hint: 'Best for Inorganic Chem, Bio, Russian. Uses causal skeletons, exception tables, and reversed scenarios.'
  },
  expression: {
    label: 'Expression',
    hint: 'Best for English, Rhetoric, Debates. Uses model deconstruction, word-limit drills, dual-side arguments, and speech audits.'
  }
};

const PILLAR_TEMPLATES = {
  conceptual: [
    {
      key: 'p0', code: 'PRE', title: 'Pre-Work Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: '5–10 min textbook skim (terms, formulas, 1–2 questions)' },
        { id: 'p0_2', label: 'Active lecture capture (pause to predict, mark ? gaps)' }
      ]
    },
    {
      key: 'p1', code: 'P1', title: 'Structural Encoding & Fading', sub: 'Build the mental skeleton',
      tasks: [
        { id: 'p1_1', label: 'Reconstruct blank-page skeleton / derivations from scratch' },
        { id: 'p1_2', label: 'Patch ? gaps from textbook & self-explain every step' },
        { id: 'p1_3', label: 'Complete 3-step faded solved examples (full -> half -> cold)' }
      ]
    },
    {
      key: 'p2', code: 'P2', title: 'Boundaries & Standard Archetypes', sub: 'Find where rules break',
      tasks: [
        { id: 'p2_1', label: 'Extract textbook fine-print conditions & limiting cases' },
        { id: 'p2_2', label: 'Solve 2–4 clean problems of every standard textbook type' },
        { id: 'p2_3', label: 'Map look-alike traps & non-examples side-by-side' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Analogical Alignment & Higher-Order', sub: 'Beat surface disguises',
      tasks: [
        { id: 'p3_1', label: 'Solve twisted higher-order problems (5–10 min struggle floor)' },
        { id: 'p3_2', label: 'Name governing deep principle before writing equations' },
        { id: 'p3_3', label: 'Write side-by-side Invariant Triggers for disguised pairs' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Interleaved Stress-Test & Spaced Review', sub: 'Unlabelled retention',
      tasks: [
        { id: 'p4_1', label: 'Complete Day 3 cold skeleton dump + mixed questions' },
        { id: 'p4_2', label: 'Complete Day 10 blind interleaved set (chapter labels hidden)' },
        { id: 'p4_3', label: 'Retire active Error Log items (2/2 clean spaced solves)' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Cross-Topic Fusion & Beyond-Ceiling', sub: 'Above-exam crucible',
      tasks: [
        { id: 'p5_1', label: 'Solve multi-chapter fusion problems combining 2–3 topics' },
        { id: 'p5_2', label: 'Attack 3–5 above-ceiling problems (15–25 min Productive Failure)' },
        { id: 'p5_3', label: 'Log exact dead-end vs. breakthrough insight contrast' }
      ]
    }
  ],
  memory: [
    {
      key: 'p0', code: 'PRE', title: 'Pre-Work Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: '5–10 min chapter map (headings, trends, core tables)' },
        { id: 'p0_2', label: 'Active source/lecture capture (mark ? exceptions)' }
      ]
    },
    {
      key: 'p1', code: 'P1', title: 'Structural Encoding', sub: 'Wire facts to meaning',
      tasks: [
        { id: 'p1_1', label: 'Group facts into causal/logical skeleton (trends, systems, roots)' },
        { id: 'p1_2', label: 'Self-explain why each governing rule or mechanism holds' },
        { id: 'p1_3', label: 'Reconstruct the skeleton cold on blank paper' }
      ]
    },
    {
      key: 'p2', code: 'P2', title: 'Contrast & Exception Mapping', sub: 'Eliminate confusion',
      tasks: [
        { id: 'p2_1', label: 'Build side-by-side contrast table of exceptions & look-alikes' },
        { id: 'p2_2', label: 'Master every standard textbook question format' },
        { id: 'p2_3', label: 'Verify tricky edge cases & fine-print footnotes' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Higher-Order Application', sub: 'Beyond raw recall',
      tasks: [
        { id: 'p3_1', label: 'Predict outcomes in unfamiliar or reversed scenarios' },
        { id: 'p3_2', label: 'Produce live output (sentences, explanations, or mechanism shifts)' },
        { id: 'p3_3', label: 'Write Invariant Triggers for frequently confused pairs' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Shuffled Stress-Test & Spaced Review', sub: 'Zero chapter clues',
      tasks: [
        { id: 'p4_1', label: 'Complete Day 3 cold dump of skeleton & exceptions' },
        { id: 'p4_2', label: 'Complete Day 10 shuffled cross-chapter quiz (no headers)' },
        { id: 'p4_3', label: 'Retire active Error Log traps (2/2 clean spaced solves)' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Cross-System Synthesis', sub: 'Full-domain mastery',
      tasks: [
        { id: 'p5_1', label: 'Build cross-chapter comparative matrix linking full systems' },
        { id: 'p5_2', label: 'Tackle advanced authentic texts/prompts above exam ceiling' },
        { id: 'p5_3', label: 'Log structural insights from failed predictions' }
      ]
    }
  ],
  expression: [
    {
      key: 'p0', code: 'PRE', title: 'Model & Format Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: 'Read chapter/model text once for thesis, tone & structure' },
        { id: 'p0_2', label: 'Note exact exam format rules, rubric & strict word limits' }
      ]
    },
    {
      key: 'p1', code: 'P1', title: 'Structural Deconstruction', sub: 'Reverse-engineer quality',
      tasks: [
        { id: 'p1_1', label: 'Map thesis, character motives, arguments & literary devices' },
        { id: 'p1_2', label: 'Outline reusable structural blueprint without copying text' },
        { id: 'p1_3', label: 'Reconstruct mandatory format rules from memory' }
      ]
    },
    {
      key: 'p2', code: 'P2', title: 'Constraint & Standard Drills', sub: 'Precision under limits',
      tasks: [
        { id: 'p2_1', label: 'Complete strict word-limit micro-drills (no rambling)' },
        { id: 'p2_2', label: 'Drill standard short answers / grammar transformations' },
        { id: 'p2_3', label: 'Audit draft for format, tone & boundary slips' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Rhetorical Escalation', sub: 'Persuasion & depth',
      tasks: [
        { id: 'p3_1', label: 'Write both sides (For & Against) of a debate or argument' },
        { id: 'p3_2', label: 'Inject 3–5 active vocabulary words naturally into output' },
        { id: 'p3_3', label: 'Add a sharp rebuttal countering the strongest opposing point' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Timed Cold Stress-Test', sub: 'Rubric-graded reps',
      tasks: [
        { id: 'p4_1', label: 'Complete timed cold unseen passage or random prompt' },
        { id: 'p4_2', label: 'Grade strictly on Format / Evidence / Expression rubric' },
        { id: 'p4_3', label: 'Log & fix recurring filler words or own-goal concessions' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Live Output Crucible', sub: 'Fluency under pressure',
      tasks: [
        { id: 'p5_1', label: 'Deliver 2-min unscripted speech/rebuttal & review pacing' },
        { id: 'p5_2', label: 'Write cross-chapter comparative or extrapolation essay' },
        { id: 'p5_3', label: 'Audit final piece for zero fluff & zero concessions' }
      ]
    }
  ]
};

/* ---------- App State ---------- */
const state = {
  tab: 'syllabus',
  subjectId: null,
  chapterId: null,
  topicId: null,
  openPillars: {}
};

/* ---------- DOM Refs ---------- */
const elMain = document.getElementById('app-main');
const elTitle = document.getElementById('header-title');
const elSub = document.getElementById('header-subtitle');
const elBack = document.getElementById('btn-back');
const elAction = document.getElementById('btn-header-action');
const elNav = document.getElementById('bottom-nav');
const elModalOverlay = document.getElementById('modal-overlay');
const elModalTitle = document.getElementById('modal-title');
const elModalBody = document.getElementById('modal-body');
const elToast = document.getElementById('toast');

let toastTimer = null;

/* ---------- Helpers ---------- */
function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.add('hidden'), 2600);
}

function getTopicEvaluation(topic, mode) {
  const template = PILLAR_TEMPLATES[mode] || PILLAR_TEMPLATES.conceptual;
  const checks = topic.checks || {};

  const stages = template.map((p) => {
    const done = p.tasks.filter((t) => !!checks[t.id]).length;
    const total = p.tasks.length;
    return {
      ...p,
      done,
      total,
      complete: done === total
    };
  });

  const p1 = stages.find((s) => s.key === 'p1').complete;
  const p2 = stages.find((s) => s.key === 'p2').complete;
  const p3 = stages.find((s) => s.key === 'p3').complete;
  const p5Unlocked = p1 && p2 && p3;

  const totalTasks = stages.reduce((acc, s) => acc + s.total, 0);
  const doneTasks = stages.reduce((acc, s) => acc + s.done, 0);
  const pct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return {
    stages,
    p5Unlocked,
    clearedCore: p5Unlocked,
    mastered: stages.every((s) => s.complete),
    pct
  };
}

function openModal(title, html) {
  elModalTitle.textContent = title;
  elModalBody.innerHTML = html;
  elModalOverlay.classList.remove('hidden');
  const firstInput = elModalBody.querySelector('input, select');
  if (firstInput) setTimeout(() => firstInput.focus(), 40);
}

function closeModal() {
  elModalOverlay.classList.add('hidden');
  elModalBody.innerHTML = '';
}

/* ---------- Views ---------- */
async function render() {
  // Update bottom nav active state
  elNav.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.tab);
  });

  if (state.tab === 'syllabus') {
    if (state.topicId) return renderTopicView();
    if (state.chapterId) return renderChapterView();
    if (state.subjectId) return renderSubjectView();
    return renderSubjectsDashboard();
  }
  if (state.tab === 'errors') return renderPassPlaceholder('Diagnostic Error Log', 'Coming in Pass 2', 'Log mistakes with P1/P2/P3 or Expression rubric tags and retire them only after 2/2 clean spaced solves.');
  if (state.tab === 'review') return renderPassPlaceholder('FSRS Blind Interleaved Review', 'Coming in Pass 3', 'Automatically queues due topics and active Error Log traps across chapters with chapter headers hidden.');
  if (state.tab === 'settings') return renderSettingsView();
}

async function renderSubjectsDashboard() {
  elBack.classList.add('hidden');
  elTitle.textContent = 'Mastery-OS';
  elSub.textContent = '5-Pillar Syllabus Engine';
  elAction.textContent = '+ Subject';
  elAction.classList.remove('hidden');
  elAction.dataset.action = 'add-subject';

  const [subjects, chapters, topics] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics')
  ]);

  let masteredTopics = 0;
  let coreCleared = 0;
  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));

  for (const t of topics) {
    const mode = subMap[t.subjectId]?.mode || 'conceptual';
    const ev = getTopicEvaluation(t, mode);
    if (ev.clearedCore) coreCleared++;
    if (ev.mastered) masteredTopics++;
  }

  let html = `
    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${topics.length}</div>
        <div class="stat-label">Topics</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${coreCleared}</div>
        <div class="stat-label">P1–P3 Ready</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${masteredTopics}</div>
        <div class="stat-label">Mastered</div>
      </div>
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
        ? Math.round(subTops.reduce((sum, t) => sum + getTopicEvaluation(t, sub.mode).pct, 0) / subTops.length)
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

  elMain.innerHTML = html;
}

async function renderSubjectView() {
  const subject = await getOne('subjects', state.subjectId);
  if (!subject) {
    state.subjectId = null;
    return renderSubjectsDashboard();
  }

  const [chapters, topics] = await Promise.all([
    getByIndex('chapters', 'by_subject', subject.id),
    getByIndex('topics', 'by_subject', subject.id)
  ]);

  elBack.classList.remove('hidden');
  elTitle.textContent = subject.name;
  elSub.textContent = `${MODE_META[subject.mode]?.label || 'Conceptual'} Mode`;
  elAction.textContent = '+ Chapter';
  elAction.classList.remove('hidden');
  elAction.dataset.action = 'add-chapter';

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
      const evals = chTops.map((t) => getTopicEvaluation(t, subject.mode));
      const pct = evals.length
        ? Math.round(evals.reduce((a, e) => a + e.pct, 0) / evals.length)
        : 0;
      const readyForCompression = evals.length > 0 && evals.every((e) => e.clearedCore);

      html += `
        <div class="card card-clickable" data-open-chapter="${esc(ch.id)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(ch.name)}</h3>
              <p class="card-meta">${chTops.length} topic${chTops.length === 1 ? '' : 's'} · ${pct}% overall</p>
            </div>
            ${ch.compressionDone
              ? '<span class="badge badge-success">Sheet Done</span>'
              : readyForCompression
                ? '<span class="badge badge-warn">Compress Ready</span>'
                : ''}
          </div>
          <div class="progress-track">
            <div class="progress-fill ${pct === 100 ? 'complete' : ''}" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  elMain.innerHTML = html;
}

async function renderChapterView() {
  const [subject, chapter] = await Promise.all([
    getOne('subjects', state.subjectId),
    getOne('chapters', state.chapterId)
  ]);
  if (!subject || !chapter) {
    state.chapterId = null;
    return renderSubjectView();
  }

  const topics = await getByIndex('topics', 'by_chapter', chapter.id);
  const evals = topics.map((t) => ({ topic: t, ev: getTopicEvaluation(t, subject.mode) }));
  const allClearedP3 = evals.length > 0 && evals.every((x) => x.ev.clearedCore);

  elBack.classList.remove('hidden');
  elTitle.textContent = chapter.name;
  elSub.textContent = `${subject.name} · ${MODE_META[subject.mode]?.label || 'Conceptual'}`;
  elAction.textContent = '+ Topic';
  elAction.classList.remove('hidden');
  elAction.dataset.action = 'add-topic';

  let html = `
    <div style="display:flex; justify-content:flex-end; margin-bottom:12px;">
      <button class="btn-ghost-sm danger" data-delete-chapter="${esc(chapter.id)}">Delete Chapter</button>
    </div>
  `;

  if (allClearedP3) {
    html += `
      <div class="banner ${chapter.compressionDone ? 'done' : ''}">
        <h3>${chapter.compressionDone ? 'Chapter Compression Cleared' : 'Chapter Compression Unlocked'}</h3>
        <p>Every topic in this chapter cleared Pillars 1–3. Compress the chapter onto a single 1-Page Layer 2 Trigger Sheet and run multi-topic fusion.</p>
        <button class="btn ${chapter.compressionDone ? '' : 'btn-primary'}" data-toggle-compression="${esc(chapter.id)}">
          ${chapter.compressionDone ? '✓ Trigger Sheet & Fusion Completed' : 'Mark Layer 2 Trigger Sheet Done'}
        </button>
      </div>
    `;
  }

  if (topics.length === 0) {
    html += `
      <div class="empty-state">
        <h2>No Topics Yet</h2>
        <p>Break ${esc(chapter.name)} into focused topics so each one clears Pre-Work through Pillar 5 cleanly.</p>
        <button class="btn btn-primary" data-click="open-add-topic">+ Add Topic</button>
      </div>
    `;
  } else {
    html += `<div class="section-label">Topics (${topics.length})</div><div class="card-list">`;
    for (const { topic, ev } of evals) {
      const dots = ev.stages.map((s) => {
        let cls = '';
        if (s.key === 'p5' && !ev.p5Unlocked) cls = 'locked';
        else if (s.complete) cls = 'done';
        else if (s.done > 0) cls = 'partial';
        const lockChar = (s.key === 'p5' && !ev.p5Unlocked) ? ' 🔒' : '';
        return `<span class="p-dot ${cls}">${esc(s.code)}${lockChar}</span>`;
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

  elMain.innerHTML = html;
}

async function renderTopicView() {
  const [subject, chapter, topic] = awai
