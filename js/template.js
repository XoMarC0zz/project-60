// The Project 60 starting template. Everything here is copied into the saved
// state on first run and is editable from Plan > Edit. Nothing in the app
// reads this file after that first copy.

// Muscles are split finely for the heatmap. Each belongs to a group, and the
// weekly set targets are counted per group (a row that works lats and upper
// back is one set for "Back", not two).
export const MUSCLES = {
  front_delts: 'Front delts', side_delts: 'Side delts', rear_delts: 'Rear delts',
  upper_chest: 'Upper chest', mid_chest: 'Mid chest',
  lats: 'Lats', upper_back: 'Upper back', traps: 'Traps', lower_back: 'Lower back',
  biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms',
  abs: 'Abs', obliques: 'Obliques',
  quads: 'Quads', adductors: 'Adductors', hamstrings: 'Hamstrings', glutes: 'Glutes', calves: 'Calves',
};
export const GROUPS = {
  chest: 'Chest', back: 'Back', side_delts: 'Side delts', rear_delts: 'Rear delts', front_delts: 'Front delts',
  biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', quads: 'Quads', hamstrings: 'Hamstrings',
  glutes: 'Glutes', calves: 'Calves', adductors: 'Adductors', abs: 'Abs', lower_back: 'Lower back',
};
export const GROUP_OF = { upper_chest: 'chest', mid_chest: 'chest', lats: 'back', upper_back: 'back', traps: 'back', obliques: 'abs' };
export const groupsOf = ms => [...new Set(ms.map(m => GROUP_OF[m] || m))];

// Session kinds: icon + colour, so a session is recognisable without reading.
export const KINDS = {
  upper: { label: 'Upper', icon: 'dumbbell', color: '#4c9dff' },
  arms: { label: 'Arms', icon: 'arm', color: '#b58cff' },
  legs: { label: 'Legs', icon: 'leg', color: '#ffb648' },
  acc: { label: 'Accessories', icon: 'spark', color: '#5fd4d6' },
  sport: { label: 'Sport', icon: 'ball', color: '#35d07f' },
};

// Exercise types decide what a set row records.
export const TYPES = {
  db: 'Dumbbell', bw: 'Bodyweight', assist: 'Band-assisted', band: 'Band resistance',
  timed: 'Timed hold', explosive: 'Explosive',
};

const ex = (id, name, type, primary, secondary = [], more = {}) =>
  ({ id, name, type, uni: false, primary, secondary, ...more });
const it = (e, sets, min, max, rest) => ({ ex: e, sets, min, max, rest });

