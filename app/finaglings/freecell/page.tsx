import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import FreeCellClient from './FreeCellClient';

export const metadata: Metadata = {
  title: 'FreeCell',
  description: 'FreeCell solitaire with the Windows game numbers, undo, auto-moves to the foundations, and a daily deal. No ad banner.',
};

export default function FreeCellPage() {
  return (
    <div className="min-h-screen p-3 sm:p-8 max-w-4xl mx-auto">
      <Header title="FreeCell" subtitle="Four free cells, no luck involved. No ad banner." />
      <FreeCellClient />
      <Footer />
    </div>
  );
}
