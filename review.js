import { getAll, getOne, putOne } from './db.js';
import { getTopicEvaluation } from './pillars.js';
import { getErrorCooldown, applyErrorAction } from './errors.js';
import { getNoteMeta } from './notes.js';
import { scheduleFSRS, previewIntervals, getRetrievability, isCardDue, formatInterval } from './fsrs.js';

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

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isTopicEligible(topic, sub, ev) {
  if (!sub) return false;
  if (topic.fsrs) return true;
  if (ev.isCustom) return ev.stages[0].done > 0;
  return ev.clearedCore;
}

async function gatherReviewPool(categoryFilter = 'all') {
  const [subjects, chapters, topics, errors] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const topMap = Object.fromEntries(topics.map((t) => [t.id, t]));

  const errCountsByTopic = {};
  for (const e of errors) {
    if (!e.archived) errCountsByTopic[e.topicId] = (errCountsByTopic[e.topicId] || 0) + 1;
  }

  const inCat = (subId) => {
    if (categoryFilter === 'all') return true;
    return subjectCategory(subMap[subId]) === categoryFilter;
  };

  const now = Date.now();
  const eligibleTopics = [];
  const dueTopics = [];

  for (const t of topics) {
    if (!inCat(t.subjectId)) continue;
    const sub = subMap[t.subjectId];
    if (!sub) continue;
    const ev = getTopicEvaluation(t, sub.mode, errCountsByTopic[t.id] || 0);
    if (!isTopicEligible(t, sub, ev)) continue;

    const item = {
      kind: 'topic',
      id: t.id,
      topic: t,
      sub,
      ch: chMap[t.chapterId],
      ev,
      isNew: !t.fsrs,
      isDue: isCardDue(t.fsrs, now),
      requeued: false
    };
    eligibleTopics.push(item);
    if (item.isDue) dueTopics.push(item);
  }

  const dueErrors = [];
  let lockedErrorCount = 0;

  for (const err of errors) {
    if (err.archived || !inCat(err.subjectId)) continue;
    const cd = getErrorCooldown(err);
    if (cd.locked) {
      lockedErrorCount++;
      continue;
    }
    dueErrors.push({
      kind: 'error',
      id: err.id,
      err,
      sub: subMap[err.subjectId],
      ch: chMap[err.chapterId],
      topic: topMap[err.topicId],
      requeued: false
    });
  }

  const trackedWithR = eligibleTopics
    .map((x) => getRetrievability(x.topic.fsrs, now))
    .filter((v) => v !== null);
  const avgRetention = trackedWithR.length
    ? Math.round((trackedWithR.reduce((a, b) => a + b, 0) / trackedWithR.length) * 100)
    : null;

  return {
    eligibleTopics,
    dueTopics,
    dueErrors,
    lockedErrorCount,
    avgRetention
  };
}

async function gradeCurrentTopic(rating, state, showToast, render) {
  const q = state.reviewQueue;
  if (!q || !q.revealed) return;
  const current = q.items[q.index];
  if (!current || current.kind !== 'topic') return;

  const topic = await getOne('topics', current.id);
  if (topic) {
    const nextFsrs = scheduleFSRS(topic.fsrs, rating);
    topic.fsrs = nextFsrs;
    await putOne('topics', topic);

    const label = rating === 1 ? '10m re-test' : formatInterval(nextFsrs.intervalDays);
    showToast(`Scheduled next review: ${label}`);
    q.stats.topicsGraded++;

    if (rating === 1 && !current.requeued) {
      q.items.push({ ...current, topic, isNew: false, requeued: true });
      q.stats.requeued++;
    }
  }
  q.index++;
  q.revealed = false;
  render();
}

