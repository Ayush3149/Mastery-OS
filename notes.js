import { getOne, putOne } from './db.js';
import { compressImageFile } from './errors.js';

const MAX_NOTE_PHOTOS = 3;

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

let draftNotePhotos = [];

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

function renderCardThumbRow(photos) {
  if (!Array.isArray(photos) || photos.length === 0) return '';
  return `
    <div class="note-photo-grid" style="margin-top:10px;">
      ${photos.map((src) => `<img class="note-thumb" src="${src}" alt="Note photo" data-toggle-thumb="1" />`).join('')}
    </div>
  `;
}

export function renderTopicNotesCard(topic, chapter, mode) {
  const notes = topic.notes || {};
  const filled = [notes.skeleton, notes.boundaries, notes.triggers].filter((x) => (x || '').trim().length > 0).length;
  const photos = Array.isArray(topic.notePhotos) ? topic.notePhotos : [];
  const hasSheet = !!(chapter?.triggerSheet || '').trim() || (Array.isArray(chapter?.sheetPhotos) && chapter.sheetPhotos.length > 0);
  const meta = getNoteMeta(mode);

  return `
    <div class="section-label">Dual-Layer Note Vault</div>
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top">
        <div>
          <h3 class="card-title">Topic Notes & Chapter Sheet</h3>
          <p class="card-meta" style="margin-top:4px;">
            Layer 1: ${filled}/3 blocks${photos.length ? ` · ${photos.length} photo${photos.length === 1 ? '' : 's'}` : ''} · Layer 2 Sheet: ${hasSheet ? 'Ready' : 'Empty'}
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
      ${renderCardThumbRow(photos)}
    </div>
  `;
}

