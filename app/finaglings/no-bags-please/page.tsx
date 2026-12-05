import type { Metadata } from 'next';
import Footer from '../../components/Footer';
import Header from '../../components/Header';
import NoBagsPleaseClient from './NoBagsPleaseClient';

export const metadata: Metadata = {
  title: 'No Bags, Please',
  description:
    "You're the door guard at Canadian Tire. Is a cello a bag? Is a harp? Stamp it, follow Head Office's memos, and make rent.",
};

export default function NoBagsPleasePage() {
  return (
    <div className="min-h-screen p-4 sm:p-8 max-w-4xl mx-auto">
      <Header title="No Bags, Please" subtitle="You're the guard now. Is a harp a bag? Head Office says it depends." />
      <NoBagsPleaseClient />
      <Footer />
    </div>
  );
}
