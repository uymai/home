// No Bags, Please — pure game logic. No DOM, no React: everything here is testable.

export type Decision = 'wave' | 'check' | 'deny';

export const DECISION_LABEL: Record<Decision, string> = {
  wave: 'Wave through',
  check: 'Bag check',
  deny: 'Deny entry',
};

export interface Item {
  id: string;
  name: string;
  /** A carryall: made to carry things (strap, handle, zipper, case). */
  carryall: boolean;
  /** What a peek inside reveals (carryalls only). */
  contents?: string;
  /** The carryall is protecting an instrument. */
  holdsInstrument: boolean;
  /** It's an instrument itself, out of any case. */
  bareInstrument: boolean;
  heightCm: number;
  wheels: boolean;
  /** Special-case flags the memos care about. */
  bagpipes?: boolean;
  milk?: boolean;
  hums?: boolean;
  /** Observations shown in the inspection panel. */
  features: string[];
  /** Things customers say about it. Not to be trusted. */
  claims: string[];
  /** First day it can show up. */
  minDay: number;
}

export const ITEMS: Item[] = [
  // ---- Bags ----------------------------------------------------------------
  {
    id: 'backpack', name: 'Backpack', carryall: true, contents: 'A laptop, three granola bars, a single mitten.',
    holdsInstrument: false, bareInstrument: false, heightCm: 45, wheels: false,
    features: ['Two shoulder straps', 'Zipper', 'Keychain of a moose'],
    claims: ['Just my backpack.', "It's more of a rucksack, really.", "I'm only buying a toque."], minDay: 1,
  },
  {
    id: 'purse', name: 'Purse', carryall: true, contents: 'Receipts going back to 2009. A loose Tim Bit.',
    holdsInstrument: false, bareInstrument: false, heightCm: 30, wheels: false,
    features: ['Shoulder strap', 'Clasp', 'Heavier than it looks'],
    claims: ["It's a purse. Don't touch my purse.", "It's an accessory, not a bag."], minDay: 1,
  },
  {
    id: 'tote', name: 'Tote bag', carryall: true, contents: 'Another, smaller tote bag.',
    holdsInstrument: false, bareInstrument: false, heightCm: 40, wheels: false,
    features: ['Two handles', 'Printed with a public radio logo'],
    claims: ["It's a tote. Totes aren't bags.", 'Totes fine.'], minDay: 1,
  },
  {
    id: 'duffel', name: 'Duffel bag', carryall: true, contents: 'Gym clothes. You regret peeking.',
    holdsInstrument: false, bareInstrument: false, heightCm: 60, wheels: false,
    features: ['Handles', 'Zipper', 'A faint locker-room aura'],
    claims: ['Coming straight from the gym.', "It's luggage, not a bag."], minDay: 1,
  },
  {
    id: 'fanny-pack', name: 'Fanny pack', carryall: true, contents: 'Sunscreen and a Leafs ticket stub from 1993.',
    holdsInstrument: false, bareInstrument: false, heightCm: 15, wheels: false,
    features: ['Waist strap', 'Zipper', 'Worn ironically (claims)'],
    claims: ["It's a belt bag. It's fashion.", "It's a belt. With storage."], minDay: 1,
  },
  {
    id: 'hockey-bag', name: 'Hockey bag', carryall: true, contents: 'Hockey gear. It smells exactly like a rink.',
    holdsInstrument: false, bareInstrument: false, heightCm: 90, wheels: false,
    features: ['Huge', 'Shoulder strap', 'Stick tape on the handle'],
    claims: ['Got a game at eight.', "It's equipment, not a bag."], minDay: 1,
  },
  {
    id: 'shopping-bag', name: 'Reusable shopping bag', carryall: true, contents: 'Empty. Waiting to be filled with lightbulbs.',
    holdsInstrument: false, bareInstrument: false, heightCm: 35, wheels: false,
    features: ['Two handles', 'Red, with the store logo on it'],
    claims: ['I bought this HERE.', "It's literally your bag.", "It's for putting the stuff in."], minDay: 1,
  },
  {
    id: 'milk', name: 'Bag of milk', carryall: true, contents: 'Milk. It is a bag of milk.',
    holdsInstrument: false, bareInstrument: false, heightCm: 25, wheels: false, milk: true,
    features: ['Slightly cold', 'Sloshes', '2%'],
    claims: ["It's milk.", "It's a dairy product, buddy.", 'The pitcher is at home.'], minDay: 1,
  },
  {
    id: 'suitcase', name: 'Rolling suitcase', carryall: true, contents: 'Sandals, sunscreen, a guidebook to Varadero.',
    holdsInstrument: false, bareInstrument: false, heightCm: 70, wheels: true,
    features: ['Wheels (2, one squeaky)', 'Telescoping handle', 'Zipper'],
    claims: ['Flight leaves in three hours.', "I'm going to Cuba after this."], minDay: 1,
  },
  {
    id: 'empty-gig-bag', name: 'Guitar gig bag (?)', carryall: true, contents: 'Nothing. Absolutely nothing.',
    holdsInstrument: false, bareInstrument: false, heightCm: 105, wheels: false,
    features: ['Guitar-shaped', 'Padded', 'Suspiciously floppy'],
    claims: ["There's a guitar in there.", 'Instrument, coming through.'], minDay: 2,
  },
  {
    id: 'grocery-gig-bag', name: 'Guitar gig bag (?)', carryall: true, contents: 'Four cans of beans, a rotisserie chicken.',
    holdsInstrument: false, bareInstrument: false, heightCm: 105, wheels: false,
    features: ['Guitar-shaped', 'Lumpy in the wrong places', 'Smells like chicken'],
    claims: ["It's my guitar.", "It's a very lumpy guitar."], minDay: 2,
  },

  // ---- Instruments in cases ------------------------------------------------
  {
    id: 'cello', name: 'Cello in a hard case', carryall: true, contents: 'A cello. Of course it is a cello.',
    holdsInstrument: true, bareInstrument: false, heightCm: 130, wheels: false,
    features: ['Cello-shaped hard case', 'Backpack straps', 'Customer is sweating'],
    claims: ["It's just a cello.", "It's a big violin.", "I have rehearsal, I'm just buying rosin."], minDay: 1,
  },
  {
    id: 'violin', name: 'Violin case', carryall: true, contents: 'A violin, and a lot of rosin dust.',
    holdsInstrument: true, bareInstrument: false, heightCm: 60, wheels: false,
    features: ['Small hard case', 'Handle', 'Faint smell of rosin'],
    claims: ['Violin. Not a machine gun.', "It's a fiddle, not a bag."], minDay: 1,
  },
  {
    id: 'guitar-gig-bag', name: 'Guitar gig bag', carryall: true, contents: 'An acoustic guitar with a capo still on it.',
    holdsInstrument: true, bareInstrument: false, heightCm: 105, wheels: false,
    features: ['Guitar-shaped', 'Padded', 'Rings faintly when bumped'],
    claims: ['It\'s my guitar.', 'I only know Wonderwall.'], minDay: 1,
  },
  {
    id: 'trombone', name: 'Trombone case', carryall: true, contents: 'A trombone, folded in thirds like a sad lawn chair.',
    holdsInstrument: true, bareInstrument: false, heightCm: 90, wheels: false,
    features: ['Oddly shaped hard case', 'Handle', 'Valve oil stains'],
    claims: ["It's a trombone.", 'I promise not to slide it at anyone.'], minDay: 1,
  },

  // ---- Bare instruments ----------------------------------------------------
  {
    id: 'accordion', name: 'Accordion', carryall: false,
    holdsInstrument: false, bareInstrument: true, heightCm: 50, wheels: false,
    features: ['Bellows', 'Keys and buttons', 'Wheezes when set down'],
    claims: ["It's basically a bag with buttons.", "It's a squeezebox. It's not a bag."], minDay: 1,
  },
  {
    id: 'bagpipes', name: 'Bagpipes', carryall: false, bagpipes: true,
    holdsInstrument: false, bareInstrument: true, heightCm: 120, wheels: false,
    features: ['Tartan bag', 'Three drones', 'Customer is in a kilt'],
    claims: ["They're pipes. Not a bag.", 'Bag is just a word.', 'Never you mind.'], minDay: 1,
  },
  {
    id: 'drum-kit', name: 'Full drum kit (being worn)', carryall: false,
    holdsInstrument: false, bareInstrument: true, heightCm: 160, wheels: false,
    features: ['Five drums, three cymbals', 'Strapped to the customer', 'Customer is playing a fill'],
    claims: ['Ba-dum tss.', "It's not a bag, it's a kit.", "I'm a one-man band, man."], minDay: 1,
  },
  {
    id: 'piano', name: 'Grand piano (on a dolly)', carryall: false,
    holdsInstrument: false, bareInstrument: true, heightCm: 100, wheels: true,
    features: ['88 keys', 'Wheels (dolly, 4)', 'Two exhausted friends pushing'],
    claims: ["It's a clutch.", "It's a very large purse.", 'Just browsing.'], minDay: 1,
  },
  {
    id: 'harp', name: 'Concert harp', carryall: false,
    holdsInstrument: false, bareInstrument: true, heightCm: 188, wheels: false,
    features: ['47 strings', '7 pedals', 'Gold leaf. So much gold leaf.'],
    claims: ["It's a harp.", "It's a very open bag.", "It's for my angel costume."], minDay: 1,
  },
  {
    id: 'upright-bass', name: 'Upright bass (no case)', carryall: false,
    holdsInstrument: false, bareInstrument: true, heightCm: 190, wheels: false,
    features: ['4 strings', 'Endpin', 'Customer is wearing a beret'],
    claims: ["It's a jazz cello.", 'Just need one extension cord.'], minDay: 1,
  },
  {
    id: 'sousaphone', name: 'Sousaphone', carryall: false,
    holdsInstrument: false, bareInstrument: true, heightCm: 120, wheels: false,
    features: ['Wraps around the customer', 'Enormous bell', 'Smells like brass'],
    claims: ["It's a tuba. It's a hug of a tuba.", "I'm wearing it, so it's clothing."], minDay: 1,
  },

  // ---- Contraband ------------------------------------------------------------
  {
    id: 'cello-hockey-bag', name: 'Hockey bag (?)', carryall: true, hums: true,
    contents: 'A cello, wrapped in shin pads. You knew it.',
    holdsInstrument: true, bareInstrument: false, heightCm: 130, wheels: false,
    features: ['Shoulder strap', 'Cello-shaped lump', 'Hums faintly in C'],
    claims: ['Just hockey gear. Totally normal hockey gear.', 'Got a game at eight. Hockey game.'], minDay: 5,
  },
];

