import { getAll, getOne, getByIndex, putOne, uid } from './db.js';
import { MODE_META } from './pillars.js';
import { callGemini, hasAIKey } from './ai.js';

const MAX_PDF_MB = 18;
const MAX_PDF_BYTES = MAX_PDF_MB * 1024 * 1024;

const CBSE_2027_LINKS = [
  { label: 'All CBSE 2026–27 Curricula', url: 'https://cbseacademic.nic.in/curriculum_2027.html' },
  { label: 'Physics (042)', url: 'https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Physics_SecP2_2026-27.pdf' },
  { label: 'Chemistry (043)', url: 'https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Chemistry_SecP2_2026-27.pdf' },
  { label: 'Maths (041)', url: 'https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Maths_SecP2_2026-27.pdf' },
  { label: 'Computer Science (083)', url: 'https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/Computer_Science_SecP2_2026-27.pdf' },
  { label: 'English Core (301)', url: 'https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/English_core_SecP2_2026-27.pdf' },
  { label: 'Yoga XI (841)', url: 'https://cbseacademic.nic.in/web_material/Curriculum27/SrSec/841-YOGA_XI.pdf' }
];

let impState = {
  step: 'input', // 'input' | 'review'
  sourceTab: 'pdf', // 'pdf' | 'text'
  extractKind: 'chapter', // 'chapter' | 'subject'
  classScope: 'Class 11',
  category: 'academics',
  lockedSubjectId: null,
  targetSubjectId: '__new__',
  newSubjectName: '',
  newSubjectMode: 'conceptual',
  pdfName: '',
  pdfSizeKB: 0,
  pdfDataUrl: '',
  pasteText: '',
  hintTitle: '',
  subjects: [],
  existingChaptersBySub: {}, // subId -> [{ id, name, norm }]
  existingTopicsByCh: {}, // chId -> Set(norm)
  draft: null, // { model, usedFallback, chapters: [{ id, name, checked, topics: [{ id, name, checked }] }] }
  job: null, // { abortCtrl, statusText }
  lastError: ''
};

let uiCallbacks = { closeModal: null, showToast: null, render: null };

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normName(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/^(?:chapter|ch|unit)\s*[-:.]?\s*\d+\s*[-:.]?\s*/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function guessModeFromName(name = '') {
  const s = String(name || '').toLowerCase();
  if (/\benglish|\blit|\brhetoric|\bwriting|\bdebate|\bhindi/.test(s)) return 'expression';
  if (/\bbio|\bbotany|\bzoology|\byoga|\bhist|\bgeo|\bpol|\bpe\b/.test(s)) return 'memory';
  return 'conceptual';
}

function readPdfAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const isPdf = file && (
      file.type === 'application/pdf' ||
      /\.pdf$/i.test(file.name || '')
    );
    if (!isPdf) {
      return reject(new Error('Please choose a valid .pdf file.'));
    }
    if (file.size > MAX_PDF_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      return reject(new Error(`PDF is ${mb} MB (max ${MAX_PDF_MB} MB for direct browser upload). Upload a single chapter or official syllabus PDF instead.`));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read PDF file.'));
    reader.onload = () => {
      let result = String(reader.result || '');
      if (!result.startsWith('data:application/pdf;base64,')) {
        const commaIdx = result.indexOf(',');
        if (commaIdx === -1) return reject(new Error('Invalid PDF encoding.'));
        result = `data:application/pdf;base64,${result.slice(commaIdx + 1)}`;
      }
      resolve(result);
    };
    reader.readAsDataURL(file);
  });
}

async function refreshExistingMap() {
  const [subjects, chapters, topics] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics')
  ]);
  impState.subjects = subjects;

  const chBySub = {};
  for (const ch of chapters) {
    if (!chBySub[ch.subjectId]) chBySub[ch.subjectId] = [];
    chBySub[ch.subjectId].push({ id: ch.id, name: ch.name, norm: normName(ch.name) });
  }
  impState.existingChaptersBySub = chBySub;

  const topByCh = {};
  for (const t of topics) {
    if (!topByCh[t.chapterId]) topByCh[t.chapterId] = new Set();
    topByCh[t.chapterId].add(normName(t.name));
  }
  impState.existingTopicsByCh = topByCh;
}

function findMatchingExistingChapter(subjectId, chapterName) {
  if (!subjectId || subjectId === '__new__') return null;
  const target = normName(chapterName);
  if (!target) return null;
  const list = impState.existingChaptersBySub[subjectId] || [];
  return list.find((c) => c.norm === target) || null;
}

function isTopicAlreadyInChapter(existingCh, topicName) {
  if (!existingCh) return false;
  const target = normName(topicName);
  if (!target) return false;
  const set = impState.existingTopicsByCh[existingCh.id];
  return !!(set && set.has(target));
}

