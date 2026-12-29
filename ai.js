import { getOne, getByIndex } from './db.js';

const AI_CONFIG_KEY = 'mastery_os_ai_v1';
const AI_PROBLEMS_KEY = 'mastery_os_ai_problems_v1';
const AI_STATS_KEY = 'mastery_os_ai_stats_v1';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export const AI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fast · Recommended)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite (Backup Lite)' },
  { id: 'gemma-4-26b-a4b-it', label: 'Gemma 4 26B MoE (Free · High Quota)' },
  { id: 'gemma-4-31b-it', label: 'Gemma 4 31B (Free · Stronger, Can Be Busy)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Free · Balanced)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Free · Gemini 4)' },
  { id: 'gemini-helium', label: 'Gemini Helium (General Purpose)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Paid Tier · Deepest)' }
];

const FREE_FALLBACK_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-26b-a4b-it',
  'gemma-4-31b-it',
  'gemini-3.8-flash',
  'gemini-4-hydrogen'
];

const DIFFICULTY_OPTS = [
  { id: 'auto', label: 'Auto (Default)', prompt: '' },
  { id: 'warmup', label: 'Warm-up', prompt: 'Warm-up level (accessible single-concept confidence builders, minimal algebra)' },
  { id: 'standard', label: 'Standard', prompt: 'Standard level (typical NCERT / board / textbook exam standard)' },
  { id: 'hard', label: 'Hard', prompt: 'Hard / Tricky level (multi-step reasoning, subtle boundary conditions and traps)' },
  { id: 'olympiad', label: 'Olympiad', prompt: 'Olympiad / JEE Advanced level (deep analytical, non-routine synthesis)' }
];

const PILLAR_FINDER_META = {
  p1: {
    label: 'P1 · Foundation Checks',
    searchSuffix: 'conceptual understanding basic questions NCERT',
    goalNoun: 'concise conceptual sanity-check questions (definitions, why-it-works checks, and 1 basic worked example) to verify foundational understanding'
  },
  p2: {
    label: 'P2 · Application Drills',
    searchSuffix: 'standard practice problems with solutions',
    goalNoun: 'progressive standard-to-tricky application problems (easy -> medium -> exam standard) testing direct principle application without hidden multi-chapter twists'
  },
  p3: {
    label: 'P3 · Struggle & Edge Cases',
    searchSuffix: 'tricky conceptual edge case problems JEE',
    goalNoun: 'challenging conceptual problems that expose boundary conditions, non-obvious assumptions, or common textbook traps'
  },
  p4: {
    label: 'P4 · Cold Recall Drills',
    searchSuffix: 'mixed revision questions PYQ',
    goalNoun: 'crisp cold-recall problems to verify retention without giving away hints in the prompt wording'
  },
  p5: {
    label: 'P5 · Multi-Concept Synthesis',
    searchSuffix: 'advanced multi-concept synthesis problems JEE Advanced',
    goalNoun: 'advanced synthesis problems combining this topic with adjacent concepts from the same subject (olympiad / JEE Advanced / deep analytical level)'
  },
  custom: {
    label: 'Custom Practice Finder',
    searchSuffix: 'practice exercises examples',
    goalNoun: 'targeted practice exercises or drills matching this topic, ordered from accessible to challenging'
  },
  e1: {
    label: 'E1 · Worked-Example Fading',
    searchSuffix: 'important worked examples derivations exam questions',
    goalNoun: 'concise high-yield worked examples (with step-by-step skeleton) including 1 partially solved completion problem where the final steps are left blank to finish cold'
  },
  e2: {
    label: 'E2 · Isomorphic Error Traps',
    searchSuffix: 'common mistakes trap questions PYQ',
    goalNoun: 'isomorphic trap problems specifically engineered to trigger the student’s logged mistakes/relapses (or the top recurring boundary/sign/exception traps in this topic if no errors are logged)'
  },
  e3: {
    label: 'E3 · Timed Exam Simulation',
    searchSuffix: 'previous year exam questions PYQ timed test',
    goalNoun: 'timed exam-format mixed drill questions (PYQ-style) with mark weightage and strict target time in minutes'
  }
};

const LATEX_SYMBOLS = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ',
  varrho: 'ρ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ',
  varphi: 'ϕ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆',
  circ: '°', degree: '°', bullet: '•', otimes: '⊗', oplus: '⊕',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈',
  equiv: '≡', propto: '∝', sim: '∼', simeq: '≃', cong: '≅', ll: '≪', gg: '≫',
  infty: '∞', partial: '∂', nabla: '∇', hbar: 'ℏ', ell: 'ℓ', prime: '′',
  forall: '∀', exists: '∃', nexists: '∄', therefore: '∴', because: '∵',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃',
  supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅', varnothing: '∅',
  int: '∫', iint: '∬', iiint: '∭', oint: '∮', sum: '∑', prod: '∏',
  angle: '∠', measuredangle: '∡', perp: '⊥', parallel: '∥', triangle: '△',
  to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', longleftarrow: '←',
  leftrightarrow: '↔', Rightarrow: '⇒', Longrightarrow: '⇒', implies: '⇒',
  Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', mapsto: '↦',
  rightleftharpoons: '⇌', uparrow: '↑', downarrow: '↓',
  ldots: '…', cdots: '⋯', dots: '…', vdots: '⋮',
  angstrom: 'Å', micro: 'μ', ohm: 'Ω',
  Re: 'Re', Im: 'Im', land: '∧', lor: '∨', lnot: '¬', neg: '¬'
};

const LATEX_FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'log', 'ln', 'exp', 'lim', 'max', 'min', 'det', 'deg',
  'mod', 'gcd', 'lcm', 'arg', 'sup', 'inf', 'tr'
]);

const LATEX_DROP = new Set([
  'left', 'right', 'displaystyle', 'textstyle', 'scriptstyle',
  'limits', 'nolimits', 'phantom', 'big', 'Big', 'bigg', 'Bigg',
  'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr'
]);

const FORMAT_RULE_PROMPT = `FORMATTING RULE: Do NOT use LaTeX delimiters ($, $$, \\(, \\), \\[, \\]) or backslash commands (\\frac, \\sqrt, \\text, \\vec, \\theta). Write clean plain Unicode math instead (e.g., x², v₀, √(2gH), θ, ω, α, π, Δ, ·, ×, ≤, ≥, ≠, →, ⇌, ±, °) and normal parentheses for fractions like (a)/(b).`;

let activeFinderCtx = null;
let activeFinderFilter = 'all';
let activeFinderNewIds = new Set();
let activeFinderForm = { focus: '', count: '3', difficulty: 'auto', useGrounding: false };
let activeHintAbort = null;
let activeHintRunId = 0;

// Persistent background job & solution-attempt trackers
const activeFinderJobs = new Map();
const activeCritiqueJobs = new Map();
const attemptPhotos = new Map();
const draftAttempts = new Map();
const openAttemptIds = new Set();
let attemptSaveTimer = null;
let finderRunCounter = 0;

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function flashToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window.__masteryAiToastTimer);
  window.__masteryAiToastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

function isEnglishOrExpression(ctx) {
  if (!ctx) return false;
  if (ctx.mode === 'expression') return true;
  return /\benglish|\blit|\brhetoric|\bwriting|\bgrammar|\bdebate|\bessay/i.test(String(ctx.subjectName || ''));
}

