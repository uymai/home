import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import sitemap from '../sitemap';
import { SITE_URL } from '../site';
import { CATEGORIES } from './projects';

const root = process.cwd();
const projects = CATEGORIES.flatMap((category) => category.projects);
const internal = projects.map(({ url }) => url).filter((url) => url.startsWith('/'));

describe('finaglings categories', () => {
  it('never reuses a slug or an app folder name', () => {
    const slugs = CATEGORIES.map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(existsSync(join(root, 'app/finaglings', slug)), slug).toBe(false);
    }
  });

  it('lists each project once, and every internal link has a page', () => {
    expect(new Set(projects.map(({ url }) => url)).size).toBe(projects.length);
    for (const url of internal) {
      const exists =
        existsSync(join(root, 'app', url, 'page.tsx')) || existsSync(join(root, 'public', `${url}.html`));
      expect(exists, url).toBe(true);
    }
  });

  it('lists every mini-app folder', () => {
    const folders = readdirSync(join(root, 'app/finaglings'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('['))
      .map((entry) => `/finaglings/${entry.name}`);
    expect(internal).toEqual(expect.arrayContaining(folders));
  });

  it('puts every internal project in the sitemap', () => {
    const urls = sitemap().map(({ url }) => url);
    expect(urls).toEqual(expect.arrayContaining(internal.map((url) => `${SITE_URL}${url}`)));
  });
});
