export type Project = {
  title: string;
  description: string;
  url: string;
  icon: string;
  color: string;
};

/** A downloadable Claude Code skill; the file lives in `public/skills/`. */
export type Skill = {
  title: string;
  description: string;
  filename: string;
  note?: string;
};

export type Category = {
  /** URL segment: `/finaglings/<slug>`. Must not match a mini-app's folder name. */
  slug: string;
  title: string;
  description: string;
  color: string;
  projects: Project[];
  skills?: Skill[];
};

/** Every finagling, by category. Drives the home page and the category pages. */
export const CATEGORIES: Category[] = [
  {
    slug: "games",
    title: "Games",
    description: "I'd call these games if they were fun",
    color: "bg-red-100 dark:bg-red-950",
    projects: [
      {
        title: "Checks and Creases",
        description: "Pass-and-play tabletop hockey for two. Roll a d20 to skate, then pass, shoot or check. Act early for better odds.",
        url: "/hockey",
        icon: "/window.svg",
        color: "bg-blue-100 dark:bg-blue-950",
      },
      {
        title: "Solitaire",
        description: "Klondike solitaire, Draw 1 or Draw 3, with undo and auto-finish. Same game as on Windows, minus the ad banner.",
        url: "/finaglings/solitaire",
        icon: "/window.svg",
        color: "bg-emerald-100 dark:bg-emerald-950",
      },
      {
        title: "FreeCell",
        description: "Every card face up, four free cells, no luck. Game numbers match Windows, so #11982 is still unwinnable.",
        url: "/finaglings/freecell",
        icon: "/window.svg",
        color: "bg-teal-100 dark:bg-teal-950",
      },
      {
        title: "Spider",
        description: "Spider solitaire in 1, 2 or 4 suits, with undo and hints. Clear eight King-to-Ace runs. Also no ad banner.",
        url: "/finaglings/spider",
        icon: "/window.svg",
        color: "bg-green-100 dark:bg-green-950",
      },
      {
        title: "Cello Sneak",
        description: "Top-down stealth: sneak a cello past a security guard and into Canadian Tire. Hide in hedges, toss loonies, don't go bonk.",
        url: "/finaglings/cello-sneak",
        icon: "/window.svg",
        color: "bg-red-100 dark:bg-red-950",
      },
      {
        title: "No Bags, Please",
        description: "You're the guard now. Is a harp a bag? Head Office says it depends. Stamp bags, cellos, and one grand piano at the Canadian Tire door.",
        url: "/finaglings/no-bags-please",
        icon: "/window.svg",
        color: "bg-amber-100 dark:bg-amber-950",
      },
      {
        title: "Warp Protocol",
        description: "A self-contained protocol game experiment with its own rules, state, and play loop.",
        url: "/warp-protocol",
        icon: "/window.svg",
        color: "bg-sky-100 dark:bg-sky-950",
      },
      {
        title: "Warp Protocol Dark Pulse",
        description: "A more recent finagling crossed with a really old school project.",
        url: "https://warp-protocol-dark-pulse.uymai.net",
        icon: "/window.svg",
        color: "bg-slate-100 dark:bg-slate-950",
      },
      {
        title: "Steve's Game",
        description: "Steve picks a number 1–100. Earn $5 for a first-guess win, losing $1 for each additional try. Can you beat Steve?",
        url: "/steves-game",
        icon: "/window.svg",
        color: "bg-amber-100 dark:bg-amber-950",
      },
    ],
  },
  {
    slug: "math",
    title: "A little bit of math",
    description: "Numbers, puzzles, and how computers think",
    color: "bg-sky-100 dark:bg-sky-950",
    projects: [
      {
        title: "Number Grid",
        description: "Visualize numbers 1–1000 with highlights for skip counting, primes, and Fibonacci numbers.",
        url: "/number-grid",
        icon: "/window.svg",
        color: "bg-indigo-100 dark:bg-indigo-950",
      },
      {
        title: "Binary Numbers",
        description: "There are 10 kinds of people in the world. Learn to count in binary with just 0s and 1s, and count to 31 on one hand.",
        url: "/finaglings/binary",
        icon: "/window.svg",
        color: "bg-sky-100 dark:bg-sky-950",
      },
      {
        title: "Big O Complexity",
        description: "How much slower does a program get when you give it more to do? Compare the curves, read the code, and see what a faster computer really buys you.",
        url: "/finaglings/big-o",
        icon: "/window.svg",
        color: "bg-violet-100 dark:bg-violet-950",
      },
      {
        title: "NP-Complete",
        description: "What is P vs NP? Some of the hardest problems in computer science, explained for kids, with a backpack-packing game.",
        url: "/finaglings/np-complete",
        icon: "/window.svg",
        color: "bg-purple-100 dark:bg-purple-950",
      },
      {
        title: "Sorting Algorithms",
        description: "Watch Bubble, Insertion, Quick, Merge, Heap, and Tim Sort put a list in order, step by step, with Python code and easy explanations.",
        url: "/finaglings/sorting-algorithms",
        icon: "/window.svg",
        color: "bg-teal-100 dark:bg-teal-950",
      },
      {
        title: "Magic Square",
        description: "A one-off number toy that generates 4 x 4 magic squares for custom target sums.",
        url: "/magic-square",
        icon: "/globe.svg",
        color: "bg-cyan-100 dark:bg-cyan-950",
      },
    ],
  },
  {
    slug: "darts",
    title: "Darts",
    description: "Practice, checkouts, and league-night scoring",
    color: "bg-emerald-100 dark:bg-emerald-950",
    projects: [
      {
        title: "Bob's 27",
        description: "Track your score in the classic doubles practice game — 3 darts per double, rounds 1–20.",
        url: "/finaglings/bobs-27",
        icon: "/window.svg",
        color: "bg-orange-100 dark:bg-orange-950",
      },
      {
        title: "Dart Game",
        description: "Throw 3 darts on a regulation dartboard — click to aim and see your score.",
        url: "/finaglings/dart-game",
        icon: "/window.svg",
        color: "bg-rose-100 dark:bg-rose-950",
      },
      {
        title: "Checkout Chart",
        description: "Quick-reference checkout guide — enter your score and see the optimal darts to finish on a double.",
        url: "/finaglings/dart-checkout",
        icon: "/window.svg",
        color: "bg-red-100 dark:bg-red-950",
      },
      {
        title: "Hawkins Legion Darts",
        description: "League-night scorekeeper for 301/501/701 — players or teams, double out, round history, and high-round tracking.",
        url: "/finaglings/hawkins-legion-darts",
        icon: "/window.svg",
        color: "bg-emerald-100 dark:bg-emerald-950",
      },
    ],
  },
  {
    slug: "fitness",
    title: "Fitness",
    description: "Workout logs and a hill of pushups",
    color: "bg-orange-100 dark:bg-orange-950",
    projects: [
      {
        title: "Sweatsheet",
        description: "A simple spreadsheet-style workout log for tracking exercises, sets, and weights.",
        url: "https://uymai.github.io/SweatSheet/",
        icon: "/window.svg",
        color: "bg-green-100 dark:bg-green-950",
      },
      {
        title: "Workout Tracker",
        description: "Tap through preconfigured AMRAP workout programs activity by activity, logging rounds and optional weight as you go.",
        url: "/finaglings/workout-tracker",
        icon: "/window.svg",
        color: "bg-blue-100 dark:bg-blue-950",
      },
      {
        title: "Pushup Hill",
        description: "Work up to 100 pushups, three days a week: five sets that climb and come back down, skippable timers, rest days, and a weekly streak to protect.",
        url: "/finaglings/pushup-hill",
        icon: "/window.svg",
        color: "bg-orange-100 dark:bg-orange-950",
      },
    ],
  },
  {
    slug: "adulting",
    title: "Adulting",
    description: "Dinner, chores, and the price of toilet paper",
    color: "bg-yellow-100 dark:bg-yellow-950",
    projects: [
      {
        title: "Mealstorm",
        description: "A dinner planner side project for figuring out what to make before the week gets away from you.",
        url: "https://uymai.github.io/mealstorm/",
        icon: "/next.svg",
        color: "bg-emerald-100 dark:bg-emerald-950",
      },
      {
        title: "Tally Rally",
        description: "A shared todo list, but with points!",
        url: "https://tallyrally.uymai.net",
        icon: "/window.svg",
        color: "bg-violet-100 dark:bg-violet-950",
      },
      {
        title: "Toilet Paper Math",
        description: "Which pack is the better deal? Enter price and count for two options and see the price-per-unit breakdown instantly.",
        url: "/finaglings/toilet-paper-math",
        icon: "/window.svg",
        color: "bg-yellow-100 dark:bg-yellow-950",
      },
      {
        title: "Recipes",
        description: "My personal cookbook.",
        url: "https://grimoire.uymai.net",
        icon: "/file.svg",
        color: "bg-orange-100 dark:bg-orange-950",
      },
    ],
  },
  {
    slug: "odds-and-ends",
    title: "Odds and ends",
    description: "The drawer everything else goes in",
    color: "bg-violet-100 dark:bg-violet-950",
    projects: [
      {
        title: "Guitar Lizard",
        description: "Phone-friendly guitar scale practice — fretboard diagrams for the 5 pentatonic positions across minor, blues, and major, with screen stay-on.",
        url: "/finaglings/guitar-lizard",
        icon: "/window.svg",
        color: "bg-lime-100 dark:bg-lime-950",
      },
      {
        title: "Cube Timer",
        description: "Rubik's cube timer for single cubes or whole groups back to back, with best, average, Ao5/Ao12, a progress chart, and export/import — times shown to the hundredth, no flickering thousandths.",
        url: "/finaglings/cube-timer",
        icon: "/window.svg",
        color: "bg-fuchsia-100 dark:bg-fuchsia-950",
      },
      {
        title: "Nightlight",
        description: "Bright demoscene-style nightlight — plasma, tunnel, metaballs, moiré rings, and pixel fire — swipe between them, tap to control.",
        url: "/finaglings/nightlight",
        icon: "/window.svg",
        color: "bg-indigo-100 dark:bg-indigo-950",
      },
    ],
    skills: [
      {
        title: "Setlist to Apple Music",
        description: "Paste in a setlist and it builds an Apple Music playlist with AppleScript. Songs in your library are added automatically, and the rest open in Apple Music one by one for a quick add.",
        filename: "setlist-to-apple-music.md",
        note: "I'm sure there's an easier way, but here's how I roll.",
      },
    ],
  },
];

export function categoryPath(category: Category): string {
  return `/finaglings/${category.slug}`;
}
