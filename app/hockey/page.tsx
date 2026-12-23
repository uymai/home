import type { Metadata } from 'next';
import HockeyClient from './HockeyClient';

export const metadata: Metadata = {
  title: 'Checks and Creases',
  description: 'Pass-and-play tabletop hockey for two: roll a d20 to skate, then pass, shoot or check.',
};

export default function HockeyPage() {
  return <HockeyClient />;
}