export async function renderReviewView(state, dom) {
  if (state.reviewQueue) {
    return renderActiveQueue(state, dom);
  }

  const cat = state.reviewCategory || 'all';
  const rType = state.reviewType || 'mixed';
  const pool = await gatherReviewPool(cat);

  const selectedDueCount = (rType === 'errors' ? 0 : pool.dueTopics.length)
    + (rType === 'topics' ? 0 : pool.dueErrors.length);

  dom.elBack.classList.add('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = 'Blind Review';
  dom.elSub.textContent = 'Offline FSRS-5 · Interleaved Recall';

  let html = `
    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${pool.dueTopics.length}</div>
        <div class="stat-label">Due Topics</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${pool.dueErrors.length}</div>
        <div class="stat-label">Due Errors</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${pool.avgRetention === null ? '—' : `${pool.avgRetention}%`}</div>
        <div class="stat-label">Avg Retention</div>
      </div>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${cat === 'all' ? 'active' : ''}" data-rev-cat="all">All</button>
      <button type="button" class="filter-pill ${cat === 'academics' ? 'active' : ''}" data-rev-cat="academics">Academics</button>
      <button type="button" class="filter-pill ${cat === 'personal' ? 'active' : ''}" data-rev-cat="personal">Personal</button>
    </div>

    <div class="pill-row">
      <button type="button" class="filter-pill ${rType === 'mixed' ? 'active' : ''}" data-rev-type="mixed">Mixed</button>
      <button type="button" class="filter-pill ${rType === 'topics' ? 'active' : ''}" data-rev-type="topics">Topics Only</button>
      <button type="button" class="filter-pill ${rType === 'errors' ? 'active' : ''}" data-rev-type="errors">Errors Only</button>
    </div>

    <div class="card" style="margin-bottom:14px;">
      <h3 class="card-title">Blind Interleaved Session</h3>
      <p class="card-meta" style="margin:6px 0 12px;">
        Cards are shuffled across subjects and chapters with headers hidden until you tap <strong>Reveal</strong>—forcing cold principle diagnosis instead of chapter guessing.
      </p>
      <div class="stack-btns">
        ${selectedDueCount > 0
          ? `<button type="button" class="btn btn-primary" data-rev-start="due">Start Blind Session (${selectedDueCount} Due)</button>`
          : `<button type="button" class="btn btn-locked" disabled>No Due Items in Filter</button>`
        }
        ${pool.eligibleTopics.length > 0 && rType !== 'errors'
          ? `<button type="button" class="btn" data-rev-start="ahead">Practice Ahead (${pool.eligibleTopics.length} Eligible Topic${pool.eligibleTopics.length === 1 ? '' : 's'})</button>`
          : ''
        }
      </div>
      ${pool.lockedErrorCount > 0
        ? `<p class="card-meta" style="margin:10px 0 0;">${pool.lockedErrorCount} error${pool.lockedErrorCount === 1 ? '' : 's'} at 1/2 clean waiting on the strict 24h lock.</p>`
        : ''
      }
    </div>
  `;

  if (pool.eligibleTopics.length === 0 && pool.dueErrors.length === 0) {
    html += `
      <div class="empty-state">
        <h2>Queue Not Ready Yet</h2>
        <p>Clear <strong>P1–P3</strong> on an academic topic (or check 1 milestone on a Custom track) to add it to FSRS spaced review, or log a trap in the <strong>Error Log</strong>.</p>
      </div>
    `;
    dom.elMain.innerHTML = html;
    return;
  }

  if (pool.eligibleTopics.length > 0) {
    const sorted = [...pool.eligibleTopics].sort((a, b) => (a.topic.fsrs?.due || 0) - (b.topic.fsrs?.due || 0));
    const preview = sorted.slice(0, 10);
    html += `<div class="section-label">FSRS Topic Schedule (${pool.eligibleTopics.length})</div><div class="card-list">`;
    for (const item of preview) {
      const card = item.topic.fsrs;
      const r = getRetrievability(card);
      const rText = r === null ? 'New' : `${Math.round(r * 100)}% R`;
      let statusBadge = '<span class="badge badge-warn">Due Now</span>';
      if (card && !item.isDue) {
        const daysLeft = Math.max(1, Math.ceil((card.due - Date.now()) / 86400000));
        statusBadge = `<span class="badge badge-success">In ${esc(formatInterval(daysLeft))}</span>`;
      } else if (item.isNew) {
        statusBadge = '<span class="badge badge-conceptual">New · Ready</span>';
      }
      html += `
        <div class="card card-clickable" data-rev-open-topic="${esc(item.topic.id)}" data-rev-sub="${esc(item.topic.subjectId)}" data-rev-ch="${esc(item.topic.chapterId)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(item.topic.name)}</h3>
              <p class="card-meta">${esc(item.sub?.name || '')} · ${esc(item.ch?.name || '')} · ${esc(rText)}${card ? ` · S=${card.stability}d · D=${card.difficulty}` : ''}</p>
            </div>
            ${statusBadge}
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  dom.elMain.innerHTML = html;
}

function renderActiveQueue(state, dom) {
  const q = state.reviewQueue;
  const total = q.items.length;

  dom.elBack.classList.add('hidden');
  dom.elAction.textContent = 'Quit';
  dom.elAction.classList.remove('hidden');
  dom.elAction.dataset.action = 'quit-review';

  if (q.index >= total) {
    dom.elTitle.textContent = 'Review Complete';
    dom.elSub.textContent = `${total} card${total === 1 ? '' : 's'} processed`;

    dom.elMain.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 class="card-title">Blind Session Complete</h3>
        <p class="card-meta" style="margin:6px 0 14px;">All FSRS-5 intervals and error states have been saved offline.</p>
        <div class="stats-strip" style="margin-bottom:14px;">
          <div class="stat-box">
            <div class="stat-value">${q.stats.topicsGraded}</div>
            <div class="stat-label">Topics Graded</div>
          </div>
          <div class="stat-box">
            <div class="stat-value">${q.stats.errorsClean}</div>
            <div class="stat-label">Clean Solves</div>
          </div>
          <div class="stat-box">
            <div class="stat-value">${q.stats.errorsRetired}</div>
            <div class="stat-label">Retired (2/2)</div>
          </div>
        </div>
        ${q.stats.relapses > 0 ? `<p class="card-meta" style="margin:0 0 12px;">Relapses reset to 0/2: <strong>${q.stats.relapses}</strong></p>` : ''}
        <button type="button" class="btn btn-primary" data-rev-finish="1">Back to Review Hub</button>
      </div>
    `;
    return;
  }

  const item = q.items[q.index];
  const pct = Math.round((q.index / total) * 100);
  dom.elTitle.textContent = `Blind Card ${q.index + 1} of ${total}`;
  dom.elSub.textContent = q.isPracticeAhead ? 'Practice Ahead Mode' : 'Interleaved Due Queue';

  let html = `
    <div class="progress-track" style="margin-bottom:14px;">
      <div class="progress-fill ${pct === 100 ? 'complete' : ''}" style="width:${pct}%"></div>
    </div>
  `;

  if (item.kind === 'topic') {
    const meta = getNoteMeta(item.sub?.mode);
    const notes = item.topic.notes || {};
    const photos = Array.isArray(item.topic.notePhotos) ? item.topic.notePhotos : [];
    const sheetText = (item.ch?.triggerSheet || '').trim();
    const sheetPhotos = Array.isArray(item.ch?.sheetPhotos) ? item.ch.sheetPhotos : [];
    const prev = previewIntervals(item.topic.fsrs);
    const r = getRetrievability(item.topic.fsrs);

    html += `
      <div class="card review-card">
        <div class="card-top" style="margin-bottom:10px;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="badge badge-conceptual">TOPIC RECALL</span>
            ${item.requeued ? '<span class="badge badge-warn">RE-TEST</span>' : item.isNew ? '<span class="badge">NEW</span>' : ''}
          </div>
          ${q.revealed && r !== null ? `<span class="badge">${Math.round(r * 100)}% R</span>` : ''}
        </div>

        <h2 class="review-prompt-title">${esc(item.topic.name)}</h2>

        ${!q.revealed ? `
          <div class="blind-mask-box">
            Subject, chapter, and notes are hidden.<br/>
            Recall from blank memory: core skeleton, validity boundaries, and key invariant triggers.
          </div>
          <button type="button" class="btn btn-primary" data-rev-reveal="1" style="margin-top:14px;">Reveal Context & Notes</button>
          <div class="kbd-hint">Desktop shortcut: Space to reveal · 1–4 to grade</div>
        ` : `
          <div class="review-context-pill">
            <strong>${esc(item.sub?.name || 'Subject')}</strong> · ${esc(item.ch?.name || 'Chapter')}
          </div>

          <div class="notes-preview-list" style="margin-top:12px;">
            ${notes.skeleton?.trim() ? `<div class="note-chip"><span class="err-label">${esc(meta.sLabel)}</span><div class="note-chip-text expanded">${esc(notes.skeleton.trim())}</div></div>` : ''}
            ${notes.boundaries?.trim() ? `<div class="note-chip"><span class="err-label">${esc(meta.bLabel)}</span><div class="note-chip-text expanded">${esc(notes.boundaries.trim())}</div></div>` : ''}
            ${notes.triggers?.trim() ? `<div class="note-chip"><span class="err-label">${esc(meta.tLabel)}</span><div class="note-chip-text expanded">${esc(notes.triggers.trim())}</div></div>` : ''}
            ${!notes.skeleton?.trim() && !notes.boundaries?.trim() && !notes.triggers?.trim()
              ? `<div class="card-meta" style="margin:0;">No Layer 1 notes saved on this topic yet.</div>`
              : ''
            }
          </div>

          ${photos.length ? `
            <div class="note-photo-grid" style="margin-top:10px;">
              ${photos.map((src) => `<img class="note-thumb" src="${src}" alt="Note photo" data-toggle-thumb="1" />`).join('')}
            </div>
          ` : ''}

          ${sheetText || sheetPhotos.length ? `
            <details class="review-details" style="margin-top:10px;">
              <summary>Layer 2: Chapter Trigger Sheet (${esc(item.ch?.name || 'Chapter')})</summary>
              ${sheetText ? `<div class="note-chip-text expanded" style="margin-top:8px;">${esc(sheetText)}</div>` : ''}
              ${sheetPhotos.length ? `
                <div class="note-photo-grid" style="margin-top:8px;">
                  ${sheetPhotos.map((src) => `<img class="note-thumb" src="${src}" alt="Trigger sheet photo" data-toggle-thumb="1" />`).join('')}
                </div>
              ` : ''}
            </details>
          ` : ''}

          <div class="err-label" style="margin:14px 0 8px;">Grade Your Recall (FSRS-5)</div>
          <div class="fsrs-btn-grid">
            <button type="button" class="btn fsrs-btn fsrs-again" data-rev-rate="1">Again<span>${esc(prev[1])}</span></button>
            <button type="button" class="btn fsrs-btn fsrs-hard" data-rev-rate="2">Hard<span>${esc(prev[2])}</span></button>
            <button type="button" class="btn fsrs-btn fsrs-good" data-rev-rate="3">Good<span>${esc(prev[3])}</span></button>
            <button type="button" class="btn fsrs-btn fsrs-easy" data-rev-rate="4">Easy<span>${esc(prev[4])}</span></button>
          </div>
          <div class="kbd-hint">Keys: 1 Again · 2 Hard · 3 Good · 4 Easy</div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px;">
            <button type="button" class="btn-ghost-sm" data-rev-open-topic="${esc(item.topic.id)}" data-rev-sub="${esc(item.topic.subjectId)}" data-rev-ch="${esc(item.topic.chapterId)}">Open Topic</button>
            <button type="button" class="btn-ghost-sm" data-rev-skip="1">Skip</button>
          </div>
        `}
      </div>
    `;
  } else {
    const err = item.err;
    const cd = getErrorCooldown(err);
    const hasPrompt = !!(err.question?.trim() || err.imageData);
    const cleanLabel = (err.cleanSolves || 0) === 1 ? 'Retire (2nd Clean)' : 'Log 1st Clean';

    html += `
      <div class="card review-card">
        <div class="card-top" style="margin-bottom:10px;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="badge badge-danger">ERROR TRAP</span>
            <span class="badge badge-warn">${err.cleanSolves || 0}/2 Clean</span>
            ${(err.relapseCount || 0) > 0 ? `<span class="badge badge-danger">${err.relapseCount} Relapse${err.relapseCount === 1 ? '' : 's'}</span>` : ''}
          </div>
        </div>

        ${hasPrompt ? `
          ${err.question ? `<div class="err-block"><div class="err-label">Question / Source</div><div class="err-text">${esc(err.question)}</div></div>` : ''}
          ${err.imageData ? `<img class="err-thumb" src="${err.imageData}" alt="Error photo" data-toggle-thumb="1" />` : ''}
        ` : `
          <div class="err-block">
            <div class="err-label">Trap / What Fooled You</div>
            <div class="err-text">${esc(err.trap)}</div>
          </div>
        `}

        ${!q.revealed ? `
          <div class="blind-mask-box" style="margin-top:12px;">
            Subject, chapter, topic, and fix are hidden.<br/>
            Diagnose the principle and solve it cold before revealing.
          </div>
          <button type="button" class="btn btn-primary" data-rev-reveal="1" style="margin-top:14px;">Reveal Diagnosis & Fix</button>
          <div class="kbd-hint">Desktop shortcut: Space to reveal</div>
        ` : `
          <div class="review-context-pill" style="margin-top:12px;">
            <strong>${esc(item.sub?.name || 'Subject')}</strong> · ${esc(item.ch?.name || 'Chapter')} · ${esc(item.topic?.name || 'Topic')}
          </div>
          <div style="margin-top:8px;">
            <span class="badge">${esc(err.tag || 'Conceptual Gap')}</span>
          </div>

          ${hasPrompt ? `<div class="err-block" style="margin-top:10px;"><div class="err-label">Trap / What Fooled You</div><div class="err-text">${esc(err.trap)}</div></div>` : ''}
          ${err.fix ? `<div class="err-block"><div class="err-label">Breakthrough / Fix</div><div class="fix-hidden-box" style="margin-top:4px;">${esc(err.fix)}</div></div>` : ''}

          <div class="err-actions-row" style="margin-top:14px;">
            ${cd.locked
              ? `<button type="button" class="btn btn-locked" data-locked-msg="${esc(cd.reason)}">${esc(cd.label)}</button>`
              : `<button type="button" class="btn btn-primary" data-rev-err-clean="${esc(err.id)}">${cleanLabel}</button>`
            }
            <button type="button" class="btn btn-danger" data-rev-err-relapse="${esc(err.id)}">Missed Again</button>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px;">
            ${item.topic ? `<button type="button" class="btn-ghost-sm" data-rev-open-topic="${esc(item.topic.id)}" data-rev-sub="${esc(item.topic.subjectId)}" data-rev-ch="${esc(item.topic.chapterId)}">Open Topic</button>` : '<span></span>'}
            <button type="button" class="btn-ghost-sm" data-rev-skip="1">Skip</button>
          </div>
        `}
      </div>
    `;
  }

  dom.elMain.innerHTML = html;
}

export async function handleReviewKeydown(e, state, showToast, render) {
  if (state.tab !== 'review' || !state.reviewQueue || state.activeSession) return;
  const q = state.reviewQueue;
  if (q.index >= q.items.length) return;

  const tag = (e.target?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;

  if (!q.revealed && (e.code === 'Space' || e.key === 'Enter')) {
    e.preventDefault();
    q.revealed = true;
    render();
    return;
  }

  const current = q.items[q.index];
  if (q.revealed && current?.kind === 'topic' && ['1', '2', '3', '4'].includes(e.key)) {
    e.preventDefault();
    await gradeCurrentTopic(Number(e.key), state, showToast, render);
  }
}

export async function handleReviewClick(e, state, showToast, render) {
  const catBtn = e.target.closest('[data-rev-cat]');
  if (catBtn) {
    state.reviewCategory = catBtn.dataset.revCat;
    render();
    return true;
  }

  const typeBtn = e.target.closest('[data-rev-type]');
  if (typeBtn) {
    state.reviewType = typeBtn.dataset.revType;
    render();
    return true;
  }

  const openTop = e.target.closest('[data-rev-open-topic]');
  if (openTop) {
    state.reviewQueue = null;
    state.tab = 'syllabus';
    state.subjectId = openTop.dataset.revSub;
    state.chapterId = openTop.dataset.revCh;
    state.topicId = openTop.dataset.revOpenTopic;
    render();
    return true;
  }

  const startBtn = e.target.closest('[data-rev-start]');
  if (startBtn) {
    const mode = startBtn.dataset.revStart;
    const cat = state.reviewCategory || 'all';
    const rType = state.reviewType || 'mixed';
    const pool = await gatherReviewPool(cat);

    let items = [];
    if (mode === 'ahead') {
      items = shuffle(pool.eligibleTopics);
    } else {
      if (rType !== 'errors') items.push(...pool.dueTopics);
      if (rType !== 'topics') items.push(...pool.dueErrors);
      items = shuffle(items);
    }

    if (!items.length) {
      showToast('Nothing due in this filter right now.');
      return true;
    }

    state.reviewQueue = {
      items,
      index: 0,
      revealed: false,
      isPracticeAhead: mode === 'ahead',
      stats: { topicsGraded: 0, errorsClean: 0, errorsRetired: 0, relapses: 0, requeued: 0 }
    };
    render();
    return true;
  }

  if (e.target.closest('[data-rev-finish]')) {
    state.reviewQueue = null;
    render();
    return true;
  }

  const q = state.reviewQueue;
  if (!q) return false;

  const thumb = e.target.closest('[data-toggle-thumb]');
  if (thumb) {
    thumb.classList.toggle('expanded');
    return true;
  }

  if (e.target.closest('[data-rev-reveal]')) {
    q.revealed = true;
    render();
    return true;
  }

  if (e.target.closest('[data-rev-skip]')) {
    q.index++;
    q.revealed = false;
    render();
    return true;
  }

  const rateBtn = e.target.closest('[data-rev-rate]');
  if (rateBtn) {
    await gradeCurrentTopic(Number(rateBtn.dataset.revRate), state, showToast, render);
    return true;
  }

  const cleanBtn = e.target.closest('[data-rev-err-clean]');
  if (cleanBtn) {
    const errId = cleanBtn.dataset.revErrClean;
    const before = await getOne('errors', errId);
    const wasOne = (before?.cleanSolves || 0) === 1;
    const ok = await applyErrorAction(errId, 'clean', showToast);
    if (ok) {
      q.stats.errorsClean++;
      if (wasOne) q.stats.errorsRetired++;
      q.index++;
      q.revealed = false;
      render();
    }
    return true;
  }

  const relapseBtn = e.target.closest('[data-rev-err-relapse]');
  if (relapseBtn) {
    const ok = await applyErrorAction(relapseBtn.dataset.revErrRelapse, 'relapse', showToast);
    if (ok) {
      q.stats.relapses++;
      q.index++;
      q.revealed = false;
      render();
    }
    return true;
  }

  return false;
}