function applyDuplicateDefaultsToDraft() {
  if (!impState.draft) return;
  for (const ch of impState.draft.chapters) {
    const existingCh = findMatchingExistingChapter(impState.targetSubjectId, ch.name);
    for (const t of ch.topics) {
      if (isTopicAlreadyInChapter(existingCh, t.name)) {
        t.checked = false;
      }
    }
  }
}

function parseSyllabusJson(rawText) {
  let clean = String(rawText || '').trim();
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let parsed = null;
  try {
    parsed = JSON.parse(clean);
  } catch {
    const first = clean.indexOf('{');
    const last = clean.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        parsed = JSON.parse(clean.slice(first, last + 1));
      } catch {}
    }
  }
  if (!parsed || !Array.isArray(parsed.chapters)) {
    throw new Error('AI did not return a valid chapter list. Try again.');
  }

  const chapters = [];
  let cIdx = 0;
  for (const rawCh of parsed.chapters) {
    const chName = String(rawCh?.name || '').trim();
    const rawTopics = Array.isArray(rawCh?.topics) ? rawCh.topics : [];
    const seen = new Set();
    const topics = [];
    let tIdx = 0;
    for (const rt of rawTopics) {
      const tName = String(typeof rt === 'string' ? rt : rt?.name || '').trim();
      const nk = normName(tName);
      if (!tName || !nk || seen.has(nk)) continue;
      seen.add(nk);
      topics.push({
        id: `itop_${Date.now()}_${cIdx}_${tIdx++}`,
        name: tName,
        checked: true
      });
    }
    if (!chName && !topics.length) continue;
    chapters.push({
      id: `ich_${Date.now()}_${cIdx++}`,
      name: chName || `Chapter ${cIdx}`,
      checked: true,
      topics
    });
  }

  if (!chapters.length) {
    throw new Error('No chapters or topics were found in the source. Check the PDF or try another scope.');
  }

  const suggestedSubject = String(parsed.suggestedSubject || '').trim();
  const rawMode = String(parsed.suggestedMode || '').toLowerCase();
  const suggestedMode = ['conceptual', 'memory', 'expression', 'custom'].includes(rawMode)
    ? rawMode
    : guessModeFromName(suggestedSubject);

  return { suggestedSubject, suggestedMode, chapters };
}

function getSelectedCounts() {
  if (!impState.draft) return { chapters: 0, topics: 0 };
  let chapters = 0;
  let topics = 0;
  for (const ch of impState.draft.chapters) {
    if (!ch.checked || !ch.name.trim()) continue;
    const activeTopics = ch.topics.filter((t) => t.checked && t.name.trim());
    chapters++;
    topics += activeTopics.length;
  }
  return { chapters, topics };
}

function updateSaveSummaryUI() {
  const btn = document.getElementById('btn-sylai-save');
  if (!btn) return;
  const { chapters, topics } = getSelectedCounts();
  btn.disabled = chapters === 0;
  btn.textContent = chapters === 0
    ? 'Select at least 1 chapter to save'
    : `Confirm & Save (${chapters} chapter${chapters === 1 ? '' : 's'} · ${topics} topic${topics === 1 ? '' : 's'})`;
}

