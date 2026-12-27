const DAY_MS = 24 * 60 * 60 * 1000;
const RELEARN_MS = 10 * 60 * 1000;
const DECAY = -0.5;
const FACTOR = 19 / 81;
const DEFAULT_RETENTION = 0.9;

// FSRS-5 default parameter vector (w3 tuned to 10d for full syllabus topics)
const W = [
  0.40255, 1.18385, 3.173, 10.0,
  7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698,
  0.2315, 2.9898,
  0.51655, 0.6621
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round2(val) {
  return Math.round(val * 100) / 100;
}

function initDifficulty(g) {
  return clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
}

function nextDifficulty(prevD, g) {
  const deltaD = -W[6] * (g - 3);
  const damped = prevD + deltaD * ((10 - prevD) / 9);
  return clamp(W[7] * initDifficulty(4) + (1 - W[7]) * damped, 1, 10);
}

function intervalFromStability(stability, targetRetention = DEFAULT_RETENTION) {
  const s = Math.max(0.1, stability);
  const r = clamp(targetRetention, 0.7, 0.98);
  return (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
}

function computeRecallStability(prevS, nextD, r, g, sameDay) {
  if (sameDay) {
    return clamp(prevS * Math.exp(W[17] * (g - 3 + W[18])), 0.2, 36500);
  }
  const hardPenalty = g === 2 ? W[15] : 1;
  const easyBonus = g === 4 ? W[16] : 1;
  const growth = Math.exp(W[8])
    * (11 - nextD)
    * Math.pow(prevS, -W[9])
    * (Math.exp(W[10] * (1 - r)) - 1)
    * hardPenalty
    * easyBonus;
  return clamp(prevS * (1 + Math.max(0, growth)), 0.4, 36500);
}

function computeLapseStability(prevS, nextD, r, sameDay) {
  if (sameDay) {
    return clamp(Math.min(prevS, prevS * Math.exp(W[17] * (1 - 3 + W[18]))), 0.2, 36500);
  }
  const lapseS = W[11]
    * Math.pow(nextD, -W[12])
    * (Math.pow(prevS + 1, W[13]) - 1)
    * Math.exp(W[14] * (1 - r));
  return clamp(Math.min(prevS, lapseS), 0.2, 36500);
}

export function getRetrievability(card, now = Date.now()) {
  if (!card || !card.stability || !card.lastReview) return null;
  const elapsedDays = Math.max(0, (now - card.lastReview) / DAY_MS);
  return clamp(Math.pow(1 + FACTOR * (elapsedDays / card.stability), DECAY), 0, 1);
}

export function isCardDue(card, now = Date.now()) {
  if (!card) return true;
  return (card.due || 0) <= now;
}

export function formatInterval(days, isRelearn = false) {
  if (isRelearn || days <= 0) return '10m';
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${round2(days / 30).toFixed(1).replace(/\.0$/, '')}mo`;
  return `${round2(days / 365).toFixed(1).replace(/\.0$/, '')}y`;
}

export function scheduleFSRS(currentCard, rating, now = Date.now(), targetRetention = DEFAULT_RETENTION) {
  const g = clamp(Math.round(rating), 1, 4);

  if (!currentCard || !currentCard.reps) {
    const s = W[g - 1];
    const d = initDifficulty(g);
    if (g === 1) {
      return {
        stability: round2(s),
        difficulty: round2(d),
        reps: 1,
        lapses: 1,
        lastReview: now,
        due: now + RELEARN_MS,
        intervalDays: 0,
        lastRating: 1
      };
    }
    const days = Math.max(1, Math.round(intervalFromStability(s, targetRetention)));
    return {
      stability: round2(s),
      difficulty: round2(d),
      reps: 1,
      lapses: 0,
      lastReview: now,
      due: now + days * DAY_MS,
      intervalDays: days,
      lastRating: g
    };
  }

  const prevS = Math.max(0.2, Number(currentCard.stability) || 1.0);
  const prevD = clamp(Number(currentCard.difficulty) || 5.0, 1, 10);
  const prevReps = Number(currentCard.reps) || 0;
  const prevLapses = Number(currentCard.lapses) || 0;
  const elapsedDays = currentCard.lastReview ? Math.max(0, (now - currentCard.lastReview) / DAY_MS) : 1;
  const sameDay = elapsedDays < 1 || (currentCard.intervalDays || 0) === 0;
  const r = getRetrievability(currentCard, now) ?? DEFAULT_RETENTION;
  const nextD = nextDifficulty(prevD, g);

  if (g === 1) {
    const nextS = computeLapseStability(prevS, nextD, r, sameDay);
    return {
      stability: round2(nextS),
      difficulty: round2(nextD),
      reps: prevReps + 1,
      lapses: prevLapses + 1,
      lastReview: now,
      due: now + RELEARN_MS,
      intervalDays: 0,
      lastRating: 1
    };
  }

  // Compute Good baseline to guarantee monotonic button intervals (Hard <= Good < Easy)
  const goodD = nextDifficulty(prevD, 3);
  const goodS = computeRecallStability(prevS, goodD, r, 3, sameDay);
  const goodDays = Math.max(1, Math.round(intervalFromStability(goodS, targetRetention)));

  let nextS = computeRecallStability(prevS, nextD, r, g, sameDay);
  let days = Math.max(1, Math.round(intervalFromStability(nextS, targetRetention)));

  if (g === 2) {
    days = Math.max(1, Math.min(days, goodDays));
    if (currentCard.intervalDays === 0) days = 1;
  } else if (g === 4) {
    days = Math.max(days, goodDays + 1);
    nextS = Math.max(nextS, days);
  }

  return {
    stability: round2(nextS),
    difficulty: round2(nextD),
    reps: prevReps + 1,
    lapses: prevLapses,
    lastReview: now,
    due: now + days * DAY_MS,
    intervalDays: days,
    lastRating: g
  };
}

export function previewIntervals(currentCard, now = Date.now(), targetRetention = DEFAULT_RETENTION) {
  const out = {};
  for (const g of [1, 2, 3, 4]) {
    const next = scheduleFSRS(currentCard, g, now, targetRetention);
    out[g] = formatInterval(next.intervalDays, g === 1);
  }
  return out;
}