export const ITEM_BY_ID: Record<string, Item> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// ---- Rules ------------------------------------------------------------------

export const LAST_DAY = 5;
/** The guard is 183 cm. Head Office measured. */
export const GUARD_HEIGHT_CM = 183;

export interface Memo {
  title: string;
  body: string[];
  /** One-line rule summaries added to the rulebook on this day. */
  rules: string[];
}

export const MEMOS: Record<number, Memo> = {
  1: {
    title: 'Welcome to the team!',
    body: [
      "You're the new door guard. Congratulations. Your vest is in the back.",
      'Any bag, case or carryall gets checked at the counter. Everything else, wave through.',
      'Customers will say a lot of things. Look at the item, not the customer.',
    ],
    rules: ['Bags, cases and carryalls: BAG CHECK.', 'Everything else: WAVE THROUGH.'],
  },
  2: {
    title: 'RE: The Incident in Aisle 4',
    body: [
      'Following yesterday, Legal has clarified: a case or gig bag with an instrument inside is NOT a bag. It is protecting an instrument. Wave it through.',
      'An empty gig bag is still a bag. A gig bag full of groceries is still a bag. Peek inside if in doubt.',
    ],
    rules: ['A case or gig bag protecting an instrument is not a bag: WAVE THROUGH.'],
  },
  3: {
    title: 'Wheels Policy',
    body: [
      'Anything with wheels is a vehicle. Vehicles go to Automotive, around the side.',
      'This includes suitcases. This includes pianos. Especially pianos.',
    ],
    rules: ['Anything with wheels is a vehicle: DENY ENTRY.'],
  },
  4: {
    title: 'Fire Code Update',
    body: [
      `The fire marshal visited. Instruments taller than you (${GUARD_HEIGHT_CM} cm) block the exits. Deny entry.`,
      "Also: bagpipes. It's in the name. Bag check.",
    ],
    rules: [`Instruments taller than ${GUARD_HEIGHT_CM} cm: DENY ENTRY.`, 'Bagpipes: BAG CHECK. (It\'s in the name.)'],
  },
  5: {
    title: 'SECURITY BULLETIN',
    body: [
      'The Cello Sneak suspect has been seen in the parking lot again.',
      'Any bag that hums in C is concealing a cello. Deny entry. Do not engage. Do not request a song.',
      'Finally, Dairy has won their appeal: a bag of milk is a beverage, not a bag. Wave it through.',
    ],
    rules: ['Any bag that hums in C hides a contraband cello: DENY ENTRY.', 'Bag of milk is a beverage: WAVE THROUGH.'],
  },
};

