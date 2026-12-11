export type PlacementTier = 1 | 2 | 3 | 4;
export type PlacementKind = 'mcq' | 'listen_pick' | 'read_aloud';

// Same four values as the onboarding "How would you describe your English?" screen.
// If onboarding already exports this type, import it here instead of redefining it.
export type PlacementSelfLevel = 'beginner' | 'elementary' | 'intermediate' | 'advanced';

export interface PlacementItemDef {
  id: string;
  tier: PlacementTier;
  kind: PlacementKind;
  prompt?: string; // mcq: the question, with ___ for the gap
  text?: string; // listen_pick: the spoken text (equals correct); read_aloud: the sentence to read
  options?: readonly string[];
  correct?: string;
}

// Order inside a tier matters: the first two items decide most tiers.
// New items are appended at the end of each tier so that rule still holds.
export const PLACEMENT_ITEMS: readonly PlacementItemDef[] = [
  // Tier 1: Starter
  {
    id: 'p1-1',
    tier: 1,
    kind: 'mcq',
    prompt: 'She ___ a teacher.',
    options: ['is', 'are', 'am', 'be'],
    correct: 'is',
  },
  { id: 'p1-2', tier: 1, kind: 'read_aloud', text: 'I live with my family.' },
  {
    id: 'p1-3',
    tier: 1,
    kind: 'listen_pick',
    text: 'My name is Ravi.',
    options: ['My name is Ravi.', 'His name is Ravi.', 'My name is Rani.', 'Her name is Ravi.'],
    correct: 'My name is Ravi.',
  },
  {
    id: 'p1-4',
    tier: 1,
    kind: 'mcq',
    prompt: 'I ___ tea every morning.',
    options: ['drink', 'drinks', 'drinking', 'drank'],
    correct: 'drink',
  },
  {
    id: 'p1-5',
    tier: 1,
    kind: 'listen_pick',
    text: 'I have two brothers.',
    options: [
      'I have two brothers.',
      'I have three brothers.',
      'I had two brothers.',
      'You have two brothers.',
    ],
    correct: 'I have two brothers.',
  },

  // Tier 2: Everyday
  {
    id: 'p2-1',
    tier: 2,
    kind: 'mcq',
    prompt: 'Yesterday I ___ to the market.',
    options: ['went', 'go', 'goed', 'going'],
    correct: 'went',
  },
  {
    id: 'p2-2',
    tier: 2,
    kind: 'read_aloud',
    text: 'Yesterday I went to the market with my friend.',
  },
  {
    id: 'p2-3',
    tier: 2,
    kind: 'listen_pick',
    text: 'I am going to visit my aunt next week.',
    options: [
      'I am going to visit my aunt next week.',
      'I am going to visit my aunt last week.',
      'I am going to visit my uncle next week.',
      'I was going to visit my aunt next week.',
    ],
    correct: 'I am going to visit my aunt next week.',
  },
  {
    id: 'p2-4',
    tier: 2,
    kind: 'mcq',
    prompt: 'My sister is ___ than me.',
    options: ['taller', 'tall', 'more tall', 'tallest'],
    correct: 'taller',
  },
  { id: 'p2-5', tier: 2, kind: 'read_aloud', text: 'Could you tell me where the station is?' },

  // Tier 3: Confident
  {
    id: 'p3-1',
    tier: 3,
    kind: 'mcq',
    prompt: 'If I ___ more time, I would learn another language.',
    options: ['had', 'have', 'will have', 'having'],
    correct: 'had',
  },
  {
    id: 'p3-2',
    tier: 3,
    kind: 'read_aloud',
    text: 'I have been working on this project since January.',
  },
  {
    id: 'p3-3',
    tier: 3,
    kind: 'mcq',
    prompt: 'She suggested ___ the deadline.',
    options: ['moving', 'to move', 'move', 'to moving'],
    correct: 'moving',
  },
  {
    id: 'p3-4',
    tier: 3,
    kind: 'listen_pick',
    text: 'I have been waiting for you since morning.',
    options: [
      'I have been waiting for you since morning.',
      'I have been waiting for you since last night.',
      'I had been waiting for you since morning.',
      'I was waiting for you this morning.',
    ],
    correct: 'I have been waiting for you since morning.',
  },
  {
    id: 'p3-5',
    tier: 3,
    kind: 'mcq',
    prompt: 'I am used to ___ up early.',
    options: ['getting', 'get', 'got', 'be getting'],
    correct: 'getting',
  },

  // Tier 4: Fluent
  {
    id: 'p4-1',
    tier: 4,
    kind: 'mcq',
    prompt: 'By the time we arrived, the film ___.',
    options: [
      'had already started',
      'already started',
      'has already started',
      'was already starting',
    ],
    correct: 'had already started',
  },
  {
    id: 'p4-2',
    tier: 4,
    kind: 'read_aloud',
    text: 'Despite the delay, the team managed to deliver the project successfully.',
  },
  {
    id: 'p4-3',
    tier: 4,
    kind: 'mcq',
    prompt: 'I wish I ___ about the problem earlier.',
    options: ['had known', 'knew', 'have known', 'would know'],
    correct: 'had known',
  },
  {
    id: 'p4-4',
    tier: 4,
    kind: 'mcq',
    prompt: 'Not only ___ late, but he also forgot the documents.',
    options: ['did he arrive', 'he arrived', 'he did arrive', 'arrived he'],
    correct: 'did he arrive',
  },
  {
    id: 'p4-5',
    tier: 4,
    kind: 'read_aloud',
    text: 'Had I known about the delay, I would have rescheduled the meeting.',
  },
];

// Which items each onboarding level gets, in the order they are shown.
// Each list warms up one tier below the level's main tier and stretches one tier above it.
// Reason: a level-matched list keeps the test short (about 3 minutes) and avoids
// discouraging beginners or boring advanced users.
export const PLACEMENT_PLAN: Readonly<Record<PlacementSelfLevel, readonly string[]>> = {
  beginner: ['p1-1', 'p1-2', 'p1-3', 'p1-4', 'p1-5', 'p2-1', 'p2-2', 'p2-3'],
  elementary: ['p1-1', 'p1-2', 'p2-1', 'p2-2', 'p2-3', 'p2-4', 'p2-5', 'p3-1', 'p3-2'],
  intermediate: ['p2-1', 'p2-2', 'p3-1', 'p3-2', 'p3-3', 'p3-4', 'p3-5', 'p4-1', 'p4-2'],
  advanced: ['p3-1', 'p3-2', 'p3-3', 'p4-1', 'p4-2', 'p4-3', 'p4-4', 'p4-5'],
};

export function getPlacementItemsFor(level: PlacementSelfLevel): PlacementItemDef[] {
  const byId = new Map(PLACEMENT_ITEMS.map((item) => [item.id, item]));
  return PLACEMENT_PLAN[level].map((id) => {
    const item = byId.get(id);
    if (!item) throw new Error(`Placement plan references unknown item id: ${id}`);
    return item;
  });
}

export const PLACEMENT_INSTRUCTIONS_EN: Readonly<
  Record<'mcq' | 'listen_pick' | 'read_aloud' | 'free', string>
> = {
  mcq: 'Choose the correct word.',
  listen_pick: 'Listen and choose what you hear.',
  read_aloud: 'Read this sentence out loud.',
  free: 'Tell us about your day in a few sentences.',
};

export const PLACEMENT_FREE_SECONDS = 25;
