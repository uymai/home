import type { Metadata } from "next";
import Link from "next/link";
import Footer from "../components/Footer";
import Header from "../components/Header";
import LinkCard from "../components/LinkCard";

export const metadata: Metadata = {
  title: "Contact",
  description: "Where to find me online.",
};

const LINKS = [
  {
    title: "GitHub",
    description: "Explore my open source projects and contributions",
    url: "https://github.com/uymai",
    icon: "/github.svg",
    color: "bg-gray-100 dark:bg-gray-900",
  },
  {
    title: "Mastodon",
    description: "Follow me for updates, thoughts, and discussions",
    url: "https://mstdn.io/@uymai",
    icon: "/mastodon.svg",
    color: "bg-purple-100 dark:bg-purple-950",
  },
  {
    title: "Discord",
    description: "Join me on Discord, where I hang out and chat in various servers",
    url: "/discord",
    icon: "/discord.svg",
    color: "bg-indigo-100 dark:bg-indigo-950",
  },
  {
    title: "Steam",
    description: "Live Steam activity — recent games and achievements",
    url: "/steam",
    icon: "/steam.svg",
    color: "bg-slate-100 dark:bg-slate-900",
  },
];

export default function Contact() {
  return (
    <div className="min-h-screen p-8 sm:p-12 max-w-6xl mx-auto">
      <Header title="Contact" subtitle="Where to find me online" />

      <main>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {LINKS.map((link) => (
            <LinkCard key={link.title} {...link} />
          ))}
        </div>
        <p className="mt-12 text-center">
          <Link href="/" className="text-blue-600 dark:text-blue-400 hover:underline">
            ← Back to homepage
          </Link>
        </p>
      </main>

      <Footer />
    </div>
  );
}
