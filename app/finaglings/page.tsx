import type { Metadata } from "next";
import Footer from "../components/Footer";
import Header from "../components/Header";
import LinkCard from "../components/LinkCard";
import SkillCard from "../components/SkillCard";

export const metadata: Metadata = {
  title: "Finaglings",
  description: "One-off projects, prototypes, and side experiments that deserve a home of their own.",
};

type Project = {
  title: string;
  description: string;
  url: string;
  icon: string;
  color: string;
};

function ProjectSection({ title, projects }: { title: string; projects: Project[] }) {
  return (
    <section className="mt-12">
      <h2 className="text-2xl font-bold mb-6">{title}</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {projects.map((project, index) => (
          <LinkCard
            key={index}
            title={project.title}
            description={project.description}
            url={project.url}
            icon={project.icon}
            color={project.color}
          />
        ))}
      </div>
    </section>
  );
}

export default function FinaglingsPage() {
  const misc: Project[] = [
    {
      title: "Nightlight",
      description: "Bright demoscene-style nightlight — plasma, tunnel, metaballs, moiré rings, and pixel fire — swipe between them, tap to control.",
      url: "/finaglings/nightlight",
      icon: "/window.svg",
      color: "bg-indigo-100 dark:bg-indigo-950",
    },
    {
      title: "Steve's Game",
      description: "Steve picks a number 1–100. Earn $5 for a first-guess win, losing $1 for each additional try. Can you beat Steve?",
      url: "/steves-game",
      icon: "/window.svg",
      color: "bg-amber-100 dark:bg-amber-950",
    },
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
  ];

  const mathProjects: Project[] = [
    {
      title: "Toilet Paper Math",
      description: "Which pack is the better deal? Enter price and count for two options and see the price-per-unit breakdown instantly.",
      url: "/finaglings/toilet-paper-math",
      icon: "/window.svg",
      color: "bg-yellow-100 dark:bg-yellow-950",
    },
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
  ];

  const adultingApps: Project[] = [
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
  ];

  const notGames: Project[] = [
    {
      title: "Solitaire",
      description: "Klondike solitaire, Draw 1 or Draw 3, with undo and auto-finish. Same game as on Windows, minus the ad banner.",
      url: "/finaglings/solitaire",
      icon: "/window.svg",
      color: "bg-emerald-100 dark:bg-emerald-950",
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
  ];

  const dartsProjects: Project[] = [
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
  ];

  const fitnessProjects: Project[] = [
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
  ];

  const claudeSkills = [
    {
      title: "Setlist to Apple Music",
      description: "Paste in a setlist and it builds an Apple Music playlist with AppleScript. Songs in your library are added automatically, and the rest open in Apple Music one by one for a quick add.",
      filename: "setlist-to-apple-music.md",
      note: "I'm sure there's an easier way, but here's how I roll.",
    },
  ];

  return (
    <div className="min-h-screen p-8 sm:p-12 max-w-6xl mx-auto">
      <Header
        title="Finaglings"
        subtitle="One-off projects, prototypes, and side experiments that deserve a home of their own"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {misc.map((project, index) => (
          <LinkCard
            key={index}
            title={project.title}
            description={project.description}
            url={project.url}
            icon={project.icon}
            color={project.color}
          />
        ))}
      </div>

      <ProjectSection title="Just a little bit of math" projects={mathProjects} />
      <ProjectSection title="Adulting Apps" projects={adultingApps} />
      <ProjectSection title="I'd call these games if they were fun" projects={notGames} />
      <ProjectSection title="Darts" projects={dartsProjects} />
      <ProjectSection title="Fitness" projects={fitnessProjects} />

      <section className="mt-16">
        <h2 className="text-2xl font-bold mb-2">Claude Skills</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
          Custom skills I&apos;ve made for{" "}
          <a
            href="https://claude.ai/code"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-gray-900 dark:hover:text-gray-100"
          >
            Claude Code
          </a>
          . Drop a <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">.md</code> file into your project&apos;s <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">skills/</code> folder and it becomes a slash command.
        </p>
        <div className="flex flex-col gap-4">
          {claudeSkills.map((skill, index) => (
            <SkillCard key={index} {...skill} />
          ))}
        </div>
      </section>

      <Footer />
    </div>
  );
}
