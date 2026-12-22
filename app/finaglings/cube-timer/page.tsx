import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import CubeTimerClient from './CubeTimerClient';

export const metadata: Metadata = {
  title: "Cube Timer",
  description: "A Rubik's cube timer for single cubes or groups solved back to back, with averages, charts, and export/import.",
};

export default function CubeTimerPage() {
  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-2xl mx-auto">
      <Header title="Cube Timer" subtitle="Hold space or the pad until it turns green, release to start, tap to stop." />
      <CubeTimerClient />
      <Footer />
    </div>
  );
}
