import { getOne, putOne } from './db.js';
import { compressImageFile } from './errors.js';
import { extractTextFromImage, hasAIKey } from './ai.js';

const MAX_PHOTOS = 4;

const NOTE_META = {
  conceptual: {
    sLabel: 'Core Skeleton & Derivations',
    bLabel: 'Validity Boundaries & Assumptions',
    tLabel: 'Invariant Triggers & Traps',
    sPh: 'e.g., tau = I*alpha, L = r x p, parallel/perpendicular axis theorems',
    bPh: 'e.g., I*alpha holds about fixed axis or COM; rolling without slipping requires v = wR',
    tPh: 'e.g., Hinge force present -> angular momentum conserved about hinge, NOT linear momentum'
  },
  memory: {
    sLabel: 'Core Anchor Rules & Tables',
    bLabel: 'Exceptions & Boundary Conditions',
    tLabel: 'Look-Alike Contrasts & Triggers',
    sPh: 'e.g., General electronic config, main oxidation states, core named reactions',
    bPh: 'e.g., Cr/Cu half-filled anomaly, acidic vs. neutral vs. alkaline KMnO4 products',
    tPh: 'e.g., Lucas reagent order (3° > 2° > 1°) vs. SN2 steric hindrance traps'
  },
  expression: {
    sLabel: 'Format Blueprint & Core Themes',
    bLabel: 'Rubric Rules & Word-Cap Guardrails',
    tLabel: 'High-Value Quotes, Pivots & Vocab',
    sPh: 'e.g., Debate: Hook -> Clear Stance -> 2 Structural Points -> Rebuttal -> Punchy Close',
    bPh: 'e.g., Strict 120–150 words; never concede the opponent’s main premise in para 2',
    tPh: 'e.g., 4–5 memorized quotes, sharp transition stems, and power verbs'
  },
  custom: {
    sLabel: 'Core Summary & Key Rules',
    bLabel: 'Edge Cases & Constraints',
    tLabel: 'Quick Recall Triggers',
    sPh: 'Core facts, rules, syntax, or patterns you want instant recall on',
    bPh: 'Tricky edge cases, rules that break, or nuances to watch out for',
    tPh: 'Memory hooks, cues, or recurring mistakes to avoid'
  }
};

let modalState = {
  kind: null, // 'topic-vault' | 'chapter-sheet'
  topicId: null,
  chapterId: null,
  mode: 'conceptual',
  session: null,
  locked: false,
  activeTab: 'topic',
  topicNotes: { skeleton: '', boundaries: '', triggers: '' },
  topicPhotos: [],
  sheetText: '',
  sheetPhotos: [],
  topicName: '',
  chapterName: ''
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
  const meta = getNoteMeta(mode);
  const notes = topic?.notes || {};
  const photos = Array.isArray(topic?.notePhotos) ? topic.notePhotos : [];
  const hasL1Text = !!(notes.skeleton?.trim() || notes.boundaries?.trim() || notes.triggers?.trim());
  const hasL2 = !!(chapter?.triggerSheet?.trim() || (Array.isArray(chapter?.sheetPhotos) && chapter.sheetPhotos.length));

  let bodyHtml = '';
  if (!hasL1Text && !photos.length) {
    bodyHtml = `<p class="card-meta" style="margin:0;">No Layer 1 notes saved yet. Capture your core skeleton, boundaries, triggers, or snap a whiteboard photo.</p>`;
  } else {
    bodyHtml = `<div class="notes-preview-list">`;
    if (notes.skeleton?.trim()) {
      bodyHtml += `<div class="note-chip"><span class="err-label">${esc(meta.sLabel)}</span><div class="note-chip-text">${esc(notes.skeleton.trim())}</div></div>`;
    }
    if (notes.boundaries?.trim()) {
      bodyHtml += `<div class="note-chip"><span class="err-label">${esc(meta.bLabel)}</span><div class="note-chip-text">${esc(notes.boundaries.trim())}</div></div>`;
    }
    if (notes.triggers?.trim()) {
      bodyHtml += `<div class="note-chip"><span class="err-label">${esc(meta.tLabel)}</span><div class="note-chip-text">${esc(notes.triggers.trim())}</div></div>`;
    }
    bodyHtml += `</div>`;
    if (photos.length) {
      bodyHtml += `
        <div class="note-photo-grid" style="margin-top:8px;">
          ${photos.map((src) => `<img class="note-thumb" src="${src}" alt="Note photo" data-toggle-thumb="1" />`).join('')}
        </div>
      `;
    }
  }

  return `
    <div class="section-label">Dual-Layer Note Vault</div>
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top" style="margin-bottom:8px;">
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
          <span class="badge badge-conceptual">Layer 1: Topic</span>
          ${hasL2 ? '<span class="badge badge-success">Layer 2 Sheet Ready</span>' : ''}
        </div>
        <button type="button" class="btn-ghost-sm" data-open-topic-notes="${esc(topic.id)}">Edit Notes</button>
      </div>
      ${bodyHtml}
    </div>
  `;
}

