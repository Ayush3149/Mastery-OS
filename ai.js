import { getOne, getByIndex } from './db.js';

const AI_CONFIG_KEY = 'mastery_os_ai_v1';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export const AI_MODELS = [
  { id: 'gemma-4-26b-a4b-it', label: 'Gemma 4 26B MoE (Free · Fast & High Quota)' },
  { id: 'gemma-4-31b-it', label: 'Gemma 4 31B (Free · Stronger, Can Be Busy)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Free · Balanced)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Free · Gemini 4)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fast)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite (Backup Lite)' },
  { id: 'gemini-helium', label: 'Gemini Helium (General Purpose)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Paid Tier · Deepest)' }
];

const FREE_FALLBACK_CHAIN = [
  'gemma-4-26b-a4b-it',
  'gemma-4-31b-it',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
];

const PILLAR_FINDER_META = {
  p1: {
    label: 'P1 · Foundation Checks',
    searchSuffix: 'conceptual understanding basic questions NCERT',
    aiGoal: 'Create 3 concise conceptual sanity-check questions (definitions, why-it-works checks, and 1 basic worked example) to verify foundational understanding.'
  },
  p2: {
    label: 'P2 · Application Drills',
    searchSuffix: 'standard practice problems with solutions',
    aiGoal: 'Create 3 progressive standard-to-tricky application problems (easy -> medium -> exam standard) testing direct principle application without hidden multi-chapter twists.'
  },
  p3: {
    label: 'P3 · Struggle & Edge Cases',
    searchSuffix: 'tricky conceptual edge case problems JEE',
    aiGoal: 'Create 3 challenging conceptual problems that expose boundary conditions, non-obvious assumptions, or common textbook traps.'
  },
  p4: {
    label: 'P4 · Cold Recall Drills',
    searchSuffix: 'mixed revision questions PYQ',
    aiGoal: 'Create 3 crisp cold-recall problems to verify retention without giving away hints in the prompt wording.'
  },
  p5: {
    label: 'P5 · Multi-Concept Synthesis',
    searchSuffix: 'advanced multi-concept synthesis problems JEE Advanced',
    aiGoal: 'Create 3 advanced synthesis problems combining this topic with adjacent concepts from the same subject (olympiad / JEE Advanced / deep analytical level).'
  },
  custom: {
    label: 'Custom Practice Finder',
    searchSuffix: 'practice exercises examples',
    aiGoal: 'Create 3 targeted practice exercises or drills matching this topic, ordered from accessible to challenging.'
  },
  e1: {
    label: 'E1 · Worked-Example Fading',
    searchSuffix: 'important worked examples derivations exam questions',
    aiGoal: 'Provide 2 concise, high-yield worked examples (with full step-by-step skeleton) AND 1 partially solved completion problem where the final steps are left blank for the student to finish cold.'
  },
  e2: {
    label: 'E2 · Isomorphic Error Traps',
    searchSuffix: 'common mistakes trap questions PYQ',
    aiGoal: 'Create 3 isomorphic trap problems specifically engineered to trigger the student’s logged mistakes/relapses (or the top recurring boundary/sign/exception traps in this topic if no errors are logged).'
  },
  e3: {
    label: 'E3 · Timed Exam Simulation',
    searchSuffix: 'previous year exam questions PYQ timed test',
    aiGoal: 'Build a timed exam-format mixed drill of 3 high-probability exam / PYQ-style questions with mark weightage and strict target time in minutes.'
  }
};

let activeFinderCtx = null;
let activeFinderAbort = null;
let activeFinderRunId = 0;
let activeHintAbort = null;
let activeHintRunId = 0;

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getAIConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return { apiKey: '', model: 'gemma-4-26b-a4b-it', useGrounding: false };
    const parsed = JSON.parse(raw);
    const validModel = AI_MODELS.some((m) => m.id === parsed.model) ? parsed.model : 'gemma-4-26b-a4b-it';
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: validModel,
      useGrounding: !!parsed.useGrounding
    };
  } catch {
    return { apiKey: '', model: 'gemma-4-26b-a4b-it', useGrounding: false };
  }
}

export function saveAIConfig(partial) {
  const next = { ...getAIConfig(), ...partial };
  next.apiKey = (next.apiKey || '').trim();
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function hasAIKey() {
  return !!getAIConfig().apiKey;
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mime_type: m[1], data: m[2] };
}

