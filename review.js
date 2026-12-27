import { getAll, getOne, putOne } from './db.js';
import { getTopicEvaluation } from './pillars.js';
import { getErrorCooldown, applyErrorAction } from './errors.js';
import { getNoteMeta } from './notes.js';
import { scheduleFSRS, previewIntervals, getRetrievability, isCardDue, formatInterval } from './fsrs.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function esc(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function truncate(str = '', max = 76) {
  const clean = String(str).replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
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

function countByReviewType(tCount, eCount, rType) {
  if (rType === 'topics') return tCount;
  if (rType === 'errors') return eCount;
  return tCount + eCount;
}

function formatDueStatus(card, now = Date.now()) {
  if (!card) {
    return { text: 'New · Ready', cls: 'badge-conceptual', priority: 2, sortDue: 0, isRetestSoon: false };
  }
  const remMs = (card.due || 0) - now;
  if (remMs <= 0) {
    return card.intervalDays === 0
      ? { text: 'Re-test Due', cls: 'badge-danger', priority: 0, sortDue: card.due || 0, isRetestSoon: false }
      : { text: 'Due Now', cls: 'badge-warn', priority: 0, sortDue: card.due || 0, isRetestSoon: false };
  }
  if (remMs < 60 * 60 * 1000) {
    const mins = Math.max(1, Math.ceil(remMs / 60000));
    if (mins >= 60) {
      return { text: 'In 1h', cls: 'badge-warn', priority: 3, sortDue: card.due, isRetestSoon: false };
    }
    const prefix = card.intervalDays === 0 ? 'Re-test in' : 'In';
    return { text: `${prefix} ${mins}m`, cls: 'badge-danger', priority: 1, sortDue: card.due, isRetestSoon: true };
  }
  if (remMs < DAY_MS) {
    const hrs = Math.floor(remMs / 3600000);
    const mins = Math.ceil((remMs % 3600000) / 60000);
    if (mins === 60) {
      if (hrs + 1 >= 24) {
        return { text: 'In 1d', cls: 'badge-success', priority: 4, sortDue: card.due, isRetestSoon: false };
      }
      return { text: `In ${hrs + 1}h`, cls: 'badge-warn', priority: 3, sortDue: card.due, isRetestSoon: false };
    }
    const label = hrs > 0 && mins > 0 ? `${hrs}h ${mins}m` : `${Math.max(1, hrs)}h`;
    return { text: `In ${label}`, cls: 'badge-warn', priority: 3, sortDue: card.due, isRetestSoon: false };
  }
  const daysLeft = Math.max(1, Math.round(remMs / DAY_MS));
  return { text: `In ${formatInterval(daysLeft)}`, cls: 'badge-success', priority: 4, sortDue: card.due, isRetestSoon: false };
}

