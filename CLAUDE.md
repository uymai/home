# CLAUDE.md

## Project Overview

Personal homepage built with Next.js 16, React 19, TypeScript, and Tailwind CSS v4. The home page (`app/page.tsx`) is the index of everything else:

- **Finaglings** — experiments and mini-apps, grouped into categories. The home page lists every app by name and each category has a page with descriptions at `/finaglings/<slug>` (`app/finaglings/[category]/page.tsx`). To add an app, add an entry to `CATEGORIES` in `app/finaglings/projects.ts`; both pages pick it up. `/finaglings` itself redirects to the home page.
- **Contact** (`/contact`) — GitHub, Mastodon, Discord and Steam, linked from the button at the top of the home page
- **Discord** (`/discord`) — casual gaming Discord server
- **Steam** (`/steam`) — live Steam profile, recent games, and achievements, fetched server-side by `app/api/steam/route.ts` (needs `STEAM_API_KEY` and `STEAM_USER_ID` env vars)
- **Wishlist** (`/wishlist`, items in `app/wishlist/items.ts`) — intentionally unlinked and left out of the sitemap
- **Recipes** (`/recipes`) — redirects to https://grimoire.uymai.net (configured in `next.config.ts`)

Mini-apps linked from Finaglings:

- Under `/finaglings/`: `nightlight`, `guitar-lizard`, `toilet-paper-math`, `binary`, `big-o`, `np-complete`, `sorting-algorithms`, `bobs-27`, `dart-game`, `dart-checkout`, `workout-tracker`, `pushup-hill` (five-set pushups, three days a week, working up to 100; set split, session steps and timer lengths in `engine.ts`, last five sessions, rest days and the weekly streak (3 days, Monday to Sunday) and JSON export/import in `storage.ts`), `cello-sneak` (top-down canvas stealth game; pure `engine.ts` with level data and balance constants, `audio.ts` for WebAudio sounds), `no-bags-please` (satirical door-guard inspection game, the Cello Sneak sequel; day memos, rules in `expectedDecision`, items and balance constants in `engine.ts`, SVG item drawings in `art.tsx`), `solitaire` (Klondike, Draw 1/3; pure rules in `engine.ts`; seeds, the daily deal and share text in `daily.ts`; URLs `?seed=N`, `?daily[=YYYY-MM-DD]`, `&draw=1|3`, and `?test=finish` for a board one tap from winning; card-back images in `public/finaglings/solitaire/` (`card-back*.jpg`, listed in `CARD_BACKS` in `app/components/cards/CardViews.tsx`; the player's pick is saved in localStorage and shared by all three card games)), `freecell` (Microsoft deal numbers in `msDeal`, so `?game=N` matches Windows; safe auto-moves to the foundations after every move; `?daily`, `?test=finish`), `spider` (1, 2 or 4 suits, Windows scoring, hints; `?seed=N&suits=1|2|4`, `?daily`, `?test=finish`). The three solitaires share `app/components/cards/`: card types, decks and the seeded shuffle (`deck.ts`), seeds and daily dates (`seed.ts`), card faces, backs, the back picker and the win overlay (`CardViews.tsx`), tap-or-drag (`drag.ts`), and undo history, the clock and sharing (`useCardGame.ts`). Each game keeps its rules in its own pure `engine.ts`.
- **Hawkins Legion Darts** (`/finaglings/hawkins-legion-darts`) — a standalone HTML page in `public/finaglings/hawkins-legion-darts.html`, served at the clean URL by a rewrite in `next.config.ts`.
- At the top level: **Steve's Game** (`/steves-game`, number-guessing game with hardcoded `ROB_HARD_NUMBERS`), **Number Grid** (`/number-grid`), **Magic Square** (`/magic-square`), and **Warp Protocol** (`/warp-protocol`, push-your-luck bag-builder; rules and balance constants live in `engine.ts`), and **Checks and Creases** (`/hockey`, two-player pass-and-play hockey: roll a d20 (d10 after a faceoff) for movement points, then pass (as many as connect), shoot or check, with offside at the blue lines; winning a check gives your action back, missing one gives them extra movement; ending your turn with the puck and your action unused protects it; tap any reachable square to skate there (`skateRoutes`), with undo; rules and balance constants in `engine.ts`, rink geometry in `rink.ts`, dice and odds in `dice.ts`; one-screen layout in `HockeyClient.tsx`, reachable squares in `SkateRange.tsx`, buttons in `ActionPanel.tsx`, who can be passed to in `options.ts`, hints in `advice.ts`, camera maths in `camera.ts`, accidental taps in `useStrayTaps.ts`, dice results and goals in `ResultOverlay.tsx`, the one-timer clip in `replay.ts` and `useReplay.ts`, screen reader text in `announce.ts`; tests build positions with `testBoard.ts`; will be split into its own project, so it must not import from the rest of the site).

## Commands

```bash
npm run dev        # Start dev server (Turbopack)
npm run build      # Run tests then build
npm run test       # Run Vitest tests (also runs before build)
npm run test:watch # Watch mode tests
npm run lint       # ESLint (flat config in eslint.config.mjs)
npm run lint:ci    # ESLint, failing on any warning (what CI runs)
npm run typecheck  # Generate Next.js route types, then run tsc
```

## Architecture

- `app/` — Next.js App Router pages and components
- `app/components/` — Shared components (Header, Footer, LinkCard, etc.)
- `app/api/` — Route handlers (currently just `steam`)
- `public/` — Static assets: link-card icons, PWA `manifest.json` and `icons/`
- `skills/` — Claude Code custom skills
- `app/site.ts` — `SITE_URL`, used by `metadataBase`, `sitemap.ts`, and `robots.ts`

Mini-apps keep their logic next to their page, usually as a `*Client.tsx` component plus a plain `engine.ts` / data module.

Nightlight patterns are canvas effects: pixel math lives in `app/finaglings/nightlight/effects.ts`, and each pattern is an entry in `EFFECTS` in `renderers.ts` (add one there and it shows up in the swipe/dot picker).

## Metadata

The root layout sets a title template (`%s — uymai.net`). Every `page.tsx` exports `metadata` with a short `title` and `description`. When adding a public page, add its path to `app/sitemap.ts`. The social preview card is generated by `app/opengraph-image.tsx` (reused by `twitter-image.tsx`).

## Testing

Tests use Vitest. Run `npm test` before committing. The `prebuild` script runs tests automatically.

Test files are colocated with source as `*.test.ts` (e.g., `app/warp-protocol/engine.test.ts`, `app/finaglings/workout-tracker/storage.test.ts`).

## CI

`.github/workflows/ci.yml` runs `lint:ci`, `typecheck` and the tests on every pull request and on `main`. Vercel does the production build. `lint:ci` fails on any warning. For values the server can't know (localStorage, browser features, random numbers), use `app/hooks/useHydrated.ts` instead of setting state in an effect. Dependabot opens grouped dependency updates monthly.

## Guitar Lizard (`/finaglings/guitar-lizard`)

Scale data lives in `app/finaglings/guitar-lizard/scales.ts`. To add a new scale, call `generateScalePositions` with a sorted interval array (semitones from root) and append an entry to `SCALES`:

```ts
{ id: 'my-scale', name: 'My Scale', positions: generateScalePositions([0, 2, 4, 7, 9]) }
```

`generateScalePositions` produces one fretboard position per scale degree. It uses `OPEN_STRINGS_FROM_E = [0, 5, 10, 3, 7, 0]` (standard tuning pitches from low E=0), which correctly handles the B-string 4-semitone gap. The `startOffset` of each position equals its scale degree interval, so positions anchor correctly for all 12 keys via `ROOT_FRETS` in the client.
