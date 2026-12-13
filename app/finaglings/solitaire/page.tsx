import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import SolitaireClient from './SolitaireClient';

export const metadata: Metadata = {
  title: 'Solitaire',
  description: 'Klondike solitaire with Draw 1 and Draw 3, undo, and auto-finish. No ad banner.',
};

export default function SolitairePage() {
  return (
    <div className="min-h-screen p-3 sm:p-8 max-w-4xl mx-auto">
      <Header title="Solitaire" subtitle="Klondike, Draw 1 or Draw 3. No ad banner." />
      <SolitaireClient />
      <Footer />
    </div>
  );
}
