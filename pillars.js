import { putOne, uid } from './db.js';

export const MODE_META = {
  conceptual: {
    label: 'Conceptual',
    hint: 'Best for Physics, Math, CS. Derivations, faded examples, invariant triggers, and productive failure.'
  },
  memory: {
    label: 'Memory',
    hint: 'Best for Inorganic Chem, Bio, Russian. Causal skeletons, exception tables, and reversed scenarios.'
  },
  expression: {
    label: 'Expression',
    hint: 'Best for English, Rhetoric, Debates. Model deconstruction, word-limit drills, dual-side arguments, and speech audits.'
  }
};

export const PILLAR_TEMPLATES = {
  conceptual: [
    {
      key: 'p0', code: 'PRE', title: 'Pre-Work Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: '5–10 min textbook skim (terms, formulas, 1–2 questions)' },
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
        { id: 'p2_2', label: 'Solve 2–4 clean problems of every standard textbook type' },
        { id: 'p2_3', label: 'Map look-alike traps & non-examples side-by-side' }
      ]
    },
    {
      key: 'p3', code: 'P3', title: 'Analogical Alignment & Higher-Order', sub: 'Beat surface disguises',
      tasks: [
        { id: 'p3_1', label: 'Solve twisted higher-order problems (5–10 min struggle floor)' },
        { id: 'p3_2', label: 'Name governing deep principle before writing equations' },
        { id: 'p3_3', label: 'Write side-by-side Invariant Triggers for disguised pairs' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Interleaved Stress-Test & Spaced Review', sub: 'Unlabelled retention',
      tasks: [
        { id: 'p4_1', label: 'Complete Day 3 cold skeleton dump + mixed questions' },
        { id: 'p4_2', label: 'Complete Day 10 blind interleaved set (chapter labels hidden)' },
        { id: 'p4_3', label: 'Retire active Error Log items (2/2 clean spaced solves)' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Cross-Topic Fusion & Beyond-Ceiling', sub: 'Above-exam crucible',
      tasks: [
        { id: 'p5_1', label: 'Solve multi-chapter fusion problems combining 2–3 topics' },
        { id: 'p5_2', label: 'Attack 3–5 above-ceiling problems (15–25 min Productive Failure)' },
        { id: 'p5_3', label: 'Log exact dead-end vs. breakthrough insight contrast' }
      ]
    }
  ],
  memory: [
    {
      key: 'p0', code: 'PRE', title: 'Pre-Work Capture', sub: 'Before Pillar 1',
      tasks: [
        { id: 'p0_1', label: '5–10 min chapter map (headings, trends, core tables)' },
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
        { id: 'p4_1', label: 'Complete Day 3 cold dump of skeleton & exceptions' },
        { id: 'p4_2', label: 'Complete Day 10 shuffled cross-chapter quiz (no headers)' },
        { id: 'p4_3', label: 'Retire active Error Log traps (2/2 clean spaced solves)' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Cross-System Synthesis', sub: 'Full-domain mastery',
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
        { id: 'p3_2', label: 'Inject 3–5 active vocabulary words naturally into output' },
        { id: 'p3_3', label: 'Add a sharp rebuttal countering the strongest opposing point' }
      ]
    },
    {
      key: 'p4', code: 'P4', title: 'Timed Cold Stress-Test', sub: 'Rubric-graded reps',
      tasks: [
        { id: 'p4_1', label: 'Complete timed cold unseen passage or random prompt' },
        { id: 'p4_2', label: 'Grade strictly on Format / Evidence / Expression rubric' },
        { id: 'p4_3', label: 'Log & fix recurring filler words or own-goal concessions' }
      ]
    },
    {
      key: 'p5', code: 'P5', title: 'Live Output Crucible', sub: 'Fluency under pressure',
      tasks: [
        { id: 'p5_1', label: 'Deliver 2-min unscripted speech/rebuttal & review pacing' },
        { id: 'p5_2', label: 'Write cross-chapter comparative or extrapolation essay' },
        { id: 'p5_3', label: 'Audit final piece for zero fluff & zero concessions' }
      ]
    }
  ]
};

export function getTopicEvaluation(topic, mode) {
  const template = PILLAR_TEMPLATES[mode] || PILLAR_TEMPLATES.conceptual;
  const checks = topic.checks || {};

  const stages = template.map((p) => {
    const done = p.tasks.filter((t) => !!checks[t.id]).length;
    const total = p.tasks.length;
    return { ...p, done, total, complete: done === total };
  });

  const p5Unlocked = ['p1', 'p2', 'p3'].every((k) => stages.find((s) => s.key === k).complete);
  const totalTasks = stages.reduce((acc, s) => acc + s.total, 0);
  const doneTasks = stages.reduce((acc, s) => acc + s.done, 0);

  return {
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
    await putOne('subjects', { id: subId, name: s.name, mode: s.mode, createdAt: Date.now() });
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
          notes: { skeleton: '', boundaries: '', triggers: '' },
          fsrs: null,
          createdAt: Date.now()
        });
      }
    }
  }
}