async function singleModelRequest(model, apiKey, {
  prompt,
  systemInstruction = '',
  imageDataUrl = '',
  useGrounding = false,
  jsonMode = false,
  temperature = 0.4,
  timeoutMs = 30000,
  signal = null
}) {
  const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const parts = [];
  if (imageDataUrl) {
    const img = parseDataUrl(imageDataUrl);
    if (!img) throw Object.assign(new Error('Invalid image format for OCR.'), { fatal: true, code: 'bad_image' });
    parts.push({ inline_data: img });
  }
  parts.push({ text: prompt });

  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature }
  };

  if (systemInstruction) {
    body.system_instruction = { role: 'system', parts: [{ text: systemInstruction }] };
  }

  if (useGrounding && !jsonMode) {
    body.tools = [{ google_search: {} }];
  } else if (jsonMode) {
    body.generationConfig.responseMimeType = 'application/json';
  }

  const controller = new AbortController();
  let timedOut = false;
  let userCancelled = false;

  const onExternalAbort = () => {
    userCancelled = true;
    controller.abort();
  };

  if (signal) {
    if (signal.aborted) {
      throw Object.assign(new Error('Request cancelled.'), { fatal: true, cancelled: true, code: 'cancelled' });
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let res;
  let data = {};
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    data = await res.json().catch(() => ({}));
  } catch {
    if (userCancelled) {
      throw Object.assign(new Error('Request cancelled.'), { fatal: true, cancelled: true, code: 'cancelled' });
    }
    if (timedOut) {
      throw Object.assign(
        new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s on ${model}`),
        { retryable: true, code: 'timeout' }
      );
    }
    throw Object.assign(
      new Error('Network error or offline. AI features require internet; core Mastery-OS still works offline.'),
      { fatal: true, code: 'network' }
    );
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }

  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    const shortMsg = msg.replace(/\s+/g, ' ').slice(0, 180);

    if (res.status === 401 || res.status === 403) {
      throw Object.assign(new Error(`API key rejected (${shortMsg}). Check your key in Settings.`), { fatal: true, code: String(res.status) });
    }
    if (useGrounding && (res.status === 429 || res.status === 400 || /grounding|search|tier|billing|tool|not supported/i.test(msg))) {
      throw Object.assign(
        new Error(`Google Search Grounding needs a Paid Tier key (${shortMsg}). Uncheck Live Google Search to use Free Tier generation.`),
        { fatal: true, code: String(res.status) }
      );
    }
    const retryable = res.status === 503 || res.status === 500 || res.status === 429 || res.status === 404;
    const err = new Error(`API error (${res.status} on ${model}): ${shortMsg}`);
    err.retryable = retryable;
    err.code = String(res.status);
    throw err;
  }

  const candidate = data?.candidates?.[0];
  const respParts = candidate?.content?.parts || [];
  const text = respParts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();

  if (!text) {
    const reason = candidate?.finishReason || 'Empty response';
    const err = new Error(`Model ${model} returned no text (${reason}).`);
    err.retryable = true;
    err.code = 'empty';
    throw err;
  }

  const gm = candidate?.groundingMetadata || null;
  const sources = [];
  const seenUri = new Set();
  for (const ch of gm?.groundingChunks || []) {
    const web = ch?.web;
    if (web?.uri && !seenUri.has(web.uri)) {
      seenUri.add(web.uri);
      sources.push({ title: web.title || web.domain || 'Web Source', uri: web.uri });
    }
  }

  return {
    text,
    model,
    grounding: gm ? {
      sources,
      queries: Array.isArray(gm.webSearchQueries) ? gm.webSearchQueries : [],
      searchSuggestionsHtml: gm.searchEntryPoint?.renderedContent || ''
    } : null
  };
}

export async function callGemini(opts) {
  const cfg = getAIConfig();
  if (!cfg.apiKey) {
    throw new Error('Add your Gemini API key in Settings first.');
  }

  const primary = opts.modelOverride || cfg.model || 'gemma-4-26b-a4b-it';
  const candidates = opts.useGrounding
    ? [primary]
    : [primary, ...FREE_FALLBACK_CHAIN.filter((m) => m !== primary)];

  let lastErr = null;
  const attempts = [];

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    if (typeof opts.onStatus === 'function') {
      const prefix = attempts.length
        ? `${attempts[attempts.length - 1]} — trying`
        : 'Trying';
      opts.onStatus(`${prefix} ${model} (${i + 1}/${candidates.length})...`);
    }
    try {
      const res = await singleModelRequest(model, cfg.apiKey, opts);
      res.usedFallback = model !== primary;
      return res;
    } catch (err) {
      lastErr = err;
      if (err.cancelled) throw err;
      attempts.push(`${model}: ${err.code || 'err'}`);
      if (err.fatal || !err.retryable) throw err;
    }
  }

  const summary = attempts.length ? ` [Tried: ${attempts.join(', ')}]` : '';
  const baseMsg = lastErr?.message || 'All free-tier models are currently busy or rate-limited. Try again in a moment.';
  throw new Error(`${baseMsg}${summary}`);
}

export function buildSmartSearchLinks({ subjectName = '', chapterName = '', topicName = '', mode = 'conceptual', pillarKey = 'p2' }) {
  const base = `"${topicName}" ${subjectName}`.trim();
  const chCtx = chapterName ? `${chapterName} ` : '';
  const mk = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

  if (mode === 'expression') {
    return [
      { label: 'Exam Prompts & Rubric', url: mk(`${base} exam sample question marking scheme`) },
      { label: 'Model Answers', url: mk(`${base} ${chCtx}model answer high scoring format`) }
    ];
  }
  if (mode === 'memory') {
    return [
      { label: 'PYQs & Direct Recall', url: mk(`${base} ${chCtx}previous year questions PYQ`) },
      { label: 'Exceptions & Traps', url: mk(`${base} NCERT important exceptions tricks`) }
    ];
  }
  const pMeta = PILLAR_FINDER_META[pillarKey] || PILLAR_FINDER_META.p2;
  return [
    { label: 'Targeted Problems', url: mk(`${base} ${pMeta.searchSuffix}`) },
    { label: 'PYQs Archive', url: mk(`${base} ${chCtx}previous year questions with solutions`) }
  ];
}

// ---------- SETTINGS CARD ----------

export function renderAISettingsCard() {
  const cfg = getAIConfig();
  const statusBadge = cfg.apiKey
    ? '<span class="badge badge-success">Key Saved (Local Only)</span>'
    : '<span class="badge">Not Configured</span>';

  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top" style="margin-bottom:8px;">
        <h3 class="card-title">Gemini BYOK AI</h3>
        ${statusBadge}
      </div>
      <p class="card-meta" style="margin:0 0 12px;">
        Your key stays strictly in this browser's <code>localStorage</code> and is <strong>never</strong> included in exported JSON backups. If your chosen model hits high demand (503), rate limits (429), or times out, Mastery-OS automatically falls back to the next free-tier model.
      </p>

      <form id="form-ai-settings">
        <div class="field">
          <label for="ai-api-key">Gemini API Key</label>
          <div class="ai-key-row">
            <input id="ai-api-key" class="input" type="password" autocomplete="off" placeholder="AIza..." value="${esc(cfg.apiKey)}" />
            <button type="button" class="btn btn-inline" data-ai-toggle-key="1">Show</button>
          </div>
        </div>

        <div class="field">
          <label for="ai-model-sel">Primary Model (Auto-Fallback Enabled)</label>
          <select id="ai-model-sel" class="select">
            ${AI_MODELS.map((m) => `<option value="${esc(m.id)}" ${cfg.model === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
          </select>
        </div>

        <label class="ai-toggle-row">
          <input id="ai-grounding-chk" type="checkbox" ${cfg.useGrounding ? 'checked' : ''} />
          <div>
            <div class="task-text" style="font-weight:600;">Enable Live Google Search Grounding</div>
            <div class="card-meta" style="margin:2px 0 0;">Pulls live web PYQs & citations (requires Paid Tier API key; leave unchecked on Free Tier).</div>
          </div>
        </label>

        <div class="btn-row-2" style="margin-top:12px;">
          <button type="submit" class="btn btn-primary">Save AI Settings</button>
          <button type="button" class="btn" data-ai-test-key="1">Test Connection</button>
        </div>
        ${cfg.apiKey ? `
          <div style="margin-top:8px; display:flex; justify-content:flex-end;">
            <button type="button" class="btn-ghost-sm danger" data-ai-clear-key="1">Remove Saved Key</button>
          </div>
        ` : ''}
      </form>
    </div>
  `;
}

export async function handleAISettingsSubmit(form, showToast, render) {
  if (form.id !== 'form-ai-settings') return false;
  const apiKey = form.querySelector('#ai-api-key')?.value.trim() || '';
  const model = form.querySelector('#ai-model-sel')?.value || 'gemma-4-26b-a4b-it';
  const useGrounding = !!form.querySelector('#ai-grounding-chk')?.checked;
  saveAIConfig({ apiKey, model, useGrounding });
  showToast(apiKey ? 'AI settings saved locally.' : 'AI settings saved (no key set).');
  render();
  return true;
}

export async function handleAISettingsClick(e, showToast, render) {
  const toggleBtn = e.target.closest('[data-ai-toggle-key]');
  if (toggleBtn) {
    const inp = document.getElementById('ai-api-key');
    if (inp) {
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      toggleBtn.textContent = showing ? 'Show' : 'Hide';
    }
    return true;
  }

  if (e.target.closest('[data-ai-clear-key]')) {
    if (confirm('Remove your saved Gemini API key from this browser?')) {
      saveAIConfig({ apiKey: '', useGrounding: false });
      showToast('API key removed.');
      render();
    }
    return true;
  }

  const testBtn = e.target.closest('[data-ai-test-key]');
  if (testBtn) {
    const inpKey = document.getElementById('ai-api-key')?.value.trim() || '';
    const selModel = document.getElementById('ai-model-sel')?.value || 'gemma-4-26b-a4b-it';
    const chkGround = !!document.getElementById('ai-grounding-chk')?.checked;
    if (inpKey) saveAIConfig({ apiKey: inpKey, model: selModel, useGrounding: chkGround });
    if (!hasAIKey()) {
      showToast('Paste your Gemini API key first.');
      return true;
    }
    testBtn.disabled = true;
    testBtn.textContent = 'Testing...';
    try {
      const res = await callGemini({
        prompt: 'Reply with exactly: OK',
        temperature: 0,
        useGrounding: false,
        timeoutMs: 15000
      });
      const fb = res.usedFallback ? ' (auto-fallback)' : '';
      showToast(`Connected via ${res.model}${fb}: ${res.text.slice(0, 20)}`);
    } catch (err) {
      showToast(err.message || 'Connection failed.');
    } finally {
      testBtn.disabled = false;
      testBtn.textContent = 'Test Connection';
    }
    return true;
  }

  return false;
}

// ---------- HANDWRITING / PHOTO OCR ----------

export async function extractTextFromImage(imageDataUrl, contextHint = 'study notes') {
  return callGemini({
    imageDataUrl,
    temperature: 0.1,
    useGrounding: false,
    timeoutMs: 35000,
    prompt: `Transcribe all legible handwritten and printed text, formulas, equations, and diagrams from this ${contextHint} image cleanly into plain text.
Rules:
- Keep math/chemistry readable in clean plain text (e.g., x^2, sqrt(2gH), ->, KMnO4, ΔH).
- Preserve bullet points, headings, or numbered steps.
- Do not add commentary, greetings, or explanations — return ONLY the transcribed text.
- If a word is unreadable, mark it as [unclear].`
  });
}

// ---------- PILLAR-AWARE PROBLEM FINDER ----------

function parseProblemItems(rawText) {
  const items = [];
  const regex = /\[ITEM\]([\s\S]*?)\[\/ITEM\]/gi;
  let m;
  while ((m = regex.exec(rawText)) !== null) {
    const block = m[1].trim();
    const getSec = (name, nextNames) => {
      const pat = new RegExp(`${name}:\\s*([\\s\\S]*?)(?=\\n(?:${nextNames.join('|')}):|$)`, 'i');
      const hit = block.match(pat);
      return hit ? hit[1].trim() : '';
    };
    const title = getSec('TITLE', ['DIFFICULTY', 'PROMPT', 'HINT', 'SOLUTION']);
    const difficulty = getSec('DIFFICULTY', ['PROMPT', 'HINT', 'SOLUTION']);
    const prompt = getSec('PROMPT', ['HINT', 'SOLUTION']);
    const hint = getSec('HINT', ['SOLUTION']);
    const solution = getSec('SOLUTION', ['___END___']);
    if (prompt || title) {
      items.push({
        title: title || `Problem ${items.length + 1}`,
        difficulty,
        prompt: prompt || block,
        hint,
        solution
      });
    }
  }
  return items;
}

function renderGroundingBlock(grounding) {
  if (!grounding) return '';
  let html = '';
  if (grounding.sources?.length) {
    html += `
      <div class="ai-citations-box">
        <div class="err-label" style="margin-bottom:6px;">Web Sources</div>
        <div class="ai-citation-list">
          ${grounding.sources.map((s) => `<a class="ai-citation-chip" href="${esc(s.uri)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} &nearr;</a>`).join('')}
        </div>
      </div>
    `;
  }
  if (grounding.searchSuggestionsHtml) {
    const wrapped = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:transparent;font-family:system-ui,sans-serif;}</style></head><body>${grounding.searchSuggestionsHtml}</body></html>`;
    html += `
      <div class="ai-suggestions-wrap">
        <iframe class="ai-search-frame" sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="${esc(wrapped)}" title="Google Search Suggestions"></iframe>
      </div>
    `;
  }
  return html;
}

function renderProblemResultsHtml(result, locked = false) {
  const items = parseProblemItems(result.text);
  let html = `<div class="card-meta" style="margin:0 0 10px;">Generated via <strong>${esc(result.model)}</strong>${result.usedFallback ? ' (auto-fallback)' : ''}${result.grounding?.sources?.length ? ' · Grounded with Google Search' : ''}</div>`;

  if (!items.length) {
    html += `<div class="ai-text-block">${esc(result.text)}</div>`;
  } else {
    html += `<div class="card-list">`;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      html += `
        <div class="card ai-problem-card">
          <div class="card-top" style="margin-bottom:6px;">
            <h4 class="card-title" style="font-size:0.94rem;">${i + 1}. ${esc(it.title)}</h4>
            ${it.difficulty ? `<span class="badge">${esc(it.difficulty)}</span>` : ''}
          </div>
          <div class="ai-text-block">${esc(it.prompt)}</div>
          ${it.hint ? `
            <details class="ai-spoiler">
              <summary>Hint</summary>
              <div class="ai-text-block" style="margin-top:6px;">${esc(it.hint)}</div>
            </details>
          ` : ''}
          ${it.solution ? (locked
            ? `<div class="lock-notice" style="margin-top:8px;">Solution hidden while Struggle Floor is active.</div>`
            : `
              <details class="ai-spoiler">
                <summary>Reveal Full Solution</summary>
                <div class="ai-text-block" style="margin-top:6px;">${esc(it.solution)}</div>
              </details>
            `
          ) : ''}
        </div>
      `;
    }
    html += `</div>`;
  }

  html += renderGroundingBlock(result.grounding);
  return html;
}

export async function openProblemFinderModal(opts, openModal) {
  let ctx = { ...opts };
  if (ctx.topicId && (!ctx.topicName || !ctx.subjectName)) {
    const topic = await getOne('topics', ctx.topicId);
    if (topic) {
      const [sub, ch, errs] = await Promise.all([
        getOne('subjects', topic.subjectId),
        getOne('chapters', topic.chapterId),
        getByIndex('errors', 'by_topic', topic.id)
      ]);
      ctx.topicName = topic.name;
      ctx.subjectName = sub?.name || 'Subject';
      ctx.chapterName = ch?.name || 'Chapter';
      ctx.mode = sub?.mode || 'conceptual';
      ctx.activeErrors = errs.filter((e) => !e.archived);
    }
  } else if (ctx.topicId && !ctx.activeErrors) {
    const errs = await getByIndex('errors', 'by_topic', ctx.topicId);
    ctx.activeErrors = errs.filter((e) => !e.archived);
  }

  activeFinderCtx = ctx;
  const pMeta = PILLAR_FINDER_META[ctx.pillarKey] || PILLAR_FINDER_META.p2;
  const cfg = getAIConfig();
  const links = buildSmartSearchLinks(ctx);

  openModal(`${pMeta.label} · Practice Finder`, `
    <div class="session-topic-pill" style="margin-bottom:12px;">
      ${esc(ctx.subjectName || 'Subject')} · ${esc(ctx.chapterName || 'Chapter')} · <strong>${esc(ctx.topicName || 'Topic')}</strong>
    </div>

    <div class="ai-search-bar">
      <div class="err-label" style="margin-bottom:6px;">Always-Free Smart Web Search</div>
      <div class="ai-citation-list">
        ${links.map((l) => `<a class="btn-cal-pick" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} &nearr;</a>`).join('')}
      </div>
    </div>

    <form id="form-ai-problem-finder" style="margin-top:12px;">
      <div class="field">
        <label for="ai-finder-focus">Specific Focus / Sub-concept (Optional)</label>
        <input id="ai-finder-focus" class="input" type="text" placeholder="e.g., rolling without slipping, acidic KMnO4, or debate counter-arguments" />
      </div>

      ${cfg.apiKey ? `
        <label class="ai-toggle-row" style="margin-bottom:10px;">
          <input id="ai-finder-grounding" type="checkbox" ${cfg.useGrounding ? 'checked' : ''} />
          <span class="card-meta" style="margin:0;">Use Live Google Search Grounding (Paid Tier key only · leave unchecked on Free Tier)</span>
        </label>
        <button id="btn-ai-finder-run" type="submit" class="btn btn-primary">Generate / Find Targeted Problems</button>
      ` : `
        <div class="lock-notice">Add a free Gemini API key in <strong>Settings</strong> to generate tailored pillar problems, hints, and worked examples right inside this modal.</div>
      `}
    </form>

    <div id="ai-finder-output" style="margin-top:14px;"></div>
  `);
}

// ---------- IN-SESSION STRUGGLE HINT ----------

export async function openStruggleHintModal(sess, locked, openModal, showToast) {
  if (locked) {
    showToast('Struggle Hint unlocks once your Struggle Floor hits 00:00.');
    return;
  }
  if (!hasAIKey()) {
    showToast('Add your free Gemini API key in Settings to use Struggle Hints.');
    return;
  }

  openModal('AI Socratic Struggle Hint', `
    <div class="session-topic-pill" style="margin-bottom:10px;">
      ${esc(sess.subjectName)} · <strong>${esc(sess.topicName)}</strong> (${esc((sess.pillarKey || 'p3').toUpperCase())})
    </div>
    <form id="form-ai-hint" data-topic="${esc(sess.topicName)}" data-sub="${esc(sess.subjectName)}" data-mode="${esc(sess.mode)}" data-goal="${esc(sess.goal || '')}">
      <div class="field">
        <label for="ai-hint-stuck">Where exactly are you stuck?</label>
        <textarea id="ai-hint-stuck" class="textarea" rows="3" required placeholder="Describe the problem and the step where you hit a wall...">${esc(sess.note || '')}</textarea>
      </div>
      <button id="btn-ai-hint-run" type="submit" class="btn btn-primary">Get 3-Step Socratic Nudge (No Spoilers)</button>
    </form>
    <div id="ai-hint-output" style="margin-top:12px;"></div>
  `);
}

// ---------- EXPRESSION DRAFT CRITIC ----------

export async function openDraftCritiqueModal(sess, openModal, showToast) {
  if (!hasAIKey()) {
    showToast('Add your free Gemini API key in Settings to use Draft Critique.');
    return;
  }
  const draft = (sess.draft || '').trim();
  if (draft.length < 25) {
    showToast('Write at least a few sentences in the Timed Draft Pad first.');
    return;
  }

  const wc = draft.split(/\s+/).length;
  openModal('AI Rubric Critique', `
    <div class="ai-loading-box">
      <div id="ai-critique-status">Analyzing your ${wc}-word draft against exam rubric standards...</div>
    </div>
  `);

  try {
    const res = await callGemini({
      temperature: 0.3,
      useGrounding: false,
      timeoutMs: 35000,
      onStatus: (msg) => {
        const st = document.getElementById('ai-critique-status');
        if (st) st.textContent = msg;
      },
      prompt: `Act as a strict high-school / board exam English & rhetoric evaluator.
Topic: ${sess.topicName} (${sess.subjectName})
Goal: ${sess.goal || 'Timed exam composition'}
Word Count: ${wc}${sess.wordCap > 0 ? ` (Strict limit: ${sess.wordCap} words)` : ''}

STUDENT DRAFT:
"""
${draft}
"""

Give a sharp, concise critique using these exact headings:
1. RUBRIC SCORES (Format, Content/Argument, Expression/Clarity, Word Discipline — each out of 5)
2. TOP 2 WEAKNESSES (quote the exact weak line or structural flaw)
3. SHARPER REWRITES (rewrite those 2 weak sentences tighter and stronger)
4. ERROR LOG CANDIDATE (1 concise 1-line trap worth saving to the student's Error Log)`
    });

    const body = document.getElementById('modal-body');
    if (body) {
      body.innerHTML = `
        <div class="card-meta" style="margin:0 0 10px;">Evaluated by <strong>${esc(res.model)}</strong>${res.usedFallback ? ' (auto-fallback)' : ''} · ${wc} words${sess.wordCap > 0 ? ` / ${sess.wordCap} cap` : ''}</div>
        <div class="ai-text-block">${esc(res.text)}</div>
      `;
    }
  } catch (err) {
    const body = document.getElementById('modal-body');
    if (body) body.innerHTML = `<div class="lock-notice">${esc(err.message || 'Critique failed.')}</div>`;
  }
}

// ---------- EXAM PILLAR OPTIMIZER (AI OVERRIDE) ----------

export async function optimizeExamPillarsWithAI(profile, ctx) {
  const { subMap, chMap, triageMap, errsByTopic = {}, todayKey } = ctx;
  const selectedIds = (profile.selectedTopics || []).filter((id) => triageMap[id] && profile.topics?.[id]);
  if (!selectedIds.length) {
    throw new Error('No selected topics to optimize.');
  }

  const parseD = (k) => {
    if (!k || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return null;
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  };
  const nowMs = parseD(todayKey) || Date.now();

  const payload = selectedIds.map((id) => {
    const tri = triageMap[id];
    const sub = subMap[tri.sub.id];
    const ch = chMap[tri.topic.chapterId];
    const examDate = profile.subjectDates?.[sub.id] || '';
    const eMs = parseD(examDate);
    const daysLeft = eMs !== null ? Math.round((eMs - nowMs) / 86400000) : null;
    const activeErrs = (errsByTopic[id] || []).filter((e) => !e.archived);
    const errTags = [...new Set(activeErrs.map((e) => e.tag || 'Conceptual Gap'))];

    return {
      id,
      topic: tri.topic.name,
      subject: sub.name,
      mode: sub.mode,
      chapter: ch?.name || '',
      score: tri.score,
      tier: tri.tier,
      syllabusPct: tri.ev.pct,
      fsrsRetentionPct: tri.rPct,
      activeErrors: tri.activeErrCount,
      relapses: tri.totalRelapses,
      errorTags: errTags,
      lastSessionStuck: tri.lastStuck,
      daysLeft
    };
  });

  const prompt = `You are an evidence-based exam coach configuring Exam Pillars (e1, e2, e3, e4) for each topic in a student's upcoming exam.

PILLAR RULES (Cognitive Science):
- "e1": Schema Fading / Worked-Example / SRSD Blueprint Rescue. Assign ONLY to genuinely weak topics (Expertise Reversal: skip e1 on strong/moderate topics where it wastes time). Skip e1 if daysLeft <= 1.
- "e2": Error & Hypercorrection Purge. Assign whenever activeErrors > 0, relapses > 0, lastSessionStuck is true, or tier is weak/moderate.
- "e3": Interleaved Timed Exam Simulation. Assign to moderate/strong topics, and weak topics if daysLeft >= 4 (or daysLeft is null).
- "e4": Stress-Proof Retrieval Lock (Exam-Eve blank-page recall). Assign to almost every topic.

Return ONLY valid JSON matching this exact shape:
{
  "assignments": [
    { "id": "<exact topic id>", "pillars": ["e2", "e3", "e4"], "reason": "<max 14-word specific reason citing their metrics>" }
  ]
}

TOPICS TELEMETRY:
${JSON.stringify(payload)}`;

  const res = await callGemini({
    prompt,
    jsonMode: true,
    useGrounding: false,
    timeoutMs: 35000,
    temperature: 0.2
  });

  let cleanJson = res.text.trim();
  cleanJson = cleanJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleanJson);
  } catch {
    throw new Error('AI returned malformed JSON. Try again.');
  }

  const list = Array.isArray(parsed?.assignments) ? parsed.assignments : [];
  const validKeys = ['e1', 'e2', 'e3', 'e4'];
  let updatedCount = 0;

  for (const item of list) {
    if (!item || !profile.topics?.[item.id]) continue;
    const rawPillars = Array.isArray(item.pillars) ? item.pillars.map((p) => String(p).toLowerCase()) : [];
    const cleanPillars = validKeys.filter((k) => rawPillars.includes(k));
    if (!cleanPillars.length) continue;

    profile.topics[item.id].pillars = cleanPillars;
    profile.topics[item.id].assignmentSource = 'ai';
    profile.topics[item.id].aiReason = String(item.reason || '').trim().slice(0, 140);
    updatedCount++;
  }

  if (updatedCount === 0) {
    throw new Error('AI did not return valid pillar assignments. Try again.');
  }
  return { updatedCount, model: res.model };
}

