import { getOne, putOne } from './db.js';

const NOTE_META = {
  conceptual: {
    sLabel: 'Mental Skeleton & Derivations',
    sPh: 'Core architecture, key derivations, and governing principles from blank-page recall...',
    bLabel: 'Boundaries, Conditions & Non-Examples',
    bPh: 'Validity limits, edge cases, fine-print assumptions, and where formulas fail...',
    tLabel: 'Invariant Triggers (Disguised Pairs)',
    tPh: 'If surface looks like X -> check invariant Y -> apply principle Z...'
  },
  memory: {
    sLabel: 'Causal Skeleton & Governing Rules',
    sPh: 'Core trends, systems, roots, and logical anchors...',
    bLabel: 'Exception & Contrast Table',
    bPh: 'Side-by-side exceptions, look-alike pairs, and fine-print footnotes...',
    tLabel: 'Invariant Triggers & Recall Cues',
    tPh: 'Confusion traps and exact contrast cues that separate similar items...'
  },
  expression: {
    sLabel: 'Structural Blueprint & Thesis',
    sPh: 'Reusable structure, character/argument map, and opening/closing architecture...',
    bLabel: 'Format Rules & Word-Limit Guardrails',
    bPh: 'Mandatory rubric rules, tone boundaries, and strict word-count targets...',
    tLabel: 'Active Vocabulary & Sharp Rebuttals',
    tPh: 'High-impact phrases, counter-arguments, and zero-concession pivots...'
  },
  custom: {
    sLabel: 'Core Notes & Foundations',
    sPh: 'Primary rules, scripts, patterns, or reference breakdown...',
    bLabel: 'Common Traps & Exceptions',
    bPh: 'Mistakes to watch out for and tricky edge cases...',
    tLabel: 'Quick Recall Cues',
    tPh: 'High-speed triggers and practice anchors...'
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

export function getNoteMeta(mode) {
  return NOTE_META[mode] || NOTE_META.conceptual;
}

export function renderTopicNotesCard(topic, chapter, mode) {
  const notes = topic.notes || {};
  const filled = [notes.skeleton, notes.boundaries, notes.triggers].filter((x) => (x || '').trim().length > 0).length;
  const hasSheet = !!(chapter?.triggerSheet || '').trim();
  const meta = getNoteMeta(mode);

  return `
    <div class="section-label">Dual-Layer Note Vault</div>
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top">
        <div>
          <h3 class="card-title">Topic Notes & Chapter Sheet</h3>
          <p class="card-meta" style="margin-top:4px;">
            Layer 1: ${filled}/3 blocks filled · Layer 2 Sheet: ${hasSheet ? 'Written' : 'Empty'}
          </p>
        </div>
        <button type="button" class="btn-ghost-sm" data-open-topic-notes="${esc(topic.id)}">Open Vault</button>
      </div>
      ${filled > 0 ? `
        <div class="notes-preview-list">
          ${notes.skeleton?.trim() ? `<div class="note-chip"><span class="err-label">${esc(meta.sLabel)}</span><div class="note-chip-text">${esc(notes.skeleton.trim())}</div></div>` : ''}
          ${notes.boundaries?.trim() ? `<div class="note-chip"><span class="err-label">${esc(meta.bLabel)}</span><div class="note-chip-text">${esc(notes.boundaries.trim())}</div></div>` : ''}
          ${notes.triggers?.trim() ? `<div class="note-chip"><span class="err-label">${esc(meta.tLabel)}</span><div class="note-chip-text">${esc(notes.triggers.trim())}</div></div>` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

export function renderChapterSheetCard(chapter) {
  const text = (chapter?.triggerSheet || '').trim();
  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top">
        <div>
          <h3 class="card-title">Layer 2: 1-Page Trigger Sheet</h3>
          <p class="card-meta" style="margin-top:4px;">
            ${text ? `${text.split(/\s+/).length} words compressed for rapid pre-test recall` : 'Empty — compress chapter-wide invariants and traps here.'}
          </p>
        </div>
        <button type="button" class="btn-ghost-sm" data-open-chapter-sheet="${esc(chapter.id)}">${text ? 'Edit Sheet' : 'Write Sheet'}</button>
      </div>
      ${text ? `<div class="note-chip" style="margin-top:10px;"><div class="note-chip-text">${esc(text)}</div></div>` : ''}
    </div>
  `;
}

function liveTimerBarHtml(hasSession) {
  if (!hasSession) return '';
  return `
    <div class="modal-timer-bar">
      <span id="sess-modal-clock-status" class="modal-timer-label">SESSION ACTIVE</span>
      <span id="sess-modal-clock" class="modal-timer-val">--:--</span>
    </div>
  `;
}

export async function showTopicNotesModal(topicId, openModal, opts = {}) {
  const topic = await getOne('topics', topicId);
  if (!topic) return;
  const [subject, chapter] = await Promise.all([
    getOne('subjects', topic.subjectId),
    getOne('chapters', topic.chapterId)
  ]);
  if (!subject || !chapter) return;

  const hasSession = !!opts.session;
  const activeTab = opts.activeTab === 'chapter' ? 'chapter' : 'topic';

  if (opts.locked) {
    openModal('Note Vault Locked', `
      ${liveTimerBarHtml(hasSession)}
      <div class="lock-notice" style="margin-bottom:14px;">
        <strong>Strict Struggle Floor Gate Active</strong><br/>
        Existing notes and trigger sheets stay locked until your Struggle Floor hits 00:00 so you solve from first principles.
      </div>
      <button type="button" id="btn-notes-unlock-now" class="btn btn-primary hidden" data-unlock-notes-topic="${esc(topic.id)}">
        Struggle Floor Cleared — Open Note Vault
      </button>
    `);
    return;
  }

  const meta = getNoteMeta(subject.mode);
  const notes = topic.notes || {};
  const tabBar = `
    ${liveTimerBarHtml(hasSession)}
    <div class="pill-row" data-notes-ctx="1" data-notes-topic-id="${esc(topic.id)}" data-notes-chapter-id="${esc(chapter.id)}">
      <button type="button" class="filter-pill ${activeTab === 'topic' ? 'active' : ''}" data-note-tab="topic">Layer 1: Topic Notes</button>
      <button type="button" class="filter-pill ${activeTab === 'chapter' ? 'active' : ''}" data-note-tab="chapter">Layer 2: Chapter Sheet</button>
    </div>
  `;

  if (activeTab === 'chapter') {
    openModal(`${chapter.name} · Trigger Sheet`, `
      ${tabBar}
      <form id="form-save-chapter-sheet" data-chapter-id="${esc(chapter.id)}">
        <div class="field">
          <label for="note-trigger-sheet">1-Page Layer 2 Trigger Sheet (${esc(chapter.name)})</label>
          <textarea id="note-trigger-sheet" class="textarea" rows="10" placeholder="Compress this entire chapter into high-density triggers, laws, exception tables, and cross-topic links...">${esc(chapter.triggerSheet || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary">Save Trigger Sheet</button>
      </form>
    `);
    return;
  }

  openModal(`${topic.name} · Notes`, `
    ${tabBar}
    <form id="form-save-topic-notes" data-topic-id="${esc(topic.id)}">
      <div class="field">
        <label for="note-skeleton">${esc(meta.sLabel)}</label>
        <textarea id="note-skeleton" class="textarea" rows="4" placeholder="${esc(meta.sPh)}">${esc(notes.skeleton || '')}</textarea>
      </div>
      <div class="field">
        <label for="note-boundaries">${esc(meta.bLabel)}</label>
        <textarea id="note-boundaries" class="textarea" rows="4" placeholder="${esc(meta.bPh)}">${esc(notes.boundaries || '')}</textarea>
      </div>
      <div class="field">
        <label for="note-triggers">${esc(meta.tLabel)}</label>
        <textarea id="note-triggers" class="textarea" rows="4" placeholder="${esc(meta.tPh)}">${esc(notes.triggers || '')}</textarea>
      </div>
      <button type="submit" class="btn btn-primary">Save Topic Notes</button>
    </form>
  `);
}

export async function showChapterSheetModal(chapterId, openModal) {
  const chapter = await getOne('chapters', chapterId);
  if (!chapter) return;

  openModal(`${chapter.name} · Layer 2 Sheet`, `
    <form id="form-save-chapter-sheet" data-chapter-id="${esc(chapter.id)}">
      <div class="field">
        <label for="note-trigger-sheet">1-Page Chapter Trigger Sheet</label>
        <textarea id="note-trigger-sheet" class="textarea" rows="11" placeholder="Compress all topics in this chapter into high-density triggers, validity limits, and fusion links...">${esc(chapter.triggerSheet || '')}</textarea>
      </div>
      <button type="submit" class="btn btn-primary">Save Trigger Sheet</button>
    </form>
  `);
}

async function silentSaveOpenNoteForm() {
  const topicForm = document.getElementById('form-save-topic-notes');
  if (topicForm) {
    const topic = await getOne('topics', topicForm.dataset.topicId);
    if (topic) {
      topic.notes = {
        skeleton: topicForm.querySelector('#note-skeleton')?.value || '',
        boundaries: topicForm.querySelector('#note-boundaries')?.value || '',
        triggers: topicForm.querySelector('#note-triggers')?.value || ''
      };
      await putOne('topics', topic);
    }
    return;
  }

  const chForm = document.getElementById('form-save-chapter-sheet');
  if (chForm) {
    const chapter = await getOne('chapters', chForm.dataset.chapterId);
    if (chapter) {
      chapter.triggerSheet = chForm.querySelector('#note-trigger-sheet')?.value || '';
      await putOne('chapters', chapter);
    }
  }
}

export async function handleNotesModalClick(e, state, openModal, onAfterOpen) {
  const tabBtn = e.target.closest('[data-note-tab]');
  if (tabBtn) {
    const ctx = tabBtn.closest('[data-notes-ctx]');
    if (!ctx) return true;
    await silentSaveOpenNoteForm();
    await showTopicNotesModal(ctx.dataset.notesTopicId, openModal, {
      session: state.activeSession,
      locked: false,
      activeTab: tabBtn.dataset.noteTab
    });
    if (onAfterOpen) onAfterOpen();
    return true;
  }

  const unlockBtn = e.target.closest('[data-unlock-notes-topic]');
  if (unlockBtn) {
    await showTopicNotesModal(unlockBtn.dataset.unlockNotesTopic, openModal, {
      session: state.activeSession,
      locked: false,
      activeTab: 'topic'
    });
    if (onAfterOpen) onAfterOpen();
    return true;
  }

  return false;
}

export async function handleNotesModalSubmit(form, closeModal, showToast, render) {
  if (form.id === 'form-save-topic-notes') {
    const topic = await getOne('topics', form.dataset.topicId);
    if (!topic) return true;
    topic.notes = {
      skeleton: form.querySelector('#note-skeleton')?.value || '',
      boundaries: form.querySelector('#note-boundaries')?.value || '',
      triggers: form.querySelector('#note-triggers')?.value || ''
    };
    await putOne('topics', topic);
    closeModal();
    showToast('Topic notes saved');
    render();
    return true;
  }

  if (form.id === 'form-save-chapter-sheet') {
    const chapter = await getOne('chapters', form.dataset.chapterId);
    if (!chapter) return true;
    chapter.triggerSheet = form.querySelector('#note-trigger-sheet')?.value || '';
    await putOne('chapters', chapter);
    closeModal();
    showToast('Chapter Trigger Sheet saved');
    render();
    return true;
  }

  return false;
}