export function renderChapterSheetCard(chapter) {
  const text = (chapter?.triggerSheet || '').trim();
  const photos = Array.isArray(chapter?.sheetPhotos) ? chapter.sheetPhotos : [];
  const hasContent = !!text || photos.length > 0;
  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top">
        <div>
          <h3 class="card-title">Layer 2: 1-Page Trigger Sheet</h3>
          <p class="card-meta" style="margin-top:4px;">
            ${text ? `${text.split(/\s+/).length} words` : 'No text yet'}${photos.length ? ` · ${photos.length} photo${photos.length === 1 ? '' : 's'}` : (!text ? ' — compress chapter invariants or snap your sheet' : '')}
          </p>
        </div>
        <button type="button" class="btn-ghost-sm" data-open-chapter-sheet="${esc(chapter.id)}">${hasContent ? 'Edit Sheet' : 'Write Sheet'}</button>
      </div>
      ${text ? `<div class="note-chip" style="margin-top:10px;"><div class="note-chip-text">${esc(text)}</div></div>` : ''}
      ${renderCardThumbRow(photos)}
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

function notePhotosEditorHtml() {
  return `
    <div class="field">
      <label>Attach Handwritten / Diagram Photos (<span id="note-photo-count">${draftNotePhotos.length}</span>/${MAX_NOTE_PHOTOS})</label>
      <div class="photo-btn-row">
        <label for="note-photo-cam" class="btn photo-pick-btn">Take Photo</label>
        <label for="note-photo-gal" class="btn photo-pick-btn">Gallery</label>
      </div>
      <input id="note-photo-cam" type="file" accept="image/*" capture="environment" class="hidden" />
      <input id="note-photo-gal" type="file" accept="image/*" class="hidden" />
      <div id="note-photo-grid" class="note-photo-grid" style="margin-top:8px;"></div>
    </div>
  `;
}

function renderModalNotePhotosGrid() {
  const grid = document.getElementById('note-photo-grid');
  const cnt = document.getElementById('note-photo-count');
  if (cnt) cnt.textContent = String(draftNotePhotos.length);
  if (!grid) return;

  if (!draftNotePhotos.length) {
    grid.innerHTML = '';
    return;
  }

  grid.innerHTML = draftNotePhotos.map((src, idx) => `
    <div class="note-photo-item">
      <img class="note-thumb" src="${src}" alt="Attached note photo ${idx + 1}" data-toggle-thumb="1" />
      <button type="button" class="btn-ghost-sm danger" data-del-note-photo="${idx}" style="margin-top:4px; width:100%;">Remove</button>
    </div>
  `).join('');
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
    draftNotePhotos = [];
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
    draftNotePhotos = Array.isArray(chapter.sheetPhotos) ? [...chapter.sheetPhotos] : [];
    openModal(`${chapter.name} · Trigger Sheet`, `
      ${tabBar}
      <form id="form-save-chapter-sheet" data-chapter-id="${esc(chapter.id)}">
        <div class="field">
          <label for="note-trigger-sheet">1-Page Layer 2 Trigger Sheet (${esc(chapter.name)})</label>
          <textarea id="note-trigger-sheet" class="textarea" rows="8" placeholder="Compress this entire chapter into high-density triggers, laws, exception tables, and cross-topic links...">${esc(chapter.triggerSheet || '')}</textarea>
        </div>
        ${notePhotosEditorHtml()}
        <button type="submit" class="btn btn-primary">Save Trigger Sheet</button>
      </form>
    `);
    renderModalNotePhotosGrid();
    return;
  }

  draftNotePhotos = Array.isArray(topic.notePhotos) ? [...topic.notePhotos] : [];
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
      ${notePhotosEditorHtml()}
      <button type="submit" class="btn btn-primary">Save Topic Notes</button>
    </form>
  `);
  renderModalNotePhotosGrid();
}

export async function showChapterSheetModal(chapterId, openModal) {
  const chapter = await getOne('chapters', chapterId);
  if (!chapter) return;

  draftNotePhotos = Array.isArray(chapter.sheetPhotos) ? [...chapter.sheetPhotos] : [];
  openModal(`${chapter.name} · Layer 2 Sheet`, `
    <form id="form-save-chapter-sheet" data-chapter-id="${esc(chapter.id)}">
      <div class="field">
        <label for="note-trigger-sheet">1-Page Chapter Trigger Sheet</label>
        <textarea id="note-trigger-sheet" class="textarea" rows="9" placeholder="Compress all topics in this chapter into high-density triggers, validity limits, and fusion links...">${esc(chapter.triggerSheet || '')}</textarea>
      </div>
      ${notePhotosEditorHtml()}
      <button type="submit" class="btn btn-primary">Save Trigger Sheet</button>
    </form>
  `);
  renderModalNotePhotosGrid();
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
      topic.notePhotos = [...draftNotePhotos];
      await putOne('topics', topic);
    }
    return;
  }

  const chForm = document.getElementById('form-save-chapter-sheet');
  if (chForm) {
    const chapter = await getOne('chapters', chForm.dataset.chapterId);
    if (chapter) {
      chapter.triggerSheet = chForm.querySelector('#note-trigger-sheet')?.value || '';
      chapter.sheetPhotos = [...draftNotePhotos];
      await putOne('chapters', chapter);
    }
  }
}

export async function handleNotesModalChange(e, showToast) {
  if (e.target.id !== 'note-photo-cam' && e.target.id !== 'note-photo-gal') return false;
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return true;

  if (draftNotePhotos.length >= MAX_NOTE_PHOTOS) {
    if (showToast) showToast(`Limit of ${MAX_NOTE_PHOTOS} photos per note layer reached.`);
    return true;
  }

  try {
    const dataUrl = await compressImageFile(file);
    draftNotePhotos.push(dataUrl);
    renderModalNotePhotosGrid();
    if (showToast) showToast('Photo attached');
  } catch (err) {
    if (showToast) showToast(err.message || 'Could not attach photo.');
  }
  return true;
}

export async function handleNotesModalClick(e, state, openModal, onAfterOpen) {
  const delPhoto = e.target.closest('[data-del-note-photo]');
  if (delPhoto) {
    const idx = Number(delPhoto.dataset.delNotePhoto);
    if (!Number.isNaN(idx)) {
      draftNotePhotos.splice(idx, 1);
      renderModalNotePhotosGrid();
    }
    return true;
  }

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
    topic.notePhotos = [...draftNotePhotos];
    await putOne('topics', topic);
    draftNotePhotos = [];
    closeModal();
    showToast('Topic notes saved');
    render();
    return true;
  }

  if (form.id === 'form-save-chapter-sheet') {
    const chapter = await getOne('chapters', form.dataset.chapterId);
    if (!chapter) return true;
    chapter.triggerSheet = form.querySelector('#note-trigger-sheet')?.value || '';
    chapter.sheetPhotos = [...draftNotePhotos];
    await putOne('chapters', chapter);
    draftNotePhotos = [];
    closeModal();
    showToast('Chapter Trigger Sheet saved');
    render();
    return true;
  }

  return false;
      }