export function project60() {
  // ex(id, name, type, main muscles, second muscles). A compound lift has
  // more than one main muscle.
  const exercises = [
    ex('lat_raise', 'DB Lateral Raise', 'db', ['side_delts'], ['traps']),
    ex('incline_curl', 'Incline DB Curl', 'db', ['biceps'], ['forearms']),
    ex('rear_fly', 'DB Rear Delt Fly', 'db', ['rear_delts'], ['upper_back']),
    ex('incline_press', 'Incline DB Press', 'db', ['upper_chest', 'front_delts'], ['triceps', 'mid_chest'],
      { startW: [19.5, 19.5, 19.5, 14], tip: 'Heavy first, lighter back-off sets.' }),
    ex('pullup', 'Assisted Pull-Up', 'assist', ['lats'], ['biceps', 'upper_back', 'forearms'],
      { tip: 'Full hang to chin over. Slow down.' }),
    ex('dip', 'Assisted Dip', 'assist', ['mid_chest'], ['triceps', 'front_delts'],
      { tip: 'Elbow sore? Swap it.' }),
    ex('hop_stick', 'Lateral Hop and Stick', 'explosive', ['quads', 'glutes'], ['calves'], { uni: true }),
    ex('step_up', 'Explosive Step-Up', 'explosive', ['quads', 'glutes'], ['calves'], { uni: true }),
    ex('bss', 'Bulgarian Split Squat', 'db', ['quads', 'glutes'], ['adductors'], { uni: true }),
    ex('sl_rdl', 'Single-Leg DB Romanian Deadlift', 'db', ['hamstrings', 'glutes'], ['lower_back'], { uni: true }),
    ex('sl_calf', 'Single-Leg Calf Raise', 'bw', ['calves'], [], { uni: true }),
    ex('copenhagen', 'Copenhagen Plank', 'timed', ['adductors'], ['obliques', 'abs'], { uni: true }),
    ex('hammer', 'DB Hammer Curl', 'db', ['biceps', 'forearms'], []),
    ex('pushdown', 'Band Tricep Pushdown', 'band', ['triceps']),
    ex('rev_crunch', 'Reverse Crunch', 'bw', ['abs']),
    ex('flat_press', 'Flat DB Press', 'db', ['mid_chest'], ['triceps', 'front_delts', 'upper_chest']),
    ex('row', 'Chest-Supported DB Row', 'db', ['upper_back', 'lats'], ['biceps', 'rear_delts']),
    ex('curl', 'DB Bicep Curl', 'db', ['biceps'], ['forearms']),
    ex('ham_curl', 'Band Hamstring Curl', 'band', ['hamstrings']),
    ex('bent_calf', 'Bent-Knee Calf Raise', 'bw', ['calves']),
    // Spare exercises for swaps (not scheduled).
    ex('pushup', 'Push-Up', 'bw', ['mid_chest'], ['triceps', 'front_delts']),
    ex('decline_press', 'Decline DB Press', 'db', ['mid_chest'], ['triceps']),
    ex('oh_ext', 'DB Overhead Tricep Extension', 'db', ['triceps']),
    ex('db_row', 'Single-Arm DB Row', 'db', ['lats', 'upper_back'], ['biceps', 'rear_delts'], { uni: true }),
  ];

  const sessions = [
    { id: 'sa_a', name: 'Shoulders & Arms A', kind: 'arms', items: [
      it('lat_raise', 4, 12, 20, 75), it('incline_curl', 3, 8, 12, 90), it('rear_fly', 3, 12, 15, 75)] },
    { id: 'us_a', name: 'Upper Strength A', kind: 'upper', items: [
      it('incline_press', 4, 5, 10, 150), it('pullup', 4, 4, 8, 150), it('dip', 3, 6, 10, 120)] },
    { id: 'lower', name: 'Athletic Lower Body', kind: 'legs', alt: 'Lower body with Sam', items: [
      it('hop_stick', 3, 4, 4, 90), it('step_up', 3, 5, 5, 90), it('bss', 3, 6, 10, 150),
      it('sl_rdl', 3, 8, 12, 120), it('sl_calf', 3, 10, 15, 90), it('copenhagen', 2, 20, 20, 60)] },
    { id: 'arms_core', name: 'Arms & Core', kind: 'arms', items: [
      it('hammer', 3, 8, 12, 90), it('pushdown', 3, 12, 20, 75), it('rev_crunch', 3, 12, 15, 60)] },
    { id: 'upper_h', name: 'Upper Hypertrophy', kind: 'upper', items: [
      it('flat_press', 3, 8, 12, 120), it('lat_raise', 4, 12, 20, 75), it('row', 3, 8, 12, 120)] },
    { id: 'hyrox', name: 'HYROX', kind: 'sport', mins: 60, rpe: '6–7', stations: true, items: [] },
    { id: 'football', name: 'Football', kind: 'sport', mins: 90, items: [] },
    { id: 'sa_b', name: 'Shoulders & Arms B', kind: 'arms', note: 'Easy one after football.', items: [
      it('lat_raise', 3, 12, 20, 75), it('curl', 3, 8, 12, 90), it('rear_fly', 3, 12, 20, 75),
      it('pushdown', 3, 12, 20, 75)] },
    { id: 'us_b', name: 'Upper Strength B', kind: 'upper', items: [
      it('pullup', 4, 4, 8, 150), it('incline_press', 3, 6, 10, 150), it('dip', 2, 6, 12, 120),
      it('row', 3, 8, 12, 120)] },
    { id: 'acc', name: 'Accessories', kind: 'acc', items: [
      it('lat_raise', 3, 12, 20, 75), it('ham_curl', 3, 12, 15, 90), it('bent_calf', 3, 12, 20, 90)] },
  ];

  return {
    id: 'p60', name: 'Project 60', start: '2027-01-04', end: '2027-03-04',
    dumbbells: [7, 8, 8.5, 12.5, 14, 19.5, 25],
    // Lightest band first. For pull-ups and dips a lighter band is harder.
    bands: [
      { id: 'thin', name: 'Thin', color: '#ffd166' },
      { id: 'medium', name: 'Medium', color: '#ff8c42' },
      { id: 'thick', name: 'Thick', color: '#ef476f' },
    ],
    bandCfgs: ['Foot', 'Knee'],
    exercises: Object.fromEntries(exercises.map(e => [e.id, e])),
    sessions: Object.fromEntries(sessions.map(s => [s.id, s])),
    // Monday first.
    week: [
      { am: 'sa_a', pm: 'us_a' },
      { am: 'lower', pm: 'arms_core' },
      { am: 'upper_h', pm: 'hyrox' },
      { pm: 'football' },
      { pm: 'sa_b' },
      { am: 'us_b', pm: 'acc' },
      { am: 'football' },
    ],
    phases: [
      { pct: 60 }, { pct: 80 }, { pct: 100 }, { pct: 100 },
      { pct: 100, review: true, label: 'Recovery review' },
      { pct: 100, review: true }, { pct: 100, review: true }, { pct: 100, review: true },
      { pct: 100, label: 'Assessment' },
    ],
    volumeTargets: {
      chest: 15, back: 14, side_delts: 14, rear_delts: 6, biceps: 9, triceps: 6,
      quads: 3, hamstrings: 6, glutes: 6, calves: 6, adductors: 2, abs: 3,
    },
    nutrition: {
      cals: [2450, 2500, 2600, 2700, 2250, 2400, 2600],
      protein: 160, fat: 75, fibreMin: 25, fibreMax: 30,
      sleepMin: 8, sleepMax: 9, stepsMin: 6000, stepsMax: 8000,
      lossMin: 0.2, lossMax: 0.4,
    },
    photoDays: [1, 15, 30, 45, 60],
    poses: ['Front relaxed', 'Side relaxed', 'Back relaxed', 'Front double biceps',
      'Back double biceps', 'Fitted T-shirt'],
    goals: [
      { label: 'Bodyweight', target: '77–78 kg', auto: 'weight' },
      { label: 'Waist', target: '3–5 cm off', auto: 'waist' },
      { label: 'Pull-ups', target: 'First strict rep', auto: 'pullup' },
      { label: 'Incline DB press', target: 'Towards 25 kg', auto: 'press' },
      { label: 'Dips', target: 'More pain-free reps', auto: 'dip' },
      { label: 'Shoulders', target: 'More size and shape' },
      { label: 'Chest', target: 'More muscle' },
      { label: 'Arms', target: 'More muscle' },
      { label: 'Lower body', target: 'Stronger and steadier on one leg' },
      { label: 'Fitness', target: 'Hold football and HYROX level' },
    ],
  };
}
