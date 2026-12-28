import { getAll, getOne, putOne, deleteOne, uid } from './db.js';
import { extractTextFromImage, hasAIKey } from './ai.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const ERROR_TAGS = [
  'Conceptual Gap',
  'Boundary / Condition',
  'Misread / Trap',
  'Calculation / Slip',
  'Recall Lapse',
  'Expression / Tone'
];

const MODE_PLACEHOLDERS = {
  conceptual: {
    trap: 'e.g., Applied conservation of mechanical energy despite kinetic friction',
    question: 'e.g., HCV Ch.8 Q14 — block sliding down rough incline',
    fix: 'e.g., Always check for non-conservative work before writing Ki + Ui = Kf + Uf'
  },
  memory: {
    trap: 'e.g., Mixed up acidic vs. neutral KMnO4 reduction product',
    question: 'e.g., NCERT d-block oxidation table',
    fix: 'e.g., Acidic -> Mn2+ (5e-), Neutral -> MnO2 (3e-), Alkaline -> MnO4 2- (1e-)'
  },
  expression: {
    trap: 'e.g., Conceded opponent premise in paragraph 2 and exceeded 150 words',
    question: 'e.g., Timed debate draft — AI regulation',
    fix: 'e.g., Pivot directly to structural counter-claim; cut generic opening filler'
  },
  custom: {
    trap: 'e.g., Confused И and Й pronunciation while reading fast',
    question: 'e.g., Cyrillic reading drill #3',
    fix: 'e.g., Й is always a short glide attached to the preceding vowel'
  }
};

let pickerCache = { subjects: [], chapters: [], topics: [] };
let pendingErrorPhoto = '';

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function subjectCategory(sub) {
  return sub?.category === 'personal' ? 'personal' : 'academics';
}