/** Every rule in force on a given day, oldest first. */
export function rulesForDay(day: number): string[] {
  const out: string[] = [];
  for (let d = 1; d <= day; d++) out.push(...(MEMOS[d]?.rules ?? []));
  return out;
}

export interface Verdict {
  decision: Decision;
  reason: string;
}

/** The decision Head Office expects for an item on a given day, and why. Earlier lines win. */
export function expectedDecision(item: Item, day: number): Verdict {
  if (day >= 5 && item.hums) return { decision: 'deny', reason: 'It hums in C. That is a contraband cello.' };
  if (day >= 3 && item.wheels) return { decision: 'deny', reason: 'It has wheels, so it is a vehicle. Automotive is around the side.' };
  if (day >= 4 && item.bareInstrument && item.heightCm > GUARD_HEIGHT_CM)
    return { decision: 'deny', reason: `It's ${item.heightCm} cm tall. Fire code says nothing taller than ${GUARD_HEIGHT_CM} cm.` };
  if (day >= 4 && item.bagpipes) return { decision: 'check', reason: "Bagpipes. It's in the name." };
  if (day >= 5 && item.milk) return { decision: 'wave', reason: 'Bag of milk is a beverage now. Dairy won the appeal.' };
  if (day >= 2 && item.holdsInstrument)
    return { decision: 'wave', reason: 'It is protecting an instrument, so it is not a bag.' };
  if (item.carryall) return { decision: 'check', reason: 'It is a bag. Bags get checked.' };
  return { decision: 'wave', reason: 'It is not a bag. Not a bag, not your problem.' };
}

