import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Footer from "../../components/Footer";
import Header from "../../components/Header";
import LinkCard from "../../components/LinkCard";
import SkillCard from "../../components/SkillCard";
import { CATEGORIES } from "../projects";

type Props = { params: Promise<{ category: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return CATEGORIES.map(({ slug }) => ({ category: slug }));
}

async function findCategory(params: Props["params"]) {
  const { category: slug } = await params;
  return CATEGORIES.find((category) => category.slug === slug) ?? notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { title, description } = await findCategory(params);
  return { title, description };
}

export default async function CategoryPage({ params }: Props) {
  const { title, description, projects, skills } = await findCategory(params);

  return (
    <div className="min-h-screen p-8 sm:p-12 max-w-6xl mx-auto">
      <Header title={title} subtitle={description} />

      <main>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          {projects.map((project) => (
            <LinkCard key={project.url} {...project} />
          ))}
        </div>

        {skills && (
          <section className="mt-16">
            <h2 className="text-2xl font-bold mb-2">Claude Skills</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
              Custom skills I&apos;ve made for{" "}
              <a
                href="https://claude.ai/code"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-gray-900 dark:hover:text-gray-100"
              >
                Claude Code
              </a>
              . Drop a <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">.md</code> file into your project&apos;s <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">skills/</code> folder and it becomes a slash command.
            </p>
            <div className="flex flex-col gap-4">
              {skills.map((skill) => (
                <SkillCard key={skill.filename} {...skill} />
              ))}
            </div>
          </section>
        )}

        <p className="mt-12 text-center">
          <Link href="/" className="text-blue-600 dark:text-blue-400 hover:underline">
            ← All finaglings
          </Link>
        </p>
      </main>

      <Footer />
    </div>
  );
}
