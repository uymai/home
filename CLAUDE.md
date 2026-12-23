# CLAUDE.md

## Project Overview

Personal homepage built with Next.js 15, React 19, TypeScript, and Tailwind CSS v4. Contains several mini-apps and pages:

- **Recipes** (`/recipes`) — recipe browser backed by JSON data in `data/`
- **Steve's Game** (`/steves-game`) — number-based game with hardcoded ROB_HARD_NUMBERS
- **Gaming** (`/gaming`) — gaming-related page
- **Finaglings** (`/finaglings`) — miscellaneous page
- **Magic Square** (`/magic-square`) — magic square generator
- **Warp Protocol** (`/warp-protocol`) — simulation with step-through (Next Pick / Next Round) buttons
- **Checks and Creases** (`/hockey`) — self-contained two-player, pass-and-play hockey game; roll a d20 for movement points, then pass, shoot or check. Rules in `engine.ts` (balance constants at the top), geometry in `rink.ts`, dice in `dice.ts`. Must not import from the rest of the site
- **Discord** (`/discord`) — Discord-related page
- **Contact** (`/contact`) — contact page

## Commands

```bash
npm run dev        # Start dev server (Turbopack)
npm run build      # Run tests then build
npm run test       # Run Vitest tests (also runs before build)
npm run test:watch # Watch mode tests
npm run lint       # ESLint
```

## Architecture

- `app/` — Next.js App Router pages and components
- `app/components/` — Shared components (Header, Footer, LinkCard, etc.)
- `lib/` — Shared utilities (e.g., `recipes.ts`)
- `data/` — Static JSON data files
- `test/` — Test files (Vitest)
- `skills/` — Claude Code custom skills

## Testing

Tests use Vitest. Run `npm test` before committing. The `prebuild` script runs tests automatically.

Test files live in both `test/` and colocated with source (e.g., `app/warp-protocol/engine.test.ts`).

## Guitar Lizard (`/finaglings/guitar-lizard`)

Scale data lives in `app/finaglings/guitar-lizard/scales.ts`. To add a new scale, call `generateScalePositions` with a sorted interval array (semitones from root) and append an entry to `SCALES`:

```ts
{ id: 'my-scale', name: 'My Scale', positions: generateScalePositions([0, 2, 4, 7, 9]) }
```

`generateScalePositions` produces one fretboard position per scale degree. It uses `OPEN_STRINGS_FROM_E = [0, 5, 10, 3, 7, 0]` (standard tuning pitches from low E=0), which correctly handles the B-string 4-semitone gap. The `startOffset` of each position equals its scale degree interval, so positions anchor correctly for all 12 keys via `ROOT_FRETS` in the client.