function buildTargetSubjectSelectorHtml() {
  if (impState.lockedSubjectId) {
    const sub = impState.subjects.find((s) => s.id === impState.lockedSubjectId);
    return `
      <div class="session-topic-pill" style="margin-bottom:12px;">
        Target Subject: <strong>${esc(sub?.name || 'Subject')}</strong>
      </div>
    `;
  }

  const isNew = impState.targetSubjectId === '__new__';
  const defaultMode = impState.newSubjectMode || 'conceptual';

  return `
    <div class="card" style="margin-bottom:12px; background:var(--bg);">
      <div class="field" style="margin-bottom:${isNew ? '10px' : '0'};">
        <label for="sylai-target-sub">Destination Subject</label>
        <select id="sylai-target-sub" class="select">
          <option value="__new__" ${isNew ? 'selected' : ''}>+ Create New Subject</option>
          ${impState.subjects.map((s) => `<option value="${esc(s.id)}" ${impState.targetSubjectId === s.id ? 'selected' : ''}>${esc(s.name)} (${esc(MODE_META[s.mode]?.label || 'Conceptual')})</option>`).join('')}
        </select>
      </div>
      ${isNew ? `
        <div class="ai-gen-controls" style="margin-top:0;">
          <div class="field" style="flex:1; margin-bottom:0;">
            <label for="sylai-new-sub-name">New Subject Name</label>
            <input id="sylai-new-sub-name" class="input" type="text" placeholder="e.g., Physics, English Core" value="${esc(impState.newSubjectName)}" />
          </div>
          <div class="field" style="width:140px; flex-shrink:0; margin-bottom:0;">
            <label for="sylai-new-sub-mode">Mode</label>
            <select id="sylai-new-sub-mode" class="select">
              <option value="conceptual" ${defaultMode === 'conceptual' ? 'selected' : ''}>Conceptual</option>
              <option value="memory" ${defaultMode === 'memory' ? 'selected' : ''}>Memory</option>
              <option value="expression" ${defaultMode === 'expression' ? 'selected' : ''}>Expression</option>
              <option value="custom" ${defaultMode === 'custom' ? 'selected' : ''}>Custom</option>
            </select>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function buildInputStepHtml() {
  const isPdf = impState.sourceTab === 'pdf';
  const isChapter = impState.extractKind === 'chapter';
  const hasKey = hasAIKey();
  const busy = !!impState.job;
  const lockedSub = impState.lockedSubjectId
    ? impState.subjects.find((s) => s.id === impState.lockedSubjectId)
    : null;

  return `
    ${lockedSub ? `
      <div class="session-topic-pill" style="margin-bottom:12px;">
        Importing into <strong>${esc(lockedSub.name)}</strong> (${esc(MODE_META[lockedSub.mode]?.label || 'Conceptual')} Mode)
      </div>
    ` : ''}

    ${impState.draft ? `
      <div class="ai-running-top-banner" style="margin-bottom:12px;">
        <span>You have an unsaved extracted draft ready to review.</span>
        <button type="button" class="btn-ghost-sm" data-sylai-goto-review="1">Resume Review &rarr;</button>
      </div>
    ` : ''}

    <div class="pill-row" style="margin-bottom:10px;">
      <button type="button" class="filter-pill ${isPdf ? 'active' : ''}" data-sylai-source="pdf" ${busy ? 'disabled' : ''}>Upload PDF</button>
      <button type="button" class="filter-pill ${!isPdf ? 'active' : ''}" data-sylai-source="text" ${busy ? 'disabled' : ''}>Paste Text / AI Draft</button>
    </div>

    <div class="ai-gen-card">
      <div class="ai-gen-controls" style="margin-top:0; margin-bottom:10px;">
        <div class="field" style="flex:1; margin-bottom:0;">
          <label for="sylai-kind">Import Type</label>
          <select id="sylai-kind" class="select" ${busy ? 'disabled' : ''}>
            <option value="chapter" ${isChapter ? 'selected' : ''}>Single Chapter (1 Chapter → Topics)</option>
            <option value="subject" ${!isChapter ? 'selected' : ''}>Full Subject Syllabus (All Chapters & Topics)</option>
          </select>
        </div>
        <div class="field" style="width:132px; flex-shrink:0; margin-bottom:0;">
          <label for="sylai-class-scope">Class Filter</label>
          <select id="sylai-class-scope" class="select" ${busy ? 'disabled' : ''}>
            <option value="Class 11" ${impState.classScope === 'Class 11' ? 'selected' : ''}>Class 11 Only</option>
            <option value="Class 12" ${impState.classScope === 'Class 12' ? 'selected' : ''}>Class 12 Only</option>
            <option value="Entire Document" ${impState.classScope === 'Entire Document' ? 'selected' : ''}>Entire PDF</option>
          </select>
        </div>
      </div>

      ${isPdf ? `
        <div class="field" style="margin-bottom:10px;">
          <label>Select Chapter or CBSE Syllabus PDF (Max ${MAX_PDF_MB} MB)</label>
          <label for="sylai-pdf-input" class="sylai-dropzone ${impState.pdfDataUrl ? 'has-file' : ''}">
            ${impState.pdfDataUrl
              ? `<strong>${esc(impState.pdfName)}</strong><span>${impState.pdfSizeKB} KB · Tap to replace PDF</span>`
              : `<strong>Tap to Choose PDF File</strong><span>NCERT chapter PDF or official CBSE 2026–27 subject PDF</span>`
            }
          </label>
          <input id="sylai-pdf-input" type="file" accept="application/pdf,.pdf" class="hidden" ${busy ? 'disabled' : ''} />
          ${impState.pdfDataUrl ? `
            <div style="display:flex; justify-content:flex-end; margin-top:6px;">
              <button type="button" class="btn-ghost-sm danger" data-sylai-clear-pdf="1" ${busy ? 'disabled' : ''}>Remove PDF</button>
            </div>
          ` : ''}
        </div>
      ` : `
        <div class="field" style="margin-bottom:10px;">
          <label for="sylai-hint-title">${isChapter ? 'Chapter & Subject Name' : 'Subject & Board / Exam'}</label>
          <input id="sylai-hint-title" class="input" type="text" placeholder="${isChapter ? 'e.g., Laws of Motion — Class 11 Physics NCERT' : 'e.g., CBSE Class 11 Physics 2026–27'}" value="${esc(impState.hintTitle)}" ${busy ? 'disabled' : ''} />
        </div>
        <div class="field" style="margin-bottom:10px;">
          <label for="sylai-paste-text">Paste Syllabus / Table of Contents (Optional — leave blank to let AI draft)</label>
          <textarea id="sylai-paste-text" class="textarea" rows="5" placeholder="Paste chapter headings, subtopics, or CBSE course content here..." ${busy ? 'disabled' : ''}>${esc(impState.pasteText)}</textarea>
        </div>
      `}

      ${hasKey ? `
        <button type="button" class="btn btn-primary" data-sylai-extract="1" ${busy ? 'disabled' : ''}>
          ${busy ? 'Extracting Syllabus...' : isPdf ? 'Extract Chapters & Topics from PDF' : 'Extract / Draft Chapters & Topics'}
        </button>
      ` : `
        <div class="lock-notice">Add your free Gemini API key in <strong>Settings</strong> first to use AI Syllabus Import.</div>
      `}
    </div>

    ${busy ? `
      <div class="ai-loading-box" style="margin-top:12px;">
        <div class="ai-status-line">
          <span class="ai-pulse-dot" aria-hidden="true"></span>
          <span id="sylai-status-text">${esc(impState.job.statusText || 'Reading document & extracting topics...')}</span>
        </div>
        <div class="card-meta" style="margin:6px 0 0;">Boilerplate like Introduction, Summary & Exercises will be filtered out automatically. You can edit everything before saving.</div>
        <button type="button" class="btn-ghost-sm danger" data-sylai-cancel="1" style="margin-top:8px;">Cancel</button>
      </div>
    ` : impState.lastError ? `
      <div class="lock-notice" style="margin-top:12px;">${esc(impState.lastError)}</div>
    ` : ''}

    <details class="ai-spoiler" style="margin-top:12px;" ${!isChapter ? 'open' : ''}>
      <summary>Official CBSE 2026–27 Class 11 PDFs (Quick Download)</summary>
      <p class="card-meta" style="margin:6px 0 8px;">Tap any subject below to download the official CBSE 2026–27 PDF, then upload it above. Set <strong>Import Type</strong> to <em>Full Subject Syllabus</em> and keep <strong>Class 11 Only</strong> selected.</p>
      <div class="ai-citation-list">
        ${CBSE_2027_LINKS.map((l) => `<a class="btn-cal-pick" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} &nearr;</a>`).join('')}
      </div>
    </details>
  `;
}