// ---------- SHARED MODAL HANDLERS ----------

export async function handleAIModalSubmit(form, showToast) {
  if (form.id === 'form-ai-problem-finder' && activeFinderCtx) {
    if (activeFinderAbort) activeFinderAbort.abort();
    const abortCtrl = new AbortController();
    activeFinderAbort = abortCtrl;
    const runId = ++activeFinderRunId;

    const outEl = document.getElementById('ai-finder-output');
    const runBtn = document.getElementById('btn-ai-finder-run');
    const focus = form.querySelector('#ai-finder-focus')?.value.trim() || '';
    const useGrounding = !!form.querySelector('#ai-finder-grounding')?.checked;
    const ctx = activeFinderCtx;
    const pMeta = PILLAR_FINDER_META[ctx.pillarKey] || PILLAR_FINDER_META.p2;

    const errSummary = (ctx.activeErrors || []).slice(0, 4).map((e) => `- [${e.tag}] ${e.trap}`).join('\n');

    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = useGrounding ? 'Searching web & generating...' : 'Generating problems...';
    }
    if (outEl) {
      outEl.innerHTML = `
        <div class="ai-loading-box">
          <div id="ai-finder-status">${useGrounding ? 'Searching Google & building targeted problems...' : 'Starting generation...'}</div>
          <button type="button" id="btn-ai-finder-cancel" class="btn-ghost-sm danger" style="margin-top:8px;">Cancel</button>
        </div>
      `;
      document.getElementById('btn-ai-finder-cancel')?.addEventListener('click', () => {
        abortCtrl.abort();
      });
    }

    try {
      const prompt = `Subject: ${ctx.subjectName} (Mode: ${ctx.mode})
Chapter: ${ctx.chapterName}
Topic: ${ctx.topicName}
Stage: ${pMeta.label} (${ctx.scope === 'exam' ? 'Exam Triage Mode' : 'Main Mastery Mode'})
${focus ? `Student focus request: ${focus}` : ''}
${errSummary ? `Student's active logged traps on this topic:\n${errSummary}` : ''}

Task: ${pMeta.aiGoal}
${useGrounding ? 'Search the web for real past-exam / textbook / JEE / NCERT-aligned problems and adapt or cite them accurately.' : ''}

Format EVERY item strictly using these exact delimiters so the app can hide hints and solutions behind spoiler toggles:
[ITEM]
TITLE: <short problem title>
DIFFICULTY: <e.g., Standard / Tricky / PYQ / Worked Example>
PROMPT:
<full problem statement, clearly readable equations in plain text>
HINT:
<1-2 sentence principle cue without giving away the answer>
SOLUTION:
<concise step-by-step solution and final answer>
[/ITEM]`;

      const result = await callGemini({
        prompt,
        useGrounding,
        temperature: 0.45,
        timeoutMs: 35000,
        signal: abortCtrl.signal,
        onStatus: (msg) => {
          if (runId !== activeFinderRunId) return;
          const st = document.getElementById('ai-finder-status');
          if (st) st.textContent = msg;
        }
      });

      if (runId !== activeFinderRunId) return true;
      if (outEl) {
        outEl.innerHTML = renderProblemResultsHtml(result, !!ctx.locked);
      }
    } catch (err) {
      if (runId !== activeFinderRunId) return true;
      if (err.cancelled) {
        if (outEl) outEl.innerHTML = '<div class="card-meta" style="margin:0;">Generation cancelled.</div>';
      } else {
        if (outEl) outEl.innerHTML = `<div class="lock-notice">${esc(err.message || 'Generation failed.')}</div>`;
        if (showToast) showToast(err.message || 'AI request failed.');
      }
    } finally {
      if (runId === activeFinderRunId) {
        activeFinderAbort = null;
        if (runBtn) {
          runBtn.disabled = false;
          runBtn.textContent = 'Generate / Find Targeted Problems';
        }
      }
    }
    return true;
  }

  if (form.id === 'form-ai-hint') {
    const stuck = form.querySelector('#ai-hint-stuck')?.value.trim();
    if (!stuck) return true;

    if (activeHintAbort) activeHintAbort.abort();
    const abortCtrl = new AbortController();
    activeHintAbort = abortCtrl;
    const runId = ++activeHintRunId;

    const outEl = document.getElementById('ai-hint-output');
    const runBtn = document.getElementById('btn-ai-hint-run');

    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = 'Thinking...';
    }
    if (outEl) {
      outEl.innerHTML = `
        <div class="ai-loading-box">
          <div id="ai-hint-status">Crafting Socratic hints (no final answer)...</div>
          <button type="button" id="btn-ai-hint-cancel" class="btn-ghost-sm danger" style="margin-top:8px;">Cancel</button>
        </div>
      `;
      document.getElementById('btn-ai-hint-cancel')?.addEventListener('click', () => {
        abortCtrl.abort();
      });
    }

    try {
      const res = await callGemini({
        temperature: 0.35,
        useGrounding: false,
        timeoutMs: 30000,
        signal: abortCtrl.signal,
        onStatus: (msg) => {
          if (runId !== activeHintRunId) return;
          const st = document.getElementById('ai-hint-status');
          if (st) st.textContent = msg;
        },
        prompt: `You are a strict Socratic tutor. The student has already cleared their Struggle Floor timer.
Subject: ${form.dataset.sub} (Mode: ${form.dataset.mode})
Topic: ${form.dataset.topic}
Session Target: ${form.dataset.goal || 'Problem solving'}
Where they are stuck: ${stuck}

Do NOT give the full solution or final numerical answer. Return exactly 3 progressive nudges:
1. PRINCIPLE CUE: Which invariant, law, or mental check applies here?
2. NEXT MICRO-STEP: The very next line/setup to write down.
3. TRAP CHECK: The 1 boundary condition or hidden assumption to verify.`
      });

      if (runId !== activeHintRunId) return true;
      if (outEl) {
        outEl.innerHTML = `<div class="ai-text-block">${esc(res.text)}</div>`;
      }
    } catch (err) {
      if (runId !== activeHintRunId) return true;
      if (err.cancelled) {
        if (outEl) outEl.innerHTML = '<div class="card-meta" style="margin:0;">Hint request cancelled.</div>';
      } else {
        if (outEl) outEl.innerHTML = `<div class="lock-notice">${esc(err.message || 'Hint failed.')}</div>`;
        if (showToast) showToast(err.message || 'Hint request failed.');
      }
    } finally {
      if (runId === activeHintRunId) {
        activeHintAbort = null;
        if (runBtn) {
          runBtn.disabled = false;
          runBtn.textContent = 'Get 3-Step Socratic Nudge (No Spoilers)';
        }
      }
    }
    return true;
  }

  return false;
}
