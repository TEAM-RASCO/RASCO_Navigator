import catalogJson from './catalog.json';
import newsJson from './news.json';
import wikiJson from './wiki.json';
import authorsJson from './authors.json';
import changelogJson from './changelog.json';
import { isPublishedAt, type AuthorsFile, type Catalog, type ChangelogFile, type Game, type NewsFile, type WikiFile } from './schema';

export const catalog = catalogJson as Catalog;
export const news = newsJson as NewsFile;
export const wiki = wikiJson as WikiFile;
export const authors = authorsJson as AuthorsFile;
export const changelog = changelogJson as ChangelogFile;
export const authorById = (id: string) => authors.authors.find((a) => a.id === id);

export const gamesSorted = (): Game[] => [...catalog.games].sort((a, b) => a.order - b.order);
export const gameById = (id: string): Game | undefined => catalog.games.find((g) => g.id === id);
export const nearReleaseGames = (): Game[] => gamesSorted().filter((g) => g.nearRelease);
export const featuredGames = (): Game[] => gamesSorted().filter((g) => g.featured);
/** published articles only (scheduled ones stay hidden until publishAt), pinned first, then newest */
export const newsSorted = (now = Date.now()) => news.articles.filter((a) => isPublishedAt(a, now)).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.date.localeCompare(a.date));
export const mediaUrl = (src: string, w: number) => `${src}-${w}.webp`;