export function renderChapterSheetCard(chapter) {
  const text = (chapter?.triggerSheet || '').trim();
  const photos = Array.isArray(chapter?.sheetPhotos) ? chapter.sheetPhotos : [];

  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top" style="margin-bottom:8px;">
        <div>
          <span class="badge badge-conceptual">Layer 2: 1-Page Chapter Trigger Sheet</span>
        </div>
        <button type="button" class="btn-ghost-sm" data-open-chapter-sheet="${esc(chapter.id)}">${text || photos.length ? 'Edit Sheet' : '+ Add Sheet'}</button>
      </div>
      ${text
        ? `<div class="note-chip-text">${esc(text)}</div>`
        : !photos.length
          ? `<p class="card-meta" style="margin:0;">Compress the entire chapter's formulas, exceptions, and cross-topic triggers onto one rapid-scan sheet.</p>`
          : ''
      }
      ${photos.length ? `
        <div class="note-photo-grid" style="margin-top:8px;">
          ${photos.map((src) => `<img class="note-thumb" src="${src}" alt="Chapter sheet photo" data-toggle-thumb="1" />`).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function captureCurrentModalInputs() {
  const sk = document.getElementById('note-skeleton');
  const bd = document.getElementById('note-boundaries');
  const tr = document.getElementById('note-triggers');
  const sh = document.getElementById('chapter-sheet-text');
  if (sk) modalState.topicNotes.skeleton = sk.value;
  if (bd) modalState.topicNotes.boundaries = bd.value;
  if (tr) modalState.topicNotes.triggers = tr.value;
  if (sh) modalState.sheetText = sh.value;
}

function renderPhotosEditorHtml(photos, kind) {
  if (!photos.length) return '';
  const ocrAttr = kind === 'sheet' ? 'data-sheet-ocr-photo' : 'data-note-ocr-photo';
  const rmAttr = kind === 'sheet' ? 'data-rm-sheet-photo' : 'data-rm-note-photo';
  return `
    <div class="note-photo-grid" style="margin-top:8px;">
      ${photos.map((src, idx) => `
        <div class="photo-thumb-wrap">
          <img class="note-thumb" src="${src}" alt="Attached note photo" data-toggle-thumb="1" />
          <div class="ai-ocr-row">
            <button type="button" class="btn-ai-chip" ${ocrAttr}="${idx}">OCR &rarr; Text</button>
            <button type="button" class="btn-ghost-sm danger" ${rmAttr}="${idx}">Remove</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderVaultModalBody(openModal, onTimerSync) {
  const timerBar = modalState.session
    ? `
      <div class="modal-timer-bar">
        <span id="sess-modal-clock-status" class="modal-timer-label">SESSION ACTIVE</span>
        <span id="sess-modal-clock" class="modal-timer-val">--:--</span>
      </div>
    `
    : '';

  if (modalState.locked) {
    openModal(`${modalState.topicName} · Note Vault (Locked)`, `
      ${timerBar}
      <div class="lock-notice" style="margin-bottom:12px;">
        <strong>Struggle Floor Active:</strong> Your Layer 1 Notes and Layer 2 Chapter Trigger Sheet stay locked until the timer hits <strong>00:00</strong> so you wrestle with the problem cold first.
      </div>
      <button type="button" id="btn-notes-unlock-now" class="btn btn-primary hidden" data-notes-unlock="1">Floor Cleared — Open Note Vault</button>
    `);
    if (onTimerSync) onTimerSync();
    return;
  }

  const meta = getNoteMeta(modalState.mode);
  const isSheet = modalState.activeTab === 'sheet';

  let formHtml = '';
  if (!isSheet) {
    formHtml = `
      <form id="form-save-topic-notes">
        <div class="field">
          <label for="note-skeleton">${esc(meta.sLabel)}</label>
          <textarea id="note-skeleton" class="textarea" rows="4" placeholder="${esc(meta.sPh)}">${esc(modalState.topicNotes.skeleton)}</textarea>
        </div>
        <div class="field">
          <label for="note-boundaries">${esc(meta.bLabel)}</label>
          <textarea id="note-boundaries" class="textarea" rows="3" placeholder="${esc(meta.bPh)}">${esc(modalState.topicNotes.boundaries)}</textarea>
        </div>
        <div class="field">
          <label for="note-triggers">${esc(meta.tLabel)}</label>
          <textarea id="note-triggers" class="textarea" rows="3" placeholder="${esc(meta.tPh)}">${esc(modalState.topicNotes.triggers)}</textarea>
        </div>
        <div class="field">
          <label>Whiteboard / Notebook Photos (${modalState.topicPhotos.length}/${MAX_PHOTOS})</label>
          <div class="photo-btn-row">
            <label for="note-photo-cam" class="btn photo-pick-btn">Take Photo</label>
            <label for="note-photo-gal" class="btn photo-pick-btn">Gallery</label>
          </div>
          <input id="note-photo-cam" type="file" accept="image/*" capture="environment" class="hidden" />
          <input id="note-photo-gal" type="file" accept="image/*" class="hidden" />
          <div id="note-photos-box">${renderPhotosEditorHtml(modalState.topicPhotos, 'topic')}</div>
        </div>
        <button type="submit" class="btn btn-primary">Save Layer 1 Notes</button>
      </form>
    `;
  } else {
    formHtml = `
      <form id="form-save-chapter-sheet">
        <div class="field">
          <label for="chapter-sheet-text">Layer 2: ${esc(modalState.chapterName)} Trigger Sheet</label>
          <textarea id="chapter-sheet-text" class="textarea" rows="8" placeholder="Compress this chapter onto one rapid-scan page: key formulas, exceptions, and cross-topic triggers...">${esc(modalState.sheetText)}</textarea>
        </div>
        <div class="field">
          <label>Trigger Sheet Photos (${modalState.sheetPhotos.length}/${MAX_PHOTOS})</label>
          <div class="photo-btn-row">
            <label for="sheet-photo-cam" class="btn photo-pick-btn">Take Photo</label>
            <label for="sheet-photo-gal" class="btn photo-pick-btn">Gallery</label>
          </div>
          <input id="sheet-photo-cam" type="file" accept="image/*" capture="environment" class="hidden" />
          <input id="sheet-photo-gal" type="file" accept="image/*" class="hidden" />
          <div id="sheet-photos-box">${renderPhotosEditorHtml(modalState.sheetPhotos, 'sheet')}</div>
        </div>
        <button type="submit" class="btn btn-primary">Save Chapter Trigger Sheet</button>
      </form>
    `;
  }

  openModal(`${modalState.topicName} · Note Vault`, `
    ${timerBar}
    <div class="pill-row">
      <button type="button" class="filter-pill ${!isSheet ? 'active' : ''}" data-notes-tab="topic">Layer 1: Topic Notes</button>
      <button type="button" class="filter-pill ${isSheet ? 'active' : ''}" data-notes-tab="sheet">Layer 2: Chapter Sheet</button>
    </div>
    ${formHtml}
  `);
  if (onTimerSync) onTimerSync();
}

function renderSheetOnlyModal(openModal) {
  openModal(`${modalState.chapterName} · Trigger Sheet`, `
    <form id="form-save-chapter-sheet">
      <div class="field">
        <label for="chapter-sheet-text">Layer 2: 1-Page Chapter Trigger Sheet</label>
        <textarea id="chapter-sheet-text" class="textarea" rows="9" placeholder="Compress this chapter onto one rapid-scan page: key formulas, exceptions, and cross-topic triggers...">${esc(modalState.sheetText)}</textarea>
      </div>
      <div class="field">
        <label>Trigger Sheet Photos (${modalState.sheetPhotos.length}/${MAX_PHOTOS})</label>
        <div class="photo-btn-row">
          <label for="sheet-photo-cam" class="btn photo-pick-btn">Take Photo</label>
          <label for="sheet-photo-gal" class="btn photo-pick-btn">Gallery</label>
        </div>
        <input id="sheet-photo-cam" type="file" accept="image/*" capture="environment" class="hidden" />
        <input id="sheet-photo-gal" type="file" accept="image/*" class="hidden" />
        <div id="sheet-photos-box">${renderPhotosEditorHtml(modalState.sheetPhotos, 'sheet')}</div>
      </div>
      <button type="submit" class="btn btn-primary">Save Chapter Trigger Sheet</button>
    </form>
  `);
}

export async function showTopicNotesModal(topicId, openModal, opts = {}) {
  const topic = await getOne('topics', topicId);
  if (!topic) return;
  const [sub, ch] = await Promise.all([
    getOne('subjects', topic.subjectId),
    getOne('chapters', topic.chapterId)
  ]);

  modalState = {
    kind: 'topic-vault',
    topicId: topic.id,
    chapterId: topic.chapterId,
    mode: sub?.mode || 'conceptual',
    session: opts.session || null,
    locked: !!opts.locked,
    activeTab: opts.activeTab === 'sheet' ? 'sheet' : 'topic',
    topicNotes: {
      skeleton: topic.notes?.skeleton || '',
      boundaries: topic.notes?.boundaries || '',
      triggers: topic.notes?.triggers || ''
    },
    topicPhotos: Array.isArray(topic.notePhotos) ? [...topic.notePhotos] : [],
    sheetText: ch?.triggerSheet || '',
    sheetPhotos: Array.isArray(ch?.sheetPhotos) ? [...ch.sheetPhotos] : [],
    topicName: topic.name,
    chapterName: ch?.name || 'Chapter'
  };

  renderVaultModalBody(openModal);
}

export async function showChapterSheetModal(chapterId, openModal) {
  const ch = await getOne('chapters', chapterId);
  if (!ch) return;

  modalState = {
    kind: 'chapter-sheet',
    topicId: null,
    chapterId: ch.id,
    mode: 'conceptual',
    session: null,
    locked: false,
    activeTab: 'sheet',
    topicNotes: { skeleton: '', boundaries: '', triggers: '' },
    topicPhotos: [],
    sheetText: ch.triggerSheet || '',
    sheetPhotos: Array.isArray(ch.sheetPhotos) ? [...ch.sheetPhotos] : [],
    topicName: '',
    chapterName: ch.name
  };

  renderSheetOnlyModal(openModal);
}

export async function handleNotesModalClick(e, state, openModal, onTimerSync, showToast) {
  if (e.target.closest('[data-notes-unlock]')) {
    modalState.locked = false;
    renderVaultModalBody(openModal, onTimerSync);
    return true;
  }

  const tabBtn = e.target.closest('[data-notes-tab]');
  if (tabBtn && modalState.kind === 'topic-vault') {
    captureCurrentModalInputs();
    modalState.activeTab = tabBtn.dataset.notesTab;
    renderVaultModalBody(openModal, onTimerSync);
    return true;
  }

  const rmNotePhoto = e.target.closest('[data-rm-note-photo]');
  if (rmNotePhoto) {
    captureCurrentModalInputs();
    const idx = Number(rmNotePhoto.dataset.rmNotePhoto);
    modalState.topicPhotos.splice(idx, 1);
    const box = document.getElementById('note-photos-box');
    if (box) box.innerHTML = renderPhotosEditorHtml(modalState.topicPhotos, 'topic');
    return true;
  }

  const rmSheetPhoto = e.target.closest('[data-rm-sheet-photo]');
  if (rmSheetPhoto) {
    captureCurrentModalInputs();
    const idx = Number(rmSheetPhoto.dataset.rmSheetPhoto);
    modalState.sheetPhotos.splice(idx, 1);
    const box = document.getElementById('sheet-photos-box');
    if (box) box.innerHTML = renderPhotosEditorHtml(modalState.sheetPhotos, 'sheet');
    return true;
  }

  const ocrNoteBtn = e.target.closest('[data-note-ocr-photo]');
  if (ocrNoteBtn) {
    if (!hasAIKey()) {
      if (showToast) showToast('Add your free Gemini API key in Settings to use OCR.');
      return true;
    }
    const idx = Number(ocrNoteBtn.dataset.noteOcrPhoto);
    const src = modalState.topicPhotos[idx];
    if (!src) return true;

    const orig = ocrNoteBtn.textContent;
    ocrNoteBtn.disabled = true;
    ocrNoteBtn.textContent = 'Extracting...';
    try {
      const res = await extractTextFromImage(src, 'handwritten study notes or whiteboard derivation');
      const skEl = document.getElementById('note-skeleton');
      if (skEl) {
        skEl.value = skEl.value.trim() ? `${skEl.value.trim()}\n\n${res.text}` : res.text;
        modalState.topicNotes.skeleton = skEl.value;
        skEl.focus();
      }
      if (showToast) showToast('Text appended to notes (photo kept). Tap Save to commit.');
    } catch (err) {
      if (showToast) showToast(err.message || 'OCR failed.');
    } finally {
      ocrNoteBtn.disabled = false;
      ocrNoteBtn.textContent = orig;
    }
    return true;
  }

  const ocrSheetBtn = e.target.closest('[data-sheet-ocr-photo]');
  if (ocrSheetBtn) {
    if (!hasAIKey()) {
      if (showToast) showToast('Add your free Gemini API key in Settings to use OCR.');
      return true;
    }
    const idx = Number(ocrSheetBtn.dataset.sheetOcrPhoto);
    const src = modalState.sheetPhotos[idx];
    if (!src) return true;

    const orig = ocrSheetBtn.textContent;
    ocrSheetBtn.disabled = true;
    ocrSheetBtn.textContent = 'Extracting...';
    try {
      const res = await extractTextFromImage(src, '1-page chapter trigger sheet or summary notes');
      const shEl = document.getElementById('chapter-sheet-text');
      if (shEl) {
        shEl.value = shEl.value.trim() ? `${shEl.value.trim()}\n\n${res.text}` : res.text;
        modalState.sheetText = shEl.value;
        shEl.focus();
      }
      if (showToast) showToast('Text appended to Trigger Sheet (photo kept). Tap Save to commit.');
    } catch (err) {
      if (showToast) showToast(err.message || 'OCR failed.');
    } finally {
      ocrSheetBtn.disabled = false;
      ocrSheetBtn.textContent = orig;
    }
    return true;
  }

  return false;
}

export async function handleNotesModalChange(e, showToast) {
  if (e.target.id === 'note-photo-cam' || e.target.id === 'note-photo-gal') {
    const file = e.target.files?.[0];
    if (!file) return;
    if (modalState.topicPhotos.length >= MAX_PHOTOS) {
      if (showToast) showToast(`Max ${MAX_PHOTOS} photos per topic note.`);
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressImageFile(file);
      modalState.topicPhotos.push(dataUrl);
      const box = document.getElementById('note-photos-box');
      if (box) box.innerHTML = renderPhotosEditorHtml(modalState.topicPhotos, 'topic');
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not attach photo.');
    }
    e.target.value = '';
    return;
  }

  if (e.target.id === 'sheet-photo-cam' || e.target.id === 'sheet-photo-gal') {
    const file = e.target.files?.[0];
    if (!file) return;
    if (modalState.sheetPhotos.length >= MAX_PHOTOS) {
      if (showToast) showToast(`Max ${MAX_PHOTOS} photos per Trigger Sheet.`);
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressImageFile(file);
      modalState.sheetPhotos.push(dataUrl);
      const box = document.getElementById('sheet-photos-box');
      if (box) box.innerHTML = renderPhotosEditorHtml(modalState.sheetPhotos, 'sheet');
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not attach photo.');
    }
    e.target.value = '';
  }
}

export async function handleNotesModalSubmit(form, closeModal, showToast, render) {
  if (form.id === 'form-save-topic-notes' && modalState.topicId) {
    captureCurrentModalInputs();
    const topic = await getOne('topics', modalState.topicId);
    if (!topic) return true;
    topic.notes = {
      skeleton: modalState.topicNotes.skeleton.trim(),
      boundaries: modalState.topicNotes.boundaries.trim(),
      triggers: modalState.topicNotes.triggers.trim()
    };
    topic.notePhotos = [...modalState.topicPhotos];
    await putOne('topics', topic);
    closeModal();
    if (showToast) showToast('Layer 1 notes saved');
    render();
    return true;
  }

  if (form.id === 'form-save-chapter-sheet' && modalState.chapterId) {
    captureCurrentModalInputs();
    const ch = await getOne('chapters', modalState.chapterId);
    if (!ch) return true;
    ch.triggerSheet = modalState.sheetText.trim();
    ch.sheetPhotos = [...modalState.sheetPhotos];
    await putOne('chapters', ch);
    closeModal();
    if (showToast) showToast('Layer 2 Trigger Sheet saved');
    render();
    return true;
  }

  return false;
}
