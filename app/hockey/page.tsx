import type { Metadata } from 'next';
import HockeyClient from './HockeyClient';

export const metadata: Metadata = {
  title: 'Checks and Creases',
  description: 'Pass-and-play tabletop hockey for two: roll a d20 to skate, then pass, shoot or check.',
};

export default function HockeyPage() {
  return (
    <>
      <HockeyClient />
      {/* Here rather than in HockeyClient because the page is built ahead of time. The browser
          would work the year out again, and disagree with the page every January. */}
      <footer className="pb-12 text-center text-sm text-gray-500 dark:text-gray-400">
        <p>© {new Date().getFullYear()} uymai.net. All rights reserved.</p>
      </footer>
    </>
  );
}