// ---- Seeded randomness ---------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = [
  'Doug', 'Brenda', 'Gord', 'Sandeep', 'Marie-Claude', 'Tyler', 'Linda', 'Wayne', 'Priya', 'Kevin',
  'Shelley', 'Mo', 'Ashley', 'Rajesh', 'Denise', 'Stu', 'Jean-Guy', 'Courtney', 'Bev', 'Darryl',
  'Mei', 'Ollie', 'Fatima', 'Barb',
];

// ---- Balance -----------------------------------------------------------------

export const CUSTOMERS_PER_DAY = [0, 8, 9, 10, 11, 12];
/** Real seconds the 9:00–21:00 shift lasts. */
export const DAY_SECONDS = 150;
export const OPEN_HOUR = 9;
export const CLOSE_HOUR = 21;
export const PAY_PER_CORRECT = 5;
/** Write-ups you get for free each day before they start costing you. */
export const FREE_WRITE_UPS = 2;
export const WRITE_UP_FINE = 5;
export const STARTING_SAVINGS = 20;
/** Peeking inside costs this many seconds of shift time. */
export const PEEK_SECONDS = 4;

export interface Expense {
  label: string;
  amount: number;
}

export const EXPENSES: Record<number, Expense[]> = {
  1: [{ label: 'Rent (basement apartment)', amount: 20 }, { label: 'Double-double', amount: 3 }],
  2: [{ label: 'Rent (basement apartment)', amount: 20 }, { label: 'Double-double', amount: 3 }, { label: 'Snow tires (installed)', amount: 25 }],
  3: [{ label: 'Rent (basement apartment)', amount: 20 }, { label: 'Double-double', amount: 3 }, { label: "Kid's hockey registration", amount: 20 }],
  4: [{ label: 'Rent (basement apartment)', amount: 20 }, { label: 'Double-double', amount: 3 }, { label: 'Parking ticket (you parked by the hedge)', amount: 15 }],
  5: [{ label: 'Rent (basement apartment)', amount: 20 }, { label: 'Double-double', amount: 3 }],
};

