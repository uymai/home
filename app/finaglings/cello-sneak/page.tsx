import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import CelloSneakClient from './CelloSneakClient';

export const metadata: Metadata = {
  title: "Cello Sneak",
  description: "Sneak a cello past a security guard and into Canadian Tire. A top-down stealth game.",
};

export default function CelloSneakPage() {
  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-4xl mx-auto">
      <Header title="Cello Sneak" subtitle="Get the cello into Canadian Tire. Don't let the guard see it." />
      <CelloSneakClient />
      <Footer />
    </div>
  );
}
