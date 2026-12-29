import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import SpiderClient from './SpiderClient';

export const metadata: Metadata = {
  title: 'Spider Solitaire',
  description: 'Spider solitaire with 1, 2 or 4 suits, undo, hints, and a daily deal. No ad banner.',
};

export default function SpiderPage() {
  return (
    <div className="min-h-screen p-3 sm:p-8 max-w-5xl mx-auto">
      <Header title="Spider" subtitle="1, 2 or 4 suits. No ad banner." />
      <SpiderClient />
      <Footer />
    </div>
  );
}