function buildReviewStepHtml() {
  const draft = impState.draft;
  if (!draft) return buildInputStepHtml();
  const { chapters, topics } = getSelectedCounts();

  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
      <button type="button" class="btn-ghost-sm" data-sylai-back-input="1">&larr; Upload Another / Edit Source</button>
      <span class="card-meta" style="margin:0;">Extracted via <strong>${esc(draft.model)}</strong>${draft.usedFallback ? ' (fallback)' : ''}</span>
    </div>

    ${buildTargetSubjectSelectorHtml()}

    <p class="card-meta" style="margin:0 0 10px;">
      Review before saving: rename any chapter/topic inline, uncheck or tap <strong>&times;</strong> to remove fluff (like an unwanted Introduction), or add missing items.
    </p>

    <div class="card-list" style="margin-bottom:12px;">
      ${draft.chapters.map((ch, cIdx) => {
        const existingCh = findMatchingExistingChapter(impState.targetSubjectId, ch.name);
        return `
          <div class="card sylai-ch-card ${ch.checked ? '' : 'sylai-dimmed'}">
            <div class="sylai-ch-head">
              <input type="checkbox" data-sylai-ch-chk="${cIdx}" ${ch.checked ? 'checked' : ''} aria-label="Include chapter" />
              <input type="text" class="input sylai-inline-input sylai-ch-input" data-sylai-ch-name="${cIdx}" value="${esc(ch.name)}" placeholder="Chapter name" />
              <button type="button" class="btn-ghost-sm danger" data-sylai-del-ch="${cIdx}" aria-label="Remove chapter">&times;</button>
            </div>
            ${existingCh ? `<div class="card-meta" style="margin:4px 0 6px 26px; color:#93C5FD;">Matches existing chapter "${esc(existingCh.name)}" — new topics will merge into it.</div>` : ''}

            <div class="sylai-topic-list">
              ${ch.topics.length === 0 ? `<div class="card-meta" style="margin:4px 0;">No topics in this chapter yet.</div>` : ch.topics.map((t, tIdx) => {
                const isDup = isTopicAlreadyInChapter(existingCh, t.name);
                return `
                  <div class="sylai-topic-row ${t.checked ? '' : 'sylai-dimmed'}">
                    <input type="checkbox" data-sylai-top-chk="${cIdx}:${tIdx}" ${t.checked ? 'checked' : ''} aria-label="Include topic" />
                    <input type="text" class="input sylai-inline-input" data-sylai-top-name="${cIdx}:${tIdx}" value="${esc(t.name)}" placeholder="Topic name" />
                    ${isDup ? '<span class="badge" style="flex-shrink:0;">Exists</span>' : ''}
                    <button type="button" class="btn-ghost-sm danger" data-sylai-del-top="${cIdx}:${tIdx}" aria-label="Remove topic">&times;</button>
                  </div>
                `;
              }).join('')}
            </div>

            <div style="margin-top:8px; display:flex; justify-content:flex-start;">
              <button type="button" class="btn-ghost-sm" data-sylai-add-top="${cIdx}">+ Add Topic</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>

    <div style="margin-bottom:14px;">
      <button type="button" class="btn" data-sylai-add-ch="1">+ Add Another Chapter</button>
    </div>

    <div class="stack-btns">
      <button type="button" id="btn-sylai-save" class="btn btn-primary" data-sylai-save="1" ${chapters === 0 ? 'disabled' : ''}>
        ${chapters === 0 ? 'Select at least 1 chapter to save' : `Confirm & Save (${chapters} chapter${chapters === 1 ? '' : 's'} · ${topics} topic${topics === 1 ? '' : 's'})`}
      </button>
      <button type="button" class="btn btn-danger" data-sylai-discard="1">Discard Draft</button>
    </div>
  `;
}

function renderImporterRoot() {
  const root = document.getElementById('ai-syllabus-root');
  if (!root) return;
  root.innerHTML = impState.step === 'review' ? buildReviewStepHtml() : buildInputStepHtml();
}

async function runExtraction() {
  if (!hasAIKey()) {
    if (uiCallbacks.showToast) uiCallbacks.showToast('Add your free Gemini API key in Settings first.');
    return;
  }
  if (impState.job) return;

  const isPdf = impState.sourceTab === 'pdf';
  if (isPdf && !impState.pdfDataUrl) {
    if (uiCallbacks.showToast) uiCallbacks.showToast('Choose a PDF file first.');
    return;
  }
  if (!isPdf && !impState.pasteText.trim() && !impState.hintTitle.trim()) {
    if (uiCallbacks.showToast) uiCallbacks.showToast('Enter a subject/chapter name or paste syllabus text first.');
    return;
  }

  const lockedSub = impState.lockedSubjectId
    ? impState.subjects.find((s) => s.id === impState.lockedSubjectId)
    : null;

  const abortCtrl = new AbortController();
  const job = {
    abortCtrl,
    statusText: isPdf ? `Reading ${impState.pdfName || 'PDF'} & extracting syllabus...` : 'Extracting chapters & topics...'
  };
  impState.job = job;
  impState.lastError = '';
  renderImporterRoot();

  const scopeInstruction = impState.classScope === 'Entire Document'
    ? 'Cover the entire document provided.'
    : `Extract ONLY the ${impState.classScope} curriculum. If the document also includes another grade (e.g., Class 12 alongside Class 11), COMPLETELY IGNORE the other grade.`;

  const kindInstruction = impState.extractKind === 'chapter'
    ? 'This is a SINGLE CHAPTER. Return exactly 1 chapter object containing its clean chapter title and all substantive study topics/sections.'
    : 'This is a FULL SUBJECT SYLLABUS. Return every theory chapter/unit as its own entry in the chapters array, with its core study topics listed under each chapter.';

  const prompt = `You are a precision academic syllabus parser for a study-tracking app.
${lockedSub ? `Target Subject: ${lockedSub.name} (Mode: ${lockedSub.mode})` : ''}
${impState.hintTitle ? `User Context: ${impState.hintTitle}` : ''}
${scopeInstruction}
${kindInstruction}

STRICT FILTERING RULES:
1. EXCLUDE non-study boilerplate sections: "Introduction", "Overview", "Rationale", "Objectives", "Learning Outcomes", "Summary", "Points to Ponder", "Exercises", "Additional Exercises", "NCERT Exemplar", "Practicals / Lab Experiments", "Project Work", "Internal Assessment", "Question Paper Design", "Prescribed Books", and "Deleted/Omitted Topics".
2. Keep topic names clean, concise, and examinable (strip section numbering like "4.1" or "Unit III:" unless genuinely helpful).
3. Aim for crisp, study-sized topics (typically 4–12 topics per chapter — merge tiny sub-bullets that belong to the same concept so the list stays practical to study).
4. For English / Literature syllabi, organize Writing Skills, Grammar, and each prescribed textbook (e.g., Hornbill Prose, Hornbill Poetry, Snapshots) as chapters, with individual formats/stories/poems as topics.
5. Do NOT use LaTeX $ signs or markdown formatting in names.

${!isPdf && impState.pasteText.trim() ? `SYLLABUS TEXT PROVIDED BY STUDENT:\n"""\n${impState.pasteText.trim()}\n"""\n` : ''}

Return ONLY valid JSON matching this exact shape:
{
  "suggestedSubject": "<subject name if identifiable, else empty string>",
  "suggestedMode": "conceptual | memory | expression | custom",
  "chapters": [
    {
      "name": "<clean chapter title>",
      "topics": ["<topic 1>", "<topic 2>"]
    }
  ]
}`;

  try {
    const res = await callGemini({
      prompt,
      imageDataUrl: isPdf ? impState.pdfDataUrl : '',
      jsonMode: true,
      useGrounding: false,
      temperature: 0.15,
      timeoutMs: 60000,
      signal: abortCtrl.signal,
      onStatus: (msg) => {
        job.statusText = msg;
        const el = document.getElementById('sylai-status-text');
        if (el) el.textContent = msg;
      }
    });

    const parsed = parseSyllabusJson(res.text);
    await refreshExistingMap();

    impState.draft = {
      model: res.model,
      usedFallback: !!res.usedFallback,
      chapters: parsed.chapters
    };

    if (!impState.lockedSubjectId) {
      if (parsed.suggestedSubject) {
        const matchedSub = impState.subjects.find(
          (s) => normName(s.name) === normName(parsed.suggestedSubject)
        );
        if (matchedSub) {
          impState.targetSubjectId = matchedSub.id;
        } else {
          impState.targetSubjectId = '__new__';
          impState.newSubjectName = parsed.suggestedSubject;
          impState.newSubjectMode = parsed.suggestedMode;
        }
      }
    } else {
      impState.targetSubjectId = impState.lockedSubjectId;
    }

    applyDuplicateDefaultsToDraft();
    impState.job = null;
    impState.step = 'review';
    renderImporterRoot();
    if (uiCallbacks.showToast) {
      const { chapters, topics } = getSelectedCounts();
      uiCallbacks.showToast(`Extracted ${chapters} chapter${chapters === 1 ? '' : 's'} & ${topics} topic${topics === 1 ? '' : 's'} — review before saving.`);
    }
  } catch (err) {
    impState.job = null;
    if (!err.cancelled) {
      impState.lastError = err.message || 'Extraction failed.';
      if (uiCallbacks.showToast) uiCallbacks.showToast(impState.lastError);
    }
    renderImporterRoot();
  }
}

async function commitReviewedSyllabus() {
  if (!impState.draft) return;

  let subjectId = impState.lockedSubjectId || impState.targetSubjectId;
  let subjectName = '';

  if (subjectId === '__new__') {
    const cleanSubName = (impState.newSubjectName || '').trim();
    if (!cleanSubName) {
      if (uiCallbacks.showToast) uiCallbacks.showToast('Enter a name for the new subject first.');
      document.getElementById('sylai-new-sub-name')?.focus();
      return;
    }
    const newSub = {
      id: uid('sub'),
      name: cleanSubName,
      category: impState.category === 'personal' ? 'personal' : 'academics',
      mode: impState.newSubjectMode || 'conceptual',
      createdAt: Date.now()
    };
    await putOne('subjects', newSub);
    subjectId = newSub.id;
    subjectName = newSub.name;
  } else {
    const existingSub = await getOne('subjects', subjectId);
    if (!existingSub) {
      if (uiCallbacks.showToast) uiCallbacks.showToast('Selected subject no longer exists.');
      return;
    }
    subjectName = existingSub.name;
  }

  await refreshExistingMap();

  let addedChapters = 0;
  let mergedChapters = 0;
  let addedTopics = 0;
  let skippedDups = 0;

  for (const ch of impState.draft.chapters) {
    const chName = (ch.name || '').trim();
    if (!ch.checked || !chName) continue;

    let existingCh = findMatchingExistingChapter(subjectId, chName);
    let chapterId;

    if (existingCh) {
      chapterId = existingCh.id;
      mergedChapters++;
    } else {
      chapterId = uid('ch');
      await putOne('chapters', {
        id: chapterId,
        subjectId,
        name: chName,
        compressionDone: false,
        triggerSheet: '',
        createdAt: Date.now()
      });
      if (!impState.existingChaptersBySub[subjectId]) impState.existingChaptersBySub[subjectId] = [];
      existingCh = { id: chapterId, name: chName, norm: normName(chName) };
      impState.existingChaptersBySub[subjectId].push(existingCh);
      impState.existingTopicsByCh[chapterId] = new Set();
      addedChapters++;
    }

    const existingTopSet = impState.existingTopicsByCh[chapterId] || new Set();
    impState.existingTopicsByCh[chapterId] = existingTopSet;

    for (const t of ch.topics) {
      const tName = (t.name || '').trim();
      if (!t.checked || !tName) continue;
      const nk = normName(tName);
      if (!nk || existingTopSet.has(nk)) {
        skippedDups++;
        continue;
      }
      await putOne('topics', {
        id: uid('top'),
        subjectId,
        chapterId,
        name: tName,
        checks: {},
        checkDates: {},
        customTasks: [],
        coreClearedAt: null,
        masteredAt: null,
        notes: { skeleton: '', boundaries: '', triggers: '' },
        fsrs: null,
        createdAt: Date.now()
      });
      existingTopSet.add(nk);
      addedTopics++;
    }
  }

  impState.draft = null;
  impState.step = 'input';
  impState.pdfName = '';
  impState.pdfSizeKB = 0;
  impState.pdfDataUrl = '';
  impState.pasteText = '';
  impState.lastError = '';

  const parts = [];
  if (addedChapters > 0) parts.push(`${addedChapters} new chapter${addedChapters === 1 ? '' : 's'}`);
  if (mergedChapters > 0) parts.push(`${mergedChapters} merged`);
  parts.push(`${addedTopics} topic${addedTopics === 1 ? '' : 's'}`);
  if (skippedDups > 0) parts.push(`${skippedDups} duplicate${skippedDups === 1 ? '' : 's'} skipped`);

  if (uiCallbacks.closeModal) uiCallbacks.closeModal();
  if (uiCallbacks.showToast) uiCallbacks.showToast(`Saved to ${subjectName}: ${parts.join(' · ')}`);
  if (uiCallbacks.render) uiCallbacks.render();
}

function bindImporterEvents(root) {
  root.addEventListener('input', (e) => {
    if (e.target.id === 'sylai-hint-title') {
      impState.hintTitle = e.target.value;
      return;
    }
    if (e.target.id === 'sylai-paste-text') {
      impState.pasteText = e.target.value;
      return;
    }
    if (e.target.id === 'sylai-new-sub-name') {
      impState.newSubjectName = e.target.value;
      return;
    }
    if (e.target.matches('[data-sylai-ch-name]') && impState.draft) {
      const idx = Number(e.target.dataset.sylaiChName);
      if (impState.draft.chapters[idx]) {
        impState.draft.chapters[idx].name = e.target.value;
        updateSaveSummaryUI();
      }
      return;
    }
    if (e.target.matches('[data-sylai-top-name]') && impState.draft) {
      const [cIdx, tIdx] = e.target.dataset.sylaiTopName.split(':').map(Number);
      if (impState.draft.chapters[cIdx]?.topics[tIdx]) {
        impState.draft.chapters[cIdx].topics[tIdx].name = e.target.value;
        updateSaveSummaryUI();
      }
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'sylai-kind') {
      impState.extractKind = e.target.value;
      renderImporterRoot();
      return;
    }
    if (e.target.id === 'sylai-class-scope') {
      impState.classScope = e.target.value;
      return;
    }
    if (e.target.id === 'sylai-target-sub') {
      impState.targetSubjectId = e.target.value;
      applyDuplicateDefaultsToDraft();
      renderImporterRoot();
      return;
    }
    if (e.target.id === 'sylai-new-sub-mode') {
      impState.newSubjectMode = e.target.value;
      return;
    }
    if (e.target.id === 'sylai-pdf-input') {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readPdfAsDataUrl(file);
        impState.pdfName = file.name;
        impState.pdfSizeKB = Math.max(1, Math.round(file.size / 1024));
        impState.pdfDataUrl = dataUrl;
        impState.lastError = '';
        renderImporterRoot();
      } catch (err) {
        if (uiCallbacks.showToast) uiCallbacks.showToast(err.message || 'Could not load PDF.');
      }
      e.target.value = '';
      return;
    }
    if (e.target.matches('[data-sylai-ch-chk]') && impState.draft) {
      const cIdx = Number(e.target.dataset.sylaiChChk);
      const ch = impState.draft.chapters[cIdx];
      if (ch) {
        ch.checked = e.target.checked;
        renderImporterRoot();
      }
      return;
    }
    if (e.target.matches('[data-sylai-top-chk]') && impState.draft) {
      const [cIdx, tIdx] = e.target.dataset.sylaiTopChk.split(':').map(Number);
      const top = impState.draft.chapters[cIdx]?.topics[tIdx];
      if (top) {
        top.checked = e.target.checked;
        renderImporterRoot();
      }
    }
  });

  root.addEventListener('click', async (e) => {
    const srcBtn = e.target.closest('[data-sylai-source]');
    if (srcBtn) {
      impState.sourceTab = srcBtn.dataset.sylaiSource;
      impState.lastError = '';
      renderImporterRoot();
      return;
    }

    if (e.target.closest('[data-sylai-clear-pdf]')) {
      impState.pdfName = '';
      impState.pdfSizeKB = 0;
      impState.pdfDataUrl = '';
      renderImporterRoot();
      return;
    }

    if (e.target.closest('[data-sylai-extract]')) {
      runExtraction();
      return;
    }

    if (e.target.closest('[data-sylai-cancel]')) {
      if (impState.job) impState.job.abortCtrl.abort();
      return;
    }

    if (e.target.closest('[data-sylai-goto-review]') && impState.draft) {
      impState.step = 'review';
      renderImporterRoot();
      return;
    }

    if (e.target.closest('[data-sylai-back-input]')) {
      impState.step = 'input';
      renderImporterRoot();
      return;
    }

    if (e.target.closest('[data-sylai-discard]')) {
      if (!confirm('Discard this extracted syllabus draft?')) return;
      impState.draft = null;
      impState.step = 'input';
      renderImporterRoot();
      return;
    }

    const delCh = e.target.closest('[data-sylai-del-ch]');
    if (delCh && impState.draft) {
      const cIdx = Number(delCh.dataset.sylaiDelCh);
      impState.draft.chapters.splice(cIdx, 1);
      renderImporterRoot();
      return;
    }

    const delTop = e.target.closest('[data-sylai-del-top]');
    if (delTop && impState.draft) {
      const [cIdx, tIdx] = delTop.dataset.sylaiDelTop.split(':').map(Number);
      impState.draft.chapters[cIdx]?.topics.splice(tIdx, 1);
      renderImporterRoot();
      return;
    }

    const addTop = e.target.closest('[data-sylai-add-top]');
    if (addTop && impState.draft) {
      const cIdx = Number(addTop.dataset.sylaiAddTop);
      const ch = impState.draft.chapters[cIdx];
      if (!ch) return;
      ch.topics.push({
        id: `itop_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: '',
        checked: true
      });
      renderImporterRoot();
      const newInp = root.querySelector(`[data-sylai-top-name="${cIdx}:${ch.topics.length - 1}"]`);
      newInp?.focus();
      return;
    }

    if (e.target.closest('[data-sylai-add-ch]') && impState.draft) {
      impState.draft.chapters.push({
        id: `ich_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: '',
        checked: true,
        topics: [{ id: `itop_${Date.now()}_0`, name: '', checked: true }]
      });
      renderImporterRoot();
      const newInp = root.querySelector(`[data-sylai-ch-name="${impState.draft.chapters.length - 1}"]`);
      newInp?.focus();
      return;
    }

    if (e.target.closest('[data-sylai-save]')) {
      const btn = document.getElementById('btn-sylai-save');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Saving...';
      }
      try {
        await commitReviewedSyllabus();
      } catch (err) {
        if (uiCallbacks.showToast) uiCallbacks.showToast(err.message || 'Failed to save syllabus.');
        updateSaveSummaryUI();
      }
    }
  });
}

export async function openSyllabusImportModal(opts, openModal, closeModal, showToast, render) {
  uiCallbacks = { closeModal, showToast, render };
  await refreshExistingMap();

  const nextLockedSub = opts?.subjectId || null;
  const switchingContext = impState.lockedSubjectId !== nextLockedSub;

  impState.lockedSubjectId = nextLockedSub;
  impState.category = opts?.category === 'personal' ? 'personal' : 'academics';

  if (nextLockedSub) {
    impState.targetSubjectId = nextLockedSub;
    if (switchingContext) {
      impState.extractKind = 'chapter';
      impState.step = impState.draft ? 'review' : 'input';
    }
  } else if (switchingContext) {
    impState.extractKind = 'subject';
    impState.targetSubjectId = '__new__';
    impState.step = impState.draft ? 'review' : 'input';
  }

  if (impState.job) {
    impState.step = 'input';
  }

  const title = nextLockedSub ? 'AI Import Chapter / Syllabus' : 'AI Syllabus Importer (PDF / CBSE)';
  openModal(title, '<div id="ai-syllabus-root"></div>');
  const root = document.getElementById('ai-syllabus-root');
  if (root) {
    bindImporterEvents(root);
    renderImporterRoot();
  }
}
