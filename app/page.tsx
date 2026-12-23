import Link from "next/link";
import CategoryCard from "./components/CategoryCard";
import Footer from "./components/Footer";
import Header from "./components/Header";
import { CATEGORIES } from "./finaglings/projects";

export default function Home() {
  return (
    <div className="min-h-screen p-8 sm:p-12 max-w-6xl mx-auto">
      <Header title="uymai.net" subtitle="Some of my links and projects">
        <div className="mt-6">
          <Link
            href="/contact"
            className="inline-block rounded-lg bg-indigo-600 px-5 py-2 font-medium text-white hover:bg-indigo-700 transition-colors"
          >
            Contact
          </Link>
        </div>
      </Header>

      <main>
        <h2 className="text-2xl font-bold">Finaglings</h2>
        <p className="mt-1 mb-6 text-gray-600 dark:text-gray-400">
          One-off experiments, prototypes, and odd little projects worth keeping around
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {CATEGORIES.map((category) => (
            <CategoryCard key={category.slug} category={category} />
          ))}
        </div>
      </main>

      <Footer />
    </div>
  );
}
