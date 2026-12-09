import { putOne, uid } from './db.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const MODE_META = {
  conceptual: {
    label: 'Conceptual',
    hint: 'Best for Physics, Math, CS. Derivations, faded examples, invariant triggers, and advanced problem solving.'
  },
  memory: {
    label: 'Memory',
    hint: 'Best for Inorganic Chem, Bio, Russian grammar. Causal skeletons, exception tables, and reversed scenarios.'
  },
  expression: {
    label: 'Expression',
    hint: 'Best for English, Rhetoric, Debates. Model deconstruction, word-limit drills, dual-side arguments, and speech audits.'
  },
  custom: {
    label: 'Custom',
    hint: 'Self-defined flat checklist per topic. Best for beginner language scripts, coding drills, or non-standard personal tracks.'
  }
};

export const PILLAR_TEMPLATES = {
  conceptual: [
    {
      key: 'p0', code: 'PRE', title: 'Pre-Work Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: '5-10 min textbook skim (terms, formulas, 1-2 questions)' },
        { id: 'p0_2', label: 'Active lecture capture (pause to predict, mark ? gaps)' }
      ]
    },
    {
      key: 'p1', code: 'P1', title: 'Structural Encoding & Fading', sub: 'Build the mental skeleton',
      tasks: [
        { id: 'p1_1', label: 'Reconstruct blank-page skeleton / derivations from scratch' },
        { id: 'p1_2', label: 'Patch ? gaps from textbook & self-explain every step' },
        { id: 'p1_3', label: 'Complete 3-step faded solved examples (full to half to cold)' }
      ]
    },
    {
      key: 'p2', code: 'P2', title: 'Boundaries & Standard Archetypes', sub: 'Find where rules break',
      tasks: [
        { id: 'p2_1', label: 'Extract textbook fine-print conditions & limiting cases' },
        { id: 'p2_2', label: 'Solve 2-4 clean problems of every standard textbook type' },
        { id: 'p2_3', label: 'Map look-alike traps & non-examples side-by-side' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Analogical Alignment & Higher-Order', sub: 'Beat surface disguises',
      tasks: [
        { id: 'p3_1', label: 'Solve twisted higher-order problems (5-10 min struggle floor)' },
        { id: 'p3_2', label: 'Name governing deep principle before writing equations' },
        { id: 'p3_3', label: 'Write side-by-side Invariant Triggers for disguised pairs' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Interleaved Stress-Test & Spaced Review', sub: 'Timed cold retention',
      tasks: [
        { id: 'p4_1', delayDays: 3, label: 'Day 3: Cold skeleton dump + mixed standard questions' },
        { id: 'p4_2', delayDays: 10, label: 'Day 10: Blind interleaved set (chapter labels hidden)' },
        { id: 'p4_d28', delayDays: 28, label: 'Day 28: Long-term cold retention audit across chapters' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Cross-Topic Synthesis & Advanced Problems', sub: 'Multi-topic and above-exam problems',
      tasks: [
        { id: 'p5_1', label: 'Solve multi-chapter fusion problems combining 2-3 topics' },
        { id: 'p5_2', label: 'Attack 3-5 above-ceiling problems (15-25 min struggle floor)' },
        { id: 'p5_3', label: 'Log exact dead-end vs. breakthrough insight contrast' }
      ]
    }
  ],
  memory: [
    {
      key: 'p0', code: 'PRE', title: 'Pre-Work Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: '5-10 min chapter map (headings, trends, core tables)' },
        { id: 'p0_2', label: 'Active source/lecture capture (mark ? exceptions)' }
      ]
    },
    {
      key: 'p1', code: 'P1', title: 'Structural Encoding', sub: 'Wire facts to meaning',
      tasks: [
        { id: 'p1_1', label: 'Group facts into causal/logical skeleton (trends, systems, roots)' },
        { id: 'p1_2', label: 'Self-explain why each governing rule or mechanism holds' },
        { id: 'p1_3', label: 'Reconstruct the skeleton cold on blank paper' }
      ]
    },
    {
      key: 'p2', code: 'P2', title: 'Contrast & Exception Mapping', sub: 'Eliminate confusion',
      tasks: [
        { id: 'p2_1', label: 'Build side-by-side contrast table of exceptions & look-alikes' },
        { id: 'p2_2', label: 'Master every standard textbook question format' },
        { id: 'p2_3', label: 'Verify tricky edge cases & fine-print footnotes' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Higher-Order Application', sub: 'Beyond raw recall',
      tasks: [
        { id: 'p3_1', label: 'Predict outcomes in unfamiliar or reversed scenarios' },
        { id: 'p3_2', label: 'Produce live output (sentences, explanations, or mechanism shifts)' },
        { id: 'p3_3', label: 'Write Invariant Triggers for frequently confused pairs' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Shuffled Stress-Test & Spaced Review', sub: 'Zero chapter clues',
      tasks: [
        { id: 'p4_1', delayDays: 3, label: 'Day 3: Cold dump of skeleton & exceptions' },
        { id: 'p4_2', delayDays: 10, label: 'Day 10: Shuffled cross-chapter quiz (no headers)' },
        { id: 'p4_d28', delayDays: 28, label: 'Day 28: Cold recall audit of exceptions & contrast traps' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Cross-System Synthesis', sub: 'Full-domain integration',
      tasks: [
        { id: 'p5_1', label: 'Build cross-chapter comparative matrix linking full systems' },
        { id: 'p5_2', label: 'Tackle advanced authentic texts/prompts above exam ceiling' },
        { id: 'p5_3', label: 'Log structural insights from failed predictions' }
      ]
    }
  ],
  expression: [
    {
      key: 'p0', code: 'PRE', title: 'Model & Format Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: 'Read chapter/model text once for thesis, tone & structure' },
        { id: 'p0_2', label: 'Note exact exam format rules, rubric & strict word limits' }
      ]
    },
    {
      key: 'p1', code: 'P1', title: 'Structural Deconstruction', sub: 'Reverse-engineer quality',
      tasks: [
        { id: 'p1_1', label: 'Map thesis, character motives, arguments & literary devices' },
        { id: 'p1_2', label: 'Outline reusable structural blueprint without copying text' },
        { id: 'p1_3', label: 'Reconstruct mandatory format rules from memory' }
      ]
    },
    {
      key: 'p2', code: 'P2', title: 'Constraint & Standard Drills', sub: 'Precision under limits',
      tasks: [
        { id: 'p2_1', label: 'Complete strict word-limit micro-drills (no rambling)' },
        { id: 'p2_2', label: 'Drill standard short answers / grammar transformations' },
        { id: 'p2_3', label: 'Audit draft for format, tone & boundary slips' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Rhetorical Escalation', sub: 'Persuasion & depth',
      tasks: [
        { id: 'p3_1', label: 'Write both sides (For & Against) of a debate or argument' },
        { id: 'p3_2', label: 'Inject 3-5 active vocabulary words naturally into output' },
        { id: 'p3_3', label: 'Add a sharp rebuttal countering the strongest opposing point' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Timed Cold Stress-Test', sub: 'Rubric-graded spaced reps',
      tasks: [
        { id: 'p4_1', delayDays: 3, label: 'Day 3: Timed cold unseen passage or random prompt' },
        { id: 'p4_2', delayDays: 10, label: 'Day 10: Grade cold draft strictly on Format / Evidence / Filler' },
        { id: 'p4_d28', delayDays: 28, label: 'Day 28: Cold timed output under exam constraints' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Unscripted Output & Synthesis', sub: 'Fluency under time pressure',
      tasks: [
        { id: 'p5_1', label: 'Deliver 2-min unscripted speech/rebuttal & review pacing' },
        { id: 'p5_2', label: 'Write cross-chapter comparative or extrapolation essay' },
        { id: 'p5_3', label: 'Audit final piece for zero fluff & zero concessions' }
      ]
    }
  ]
};

export function formatDuration(ms) {
  const totalMin = Math.ceil(ms / 60000);
  if (totalMin <= 1) return '1m';
  const d = Math.floor(totalMin / (60 * 24));
  const h = Math.floor((totalMin % (60 * 24)) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${String(h).padStart(2, '0')}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m`;
}

export function getPillar4LockInfo(topic, task, coreCleared) {
  if (!task.delayDays) return { locked: false, reason: '' };
  if (!coreCleared || !topic.coreClearedAt) {
    return { locked: true, reason: 'LOCKED - Clear P1-P3 first' };
  }
  const unlockAt = topic.coreClearedAt + (task.delayDays * DAY_MS);
  const rem = unlockAt - Date.now();
  if (rem > 0) {
    return { locked: true, remainingMs: rem, reason: `LOCKED - ${formatDuration(rem)} left` };
  }
  return { locked: false, reason: 'DUE NOW' };
}

export function getTopicEvaluation(topic, mode, activeErrorCount = 0) {
  const checks = topic.checks || {};

  if (mode === 'custom') {
    const tasks = Array.isArray(topic.customTasks) ? topic.customTasks : [];
    const done = tasks.filter((t) => !!checks[t.id]).length;
    const baseTotal = tasks.length;
    const total = baseTotal + (activeErrorCount > 0 ? 1 : 0);
    const allTasksDone = baseTotal > 0 && done === baseTotal;
    return {
      isCustom: true,
      stages: [{
        key: 'custom',
        code: 'LIST',
        title: 'Custom Milestones',
        sub: 'Self-defined track',
        tasks,
        done,
        total,
        activeErrorCount,
        complete: allTasksDone && activeErrorCount === 0
      }],
      p5Unlocked: false,
      clearedCore: allTasksDone,
      mastered: allTasksDone && activeErrorCount === 0,
      pct: total ? Math.round((done / total) * 100) : 0
    };
  }

  const template = PILLAR_TEMPLATES[mode] || PILLAR_TEMPLATES.conceptual;

  const stages = template.map((p) => {
    const baseDone = p.tasks.filter((t) => !!checks[t.id]).length;
    const baseTotal = p.tasks.length;
    if (p.key === 'p4' && activeErrorCount > 0) {
      return {
        ...p,
        done: baseDone,
        total: baseTotal + 1,
        activeErrorCount,
        complete: false
      };
    }
    return {
      ...p,
      done: baseDone,
      total: baseTotal,
      activeErrorCount: 0,
      complete: baseDone === baseTotal
    };
  });

  const p5Unlocked = ['p1', 'p2', 'p3'].every((k) => stages.find((s) => s.key === k).complete);
  const totalTasks = stages.reduce((acc, s) => acc + s.total, 0);
  const doneTasks = stages.reduce((acc, s) => acc + s.done, 0);

  return {
    isCustom: false,
    stages,
    p5Unlocked,
    clearedCore: p5Unlocked,
    mastered: stages.every((s) => s.complete),
    pct: totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0
  };
}

export async function loadStarterSyllabus() {
  const starter = [
    { name: 'Physics', mode: 'conceptual', chapters: [{ name: 'Laws of Motion', topics: ['Free Body Diagrams & Constraints', 'Friction & Circular Dynamics'] }] },
    { name: 'Chemistry', mode: 'memory', chapters: [{ name: 'Chemical Bonding', topics: ['VSEPR & Hybridization', 'Molecular Orbital Theory'] }] },
    { name: 'Mathematics', mode: 'conceptual', chapters: [{ name: 'Sequences & Series', topics: ['AM-GM Inequality Traps', 'Special Telescoping Series'] }] },
    { name: 'Computer Science', mode: 'conceptual', chapters: [{ name: 'Python Data Structures', topics: ['Strings & Slicing Edge Cases', 'Lists, Tuples & Dictionaries'] }] },
    { name: 'English', mode: 'expression', chapters: [{ name: 'Writing & Rhetoric', topics: ['Debate & Counter-Arguments', 'Speech Structure & Pacing'] }] }
  ];

  for (const s of starter) {
    const subId = uid('sub');
    await putOne('subjects', { id: subId, name: s.name, mode: s.mode, category: 'academics', createdAt: Date.now() });
    for (const c of s.chapters) {
      const chId = uid('ch');
      await putOne('chapters', { id: chId, subjectId: subId, name: c.name, compressionDone: false, triggerSheet: '', createdAt: Date.now() });
      for (const tName of c.topics) {
        await putOne('topics', {
          id: uid('top'),
          subjectId: subId,
          chapterId: chId,
          name: tName,
          checks: {},
          customTasks: [],
          coreClearedAt: null,
          notes: { skeleton: '', boundaries: '', triggers: '' },
          fsrs: null,
          createdAt: Date.now()
        });
      }
    }
  }
        }
