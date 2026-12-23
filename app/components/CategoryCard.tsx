import Link from "next/link";
import { categoryPath, type Category } from "../finaglings/projects";

const ITEM_CLASS =
  "inline-block rounded-md bg-white/70 px-3 py-2 text-sm font-medium hover:bg-white dark:bg-black/30 dark:hover:bg-black/60 transition-colors";

export default function CategoryCard({ category }: { category: Category }) {
  const { title, description, color, projects, skills = [] } = category;
  const path = categoryPath(category);

  return (
    <section className={`rounded-lg p-6 ${color}`}>
      <h3 className="text-xl font-bold">
        <Link href={path} className="hover:underline">
          {title} <span aria-hidden="true">›</span>
        </Link>
      </h3>
      <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">{description}</p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {projects.map((project) => {
          const isExternal = project.url.startsWith("http");
          return (
            <li key={project.url}>
              <Link
                href={project.url}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                className={ITEM_CLASS}
              >
                {project.title}
                {isExternal && <span aria-hidden="true"> ↗</span>}
              </Link>
            </li>
          );
        })}
        {skills.map((skill) => (
          <li key={skill.filename}>
            <Link href={path} className={ITEM_CLASS}>
              {skill.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