function countWords(text = '') {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function parseMaxWordLimit(str = '') {
  const nums = String(str || '').match(/\d+/g);
  if (!nums || !nums.length) return 0;
  const valid = nums.map(Number).filter((n) => n >= 10 && n <= 3000);
  return valid.length ? Math.max(...valid) : 0;
}

// ---------- DYNAMIC MODEL RELIABILITY RANKING ----------

function loadModelStats() {
  try {
    const raw = localStorage.getItem(AI_STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveModelStats(stats) {
  try {
    localStorage.setItem(AI_STATS_KEY, JSON.stringify(stats));
  } catch {}
}

function resetModelStats() {
  try {
    localStorage.removeItem(AI_STATS_KEY);
  } catch {}
}

function recordModelOutcome(model, succeeded, code = '') {
  if (!model) return;
  const stats = loadModelStats();
  const prev = stats[model] || {
    ok: 0,
    fail: 0,
    streakFail: 0,
    lastOk: 0,
    lastFail: 0,
    lastCode: '',
    cooldownUntil: 0
  };
  const now = Date.now();

  if (succeeded) {
    prev.ok = (prev.ok || 0) + 1;
    prev.streakFail = 0;
    prev.lastOk = now;
    prev.lastCode = 'ok';
    prev.cooldownUntil = 0;
  } else {
    prev.fail = (prev.fail || 0) + 1;
    prev.streakFail = (prev.streakFail || 0) + 1;
    prev.lastFail = now;
    prev.lastCode = String(code || 'err');
    const cooldownMs = prev.lastCode === '404'
      ? 24 * 60 * 60 * 1000
      : prev.lastCode === '429'
        ? 10 * 60 * 1000
        : 3 * 60 * 1000;
    prev.cooldownUntil = now + cooldownMs;
  }

  stats[model] = prev;
  saveModelStats(stats);
}

function scoreModelReliability(model, baseIdx, stats, now = Date.now()) {
  const st = stats[model];
  const baseTie = (FREE_FALLBACK_CHAIN.length + 2 - baseIdx) * 0.001;
  if (!st || ((st.ok || 0) === 0 && (st.fail || 0) === 0)) {
    return 0.5 + baseTie;
  }
  const ok = st.ok || 0;
  const fail = st.fail || 0;
  const total = ok + fail;

  let score = (ok + 1) / (total + 2);
  if (ok > 0) score += 0.25;

  score -= Math.min(0.35, (st.streakFail || 0) * 0.08);
  if (st.cooldownUntil && now < st.cooldownUntil) {
    score -= st.lastCode === '404' ? 0.9 : 0.45;
  }
  if (st.lastCode === '404' && ok === 0) {
    score -= 0.5;
  }

  return score + baseTie;
}

function getRankedFreeModels(extraModel = '') {
  const stats = loadModelStats();
  const now = Date.now();
  const pool = [...FREE_FALLBACK_CHAIN];
  if (extraModel && extraModel !== 'gemini-4-neon' && !pool.includes(extraModel)) {
    pool.push(extraModel);
  }
  return pool
    .map((model, idx) => ({ model, score: scoreModelReliability(model, idx, stats, now) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.model);
}

function getSubjectFocusPlaceholder(subjectName = '', mode = 'conceptual') {
  const s = String(subjectName || '').toLowerCase();

  if (/\bphys|\bmechanics|\belectro|\boptics|\bthermo/.test(s)) {
    return 'e.g., rolling without slipping, pulley constraints, pseudo force, energy vs. momentum';
  }
  if (/\bchem|\borganic|\binorganic|\bphysical chem/.test(s)) {
    return 'e.g., acidic vs. neutral KMnO4, SN1 vs. SN2 traps, hybridization exceptions, equilibrium shifts';
  }
  if (/\bmath|\bcalc|\balgebra|\btrig|\bgeom|\bstat/.test(s)) {
    return 'e.g., domain restrictions, integration by parts, conic tangents, permutation cases';
  }
  if (/\bcomp|\bcs\b|\bpython|\bcoding|\bprogram|\binformatic|\bweb|\bdev/.test(s)) {
    return 'e.g., recursion base cases, list/dict mutability, loop edge cases, SQL joins, time complexity';
  }
  if (/\benglish|\blit|\brhetoric|\bwriting|\bgrammar|\bdebate|\bessay/.test(s)) {
    return 'e.g., debate counter-arguments, notice/letter format, tone shifts, character contrast, word-cap';
  }
  if (/\bbio|\bbotany|\bzoology|\banatomy/.test(s)) {
    return 'e.g., C3 vs. C4 pathways, pedigree traps, hormone feedback loops, NCERT diagram exceptions';
  }
  if (/\byoga|\bpe\b|\bphysical ed|\bfitness|\bsport/.test(s)) {
    return 'e.g., pranayama contraindications, asana benefits, biomechanical levers, training cycles';
  }
  if (/\bhist|\bcivics|\bpol/.test(s)) {
    return 'e.g., cause-and-effect chronology, treaty clauses, primary source bias, comparative reforms';
  }
  if (/\bgeo|\bmap/.test(s)) {
    return 'e.g., monsoon pressure belts, drainage basins, plate boundaries, climate-soil linkages';
  }
  if (/\becon|\baccount|\bcommerce|\bbusiness|\bfinance/.test(s)) {
    return 'e.g., elasticity edge cases, balance-sheet adjustments, fiscal vs. monetary multipliers';
  }
  if (/\bhindi|\bsanskrit|\brussian|\bfrench|\bspanish|\bgerman|\bjapanese|\blang/.test(s)) {
    return 'e.g., verb conjugations, case endings, false friends, reading comprehension traps';
  }

  if (mode === 'expression') {
    return 'e.g., thesis strength, counter-arguments, tone & register, rubric precision';
  }
  if (mode === 'memory') {
    return 'e.g., high-yield exceptions, look-alike contrasts, tables, tricky classifications';
  }
  if (mode === 'custom') {
    return 'e.g., specific sub-skill, tricky rule, edge case, or drill focus';
  }
  return 'e.g., boundary conditions, derivations, limiting cases, or tricky sub-concepts';
}

function compressPhotoFile(file, maxDim = 1080, quality = 0.72) {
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

// ---------- MATH & MARKDOWN FORMATTER (ZERO-DEPENDENCY, OFFLINE) ----------

function readBraceGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && str[i] === ' ') i++;
  if (str[i] !== '{') return null;
  let depth = 0;
  for (let j = i; j < str.length; j++) {
    if (str[j] === '{') depth++;
    else if (str[j] === '}') {
      depth--;
      if (depth === 0) return { content: str.slice(i + 1, j), end: j + 1 };
    }
  }
  return null;
}

function readBracketGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && str[i] === ' ') i++;
  if (str[i] !== '[') return null;
  let depth = 0;
  for (let j = i; j < str.length; j++) {
    if (str[j] === '[') depth++;
    else if (str[j] === ']') {
      depth--;
      if (depth === 0) return { content: str.slice(i + 1, j), end: j + 1 };
    }
  }
  return null;
}

function readSingleToken(str, startIdx) {
  let i = startIdx;
  while (i < str.length && str[i] === ' ') i++;
  if (i >= str.length) return null;
  if (str[i] === '{') return readBraceGroup(str, i);
  if (str[i] === '\\') {
    const m = str.slice(i).match(/^\\([a-zA-Z]+|.)/);
    if (m) return { content: m[0], end: i + m[0].length };
  }
  return { content: str[i], end: i + 1 };
}

function parseLatexNode(str, inMath = false, depth = 0) {
  if (!str) return '';
  if (depth > 12) return str;

  let out = '';
  let i = 0;

  while (i < str.length) {
    const ch = str[i];

    if (ch === '\\') {
      if (str[i + 1] === '\\') {
        out += '<br>';
        i += 2;
        continue;
      }
      if (str.startsWith('\\&amp;', i)) {
        out += '&amp;';
        i += 6;
        continue;
      }

      const cm = str.slice(i).match(/^\\([a-zA-Z]+)/);
      if (cm) {
        const cmd = cm[1];
        const after = i + cm[0].length;

        if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
          const a = readSingleToken(str, after);
          const b = a ? readSingleToken(str, a.end) : null;
          if (a && b) {
            const num = parseLatexNode(a.content, true, depth + 1);
            const den = parseLatexNode(b.content, true, depth + 1);
            out += `<span class="ai-frac"><span class="ai-num">${num}</span><span class="ai-den">${den}</span></span>`;
            i = b.end;
            continue;
          }
        }

        if (cmd === 'sqrt') {
          const root = readBracketGroup(str, after);
          const rad = readSingleToken(str, root ? root.end : after);
          if (rad) {
            const inner = parseLatexNode(rad.content, true, depth + 1);
            const n = root ? `<sup>${parseLatexNode(root.content, true, depth + 1)}</sup>` : '';
            out += `${n}√(${inner})`;
            i = rad.end;
            continue;
          }
        }

        if (cmd === 'binom' || cmd === 'dbinom') {
          const a = readSingleToken(str, after);
          const b = a ? readSingleToken(str, a.end) : null;
          if (a && b) {
            out += `C(${parseLatexNode(a.content, true, depth + 1)}, ${parseLatexNode(b.content, true, depth + 1)})`;
            i = b.end;
            continue;
          }
        }

        if (cmd === 'text' || cmd === 'mathrm' || cmd === 'textrm' || cmd === 'textsf' || cmd === 'operatorname' || cmd === 'mbox' || cmd === 'unit') {
          const g = readBraceGroup(str, after);
          if (g) {
            out += parseLatexNode(g.content, false, depth + 1);
            i = g.end;
            continue;
          }
        }

        if (cmd === 'mathbf' || cmd === 'textbf' || cmd === 'boldsymbol') {
          const g = readBraceGroup(str, after);
          if (g) {
            out += `<strong>${parseLatexNode(g.content, inMath, depth + 1)}</strong>`;
            i = g.end;
            continue;
          }
        }

        if (cmd === 'textit' || cmd === 'emph') {
          const g = readBraceGroup(str, after);
          if (g) {
            out += `<em>${parseLatexNode(g.content, false, depth + 1)}</em>`;
            i = g.end;
            continue;
          }
        }

        if (cmd === 'boxed') {
          const g = readBraceGroup(str, after);
          if (g) {
            out += `<span class="ai-boxed">${parseLatexNode(g.content, true, depth + 1)}</span>`;
            i = g.end;
            continue;
          }
        }

        if (cmd === 'vec' || cmd === 'overrightarrow') {
          const tok = readSingleToken(str, after);
          if (tok) {
            const inner = parseLatexNode(tok.content, true, depth + 1);
            const plainLen = inner.replace(/<[^>]+>/g, '').length;
            out += plainLen === 1 ? `${inner}\u20D7` : `<span class="ai-vec">${inner}</span>`;
            i = tok.end;
            continue;
          }
        }

        if (cmd === 'hat' || cmd === 'widehat') {
          const tok = readSingleToken(str, after);
          if (tok) {
            out += `${parseLatexNode(tok.content, true, depth + 1)}\u0302`;
            i = tok.end;
            continue;
          }
        }

        if (cmd === 'bar' || cmd === 'overline') {
          const tok = readSingleToken(str, after);
          if (tok) {
            out += `<span class="ai-bar">${parseLatexNode(tok.content, true, depth + 1)}</span>`;
            i = tok.end;
            continue;
          }
        }

        if (cmd === 'dot' || cmd === 'ddot') {
          const tok = readSingleToken(str, after);
          if (tok) {
            const comb = cmd === 'ddot' ? '\u0308' : '\u0307';
            out += `${parseLatexNode(tok.content, true, depth + 1)}${comb}`;
            i = tok.end;
            continue;
          }
        }

        if (cmd === 'xrightarrow' || cmd === 'xleftarrow') {
          const below = readBracketGroup(str, after);
          const above = readBraceGroup(str, below ? below.end : after);
          const arrow = cmd === 'xleftarrow' ? '←' : '→';
          if (above) {
            const lbl = parseLatexNode(above.content, true, depth + 1);
            const bLbl = below ? `, ${parseLatexNode(below.content, true, depth + 1)}` : '';
            out += ` ${arrow}(${lbl}${bLbl}) `;
            i = above.end;
            continue;
          }
        }

        if (cmd === 'begin' || cmd === 'end') {
          const g = readBraceGroup(str, after);
          i = g ? g.end : after;
          continue;
        }

        if (cmd === 'quad') {
          out += '&nbsp;&nbsp;';
          i = after;
          continue;
        }
        if (cmd === 'qquad') {
          out += '&nbsp;&nbsp;&nbsp;&nbsp;';
          i = after;
          continue;
        }
        if (LATEX_DROP.has(cmd)) {
          i = after;
          if ((cmd === 'left' || cmd === 'right') && str[i] === '.') i++;
          continue;
        }
        if (LATEX_SYMBOLS[cmd]) {
          out += LATEX_SYMBOLS[cmd];
          i = after;
          continue;
        }
        if (LATEX_FUNCS.has(cmd)) {
          out += cmd;
          i = after;
          continue;
        }

        out += cmd;
        i = after;
        continue;
      }

      const next = str[i + 1];
      if (!next) {
        i++;
        continue;
      }
      if (next === ',' || next === ';' || next === ':' || next === ' ') {
        out += next === ' ' ? ' ' : '&thinsp;';
      } else if (next === '!' || next === '(' || next === ')' || next === '[' || next === ']') {
        // Strip spacing/delimiter noise
      } else if (next === '|') {
        out += '‖';
      } else {
        out += next;
      }
      i += 2;
      continue;
    }

    if (ch === '^') {
      if (str.startsWith('^{\\circ}', i)) {
        out += '°';
        i += 8;
        continue;
      }
      if (str.startsWith('^\\circ', i)) {
        out += '°';
        i += 6;
        continue;
      }
      if (str[i + 1] === '{') {
        const g = readBraceGroup(str, i + 1);
        if (g) {
          out += `<sup>${parseLatexNode(g.content, true, depth + 1)}</sup>`;
          i = g.end;
          continue;
        }
      }
      const m = inMath
        ? str.slice(i).match(/^\^((?:\d+[+\-](?![a-zA-Z0-9(\\])|[+\-]\d+|[+\-](?![a-zA-Z0-9(\\])|\d+|[a-zA-Z]))/)
        : str.slice(i).match(/^\^(-?\d+(?![a-zA-Z])|\d+[+\-](?![a-zA-Z0-9(\\])|[+\-](?![a-zA-Z0-9(\\ ]))/);
      if (m) {
        out += `<sup>${m[1]}</sup>`;
        i += m[0].length;
        continue;
      }
      out += ch;
      i++;
      continue;
    }

    if (ch === '_') {
      if (str[i + 1] === '{') {
        const g = readBraceGroup(str, i + 1);
        if (g) {
          out += `<sub>${parseLatexNode(g.content, true, depth + 1)}</sub>`;
          i = g.end;
          continue;
        }
      }
      if (inMath) {
        const m = str.slice(i).match(/^_(\d+|[a-zA-Z])/);
        if (m) {
          out += `<sub>${m[1]}</sub>`;
          i += m[0].length;
          continue;
        }
      }
      out += ch;
      i++;
      continue;
    }

    if (inMath && (ch === '{' || ch === '}')) {
      i++;
      continue;
    }

    if (inMath && str.startsWith(' &amp; ', i)) {
      out += '&nbsp;&nbsp;';
      i += 7;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function formatMathText(raw = '') {
  let s = String(raw || '').replace(/\r\n/g, '\n');

  const codeSlots = [];
  const stashCode = (html) => {
    const token = `\uE000CODE${codeSlots.length}\uE001`;
    codeSlots.push(html);
    return token;
  };
  s = s.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, _lang, code) =>
    stashCode(`<pre class="ai-code-block">${esc(code.replace(/\n$/, ''))}</pre>`)
  );
  s = s.replace(/`([^`\n]+)`/g, (_, code) => stashCode(`<code class="ai-inline-code">${esc(code)}</code>`));

  s = esc(s);

  const mathSlots = [];
  const stashMath = (html, isDisplay = false) => {
    const token = `\uE000${isDisplay ? 'DMATH' : 'IMATH'}${mathSlots.length}\uE001`;
    mathSlots.push(html);
    return token;
  };

  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) =>
    stashMath(`<div class="ai-math-block">${parseLatexNode(expr.trim(), true, 0)}</div>`, true)
  );
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) =>
    stashMath(`<div class="ai-math-block">${parseLatexNode(expr.trim(), true, 0)}</div>`, true)
  );
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) =>
    stashMath(`<span class="ai-math">${parseLatexNode(expr.trim(), true, 0)}</span>`, false)
  );
  s = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (match, expr) => {
    if (/^\d+(?:[.,]\d+)?\s+[a-z]{2,}/i.test(expr) && !/[\\^_=+×÷·]|&lt;|&gt;/.test(expr)) {
      return match;
    }
    return stashMath(`<span class="ai-math">${parseLatexNode(expr.trim(), true, 0)}</span>`, false);
  });

  s = parseLatexNode(s, false, 0);

  s = s.replace(/^#{1,4}\s+(.+)$/gm, '<strong>$1</strong>');
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*(?=[\s.,;:!?)']|$)/g, '$1<em>$2</em>');

  s = s.replace(/\n*(\uE000DMATH\d+\uE001)\n*/g, '$1');
  s = s.replace(/\n/g, '<br>');

  s = s.replace(/\uE000[DI]MATH(\d+)\uE001/g, (_, idx) => mathSlots[Number(idx)] || '');
  s = s.replace(/\uE000CODE(\d+)\uE001/g, (_, idx) => codeSlots[Number(idx)] || '');

  return s;
}

function cleanMathToPlain(raw = '') {
  const html = formatMathText(raw)
    .replace(/<span class="ai-frac"><span class="ai-num">([\s\S]*?)<\/span><span class="ai-den">([\s\S]*?)<\/span><\/span>/g, '($1)/($2)')
    .replace(/<div class="ai-math-block">([\s\S]*?)<\/div>/g, '\n$1\n')
    .replace(/<pre class="ai-code-block">([\s\S]*?)<\/pre>/g, '\n$1\n')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<sup>([\s\S]*?)<\/sup>/g, '^$1')
    .replace(/<sub>([\s\S]*?)<\/sub>/g, '_$1')
    .replace(/<[^>]+>/g, '');

  const ta = document.createElement('textarea');
  ta.innerHTML = html;
  return ta.value.replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- AI CONFIG ----------

export function getAIConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return { apiKey: '', model: 'gemini-3.5-flash-lite', useGrounding: false, autoOrder: true };
    const parsed = JSON.parse(raw);
    const validModel = AI_MODELS.some((m) => m.id === parsed.model) ? parsed.model : 'gemini-3.5-flash-lite';
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: validModel,
      useGrounding: !!parsed.useGrounding,
      autoOrder: parsed.autoOrder !== false
    };
  } catch {
    return { apiKey: '', model: 'gemini-3.5-flash-lite', useGrounding: false, autoOrder: true };
  }
}

export function saveAIConfig(partial) {
  const next = { ...getAIConfig(), ...partial };
  next.apiKey = (next.apiKey || '').trim();
  next.autoOrder = next.autoOrder !== false;
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function hasAIKey() {
  return !!getAIConfig().apiKey;
}

// ---------- SAVED PROBLEM BANK (PERSISTENT LOCALSTORAGE) ----------

function loadAllSavedProblems() {
  try {
    const raw = localStorage.getItem(AI_PROBLEMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllSavedProblems(bank) {
  try {
    localStorage.setItem(AI_PROBLEMS_KEY, JSON.stringify(bank));
    return true;
  } catch {
    flashToast('Browser storage full — delete old generated problems to save new ones.');
    return false;
  }
}

export function exportAIProblemBank() {
  return loadAllSavedProblems();
}

export function importAIProblemBank(bank) {
  if (!bank || typeof bank !== 'object' || Array.isArray(bank)) return;
  saveAllSavedProblems(bank);
}

function makeFinderKey(ctx) {
  return `${ctx.scope || 'mastery'}:${ctx.topicId || ctx.topicName || 'general'}:${ctx.pillarKey || 'p2'}`;
}

function getSavedList(key) {
  const bank = loadAllSavedProblems();
  return Array.isArray(bank[key]) ? bank[key] : [];
}

function setSavedList(key, list) {
  const bank = loadAllSavedProblems();
  if (!list.length) delete bank[key];
  else bank[key] = list;
  return saveAllSavedProblems(bank);
}

function updateSavedProblem(storeKey, probId, updater) {
  const list = getSavedList(storeKey);
  const item = list.find((p) => p.id === probId);
  if (!item) return null;
  updater(item);
  setSavedList(storeKey, list);
  return item;
}

export function getSavedProblemCount(scope, topicId, pillarKey) {
  if (!topicId || !pillarKey) return 0;
  return getSavedList(makeFinderKey({ scope, topicId, pillarKey })).length;
}

export function renderFinderBadge(scope, topicId, pillarKey) {
  if (!topicId || !pillarKey) return '';
  const key = makeFinderKey({ scope, topicId, pillarKey });
  const count = getSavedList(key).length;
  const busy = activeFinderJobs.has(key);
  if (busy) {
    return `<span class="ai-count-badge ai-badge-busy">${count > 0 ? `${count} · …` : '…'}</span>`;
  }
  return count > 0 ? `<span class="ai-count-badge">${count}</span>` : '';
}

function syncFinderCountBadges(scope, topicId, pillarKey) {
  if (!topicId || !pillarKey) return;
  const targetScope = scope || 'mastery';
  const key = makeFinderKey({ scope: targetScope, topicId, pillarKey });
  const count = getSavedList(key).length;
  const busy = activeFinderJobs.has(key);

  document.querySelectorAll('[data-ai-finder]').forEach((btn) => {
    const match = btn.dataset.aiTop === topicId
      && btn.dataset.aiPillar === pillarKey
      && (btn.dataset.aiScope || 'mastery') === targetScope;
    if (!match) return;
    let badge = btn.querySelector('.ai-count-badge');
    if (busy || count > 0) {
      if (!badge) {
        badge = document.createElement('span');
        btn.appendChild(badge);
      }
      badge.className = busy ? 'ai-count-badge ai-badge-busy' : 'ai-count-badge';
      badge.textContent = busy ? (count > 0 ? `${count} · …` : '…') : String(count);
    } else if (badge) {
      badge.remove();
    }
  });
}

export function getSavedProblemErrorPayload(probId) {
  if (!activeFinderCtx) return null;
  const list = getSavedList(activeFinderCtx.storeKey);
  const item = list.find((p) => p.id === probId);
  if (!item) return null;
  const cleanTitle = cleanMathToPlain(item.title || 'AI Problem');
  const tags = [
    item.marks,
    isEnglishOrExpression(activeFinderCtx) ? item.wordLimit : ''
  ].filter(Boolean);
  const head = tags.length ? `${cleanTitle} [${tags.join(' · ')}]` : cleanTitle;
  const cleanPrompt = cleanMathToPlain(item.prompt || '');
  return {
    topicId: activeFinderCtx.topicId || null,
    question: cleanPrompt ? `${head}\n\n${cleanPrompt}` : head
  };
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mime_type: m[1], data: m[2] };
}

// ---------- API CALLER WITH TIMEOUT, FALLBACK & RELIABILITY LEARNING ----------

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
    if (!img) throw Object.assign(new Error('Invalid image format for vision input.'), { fatal: true, code: 'bad_image' });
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
    const imageUnsupported = !!imageDataUrl && res.status === 400 && /image|vision|multimodal|inline_data|unsupported/i.test(msg);
    const retryable = res.status === 503 || res.status === 500 || res.status === 429 || res.status === 404 || imageUnsupported;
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

  const primary = opts.modelOverride || cfg.model || 'gemini-3.5-flash-lite';
  const rankedFree = getRankedFreeModels(cfg.model);
  const candidates = opts.useGrounding
    ? [primary]
    : (opts.modelOverride || !cfg.autoOrder)
      ? [primary, ...rankedFree.filter((m) => m !== primary)]
      : rankedFree;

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
      recordModelOutcome(model, true, 'ok');
      res.usedFallback = i > 0;
      return res;
    } catch (err) {
      lastErr = err;
      if (err.cancelled) throw err;
      if (err.code !== 'network' && err.code !== 'bad_image' && err.code !== '401' && err.code !== '403') {
        recordModelOutcome(model, false, err.code || 'err');
      }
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
  const stats = loadModelStats();
  const ranked = getRankedFreeModels(cfg.model);
  const now = Date.now();
  const hasStats = Object.keys(stats).length > 0;
  const statusBadge = cfg.apiKey
    ? '<span class="badge badge-success">Key Saved (Local Only)</span>'
    : '<span class="badge">Not Configured</span>';

  const orderLines = ranked.map((m, idx) => {
    const st = stats[m];
    let info = 'Untested';
    if (st && (st.ok > 0 || st.fail > 0)) {
      const total = st.ok + st.fail;
      const pct = Math.round((st.ok / total) * 100);
      const cooling = st.cooldownUntil && now < st.cooldownUntil ? ` · cooling (${st.lastCode})` : '';
      info = `${st.ok}/${total} ok (${pct}%)${cooling}`;
    }
    return `<div class="card-meta" style="margin:3px 0; display:flex; justify-content:space-between; gap:8px;"><span>${idx + 1}. <code>${esc(m)}</code></span><span>${esc(info)}</span></div>`;
  }).join('');

  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="card-top" style="margin-bottom:8px;">
        <h3 class="card-title">Gemini BYOK AI</h3>
        ${statusBadge}
      </div>
      <p class="card-meta" style="margin:0 0 12px;">
        Your key stays strictly in this browser's <code>localStorage</code> and is <strong>never</strong> included in exported JSON backups. Mastery-OS learns which models succeed most on your key and tries them in descending order of reliability.
      </p>

      <form id="form-ai-settings">
        <div class="field">
          <label for="ai-api-key">Gemini API Key</label>
          <div class="ai-key-row">
            <input id="ai-api-key" class="input" type="password" autocomplete="off" placeholder="AIza..." value="${esc(cfg.apiKey)}" />
            <button type="button" class="btn btn-inline" data-ai-toggle-key="1">Show</button>
          </div>
        </div>

        <label class="ai-toggle-row" style="margin-bottom:10px;">
          <input id="ai-auto-order-chk" type="checkbox" ${cfg.autoOrder ? 'checked' : ''} />
          <div>
            <div class="task-text" style="font-weight:600;">Auto-order models by reliability (Recommended)</div>
            <div class="card-meta" style="margin:2px 0 0;">Starts with the model that delivers results most often, then falls back in descending order.</div>
          </div>
        </label>

        <div class="field">
          <label for="ai-model-sel">${cfg.autoOrder ? 'Preferred Model (Used when Auto-order is off or Grounding is on)' : 'Primary Model (Fallback follows reliability order)'}</label>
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

        <div class="ai-search-bar" style="margin-top:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
            <span class="err-label" style="margin:0;">Live Reliability Order</span>
            ${hasStats ? '<button type="button" class="btn-ghost-sm" data-ai-reset-stats="1">Reset Stats</button>' : ''}
          </div>
          ${orderLines}
        </div>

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
  const model = form.querySelector('#ai-model-sel')?.value || 'gemini-3.5-flash-lite';
  const useGrounding = !!form.querySelector('#ai-grounding-chk')?.checked;
  const autoOrder = form.querySelector('#ai-auto-order-chk')
    ? !!form.querySelector('#ai-auto-order-chk').checked
    : true;
  saveAIConfig({ apiKey, model, useGrounding, autoOrder });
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

  if (e.target.closest('[data-ai-reset-stats]')) {
    resetModelStats();
    showToast('Model reliability stats reset.');
    render();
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
    const selModel = document.getElementById('ai-model-sel')?.value || 'gemini-3.5-flash-lite';
    const chkGround = !!document.getElementById('ai-grounding-chk')?.checked;
    const chkAuto = document.getElementById('ai-auto-order-chk')
      ? !!document.getElementById('ai-auto-order-chk').checked
      : true;
    if (inpKey) saveAIConfig({ apiKey: inpKey, model: selModel, useGrounding: chkGround, autoOrder: chkAuto });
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
      const fb = res.usedFallback ? ' (fallback)' : '';
      showToast(`Connected via ${res.model}${fb}: ${res.text.slice(0, 20)}`);
      render();
    } catch (err) {
      showToast(err.message || 'Connection failed.');
      render();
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
- Keep math/chemistry readable in clean plain Unicode (e.g., x², √(2gH), →, KMnO₄, ΔH, θ). Do NOT use LaTeX $ signs or backslash commands.
- Preserve bullet points, headings, or numbered steps.
- Do not add commentary, greetings, or explanations — return ONLY the transcribed text.
- If a word is unreadable, mark it as [unclear].`
  });
}

// ---------- PILLAR-AWARE PROBLEM FINDER (WITH MARKS, ENGLISH WORD LIMITS & CRITIQUE) ----------

function normalizeMarks(raw = '') {
  const s = cleanMathToPlain(raw).replace(/^\*\*|\*\*$/g, '').trim();
  if (!s) return '';
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    return Number(s) === 1 ? '1 Mark' : `${s} Marks`;
  }
  return s.slice(0, 24);
}

function normalizeWordLimit(raw = '') {
  const s = cleanMathToPlain(raw).replace(/^\*\*|\*\*$/g, '').trim();
  if (!s || /^(?:none|n\/a|na|-)$/i.test(s)) return '';
  if (/^\d+(?:\s*[-–—]\s*\d+)?$/.test(s)) {
    return `${s.replace(/\s*[-–—]\s*/g, '–')} words`;
  }
  return s.slice(0, 32);
}

function parseProblemItems(rawText, allowWordLimit = false) {
  const items = [];
  const clean = String(rawText || '').trim();
  const blocks = [];

  const regex = /\[ITEM\]([\s\S]*?)(?:\[\/ITEM\]|(?=\[ITEM\])|$)/gi;
  let m;
  while ((m = regex.exec(clean)) !== null) {
    if (m[1]?.trim()) blocks.push(m[1].trim());
  }

  const allSecs = ['TITLE', 'DIFFICULTY', 'MARKS', 'WORD[_ ]?LIMIT', 'PROMPT', 'HINT', 'SOLUTION'];

  for (const block of blocks) {
    const getSec = (name) => {
      const others = allSecs.filter((s) => s !== name).join('|');
      const pat = new RegExp(
        `(?:^|\\n)\\s*(?:\\*\\*)?${name}(?:\\*\\*)?:\\s*([\\s\\S]*?)(?=\\n\\s*(?:\\*\\*)?(?:${others})(?:\\*\\*)?:|$)`,
        'i'
      );
      const hit = block.match(pat);
      return hit ? hit[1].trim() : '';
    };
    const title = getSec('TITLE').replace(/^\*\*|\*\*$/g, '').trim();
    const difficulty = getSec('DIFFICULTY').replace(/^\*\*|\*\*$/g, '').trim();
    const marks = normalizeMarks(getSec('MARKS'));
    const wordLimit = allowWordLimit ? normalizeWordLimit(getSec('WORD[_ ]?LIMIT')) : '';
    const prompt = getSec('PROMPT');
    const hint = getSec('HINT');
    const solution = getSec('SOLUTION');
    if (prompt || title) {
      items.push({
        title: cleanMathToPlain(title || `Problem ${items.length + 1}`).slice(0, 110),
        difficulty: cleanMathToPlain(difficulty).slice(0, 32),
        marks,
        wordLimit,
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

function buildSearchLinksHtml(links) {
  return `
    <div class="ai-citation-list">
      ${links.map((l) => `<a class="btn-cal-pick" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} &nearr;</a>`).join('')}
    </div>
  `;
}

function buildActiveJobBannerHtml(job) {
  if (!job) return '';
  return `
    <div class="ai-loading-box">
      <div class="ai-status-line">
        <span class="ai-pulse-dot" aria-hidden="true"></span>
        <span id="ai-finder-status">${esc(job.statusText || 'Generating problems...')}</span>
      </div>
      <div class="card-meta" style="margin:6px 0 0;">Safe to close this window — problems will save automatically when ready.</div>
      <button type="button" class="btn-ghost-sm danger" data-finder-cancel="1" style="margin-top:8px;">Cancel</button>
    </div>
  `;
}

function buildFinderFormHtml(ctx, hasSaved, activeJob) {
  const cfg = getAIConfig();
  const focusPlaceholder = getSubjectFocusPlaceholder(ctx.subjectName, ctx.mode);
  const idleBtnText = hasSaved ? '+ Generate More (Avoid Duplicates)' : 'Generate / Find Targeted Problems';
  const btnText = activeJob
    ? (activeJob.useGrounding ? 'Searching web & generating...' : 'Generating problems...')
    : idleBtnText;

  return `
    <form id="form-ai-problem-finder" class="ai-gen-card">
      <div class="err-label" style="margin-bottom:8px;">${hasSaved ? 'Generate More Problems' : 'Generate Targeted Problems'}</div>
      <div class="field" style="margin-bottom:0;">
        <label for="ai-finder-focus">Specific Focus (Optional)</label>
        <input id="ai-finder-focus" class="input" type="text" placeholder="${esc(focusPlaceholder)}" value="${esc(activeFinderForm.focus)}" />
      </div>

      <div class="ai-gen-controls">
        <div class="field" style="flex:1; margin-bottom:0;">
          <label for="ai-finder-difficulty">Difficulty</label>
          <select id="ai-finder-difficulty" class="select">
            ${DIFFICULTY_OPTS.map((d) => `<option value="${esc(d.id)}" ${activeFinderForm.difficulty === d.id ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field ai-count-field" style="margin-bottom:0;">
          <label for="ai-finder-count">Count</label>
          <select id="ai-finder-count" class="select">
            <option value="2" ${activeFinderForm.count === '2' ? 'selected' : ''}>2 (Fastest)</option>
            <option value="3" ${activeFinderForm.count === '3' ? 'selected' : ''}>3</option>
            <option value="5" ${activeFinderForm.count === '5' ? 'selected' : ''}>5</option>
          </select>
        </div>
      </div>

      ${cfg.apiKey ? `
        <label class="ai-toggle-row" style="margin:10px 0;">
          <input id="ai-finder-grounding" type="checkbox" ${activeFinderForm.useGrounding ? 'checked' : ''} />
          <span class="card-meta" style="margin:0;">Use Live Google Search Grounding (Paid Tier key only · leave unchecked on Free Tier)</span>
        </label>
        <button id="btn-ai-finder-run" type="submit" class="btn btn-primary" ${activeJob ? 'disabled' : ''}>${esc(btnText)}</button>
      ` : `
        <div class="lock-notice" style="margin-top:10px;">Add a free Gemini API key in <strong>Settings</strong> to generate tailored pillar problems, hints, and worked examples right inside this modal.</div>
      `}
    </form>
    <div id="ai-finder-output" style="margin-top:12px;">${buildActiveJobBannerHtml(activeJob)}</div>
  `;
}

function buildAttemptPhotoPreviewHtml(probId) {
  const src = attemptPhotos.get(probId);
  if (!src) return '';
  return `
    <div class="photo-thumb-wrap" style="margin-top:8px;">
      <img class="err-thumb" src="${src}" alt="Your solution photo" data-toggle-thumb="1" />
      <div class="ai-ocr-row">
        <span class="card-meta" style="margin:0;">Attached for AI Critique (tap photo to zoom)</span>
        <button type="button" class="btn-ghost-sm danger" data-prob-rm-photo="${esc(probId)}">Remove Photo</button>
      </div>
    </div>
  `;
}

function buildCritiqueBoxHtml(item, critJob) {
  if (critJob) {
    return `
      <div class="ai-loading-box" style="margin-top:10px;">
        <div class="ai-status-line">
          <span class="ai-pulse-dot" aria-hidden="true"></span>
          <span id="prob-crit-status-${esc(item.id)}">${esc(critJob.statusText || 'Evaluating your solution...')}</span>
        </div>
        <button type="button" class="btn-ghost-sm danger" data-prob-crit-cancel="${esc(item.id)}" style="margin-top:8px;">Cancel</button>
      </div>
    `;
  }
  if (!item.critique) return '';
  const dt = item.critiqueAt
    ? new Date(item.critiqueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : '';
  const meta = [item.critiqueModel, dt].filter(Boolean).join(' · ');
  return `
    <div class="ai-critique-result">
      <div class="card-top" style="margin-bottom:6px;">
        <span class="err-label" style="margin:0;">AI Critique${meta ? ` · ${esc(meta)}` : ''}</span>
        <button type="button" class="btn-ghost-sm danger" data-prob-clear-crit="${esc(item.id)}">Clear</button>
      </div>
      <div class="ai-text-block">${formatMathText(item.critique)}</div>
    </div>
  `;
}

function formatWordCountBadge(text, maxCap) {
  const wc = countWords(text);
  if (maxCap > 0) {
    const over = wc - maxCap;
    return {
      text: over > 0 ? `${wc} / ${maxCap} words (+${over} OVER)` : `${wc} / ${maxCap} words`,
      cls: over > 0 ? 'badge-danger' : wc > 0 ? 'badge-success' : ''
    };
  }
  return {
    text: `${wc} word${wc === 1 ? '' : 's'}`,
    cls: ''
  };
}

function buildSolutionCheckDrawerHtml(item, ctx) {
  const critJob = activeCritiqueJobs.get(item.id);
  const photo = attemptPhotos.get(item.id);
  const attemptVal = draftAttempts.has(item.id) ? draftAttempts.get(item.id) : (item.userAttempt || '');
  const isOpen = openAttemptIds.has(item.id) || !!critJob;
  const showWordCounter = isEnglishOrExpression(ctx);
  const maxCap = showWordCounter ? parseMaxWordLimit(item.wordLimit) : 0;
  const wcInfo = showWordCounter ? formatWordCountBadge(attemptVal, maxCap) : null;

  const summaryLabel = critJob
    ? 'My Solution · Evaluating...'
    : item.critique
      ? 'My Solution & AI Critique (Saved)'
      : (attemptVal.trim() || photo)
        ? 'Check My Solution (Draft Ready)'
        : 'Check My Solution (Type or Photo)';

  return `
    <details class="ai-spoiler ai-attempt-details" data-attempt-details="${esc(item.id)}" ${isOpen ? 'open' : ''}>
      <summary>${esc(summaryLabel)}</summary>
      <div class="ai-attempt-body">
        ${showWordCounter ? `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
            <span class="card-meta" style="margin:0;">${item.wordLimit ? `Target: ${esc(item.wordLimit)}` : 'Word Counter'}</span>
            <span id="prob-wc-${esc(item.id)}" class="badge ${wcInfo.cls}" data-word-cap="${maxCap}">${esc(wcInfo.text)}</span>
          </div>
        ` : ''}
        <textarea
          class="textarea ai-attempt-input"
          rows="${showWordCounter ? '5' : '3'}"
          data-prob-attempt-text="${esc(item.id)}"
          placeholder="${showWordCounter
            ? 'Write your response here (word count updates live) — or attach a photo of your handwritten draft below...'
            : 'Type your solution steps, reasoning, or final answer — or attach a photo of your notebook/whiteboard below...'}"
        >${esc(attemptVal)}</textarea>

        <div class="photo-btn-row" style="margin-top:8px;">
          <label for="prob-cam-${esc(item.id)}" class="btn photo-pick-btn">Take Photo</label>
          <label for="prob-gal-${esc(item.id)}" class="btn photo-pick-btn">Gallery</label>
        </div>
        <input id="prob-cam-${esc(item.id)}" type="file" accept="image/*" capture="environment" class="hidden" data-prob-photo-input="${esc(item.id)}" />
        <input id="prob-gal-${esc(item.id)}" type="file" accept="image/*" class="hidden" data-prob-photo-input="${esc(item.id)}" />

        <div id="prob-photo-prev-${esc(item.id)}">${buildAttemptPhotoPreviewHtml(item.id)}</div>

        <button
          type="button"
          class="btn btn-primary"
          style="margin-top:8px;"
          data-prob-evaluate="${esc(item.id)}"
          ${critJob ? 'disabled' : ''}
        >${critJob ? 'Evaluating...' : item.critique ? 'Re-evaluate Solution with AI' : 'Evaluate My Solution with AI'}</button>

        <div id="prob-critique-out-${esc(item.id)}">${buildCritiqueBoxHtml(item, critJob)}</div>
      </div>
    </details>
  `;
}

function buildSavedProblemsHtml(ctx, list) {
  const isEng = isEnglishOrExpression(ctx);
  const solvedCount = list.filter((p) => p.solved).length;
  const unsolvedCount = list.length - solvedCount;
  const filtered = list
    .map((item, idx) => ({ item, displayNum: idx + 1 }))
    .filter(({ item }) => {
      if (activeFinderFilter === 'solved') return !!item.solved;
      if (activeFinderFilter === 'unsolved') return !item.solved;
      return true;
    });

  let html = `
    <div class="ai-saved-header">
      <div>
        <div class="err-label" style="margin:0;">Saved Problems (${list.length} · ${solvedCount} solved)</div>
        <div class="card-meta" style="margin:2px 0 0;">Saved on this device — stays here when you close this tab.</div>
      </div>
      <div style="display:flex; gap:8px; align-items:center; flex-shrink:0;">
        <button type="button" class="btn-ghost-sm" data-prob-jump-gen="1">+ More</button>
        <button type="button" class="btn-ghost-sm danger" data-prob-clear-all="1">Clear</button>
      </div>
    </div>

    <div class="pill-row" style="margin-bottom:10px;">
      <button type="button" class="filter-pill ${activeFinderFilter === 'all' ? 'active' : ''}" data-prob-filter="all">All (${list.length})</button>
      <button type="button" class="filter-pill ${activeFinderFilter === 'unsolved' ? 'active' : ''}" data-prob-filter="unsolved">Unsolved (${unsolvedCount})</button>
      <button type="button" class="filter-pill ${activeFinderFilter === 'solved' ? 'active' : ''}" data-prob-filter="solved">Solved (${solvedCount})</button>
    </div>
  `;

  if (!filtered.length) {
    html += `<div class="picker-empty" style="margin-bottom:12px;">No ${esc(activeFinderFilter)} problems here. Switch filter or generate more below.</div>`;
    return html;
  }

  html += `<div class="card-list" style="margin-bottom:14px;">`;
  for (const { item, displayNum } of filtered) {
    const isNew = activeFinderNewIds.has(item.id);
    const dt = item.createdAt
      ? new Date(item.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : '';
    const meta = [item.model, dt].filter(Boolean).join(' · ');
    const showWordLimit = isEng && !!item.wordLimit;
    const hasMetaBadges = !!(item.marks || showWordLimit || item.difficulty);

    html += `
      <div class="card ai-problem-card ${item.solved ? 'ai-prob-solved' : ''}" data-prob-card="${esc(item.id)}">
        <div class="ai-prob-head">
          <label class="ai-prob-check-wrap">
            <input type="checkbox" data-prob-solved="${esc(item.id)}" ${item.solved ? 'checked' : ''} />
            <span class="ai-prob-title">${displayNum}. ${esc(item.title)}</span>
          </label>
          <div class="ai-prob-actions">
            ${isNew ? '<span class="badge badge-success">NEW</span>' : ''}
            <button type="button" class="btn-ghost-sm danger" data-prob-del="${esc(item.id)}" aria-label="Delete problem">&times;</button>
          </div>
        </div>
        ${hasMetaBadges ? `
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin:6px 0 4px;">
            ${item.marks ? `<span class="badge badge-conceptual">${esc(item.marks)}</span>` : ''}
            ${showWordLimit ? `<span class="badge badge-warn">Limit: ${esc(item.wordLimit)}</span>` : ''}
            ${item.difficulty ? `<span class="badge">${esc(item.difficulty)}</span>` : ''}
          </div>
        ` : ''}
        ${meta ? `<div class="card-meta" style="margin:2px 0 8px;">${esc(meta)}</div>` : ''}
        <div class="ai-text-block">${formatMathText(item.prompt)}</div>
        ${buildSolutionCheckDrawerHtml(item, ctx)}
        ${item.hint ? `
          <details class="ai-spoiler">
            <summary>Hint</summary>
            <div class="ai-text-block" style="margin-top:6px;">${formatMathText(item.hint)}</div>
          </details>
        ` : ''}
        ${item.solution ? (ctx.locked
          ? `<div class="lock-notice" style="margin-top:8px;">Solution hidden while Struggle Floor is active.</div>`
          : `
            <details class="ai-spoiler">
              <summary>Reveal Full Solution</summary>
              <div class="ai-text-block" style="margin-top:6px;">${formatMathText(item.solution)}</div>
            </details>
          `
        ) : ''}
        ${renderGroundingBlock(item.grounding)}
        <div class="ai-prob-footer">
          <button type="button" class="btn-ghost-sm" data-prob-to-error="${esc(item.id)}">Send to Error Log</button>
          <button type="button" class="btn-ghost-sm" data-prob-copy="${esc(item.id)}" title="Copy question text">Copy</button>
        </div>
      </div>
    `;
  }
  html += `</div>`;
  return html;
}

function renderFinderRoot() {
  const root = document.getElementById('ai-finder-root');
  if (!root || !activeFinderCtx) return;

  const ctx = activeFinderCtx;
  const list = getSavedList(ctx.storeKey);
  const links = buildSmartSearchLinks(ctx);
  const hasSaved = list.length > 0;
  const activeJob = activeFinderJobs.get(ctx.storeKey) || null;

  let html = `
    <div class="session-topic-pill" style="margin-bottom:12px;">
      ${esc(ctx.subjectName || 'Subject')} · ${esc(ctx.chapterName || 'Chapter')} · <strong>${esc(ctx.topicName || 'Topic')}</strong>
    </div>
  `;

  if (hasSaved) {
    if (activeJob) {
      html += `
        <div class="ai-running-top-banner" style="margin-bottom:12px;">
          <div class="ai-status-line">
            <span class="ai-pulse-dot" aria-hidden="true"></span>
            <span id="ai-finder-top-status">${esc(activeJob.statusText || 'Generating more problems...')}</span>
          </div>
          <button type="button" class="btn-ghost-sm danger" data-finder-cancel="1">Cancel</button>
        </div>
      `;
    }
    html += buildSavedProblemsHtml(ctx, list);
    html += buildFinderFormHtml(ctx, true, activeJob);
    html += `
      <details class="ai-spoiler" style="margin-top:12px;">
        <summary>Always-Free Smart Web Search Links</summary>
        <div style="margin-top:8px;">${buildSearchLinksHtml(links)}</div>
      </details>
    `;
  } else {
    html += `
      <div class="ai-search-bar" style="margin-bottom:12px;">
        <div class="err-label" style="margin-bottom:6px;">Always-Free Smart Web Search</div>
        ${buildSearchLinksHtml(links)}
      </div>
      ${buildFinderFormHtml(ctx, false, activeJob)}
    `;
  }

  root.innerHTML = html;
}

async function runProblemSolutionCritique(probId) {
  if (!activeFinderCtx) return;
  if (!hasAIKey()) {
    flashToast('Add your free Gemini API key in Settings to evaluate your solution.');
    return;
  }
  if (activeCritiqueJobs.has(probId)) return;

  const ctx = { ...activeFinderCtx };
  const list = getSavedList(ctx.storeKey);
  const item = list.find((p) => p.id === probId);
  if (!item) return;

  const ta = document.querySelector(`[data-prob-attempt-text="${probId}"]`);
  const attemptText = (ta ? ta.value : (draftAttempts.get(probId) ?? item.userAttempt ?? '')).trim();
  const photoDataUrl = attemptPhotos.get(probId) || '';

  if (!attemptText && !photoDataUrl) {
    flashToast('Type your solution or attach a photo of your work first.');
    ta?.focus();
    return;
  }

  draftAttempts.set(probId, attemptText);
  updateSavedProblem(ctx.storeKey, probId, (p) => { p.userAttempt = attemptText; });

  const abortCtrl = new AbortController();
  const job = { abortCtrl, statusText: photoDataUrl ? 'Reading your solution photo & evaluating...' : 'Evaluating your solution...' };
  activeCritiqueJobs.set(probId, job);
  openAttemptIds.add(probId);

  const isSameModalOpen = () =>
    activeFinderCtx && activeFinderCtx.storeKey === ctx.storeKey && document.getElementById('ai-finder-root');

  const updateCritiqueUI = () => {
    if (!isSameModalOpen()) return;
    const outBox = document.getElementById(`prob-critique-out-${probId}`);
    const evalBtn = document.querySelector(`[data-prob-evaluate="${probId}"]`);
    const latest = getSavedList(ctx.storeKey).find((p) => p.id === probId);
    const liveJob = activeCritiqueJobs.get(probId);
    if (outBox && latest) outBox.innerHTML = buildCritiqueBoxHtml(latest, liveJob);
    if (evalBtn && latest) {
      evalBtn.disabled = !!liveJob;
      evalBtn.textContent = liveJob
        ? 'Evaluating...'
        : latest.critique
          ? 'Re-evaluate Solution with AI'
          : 'Evaluate My Solution with AI';
    }
    const det = document.querySelector(`[data-attempt-details="${probId}"] > summary`);
    if (det && latest) {
      det.textContent = liveJob
        ? 'My Solution · Evaluating...'
        : latest.critique
          ? 'My Solution & AI Critique (Saved)'
          : 'Check My Solution (Type or Photo)';
    }
  };

  updateCritiqueUI();

  try {
    const cleanPrompt = cleanMathToPlain(item.prompt || '');
    const cleanSol = cleanMathToPlain(item.solution || '');
    const isEng = isEnglishOrExpression(ctx);
    const wc = attemptText ? countWords(attemptText) : 0;
    const marksLabel = item.marks || '5 Marks';
    const wordMetaLine = isEng && item.wordLimit
      ? `Word Limit: ${item.wordLimit}${wc > 0 ? ` (Student typed ${wc} words)` : ''}\n`
      : (isEng && wc > 0 ? `Student typed ${wc} words\n` : '');

    const prompt = ctx.locked
      ? `You are a strict Socratic exam evaluator. The student is currently inside an active Struggle Floor timer.
Subject: ${ctx.subjectName} (${ctx.mode}) · Topic: ${ctx.topicName}
Weightage: ${marksLabel}
${wordMetaLine}
PROBLEM:
${cleanPrompt}

${cleanSol ? `REFERENCE SOLUTION (PRIVATE — DO NOT LEAK):\n${cleanSol}\n` : ''}
STUDENT'S ATTEMPT:
${attemptText || '(See attached handwritten/notebook photo.)'}

${FORMAT_RULE_PROMPT}
CRITICAL RULE: Do NOT reveal the final numerical answer or full worked solution while the Struggle Floor is locked.
Evaluate the student's work concisely under these exact headings:
1. VERDICT: Correct / On the Right Track / Flawed Approach
2. WHAT IS SOLID: Confirm which setup/equations/reasoning steps are right.
3. WHERE IT BREAKS: Point out the exact flawed assumption, sign slip, or missing condition${isEng && item.wordLimit ? ' (and flag if they exceeded or fell way short of the word limit)' : ''} without solving it for them.
4. NEXT NUDGE: One short cue to push them forward.`
      : `You are a strict, constructive JEE / board-exam evaluator checking a student's solution attempt.
Subject: ${ctx.subjectName} (${ctx.mode}) · Topic: ${ctx.topicName}
Weightage: ${marksLabel}
${wordMetaLine}
PROBLEM:
${cleanPrompt}

${cleanSol ? `REFERENCE SOLUTION:\n${cleanSol}\n` : ''}
STUDENT'S ATTEMPT:
${attemptText || '(See attached handwritten/notebook photo.)'}
${photoDataUrl && attemptText ? '(Also inspect the attached photo of their work.)' : ''}

${FORMAT_RULE_PROMPT}
Evaluate the student's work concisely under these exact headings:
1. VERDICT: Correct / Partially Correct / Incorrect — assign an exact score out of ${marksLabel}
2. WHAT YOU GOT RIGHT: Specific steps, laws, format, or reasoning done well.
3. MISTAKE / GAP: Pinpoint the exact step, sign, boundary condition, or logic gap${isEng && item.wordLimit ? ' (explicitly check format, expression, and adherence to the ' + item.wordLimit + ' word limit)' : ''} where marks are lost (or confirm full rigor if completely correct).
4. FIX / SHARPER STEP: Concise correction of the flawed step.
5. ERROR LOG TRAP: One short 1-line trap worth saving to their Error Log (or "None — clean solve" if flawless).`;

    const res = await callGemini({
      prompt,
      imageDataUrl: photoDataUrl,
      useGrounding: false,
      temperature: 0.25,
      timeoutMs: 40000,
      signal: abortCtrl.signal,
      onStatus: (msg) => {
        job.statusText = msg;
        const st = document.getElementById(`prob-crit-status-${probId}`);
        if (st) st.textContent = msg;
      }
    });

    activeCritiqueJobs.delete(probId);
    updateSavedProblem(ctx.storeKey, probId, (p) => {
      p.critique = res.text;
      p.critiqueModel = res.model + (res.usedFallback ? ' (fallback)' : '');
      p.critiqueAt = Date.now();
    });

    if (isSameModalOpen()) {
      updateCritiqueUI();
      flashToast('Solution evaluated.');
    } else {
      flashToast(`AI critique ready for "${item.title.slice(0, 32)}".`);
    }
  } catch (err) {
    activeCritiqueJobs.delete(probId);
    if (isSameModalOpen()) {
      updateCritiqueUI();
      const outBox = document.getElementById(`prob-critique-out-${probId}`);
      if (outBox) {
        outBox.innerHTML = err.cancelled
          ? '<div class="card-meta" style="margin:8px 0 0;">Evaluation cancelled.</div>'
          : `<div class="lock-notice" style="margin-top:8px;">${esc(err.message || 'Evaluation failed.')}</div>`;
      }
    }
    if (!err.cancelled) flashToast(err.message || 'Evaluation failed.');
  }
}

function bindFinderRootEvents(root) {
  root.addEventListener('toggle', (e) => {
    const det = e.target;
    if (det && det.matches && det.matches('[data-attempt-details]')) {
      const id = det.dataset.attemptDetails;
      if (det.open) openAttemptIds.add(id);
      else openAttemptIds.delete(id);
    }
  }, true);

  root.addEventListener('input', (e) => {
    if (e.target.id === 'ai-finder-focus') {
      activeFinderForm.focus = e.target.value;
      return;
    }
    if (e.target.matches('[data-prob-attempt-text]') && activeFinderCtx) {
      const probId = e.target.dataset.probAttemptText;
      const val = e.target.value;
      const storeKey = activeFinderCtx.storeKey;
      draftAttempts.set(probId, val);

      const wcEl = document.getElementById(`prob-wc-${probId}`);
      if (wcEl) {
        const maxCap = Number(wcEl.dataset.wordCap) || 0;
        const wcInfo = formatWordCountBadge(val, maxCap);
        wcEl.textContent = wcInfo.text;
        wcEl.className = `badge ${wcInfo.cls}`;
      }

      clearTimeout(attemptSaveTimer);
      attemptSaveTimer = setTimeout(() => {
        updateSavedProblem(storeKey, probId, (p) => { p.userAttempt = val; });
      }, 280);
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.id === 'ai-finder-count') {
      activeFinderForm.count = e.target.value;
      return;
    }
    if (e.target.id === 'ai-finder-difficulty') {
      activeFinderForm.difficulty = e.target.value;
      return;
    }
    if (e.target.id === 'ai-finder-grounding') {
      activeFinderForm.useGrounding = e.target.checked;
      return;
    }

    if (e.target.matches('[data-prob-photo-input]')) {
      const probId = e.target.dataset.probPhotoInput;
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await compressPhotoFile(file);
        attemptPhotos.set(probId, dataUrl);
        openAttemptIds.add(probId);
        const prevBox = document.getElementById(`prob-photo-prev-${probId}`);
        if (prevBox) prevBox.innerHTML = buildAttemptPhotoPreviewHtml(probId);
        flashToast('Solution photo attached — tap Evaluate with AI.');
      } catch (err) {
        flashToast(err.message || 'Could not attach photo.');
      }
      e.target.value = '';
      return;
    }

    const chk = e.target.closest('[data-prob-solved]');
    if (!chk || !activeFinderCtx) return;
    const id = chk.dataset.probSolved;
    const list = getSavedList(activeFinderCtx.storeKey);
    const target = list.find((p) => p.id === id);
    if (!target) return;
    target.solved = chk.checked;
    setSavedList(activeFinderCtx.storeKey, list);
    renderFinderRoot();
  });

  root.addEventListener('click', async (e) => {
    if (!activeFinderCtx) return;

    if (e.target.closest('[data-finder-cancel]')) {
      const job = activeFinderJobs.get(activeFinderCtx.storeKey);
      if (job) job.abortCtrl.abort();
      return;
    }

    const critCancelBtn = e.target.closest('[data-prob-crit-cancel]');
    if (critCancelBtn) {
      const job = activeCritiqueJobs.get(critCancelBtn.dataset.probCritCancel);
      if (job) job.abortCtrl.abort();
      return;
    }

    const evalBtn = e.target.closest('[data-prob-evaluate]');
    if (evalBtn) {
      runProblemSolutionCritique(evalBtn.dataset.probEvaluate);
      return;
    }

    const rmPhotoBtn = e.target.closest('[data-prob-rm-photo]');
    if (rmPhotoBtn) {
      const probId = rmPhotoBtn.dataset.probRmPhoto;
      attemptPhotos.delete(probId);
      const prevBox = document.getElementById(`prob-photo-prev-${probId}`);
      if (prevBox) prevBox.innerHTML = '';
      return;
    }

    const clearCritBtn = e.target.closest('[data-prob-clear-crit]');
    if (clearCritBtn) {
      const probId = clearCritBtn.dataset.probClearCrit;
      updateSavedProblem(activeFinderCtx.storeKey, probId, (p) => {
        delete p.critique;
        delete p.critiqueModel;
        delete p.critiqueAt;
      });
      renderFinderRoot();
      return;
    }

    const filterBtn = e.target.closest('[data-prob-filter]');
    if (filterBtn) {
      activeFinderFilter = filterBtn.dataset.probFilter;
      renderFinderRoot();
      return;
    }

    if (e.target.closest('[data-prob-jump-gen]')) {
      const form = document.getElementById('form-ai-problem-finder');
      form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => document.getElementById('ai-finder-focus')?.focus(), 200);
      return;
    }

    const delBtn = e.target.closest('[data-prob-del]');
    if (delBtn) {
      const id = delBtn.dataset.probDel;
      const next = getSavedList(activeFinderCtx.storeKey).filter((p) => p.id !== id);
      activeFinderNewIds.delete(id);
      attemptPhotos.delete(id);
      draftAttempts.delete(id);
      openAttemptIds.delete(id);
      setSavedList(activeFinderCtx.storeKey, next);
      syncFinderCountBadges(activeFinderCtx.scope, activeFinderCtx.topicId, activeFinderCtx.pillarKey);
      renderFinderRoot();
      return;
    }

    if (e.target.closest('[data-prob-clear-all]')) {
      if (!confirm('Clear all saved generated problems for this pillar?')) return;
      for (const p of getSavedList(activeFinderCtx.storeKey)) {
        attemptPhotos.delete(p.id);
        draftAttempts.delete(p.id);
        openAttemptIds.delete(p.id);
      }
      activeFinderNewIds.clear();
      activeFinderFilter = 'all';
      setSavedList(activeFinderCtx.storeKey, []);
      syncFinderCountBadges(activeFinderCtx.scope, activeFinderCtx.topicId, activeFinderCtx.pillarKey);
      renderFinderRoot();
      return;
    }

    const copyBtn = e.target.closest('[data-prob-copy]');
    if (copyBtn) {
      const id = copyBtn.dataset.probCopy;
      const item = getSavedList(activeFinderCtx.storeKey).find((p) => p.id === id);
      if (!item) return;
      const tags = [
        item.marks,
        isEnglishOrExpression(activeFinderCtx) ? item.wordLimit : ''
      ].filter(Boolean);
      const head = tags.length ? `${item.title} [${tags.join(' · ')}]` : item.title;
      const txt = `${head}\n\n${cleanMathToPlain(item.prompt)}`;
      try {
        await navigator.clipboard.writeText(txt);
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = orig; }, 1400);
      } catch {
        flashToast('Could not copy automatically — select text manually.');
      }
    }
  });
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

  ctx.storeKey = makeFinderKey(ctx);
  activeFinderCtx = ctx;
  activeFinderFilter = 'all';
  activeFinderNewIds = new Set();
  activeFinderForm = {
    focus: '',
    count: '3',
    difficulty: 'auto',
    useGrounding: !!getAIConfig().useGrounding
  };

  const pMeta = PILLAR_FINDER_META[ctx.pillarKey] || PILLAR_FINDER_META.p2;
  openModal(`${pMeta.label} · Practice Finder`, '<div id="ai-finder-root"></div>');
  const root = document.getElementById('ai-finder-root');
  if (root) {
    bindFinderRootEvents(root);
    renderFinderRoot();
  }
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
        <div class="card-meta" style="margin:0 0 10px;">Evaluated by <strong>${esc(res.model)}</strong>${res.usedFallback ? ' (fallback)' : ''} · ${wc} words${sess.wordCap > 0 ? ` / ${sess.wordCap} cap` : ''}</div>
        <div class="ai-text-block">${formatMathText(res.text)}</div>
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
    const ctx = { ...activeFinderCtx };
    if (activeFinderJobs.has(ctx.storeKey)) return true;

    const abortCtrl = new AbortController();
    const runId = ++finderRunCounter;

    const existingList = getSavedList(ctx.storeKey);
    const focus = form.querySelector('#ai-finder-focus')?.value.trim() || '';
    const count = Math.max(1, Math.min(5, Number(form.querySelector('#ai-finder-count')?.value) || 3));
    const diffId = form.querySelector('#ai-finder-difficulty')?.value || 'auto';
    const diffOpt = DIFFICULTY_OPTS.find((d) => d.id === diffId) || DIFFICULTY_OPTS[0];
    const useGrounding = !!form.querySelector('#ai-finder-grounding')?.checked;
    const pMeta = PILLAR_FINDER_META[ctx.pillarKey] || PILLAR_FINDER_META.p2;
    const isEng = isEnglishOrExpression(ctx);

    activeFinderForm = {
      focus,
      count: String(count),
      difficulty: diffOpt.id,
      useGrounding
    };

    const job = {
      runId,
      abortCtrl,
      useGrounding,
      scope: ctx.scope,
      topicId: ctx.topicId,
      pillarKey: ctx.pillarKey,
      statusText: useGrounding ? 'Searching Google & building targeted problems...' : 'Starting generation...'
    };
    activeFinderJobs.set(ctx.storeKey, job);
    syncFinderCountBadges(ctx.scope, ctx.topicId, ctx.pillarKey);

    const isSameModalOpen = () =>
      activeFinderCtx && activeFinderCtx.storeKey === ctx.storeKey && document.getElementById('ai-finder-root');

    if (isSameModalOpen()) renderFinderRoot();

    const errSummary = (ctx.activeErrors || []).slice(0, 4).map((e) => `- [${e.tag}] ${e.trap}`).join('\n');
    const prevTitles = existingList.slice(-14).map((p, i) => `- ${i + 1}. ${p.title}`).join('\n');

    try {
      const prompt = `Subject: ${ctx.subjectName} (Mode: ${ctx.mode})
Chapter: ${ctx.chapterName}
Topic: ${ctx.topicName}
Stage: ${pMeta.label} (${ctx.scope === 'exam' ? 'Exam Triage Mode' : 'Main Mastery Mode'})
${diffOpt.prompt ? `Difficulty override: ${diffOpt.prompt}. Keep every generated problem at this level.` : ''}
${focus ? `Student focus request: ${focus}` : ''}
${errSummary ? `Student's active logged traps on this topic:\n${errSummary}` : ''}
${prevTitles ? `ALREADY GENERATED (DO NOT repeat, reword, or trivially renumber these — create completely fresh scenarios/sub-cases):\n${prevTitles}` : ''}

Task: Create ${count} ${pMeta.goalNoun}.
Assign a realistic exam mark weightage (e.g., 2 Marks, 3 Marks, 4 Marks, 5 Marks) to every problem matching its depth.${isEng ? ' Because this is an English / Expression question, ALSO assign a strict board-exam word limit to every problem (e.g., 50 words for Notice/Invitation, 40–50 words for short literature answers, 120–150 words for Debate/Speech/Article/Letter/long answers).' : ''}
${useGrounding ? 'Search the web for real past-exam / textbook / JEE / NCERT-aligned problems and adapt or cite them accurately.' : ''}
${FORMAT_RULE_PROMPT}

Format EVERY item strictly using these exact delimiters so the app can hide hints and solutions behind spoiler toggles:
[ITEM]
TITLE: <short problem title>
DIFFICULTY: <${diffOpt.id === 'auto' ? 'e.g., Standard / Tricky / PYQ / Worked Example' : diffOpt.label}>
MARKS: <e.g., 2 Marks / 3 Marks / 5 Marks>
${isEng ? 'WORD_LIMIT: <e.g., 50 words / 100–120 words / 120–150 words>\n' : ''}PROMPT:
<full problem statement>
HINT:
<1-2 sentence principle cue without giving away the answer>
SOLUTION:
<concise step-by-step solution${isEng ? ' / model answer within the word limit' : ' and final answer'}>
[/ITEM]`;

      const result = await callGemini({
        prompt,
        useGrounding,
        temperature: existingList.length ? 0.55 : 0.45,
        timeoutMs: 35000,
        signal: abortCtrl.signal,
        onStatus: (msg) => {
          if (activeFinderJobs.get(ctx.storeKey)?.runId !== runId) return;
          job.statusText = msg;
          if (isSameModalOpen()) {
            const st = document.getElementById('ai-finder-status');
            if (st) st.textContent = msg;
            const topSt = document.getElementById('ai-finder-top-status');
            if (topSt) topSt.textContent = msg;
          }
        }
      });

      const parsed = parseProblemItems(result.text, isEng);
      const now = Date.now();
      const newRecords = (parsed.length ? parsed : [{
        title: `${pMeta.label.split(' · ')[0]} Set (${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
        difficulty: diffOpt.id === 'auto' ? '' : diffOpt.label,
        marks: '',
        wordLimit: '',
        prompt: result.text,
        hint: '',
        solution: ''
      }]).map((item, idx) => ({
        id: `prob_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        title: item.title,
        difficulty: item.difficulty || (diffOpt.id === 'auto' ? '' : diffOpt.label),
        marks: item.marks || '',
        wordLimit: isEng ? (item.wordLimit || '') : '',
        prompt: item.prompt,
        hint: item.hint,
        solution: item.solution,
        solved: false,
        model: result.model + (result.usedFallback ? ' (fallback)' : ''),
        createdAt: now,
        grounding: idx === 0 ? result.grounding : null
      }));

      if (activeFinderJobs.get(ctx.storeKey)?.runId === runId) {
        activeFinderJobs.delete(ctx.storeKey);
      }

      const updated = [...getSavedList(ctx.storeKey), ...newRecords];
      setSavedList(ctx.storeKey, updated);
      syncFinderCountBadges(ctx.scope, ctx.topicId, ctx.pillarKey);

      if (isSameModalOpen()) {
        newRecords.forEach((r) => activeFinderNewIds.add(r.id));
        if (activeFinderFilter === 'solved') activeFinderFilter = 'all';
        renderFinderRoot();
        const firstNewCard = document.querySelector(`[data-prob-card="${newRecords[0].id}"]`);
        firstNewCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (showToast) showToast(`Saved ${newRecords.length} new problem${newRecords.length === 1 ? '' : 's'}.`);
      } else if (showToast) {
        showToast(`Saved ${newRecords.length} new problem${newRecords.length === 1 ? '' : 's'} to ${ctx.topicName}.`);
      }
    } catch (err) {
      if (activeFinderJobs.get(ctx.storeKey)?.runId === runId) {
        activeFinderJobs.delete(ctx.storeKey);
      }
      syncFinderCountBadges(ctx.scope, ctx.topicId, ctx.pillarKey);

      if (isSameModalOpen()) {
        renderFinderRoot();
        const outEl = document.getElementById('ai-finder-output');
        if (err.cancelled) {
          if (outEl) outEl.innerHTML = '<div class="card-meta" style="margin:0;">Generation cancelled.</div>';
        } else {
          if (outEl) outEl.innerHTML = `<div class="lock-notice">${esc(err.message || 'Generation failed.')}</div>`;
        }
      }
      if (!err.cancelled && showToast) showToast(err.message || 'AI request failed.');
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

${FORMAT_RULE_PROMPT}
Do NOT give the full solution or final numerical answer. Return exactly 3 progressive nudges:
1. PRINCIPLE CUE: Which invariant, law, or mental check applies here?
2. NEXT MICRO-STEP: The very next line/setup to write down.
3. TRAP CHECK: The 1 boundary condition or hidden assumption to verify.`
      });

      if (runId !== activeHintRunId) return true;
      if (outEl) {
        outEl.innerHTML = `<div class="ai-text-block">${formatMathText(res.text)}</div>`;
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
