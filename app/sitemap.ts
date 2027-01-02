import type { MetadataRoute } from "next";
import { CATEGORIES, categoryPath } from "./finaglings/projects";
import { SITE_URL } from "./site";

// Public, linked pages only. /wishlist is intentionally unlisted.
const PATHS = [
  "/",
  "/discord",
  "/steam",
  "/contact",
  ...CATEGORIES.map(categoryPath),
  "/finaglings/nightlight",
  "/finaglings/guitar-lizard",
  "/finaglings/cube-timer",
  "/finaglings/cello-sneak",
  "/finaglings/no-bags-please",
  "/finaglings/solitaire",
  "/finaglings/freecell",
  "/finaglings/spider",
  "/finaglings/toilet-paper-math",
  "/finaglings/binary",
  "/finaglings/big-o",
  "/finaglings/np-complete",
  "/finaglings/sorting-algorithms",
  "/finaglings/bobs-27",
  "/finaglings/dart-game",
  "/finaglings/dart-checkout",
  "/finaglings/hawkins-legion-darts",
  "/finaglings/workout-tracker",
  "/finaglings/pushup-hill",
  "/steves-game",
  "/number-grid",
  "/magic-square",
  "/warp-protocol",
  "/hockey",
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((path) => ({ url: `${SITE_URL}${path}` }));
}