export function compressImageFile(file, maxDim = 1080, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('Please choose a valid image file.'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function getErrorCooldown(err) {
  if (!err || err.archived || (err.cleanSolves || 0) !== 1) {
    return { locked: false, label: '', reason: '' };
  }
  const lastTs = err.lastCleanAt || err.lastSolvedAt || 0;
  if (!lastTs) return { locked: false, label: '', reason: '' };
  const remMs = (lastTs + DAY_MS) - Date.now();
  if (remMs <= 0) return { locked: false, label: '', reason: '' };
  const hrs = Math.floor(remMs / 3600000);
  const mins = Math.max(1, Math.ceil((remMs % 3600000) / 60000));
  const timeStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  return {
    locked: true,
    label: `Wait ${timeStr} (24h Lock)`,
    reason: `24-hour cold-solve lock: wait ${timeStr} before the 2nd clean solve.`
  };
}

export async function applyErrorAction(errId, action, showToast) {
  const err = await getOne('errors', errId);
  if (!err) return false;

  if (action === 'clean') {
    const cd = getErrorCooldown(err);
    if (cd.locked) {
      if (showToast) showToast(cd.reason);
      return false;
    }
    const next = (err.cleanSolves || 0) + 1;
    const now = Date.now();
    err.lastCleanAt = now;
    err.lastSolvedAt = now;
    if (next >= 2) {
      err.cleanSolves = 2;
      err.archived = true;
      err.retiredAt = now;
      if (showToast) showToast('Error retired (2/2 cold solves).');
    } else {
      err.cleanSolves = 1;
      if (showToast) showToast('1/2 clean solve logged. 2nd solve unlocks in 24h.');
    }
    await putOne('errors', err);
    return true;
  }

  if (action === 'relapse') {
    err.relapseCount = (err.relapseCount || 0) + 1;
    err.cleanSolves = 0;
    err.archived = false;
    err.lastCleanAt = null;
    err.lastSolvedAt = null;
    err.retiredAt = null;
    await putOne('errors', err);
    if (showToast) showToast('Relapse logged — clean counter reset to 0/2.');
    return true;
  }

  if (action === 'undo') {
    if (err.archived) {
      err.archived = false;
      err.cleanSolves = 1;
      err.retiredAt = null;
      await putOne('errors', err);
      if (showToast) showToast('Undid retirement — returned to 1/2 clean.');
      return true;
    }
    if ((err.cleanSolves || 0) > 0) {
      err.cleanSolves = Math.max(0, (err.cleanSolves || 0) - 1);
      err.lastCleanAt = null;
      err.lastSolvedAt = null;
      await putOne('errors', err);
      if (showToast) showToast('Undid clean solve.');
      return true;
    }
  }

  return false;
}

function getTopGap(activeErrors) {
  if (!activeErrors.length) return 'None';
  const counts = {};
  for (const e of activeErrors) {
    const k = e.tag || 'Conceptual Gap';
    counts[k] = (counts[k] || 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0].split(' / ')[0] : 'None';
}

export async function renderErrorsView(state, dom) {
  const [subjects, chapters, topics, errors] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const topMap = Object.fromEntries(topics.map((t) => [t.id, t]));

  const cat = state.errorCategory || 'academics';
  const acadActiveCount = errors.filter((e) => !e.archived && subjectCategory(subMap[e.subjectId]) === 'academics').length;
  const persActiveCount = errors.filter((e) => !e.archived && subjectCategory(subMap[e.subjectId]) === 'personal').length;
  const allActiveCount = errors.filter((e) => !e.archived).length;

  const catSubs = subjects.filter((s) => cat === 'all' || subjectCategory(s) === cat);
  const catSubIds = new Set(catSubs.map((s) => s.id));

  const subFilter = (state.errorSubjectFilter && state.errorSubjectFilter !== 'all' && catSubIds.has(state.errorSubjectFilter))
    ? state.errorSubjectFilter
    : 'all';
  state.errorSubjectFilter = subFilter;

  const catScoped = cat === 'all'
    ? errors
    : errors.filter((e) => subjectCategory(subMap[e.subjectId]) === cat);
  const scoped = subFilter === 'all'
    ? catScoped
    : catScoped.filter((e) => e.subjectId === subFilter);

  const activeList = scoped.filter((e) => !e.archived);
  const recurringList = activeList.filter((e) => (e.relapseCount || 0) > 0);
  const retiredList = scoped.filter((e) => e.archived);

  const tabFilter = state.errorFilter || 'active';
  const list = (tabFilter === 'retired'
    ? retiredList
    : tabFilter === 'recurring'
      ? recurringList
      : activeList
  ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const sectionLabel = cat === 'all' ? 'All' : (cat === 'personal' ? 'Personal' : 'Academics');
  dom.elBack.classList.add('hidden');
  dom.elTitle.textContent = 'Error Log';
  dom.elSub.textContent = `${sectionLabel} · ${activeList.length} active · ${retiredList.length} retired`;
  dom.elAction.textContent = '+ Error';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'add-error';

  const catActiveTotal = catScoped.filter((e) => !e.archived).length;

  let html = `
    <div class="pill-row">
      <button type="button" class="filter-pill ${cat === 'academics' ? 'active' : ''}" data-err-cat="academics">Academics (${acadActiveCount})</button>
      <button type="button" class="filter-pill ${cat === 'personal' ? 'active' : ''}" data-err-cat="personal">Personal (${persActiveCount})</button>
      <button type="button" class="filter-pill ${cat === 'all' ? 'active' : ''}" data-err-cat="all">All (${allActiveCount})</button>
    </div>

    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${activeList.length}</div>
        <div class="stat-label">Active Traps</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${retiredList.length}</div>
        <div class="stat-label">Retired (2/2)</div>
      </div>
      <div class="stat-box">
        <div class="stat-value" style="font-size:0.92rem; line-height:1.25;">${esc(getTopGap(activeList))}</div>
        <div class="stat-label">Main Gap</div>
      </div>
    </div>

    <div class="field" style="margin-bottom:10px;">
      <select id="err-subject-filter" class="select">
        <option value="all" ${subFilter === 'all' ? 'selected' : ''}>All ${esc(sectionLabel)} Subjects (${catActiveTotal} active)</option>
        ${catSubs.map((s) => {
          const cnt = catScoped.filter((e) => !e.archived && e.subjectId === s.id).length;
          return `<option value="${esc(s.id)}" ${subFilter === s.id ? 'selected' : ''}>${esc(s.name)} (${cnt} active)</option>`;
        }).join('')}
      </select>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${tabFilter === 'active' ? 'active' : ''}" data-err-filter="active">Active (${activeList.length})</button>
      <button type="button" class="filter-pill ${tabFilter === 'recurring' ? 'active' : ''}" data-err-filter="recurring">Recurring (${recurringList.length})</button>
      <button type="button" class="filter-pill ${tabFilter === 'retired' ? 'active' : ''}" data-err-filter="retired">Retired (${retiredList.length})</button>
    </div>
  `;

  if (list.length === 0) {
    const emptyMsg = tabFilter === 'retired'
      ? `No ${sectionLabel.toLowerCase()} errors have hit 2/2 spaced cold solves yet.`
      : tabFilter === 'recurring'
        ? 'No recurring relapses in this view.'
        : `No active traps logged in ${sectionLabel}. Tap + Error whenever a problem or draft catches you off guard.`;
    html += `<div class="empty-state"><h2>Nothing Here</h2><p>${esc(emptyMsg)}</p></div>`;
    dom.elMain.innerHTML = html;
    return;
  }

  html += `<div class="card-list">`;
  for (const err of list) {
    const subName = subMap[err.subjectId]?.name || 'Subject';
    const chName = chMap[err.chapterId]?.name || 'Chapter';
    const topName = topMap[err.topicId]?.name || 'Topic';
    const cd = getErrorCooldown(err);
    const dt = err.createdAt ? new Date(err.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

    html += `
      <div class="card">
        <div class="card-top">
          <div>
            <div class="card-meta" style="margin:0 0 6px;">${esc(subName)} · ${esc(chName)} · <strong>${esc(topName)}</strong>${dt ? ` · ${esc(dt)}` : ''}</div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <span class="badge">${esc(err.tag || 'Conceptual Gap')}</span>
              <span class="badge ${err.archived ? 'badge-success' : 'badge-warn'}">${err.cleanSolves || 0}/2 Clean</span>
              ${(err.relapseCount || 0) > 0 ? `<span class="badge badge-danger">${err.relapseCount} Relapse${err.relapseCount === 1 ? '' : 's'}</span>` : ''}
            </div>
          </div>
          <button type="button" class="btn-ghost-sm danger" data-del-error="${esc(err.id)}">Delete</button>
        </div>

        <div class="err-block">
          <div class="err-label">Trap / What Fooled You</div>
          <div class="err-text">${esc(err.trap)}</div>
        </div>
        ${err.question ? `<div class="err-block"><div class="err-label">Question / Source</div><div class="err-subtext">${esc(err.question)}</div></div>` : ''}
        ${err.fix ? `<div class="err-block"><div class="err-label">Breakthrough / Fix</div><div class="err-subtext">${esc(err.fix)}</div></div>` : ''}
        ${err.imageData ? `
          <img class="err-thumb" src="${err.imageData}" alt="Error photo" data-toggle-thumb="1" />
          <div class="ai-ocr-row">
            <button type="button" class="btn-ai-chip" data-err-ocr-saved="${esc(err.id)}">Extract Text (OCR)</button>
          </div>
        ` : ''}

        <div class="err-actions-row">
          ${err.archived ? `
            <button type="button" class="btn" data-err-undo="${esc(err.id)}">Undo Retire (1/2)</button>
            <button type="button" class="btn btn-danger" data-err-relapse="${esc(err.id)}">Missed Again</button>
          ` : `
            ${cd.locked
              ? `<button type="button" class="btn btn-locked" data-locked-msg="${esc(cd.reason)}">${esc(cd.label)}</button>`
              : `<button type="button" class="btn btn-primary" data-err-clean="${esc(err.id)}">${(err.cleanSolves || 0) === 1 ? 'Retire (2nd Clean)' : 'Log 1st Clean'}</button>`
            }
            <button type="button" class="btn btn-danger" data-err-relapse="${esc(err.id)}">Missed Again</button>
          `}
        </div>
        ${!err.archived && (err.cleanSolves || 0) > 0 ? `
          <div style="margin-top:8px; display:flex; justify-content:flex-end;">
            <button type="button" class="btn-ghost-sm" data-err-undo="${esc(err.id)}">Undo 1/2 Solve</button>
          </div>
        ` : ''}
      </div>
    `;
  }
  html += `</div>`;
  dom.elMain.innerHTML = html;
}

function applyModePlaceholders(subjectId) {
  const sub = pickerCache.subjects.find((s) => s.id === subjectId);
  const ph = MODE_PLACEHOLDERS[sub?.mode] || MODE_PLACEHOLDERS.conceptual;
  const trapEl = document.getElementById('err-trap');
  const qEl = document.getElementById('err-question');
  const fixEl = document.getElementById('err-fix');
  if (trapEl) trapEl.placeholder = ph.trap;
  if (qEl) qEl.placeholder = ph.question;
  if (fixEl) fixEl.placeholder = ph.fix;
}

function populateChapterAndTopicSelects(subjectId, preferredChId = null, preferredTopId = null) {
  const chSel = document.getElementById('err-ch-sel');
  const topSel = document.getElementById('err-top-sel');
  if (!chSel || !topSel) return;

  const chs = pickerCache.chapters.filter((c) => c.subjectId === subjectId);
  if (!chs.length) {
    chSel.innerHTML = '<option value="">No chapters in this subject</option>';
    topSel.innerHTML = '<option value="">No topics available</option>';
    applyModePlaceholders(subjectId);
    return;
  }

  const selChId = chs.some((c) => c.id === preferredChId) ? preferredChId : chs[0].id;
  chSel.innerHTML = chs.map((c) => `<option value="${esc(c.id)}" ${c.id === selChId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  populateTopicSelect(selChId, preferredTopId);
  applyModePlaceholders(subjectId);
}

function populateTopicSelect(chapterId, preferredTopId = null) {
  const topSel = document.getElementById('err-top-sel');
  if (!topSel) return;
  const tops = pickerCache.topics.filter((t) => t.chapterId === chapterId);
  if (!tops.length) {
    topSel.innerHTML = '<option value="">No topics in this chapter</option>';
    return;
  }
  const selTopId = tops.some((t) => t.id === preferredTopId) ? preferredTopId : tops[0].id;
  topSel.innerHTML = tops.map((t) => `<option value="${esc(t.id)}" ${t.id === selTopId ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
}

function renderErrorPhotoPreview() {
  const box = document.getElementById('err-photo-preview');
  if (!box) return;
  if (!pendingErrorPhoto) {
    box.innerHTML = '';
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="photo-thumb-wrap">
      <img class="err-thumb" src="${pendingErrorPhoto}" alt="Selected photo" data-toggle-thumb="1" />
      <div class="ai-ocr-row">
        <button type="button" class="btn-ai-chip" data-err-ocr-pending="1">Extract Text (OCR)</button>
        <button type="button" class="btn-ghost-sm danger" data-clear-err-photo="1">Remove Photo</button>
      </div>
    </div>
  `;
}

export async function showAddErrorModal(openModal, showToast, preset = {}) {
  const [subjects, chapters, topics] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics')
  ]);

  if (!topics.length) {
    showToast('Add at least one subject, chapter, and topic first.');
    return;
  }

  pickerCache = { subjects, chapters, topics };
  pendingErrorPhoto = '';

  let initSubId = preset.subjectId || null;
  let initChId = null;
  let initTopId = preset.topicId || null;

  if (initTopId) {
    const t = topics.find((x) => x.id === initTopId);
    if (t) {
      initSubId = t.subjectId;
      initChId = t.chapterId;
    }
  }
  if (!initSubId && preset.category && preset.category !== 'all') {
    const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
    const matchTopic = topics.find((t) => subjectCategory(subMap[t.subjectId]) === preset.category);
    if (matchTopic) {
      initSubId = matchTopic.subjectId;
      initChId = matchTopic.chapterId;
      initTopId = matchTopic.id;
    }
  }
  if (!initSubId || !subjects.some((s) => s.id === initSubId)) {
    const firstTopic = topics[0];
    initSubId = firstTopic.subjectId;
    initChId = firstTopic.chapterId;
    initTopId = firstTopic.id;
  }

  openModal('Log Diagnostic Error', `
    <form id="form-add-error">
      ${preset.question ? '<div class="lock-notice" style="margin-bottom:10px;">Question pre-filled from saved AI problem — describe what fooled you in <strong>Trap</strong> below.</div>' : ''}
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span class="err-label" style="margin:0;">Target Topic</span>
        <button type="button" class="btn-ghost-sm" data-toggle-err-search="1">Search Topic</button>
      </div>

      <div id="err-search-wrap" class="field hidden">
        <input id="err-topic-search" class="input" type="search" placeholder="Type topic or chapter name..." />
        <div id="err-search-results" class="drill-list" style="margin-top:8px;"></div>
      </div>

      <div class="field">
        <label for="err-sub-sel">Subject</label>
        <select id="err-sub-sel" class="select" required>
          ${subjects.map((s) => `<option value="${esc(s.id)}" ${s.id === initSubId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="err-ch-sel">Chapter</label>
        <select id="err-ch-sel" class="select" required></select>
      </div>

      <div class="field">
        <label for="err-top-sel">Topic</label>
        <select id="err-top-sel" class="select" required></select>
      </div>

      <div class="field">
        <label for="err-tag">Error Category</label>
        <select id="err-tag" class="select">
          ${ERROR_TAGS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
        </select>
      </div>

      <div class="field">
        <label for="err-trap">Trap / What Fooled You *</label>
        <textarea id="err-trap" class="textarea" rows="2" required></textarea>
      </div>

      <div class="field">
        <label for="err-question">Question / Source (Optional)</label>
        <textarea id="err-question" class="textarea" rows="2"></textarea>
      </div>

      <div class="field">
        <label for="err-fix">Breakthrough / Fix (Optional)</label>
        <textarea id="err-fix" class="textarea" rows="2"></textarea>
      </div>

      <div class="field">
        <label>Attach Work / Question Photo (Optional)</label>
        <div class="photo-btn-row">
          <label for="err-photo-cam" class="btn photo-pick-btn">Take Photo</label>
          <label for="err-photo-gal" class="btn photo-pick-btn">Gallery</label>
        </div>
        <input id="err-photo-cam" type="file" accept="image/*" capture="environment" class="hidden" />
        <input id="err-photo-gal" type="file" accept="image/*" class="hidden" />
        <div id="err-photo-preview" class="hidden" style="margin-top:8px;"></div>
      </div>

      <button type="submit" class="btn btn-primary">Save Error</button>
    </form>
  `);

  populateChapterAndTopicSelects(initSubId, initChId, initTopId);

  if (preset.question) {
    const qEl = document.getElementById('err-question');
    if (qEl) qEl.value = String(preset.question).trim();
    const trapEl = document.getElementById('err-trap');
    if (trapEl) setTimeout(() => trapEl.focus(), 60);
  }
}

export async function handleErrorModalChange(e, showToast) {
  if (e.target.id === 'err-sub-sel') {
    populateChapterAndTopicSelects(e.target.value);
    return;
  }
  if (e.target.id === 'err-ch-sel') {
    populateTopicSelect(e.target.value);
    return;
  }
  if (e.target.id === 'err-photo-cam' || e.target.id === 'err-photo-gal') {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      pendingErrorPhoto = await compressImageFile(file);
      renderErrorPhotoPreview();
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not attach photo.');
    }
    e.target.value = '';
  }
}

export function handleErrorModalInput(e) {
  if (e.target.id !== 'err-topic-search') return;
  const q = e.target.value.trim().toLowerCase();
  const box = document.getElementById('err-search-results');
  if (!box) return;
  if (!q) {
    box.innerHTML = '';
    return;
  }

  const subMap = Object.fromEntries(pickerCache.subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(pickerCache.chapters.map((c) => [c.id, c]));

  const matches = pickerCache.topics.filter((t) => {
    const hay = `${t.name} ${chMap[t.chapterId]?.name || ''} ${subMap[t.subjectId]?.name || ''}`.toLowerCase();
    return hay.includes(q);
  }).slice(0, 8);

  if (!matches.length) {
    box.innerHTML = '<div class="picker-empty" style="padding:10px;">No matching topics.</div>';
    return;
  }

  box.innerHTML = matches.map((t) => `
    <button type="button" class="drill-item" data-pick-err-topic="${esc(t.id)}">
      <div style="min-width:0;">
        <div class="drill-item-title">${esc(t.name)}</div>
        <div class="drill-item-meta">${esc(subMap[t.subjectId]?.name || '')} · ${esc(chMap[t.chapterId]?.name || '')}</div>
      </div>
    </button>
  `).join('');
}

export async function handleErrorModalClick(e, showToast) {
  const ocrBtn = e.target.closest('[data-err-ocr-pending]');
  if (ocrBtn) {
    if (!pendingErrorPhoto) return true;
    if (!hasAIKey()) {
      if (showToast) showToast('Add your free Gemini API key in Settings to use OCR.');
      return true;
    }
    const orig = ocrBtn.textContent;
    ocrBtn.disabled = true;
    ocrBtn.textContent = 'Extracting...';
    try {
      const res = await extractTextFromImage(pendingErrorPhoto, 'exam question or mistake work');
      const qEl = document.getElementById('err-question');
      if (qEl) {
        qEl.value = qEl.value.trim() ? `${qEl.value.trim()}\n\n${res.text}` : res.text;
        qEl.focus();
      }
      if (showToast) showToast('Text extracted into Question field (photo kept).');
    } catch (err) {
      if (showToast) showToast(err.message || 'OCR failed.');
    } finally {
      ocrBtn.disabled = false;
      ocrBtn.textContent = orig;
    }
    return true;
  }

  if (e.target.closest('[data-toggle-err-search]')) {
    const wrap = document.getElementById('err-search-wrap');
    if (wrap) {
      const opening = wrap.classList.contains('hidden');
      wrap.classList.toggle('hidden');
      if (opening) document.getElementById('err-topic-search')?.focus();
    }
    return true;
  }

  const pickBtn = e.target.closest('[data-pick-err-topic]');
  if (pickBtn) {
    const top = pickerCache.topics.find((t) => t.id === pickBtn.dataset.pickErrTopic);
    if (top) {
      const subSel = document.getElementById('err-sub-sel');
      if (subSel) subSel.value = top.subjectId;
      populateChapterAndTopicSelects(top.subjectId, top.chapterId, top.id);
      const wrap = document.getElementById('err-search-wrap');
      if (wrap) wrap.classList.add('hidden');
      const inp = document.getElementById('err-topic-search');
      if (inp) inp.value = '';
      const res = document.getElementById('err-search-results');
      if (res) res.innerHTML = '';
    }
    return true;
  }

  if (e.target.closest('[data-clear-err-photo]')) {
    pendingErrorPhoto = '';
    renderErrorPhotoPreview();
    return true;
  }

  return false;
}

export async function handleErrorSubmit(form, closeModal, showToast, render) {
  const subjectId = form.querySelector('#err-sub-sel')?.value;
  const chapterId = form.querySelector('#err-ch-sel')?.value;
  const topicId = form.querySelector('#err-top-sel')?.value;
  const tag = form.querySelector('#err-tag')?.value || 'Conceptual Gap';
  const trap = form.querySelector('#err-trap')?.value.trim();
  const question = form.querySelector('#err-question')?.value.trim() || '';
  const fix = form.querySelector('#err-fix')?.value.trim() || '';

  if (!subjectId || !chapterId || !topicId) {
    showToast('Select a valid subject, chapter, and topic.');
    return;
  }
  if (!trap) {
    showToast('Describe what trapped or fooled you.');
    return;
  }

  await putOne('errors', {
    id: uid('err'),
    subjectId,
    chapterId,
    topicId,
    tag,
    trap,
    question,
    fix,
    imageData: pendingErrorPhoto || '',
    cleanSolves: 0,
    relapseCount: 0,
    archived: false,
    lastCleanAt: null,
    lastSolvedAt: null,
    retiredAt: null,
    createdAt: Date.now()
  });

  pendingErrorPhoto = '';
  closeModal();
  showToast('Diagnostic error logged');
  render();
}

export async function handleErrorClick(e, state, openModal, showToast, render) {
  const ocrSaved = e.target.closest('[data-err-ocr-saved]');
  if (ocrSaved) {
    if (!hasAIKey()) {
      showToast('Add your free Gemini API key in Settings to use OCR.');
      return true;
    }
    const err = await getOne('errors', ocrSaved.dataset.errOcrSaved);
    if (!err?.imageData) return true;

    const orig = ocrSaved.textContent;
    ocrSaved.disabled = true;
    ocrSaved.textContent = 'Extracting...';
    try {
      const res = await extractTextFromImage(err.imageData, 'error log question or handwritten work');
      err.question = err.question?.trim()
        ? `${err.question.trim()}\n\n[OCR]\n${res.text}`
        : res.text;
      await putOne('errors', err);
      showToast('Text extracted into Question field (photo kept).');
      render();
    } catch (errObj) {
      showToast(errObj.message || 'OCR failed.');
      ocrSaved.disabled = false;
      ocrSaved.textContent = orig;
    }
    return true;
  }

  const thumb = e.target.closest('[data-toggle-thumb]');
  if (thumb) {
    thumb.classList.toggle('expanded');
    return true;
  }

  const catBtn = e.target.closest('[data-err-cat]');
  if (catBtn) {
    state.errorCategory = catBtn.dataset.errCat;
    state.errorSubjectFilter = 'all';
    render();
    return true;
  }

  const filterBtn = e.target.closest('[data-err-filter]');
  if (filterBtn) {
    state.errorFilter = filterBtn.dataset.errFilter;
    render();
    return true;
  }

  const cleanBtn = e.target.closest('[data-err-clean]');
  if (cleanBtn) {
    if (await applyErrorAction(cleanBtn.dataset.errClean, 'clean', showToast)) render();
    return true;
  }

  const relapseBtn = e.target.closest('[data-err-relapse]');
  if (relapseBtn) {
    if (confirm('Log a relapse and reset clean solves to 0/2?')) {
      if (await applyErrorAction(relapseBtn.dataset.errRelapse, 'relapse', showToast)) render();
    }
    return true;
  }

  const undoBtn = e.target.closest('[data-err-undo]');
  if (undoBtn) {
    if (await applyErrorAction(undoBtn.dataset.errUndo, 'undo', showToast)) render();
    return true;
  }

  const delBtn = e.target.closest('[data-del-error]');
  if (delBtn) {
    if (confirm('Delete this error permanently?')) {
      await deleteOne('errors', delBtn.dataset.delError);
      showToast('Error deleted');
      render();
    }
    return true;
  }

  return false;
}