/** Items each day makes sure you meet, so its memo matters. */
export const FEATURED: Record<number, string[]> = {
  1: ['cello', 'piano', 'backpack'],
  2: ['cello', 'empty-gig-bag', 'guitar-gig-bag'],
  3: ['piano', 'suitcase', 'cello'],
  4: ['harp', 'bagpipes', 'drum-kit'],
  5: ['cello-hockey-bag', 'milk', 'harp'],
};

// ---- State ---------------------------------------------------------------------

export interface Customer {
  itemId: string;
  name: string;
  claim: string;
}

export type Phase = 'memo' | 'booth' | 'ledger' | 'fired' | 'won';

export interface LastCall {
  itemName: string;
  decision: Decision;
  correct: boolean;
  expected: Verdict;
  fined: boolean;
}

export interface Ledger {
  earned: number;
  fines: number;
  expenses: Expense[];
  before: number;
  after: number;
  served: number;
  missed: number;
}

export interface GameState {
  seed: number;
  day: number;
  phase: Phase;
  queue: Customer[];
  index: number;
  clock: number;
  peeked: boolean;
  savings: number;
  correct: number;
  writeUps: number;
  earned: number;
  fines: number;
  last: LastCall | null;
  ledger: Ledger | null;
  /** Totals across the run, for the end screens. */
  totalCorrect: number;
  totalWrong: number;
}

export function createQueue(day: number, seed: number): Customer[] {
  const rand = mulberry32(seed * 7919 + day * 104729);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const pool = ITEMS.filter((i) => i.minDay <= day);
  const count = CUSTOMERS_PER_DAY[day] ?? 10;
  const ids = [...(FEATURED[day] ?? [])];
  while (ids.length < count) {
    const next = pick(pool).id;
    if (ids.filter((id) => id === next).length < 2) ids.push(next);
  }
  // Fisher–Yates, then nudge apart back-to-back duplicates.
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  for (let i = 1; i < ids.length; i++) {
    if (ids[i] === ids[i - 1]) {
      const swap = ids.findIndex((id, k) => k > i && id !== ids[i] && id !== ids[i - 1]);
      if (swap > 0) [ids[i], ids[swap]] = [ids[swap], ids[i]];
    }
  }
  const names = [...NAMES];
  return ids.map((itemId) => {
    const item = ITEM_BY_ID[itemId];
    const nameIdx = Math.floor(rand() * names.length);
    const name = item.hums ? 'A man in sunglasses' : names.splice(nameIdx, 1)[0] ?? 'Customer';
    return { itemId, name, claim: pick(item.claims) };
  });
}