async function gatherReviewPool(categoryFilter = 'all', subjectFilter = 'all', chapterFilter = 'all') {
  const [subjects, chapters, topics, errors] = await Promise.all([
    getAll('subjects'),
    getAll('chapters'),
    getAll('topics'),
    getAll('errors')
  ]);

  const subMap = Object.fromEntries(subjects.map((s) => [s.id, s]));
  const chMap = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const topMap = Object.fromEntries(topics.map((t) => [t.id, t]));

  const catSubs = subjects.filter((s) => categoryFilter === 'all' || subjectCategory(s) === categoryFilter);
  const catSubIds = new Set(catSubs.map((s) => s.id));

  const effectiveSub = (subjectFilter !== 'all' && catSubIds.has(subjectFilter)) ? subjectFilter : 'all';
  const subChapters = effectiveSub === 'all'
    ? []
    : chapters.filter((c) => c.subjectId === effectiveSub);
  const subChapterIds = new Set(subChapters.map((c) => c.id));
  const effectiveCh = (effectiveSub !== 'all' && chapterFilter !== 'all' && subChapterIds.has(chapterFilter))
    ? chapterFilter
    : 'all';

  const errCountsByTopic = {};
  for (const e of errors) {
    if (!e.archived) errCountsByTopic[e.topicId] = (errCountsByTopic[e.topicId] || 0) + 1;
  }

  const now = Date.now();
  const subDueCounts = {};
  const chDueCounts = {};
  let catTotalDueTopics = 0;
  let catTotalDueErrors = 0;
  let subTotalDueTopics = 0;
  let subTotalDueErrors = 0;

  const ensureCount = (map, key) => {
    if (!map[key]) map[key] = { topics: 0, errors: 0 };
    return map[key];
  };

  const eligibleTopics = [];
  const dueTopics = [];
  let retestSoonCount = 0;

  for (const t of topics) {
    if (!catSubIds.has(t.subjectId)) continue;
    const sub = subMap[t.subjectId];
    if (!sub) continue;
    const ev = getTopicEvaluation(t, sub.mode, errCountsByTopic[t.id] || 0);
    if (!isTopicEligible(t, sub, ev)) continue;

    const dueNow = isCardDue(t.fsrs, now);
    if (dueNow) {
      catTotalDueTopics++;
      ensureCount(subDueCounts, t.subjectId).topics++;
      if (effectiveSub !== 'all' && t.subjectId === effectiveSub) {
        subTotalDueTopics++;
        ensureCount(chDueCounts, t.chapterId).topics++;
      }
    }

    if (effectiveSub !== 'all' && t.subjectId !== effectiveSub) continue;
    if (effectiveCh !== 'all' && t.chapterId !== effectiveCh) continue;

    const status = formatDueStatus(t.fsrs, now);
    if (status.isRetestSoon) retestSoonCount++;

    const item = {
      kind: 'topic',
      id: t.id,
      topic: t,
      sub,
      ch: chMap[t.chapterId],
      ev,
      status,
      isNew: !t.fsrs,
      isDue: dueNow,
      requeued: false
    };
    eligibleTopics.push(item);
    if (item.isDue) dueTopics.push(item);
  }

  const dueErrors = [];
  const lockedErrors = [];

  for (const err of errors) {
    if (err.archived || !catSubIds.has(err.subjectId)) continue;
    const cd = getErrorCooldown(err);

    if (!cd.locked) {
      catTotalDueErrors++;
      ensureCount(subDueCounts, err.subjectId).errors++;
      if (effectiveSub !== 'all' && err.subjectId === effectiveSub) {
        subTotalDueErrors++;
        ensureCount(chDueCounts, err.chapterId).errors++;
      }
    }

    if (effectiveSub !== 'all' && err.subjectId !== effectiveSub) continue;
    if (effectiveCh !== 'all' && err.chapterId !== effectiveCh) continue;

    const entry = {
      kind: 'error',
      id: err.id,
      err,
      sub: subMap[err.subjectId],
      ch: chMap[err.chapterId],
      topic: topMap[err.topicId],
      cd,
      unlockAt: (err.lastCleanAt || err.lastSolvedAt || 0) + DAY_MS,
      requeued: false
    };
    if (cd.locked) lockedErrors.push(entry);
    else dueErrors.push(entry);
  }

  dueErrors.sort((a, b) => (b.err.relapseCount || 0) - (a.err.relapseCount || 0) || (b.err.createdAt || 0) - (a.err.createdAt || 0));
  lockedErrors.sort((a, b) => a.unlockAt - b.unlockAt);

  const trackedWithR = eligibleTopics
    .map((x) => getRetrievability(x.topic.fsrs, now))
    .filter((v) => v !== null);
  const avgRetention = trackedWithR.length
    ? Math.round((trackedWithR.reduce((a, b) => a + b, 0) / trackedWithR.length) * 100)
    : null;

  const activeSubject = effectiveSub === 'all' ? null : subMap[effectiveSub] || null;
  const activeChapter = effectiveCh === 'all' ? null : chMap[effectiveCh] || null;
  const scopeLabel = activeChapter
    ? `${activeSubject?.name || 'Subject'} · ${activeChapter.name}`
    : activeSubject
      ? activeSubject.name
      : '';

  return {
    catSubs,
    subChapters,
    effectiveSub,
    effectiveCh,
    activeSubject,
    activeChapter,
    scopeLabel,
    subDueCounts,
    chDueCounts,
    catTotalDueTopics,
    catTotalDueErrors,
    subTotalDueTopics,
    subTotalDueErrors,
    eligibleTopics,
    dueTopics,
    retestSoonCount,
    dueErrors,
    lockedErrors,
    lockedErrorCount: lockedErrors.length,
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
  const pool = await gatherReviewPool(
    cat,
    state.reviewSubjectFilter || 'all',
    state.reviewChapterFilter || 'all'
  );

  state.reviewSubjectFilter = pool.effectiveSub;
  state.reviewChapterFilter = pool.effectiveCh;

  const isScoped = pool.effectiveSub !== 'all';
  const tDue = pool.dueTopics.length;
  const eDue = pool.dueErrors.length;
  const selectedDueCount = countByReviewType(tDue, eDue, rType);

  let cardTitle = isScoped ? `${pool.scopeLabel} · Mixed Review` : 'Mixed Interleaved Review';
  let cardDesc = isScoped
    ? `Shuffles due topics and active error traps inside ${pool.scopeLabel} with notes and fixes hidden until you tap Reveal.`
    : 'Shuffles due topics and active error traps across subjects with headers hidden until you tap Reveal—forcing cold diagnosis instead of chapter guessing.';
  let startBtnLabel = `Start Mixed Review (${tDue} Topic${tDue === 1 ? '' : 's'} + ${eDue} Error${eDue === 1 ? '' : 's'})`;

  if (rType === 'topics') {
    cardTitle = isScoped ? `${pool.scopeLabel} · Topic Recall` : 'Topic Recall Session';
    cardDesc = isScoped
      ? `Tests due topics inside ${pool.scopeLabel} with notes hidden until Reveal. Grade recall with FSRS-5.`
      : 'Tests due topics across subjects with subject, chapter, and notes hidden until you tap Reveal. Grade recall with FSRS-5.';
    startBtnLabel = `Start Topic Recall (${tDue} Due)`;
  } else if (rType === 'errors') {
    cardTitle = isScoped ? `${pool.scopeLabel} · Error Drill` : 'Error Trap Drill';
    cardDesc = isScoped
      ? `Tests active Error Log traps inside ${pool.scopeLabel} with fixes hidden so you re-solve them cold.`
      : 'Tests active Error Log traps across subjects with subject, topic, and fix hidden so you re-solve them cold.';
    startBtnLabel = `Start Error Drills (${eDue} Due)`;
  }

  dom.elBack.classList.add('hidden');
  dom.elAction.classList.add('hidden');
  dom.elTitle.textContent = 'Blind Review';
  dom.elSub.textContent = isScoped ? `Scope: ${pool.scopeLabel}` : 'Offline FSRS-5 · Interleaved Recall';

  const allSubsDue = countByReviewType(pool.catTotalDueTopics, pool.catTotalDueErrors, rType);
  const allChsDue = countByReviewType(pool.subTotalDueTopics, pool.subTotalDueErrors, rType);

  let html = `
    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-value">${tDue}</div>
        <div class="stat-label">Due Topics</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${eDue}</div>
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
      <button type="button" class="filter-pill ${rType === 'mixed' ? 'active' : ''}" data-rev-type="mixed">Mixed (${tDue + eDue})</button>
      <button type="button" class="filter-pill ${rType === 'topics' ? 'active' : ''}" data-rev-type="topics">Topics Only (${tDue})</button>
      <button type="button" class="filter-pill ${rType === 'errors' ? 'active' : ''}" data-rev-type="errors">Errors Only (${eDue})</button>
    </div>

    ${pool.catSubs.length > 0 ? `
      <div class="field" style="margin-bottom:10px;">
        <select id="rev-subject-filter" class="select">
          <option value="all" ${pool.effectiveSub === 'all' ? 'selected' : ''}>All Subjects (${allSubsDue} due)</option>
          ${pool.catSubs.map((s) => {
            const c = pool.subDueCounts[s.id] || { topics: 0, errors: 0 };
            const cnt = countByReviewType(c.topics, c.errors, rType);
            return `<option value="${esc(s.id)}" ${pool.effectiveSub === s.id ? 'selected' : ''}>${esc(s.name)} (${cnt} due)</option>`;
          }).join('')}
        </select>
      </div>
    ` : ''}

    ${pool.effectiveSub !== 'all' && pool.subChapters.length > 0 ? `
      <div class="field" style="margin-bottom:12px;">
        <select id="rev-chapter-filter" class="select">
          <option value="all" ${pool.effectiveCh === 'all' ? 'selected' : ''}>All Chapters in ${esc(pool.activeSubject?.name || 'Subject')} (${allChsDue} due)</option>
          ${pool.subChapters.map((ch) => {
            const c = pool.chDueCounts[ch.id] || { topics: 0, errors: 0 };
            const cnt = countByReviewType(c.topics, c.errors, rType);
            return `<option value="${esc(ch.id)}" ${pool.effectiveCh === ch.id ? 'selected' : ''}>${esc(ch.name)} (${cnt} due)</option>`;
          }).join('')}
        </select>
      </div>
    ` : ''}

    <div class="card" style="margin-bottom:14px;">
      <div class="card-top" style="margin-bottom:4px;">
        <h3 class="card-title">${esc(cardTitle)}</h3>
        ${isScoped ? '<button type="button" class="btn-ghost-sm" data-rev-clear-scope="1">Show All</button>' : ''}
      </div>
      <p class="card-meta" style="margin:6px 0 12px;">${esc(cardDesc)}</p>
      <div class="stack-btns">
        ${selectedDueCount > 0
          ? `<button type="button" class="btn btn-primary" data-rev-start="due">${esc(startBtnLabel)}</button>`
          : `<button type="button" class="btn btn-locked" disabled>No Due Items in Filter</button>`
        }
        ${pool.eligibleTopics.length > 0 && rType !== 'errors'
          ? `<button type="button" class="btn" data-rev-start="ahead">Practice Ahead (${pool.eligibleTopics.length} Eligible Topic${pool.eligibleTopics.length === 1 ? '' : 's'})</button>`
          : ''
        }
      </div>
      ${pool.retestSoonCount > 0 && rType !== 'errors'
        ? `<p class="card-meta" style="margin:10px 0 0;">${pool.retestSoonCount} topic${pool.retestSoonCount === 1 ? '' : 's'} in short re-test countdown — pinned at the top of the schedule below.</p>`
        : ''
      }
      ${pool.lockedErrorCount > 0 && rType !== 'topics'
        ? `<p class="card-meta" style="margin:8px 0 0;">${pool.lockedErrorCount} error${pool.lockedErrorCount === 1 ? '' : 's'} at 1/2 clean waiting on the strict 24h lock.</p>`
        : ''
      }
    </div>
  `;

  const showTopics = rType !== 'errors';
  const showErrors = rType !== 'topics';
  const hasAnyTopics = pool.eligibleTopics.length > 0;
  const hasAnyErrors = pool.dueErrors.length > 0 || pool.lockedErrors.length > 0;

  if ((showTopics && !hasAnyTopics && !showErrors)
    || (showErrors && !hasAnyErrors && !showTopics)
    || (showTopics && showErrors && !hasAnyTopics && !hasAnyErrors)) {
    const scopeHint = isScoped ? ` in ${pool.scopeLabel}` : '';
    const emptyMsg = rType === 'errors'
      ? `No active error traps${scopeHint}. Log a trap in the Error Log whenever a question catches you off guard.`
      : rType === 'topics'
        ? `No FSRS-ready topics${scopeHint} yet. Clear P1–P3 on an academic topic (or check 1 milestone on a Custom track) to add it here.`
        : `Nothing ready for review${scopeHint} yet. Clear P1–P3 on a topic or log a trap in the Error Log.`;
    html += `
      <div class="empty-state">
        <h2>Nothing Here Yet</h2>
        <p>${esc(emptyMsg)}</p>
      </div>
    `;
    dom.elMain.innerHTML = html;
    return;
  }

  if (showTopics && hasAnyTopics) {
    const sorted = [...pool.eligibleTopics].sort((a, b) => {
      if (a.status.priority !== b.status.priority) return a.status.priority - b.status.priority;
      return a.status.sortDue - b.status.sortDue;
    });
    const list = isScoped ? sorted : sorted.slice(0, 20);
    html += `<div class="section-label">FSRS Topic Schedule (${pool.eligibleTopics.length})</div><div class="card-list">`;
    for (const item of list) {
      const card = item.topic.fsrs;
      const r = getRetrievability(card);
      const rText = r === null ? 'New' : `${Math.round(r * 100)}% R`;
      const pathMeta = pool.effectiveCh !== 'all'
        ? `${rText}${card ? ` · S=${card.stability}d · D=${card.difficulty}` : ''}`
        : pool.effectiveSub !== 'all'
          ? `${item.ch?.name || ''} · ${rText}${card ? ` · S=${card.stability}d · D=${card.difficulty}` : ''}`
          : `${item.sub?.name || ''} · ${item.ch?.name || ''} · ${rText}${card ? ` · S=${card.stability}d · D=${card.difficulty}` : ''}`;

      html += `
        <div class="card card-clickable" data-rev-open-topic="${esc(item.topic.id)}" data-rev-sub="${esc(item.topic.subjectId)}" data-rev-ch="${esc(item.topic.chapterId)}">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(item.topic.name)}</h3>
              <p class="card-meta">${esc(pathMeta)}</p>
            </div>
            <span class="badge ${esc(item.status.cls)}">${esc(item.status.text)}</span>
          </div>
        </div>
      `;
    }
    html += `</div>`;
  }

  if (showErrors && hasAnyErrors) {
    const allErrors = [...pool.dueErrors, ...pool.lockedErrors];
    const listErrs = isScoped ? allErrors : allErrors.slice(0, 20);
    html += `
      <div class="section-label">Upcoming Error Traps (${pool.dueErrors.length} Due · ${pool.lockedErrors.length} Locked)</div>
      <div class="card-list">
    `;
    for (const item of listErrs) {
      const err = item.err;
      const titleText = truncate(err.question || err.trap, 78);
      const isLocked = item.cd.locked;
      const waitShort = item.cd.label.replace(' (24h Lock)', '');
      const relapseText = (err.relapseCount || 0) > 0
        ? ` · ${err.relapseCount} relapse${err.relapseCount === 1 ? '' : 's'}`
        : '';
      const errPath = pool.effectiveCh !== 'all'
        ? `${item.topic?.name || 'Topic'}`
        : pool.effectiveSub !== 'all'
          ? `${item.ch?.name || 'Chapter'} · ${item.topic?.name || 'Topic'}`
          : `${item.sub?.name || 'Subject'} · ${item.topic?.name || 'Topic'}`;

      html += `
        <div class="card ${item.topic ? 'card-clickable' : ''}" ${item.topic ? `data-rev-open-topic="${esc(item.topic.id)}" data-rev-sub="${esc(item.topic.subjectId)}" data-rev-ch="${esc(item.topic.chapterId)}"` : ''}>
          <div class="card-top">
            <div style="min-width:0;">
              <h3 class="card-title">${esc(titleText)}</h3>
              <p class="card-meta">${esc(errPath)} · ${err.cleanSolves || 0}/2 Clean${esc(relapseText)}</p>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-shrink:0;">
              ${isLocked
                ? `<span class="badge" data-locked-msg="${esc(item.cd.reason)}">${esc(waitShort)}</span>`
                : `<span class="badge badge-warn">Due Now</span><button type="button" class="btn-ghost-sm" data-rev-single-err="${esc(err.id)}">Drill</button>`
              }
            </div>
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
  const modeSub = q.isPracticeAhead ? 'Practice Ahead' : 'Due Queue';
  dom.elSub.textContent = q.scopeLabel ? `${modeSub} · ${q.scopeLabel}` : (q.isPracticeAhead ? 'Practice Ahead Mode' : 'Interleaved Due Queue');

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

export function handleReviewChange(e, state, render) {
  if (e.target.id === 'rev-subject-filter') {
    state.reviewSubjectFilter = e.target.value;
    state.reviewChapterFilter = 'all';
    render();
    return true;
  }
  if (e.target.id === 'rev-chapter-filter') {
    state.reviewChapterFilter = e.target.value;
    render();
    return true;
  }
  return false;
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
    state.reviewSubjectFilter = 'all';
    state.reviewChapterFilter = 'all';
    render();
    return true;
  }

  const typeBtn = e.target.closest('[data-rev-type]');
  if (typeBtn) {
    state.reviewType = typeBtn.dataset.revType;
    render();
    return true;
  }

  if (e.target.closest('[data-rev-clear-scope]')) {
    state.reviewSubjectFilter = 'all';
    state.reviewChapterFilter = 'all';
    render();
    return true;
  }

  if (e.target.closest('[data-locked-msg]')) {
    return false;
  }

  const singleErrBtn = e.target.closest('[data-rev-single-err]');
  if (singleErrBtn) {
    const err = await getOne('errors', singleErrBtn.dataset.revSingleErr);
    if (!err || err.archived) {
      showToast('This error is already retired.');
      render();
      return true;
    }
    const cd = getErrorCooldown(err);
    if (cd.locked) {
      showToast(cd.reason);
      return true;
    }
    const [sub, ch, topic] = await Promise.all([
      getOne('subjects', err.subjectId),
      getOne('chapters', err.chapterId),
      getOne('topics', err.topicId)
    ]);
    state.reviewQueue = {
      items: [{ kind: 'error', id: err.id, err, sub, ch, topic, requeued: false }],
      index: 0,
      revealed: false,
      isPracticeAhead: false,
      scopeLabel: sub ? `${sub.name}${ch ? ` · ${ch.name}` : ''}` : '',
      stats: { topicsGraded: 0, errorsClean: 0, errorsRetired: 0, relapses: 0, requeued: 0 }
    };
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
    const pool = await gatherReviewPool(
      cat,
      state.reviewSubjectFilter || 'all',
      state.reviewChapterFilter || 'all'
    );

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
      scopeLabel: pool.scopeLabel,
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
