import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import PushupHillClient from './PushupHillClient';

export const metadata: Metadata = {
  title: "Pushup Hill",
  description: "Work up to 100 pushups, three days a week, five sets at a time.",
};

export default function PushupHillPage() {
  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-xl mx-auto">
      <Header title="Pushup Hill" subtitle="Work up to 100 pushups, three days a week" />
      <PushupHillClient />
      <Footer />
    </div>
  );
}