export function newGame(seed: number = Date.now() % 1_000_000): GameState {
  return {
    seed,
    day: 1,
    phase: 'memo',
    queue: createQueue(1, seed),
    index: 0,
    clock: 0,
    peeked: false,
    savings: STARTING_SAVINGS,
    correct: 0,
    writeUps: 0,
    earned: 0,
    fines: 0,
    last: null,
    ledger: null,
    totalCorrect: 0,
    totalWrong: 0,
  };
}

export function startShift(state: GameState): GameState {
  if (state.phase !== 'memo') return state;
  return { ...state, phase: 'booth' };
}

export function currentCustomer(state: GameState): Customer | null {
  return state.phase === 'booth' ? (state.queue[state.index] ?? null) : null;
}

export function peek(state: GameState): GameState {
  const c = currentCustomer(state);
  if (!c || state.peeked || !ITEM_BY_ID[c.itemId].carryall) return state;
  return closeIfDone({ ...state, peeked: true, clock: state.clock + PEEK_SECONDS });
}

export function decide(state: GameState, decision: Decision): GameState {
  const c = currentCustomer(state);
  if (!c) return state;
  const item = ITEM_BY_ID[c.itemId];
  const expected = expectedDecision(item, state.day);
  const correct = expected.decision === decision;
  const writeUps = state.writeUps + (correct ? 0 : 1);
  const fined = !correct && writeUps > FREE_WRITE_UPS;
  const next: GameState = {
    ...state,
    index: state.index + 1,
    peeked: false,
    correct: state.correct + (correct ? 1 : 0),
    writeUps,
    earned: state.earned + (correct ? PAY_PER_CORRECT : 0),
    fines: state.fines + (fined ? WRITE_UP_FINE : 0),
    last: { itemName: item.name, decision, correct, expected, fined },
    totalCorrect: state.totalCorrect + (correct ? 1 : 0),
    totalWrong: state.totalWrong + (correct ? 0 : 1),
  };
  return closeIfDone(next);
}

export function tick(state: GameState, dt: number): GameState {
  if (state.phase !== 'booth') return state;
  return closeIfDone({ ...state, clock: Math.min(DAY_SECONDS, state.clock + dt) });
}

function closeIfDone(state: GameState): GameState {
  if (state.phase !== 'booth') return state;
  if (state.clock < DAY_SECONDS && state.index < state.queue.length) return state;
  const expenses = EXPENSES[state.day] ?? [];
  const spent = expenses.reduce((sum, e) => sum + e.amount, 0);
  const before = state.savings;
  const after = before + state.earned - state.fines - spent;
  const served = Math.min(state.index, state.queue.length);
  return {
    ...state,
    clock: Math.min(state.clock, DAY_SECONDS),
    phase: 'ledger',
    savings: after,
    ledger: { earned: state.earned, fines: state.fines, expenses, before, after, served, missed: state.queue.length - served },
  };
}

/** Leave the ledger: fired if broke, a winner after the last day, otherwise on to the next memo. */
export function nextDay(state: GameState): GameState {
  if (state.phase !== 'ledger') return state;
  if (state.savings < 0) return { ...state, phase: 'fired' };
  if (state.day >= LAST_DAY) return { ...state, phase: 'won' };
  const day = state.day + 1;
  return {
    ...state,
    day,
    phase: 'memo',
    queue: createQueue(day, state.seed),
    index: 0,
    clock: 0,
    peeked: false,
    correct: 0,
    writeUps: 0,
    earned: 0,
    fines: 0,
    last: null,
    ledger: null,
  };
}

/** "2:45 PM" for a shift clock in real seconds. */
export function formatClock(clock: number): string {
  const minutes = OPEN_HOUR * 60 + Math.floor((clock / DAY_SECONDS) * (CLOSE_HOUR - OPEN_HOUR) * 60);
  const h24 = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60 / 5) * 5;
  const h12 = ((h24 + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 >= 12 ? 'PM' : 'AM'}`;
}
