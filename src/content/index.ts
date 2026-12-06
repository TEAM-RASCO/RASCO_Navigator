import catalogJson from './catalog.json';
import newsJson from './news.json';
import wikiJson from './wiki.json';
import type { Catalog, Game, NewsFile, WikiFile } from './schema';

export const catalog = catalogJson as Catalog;
export const news = newsJson as NewsFile;
export const wiki = wikiJson as WikiFile;

export const gamesSorted = (): Game[] => [...catalog.games].sort((a, b) => a.order - b.order);
export const gameById = (id: string): Game | undefined => catalog.games.find((g) => g.id === id);
export const nearReleaseGames = (): Game[] => gamesSorted().filter((g) => g.nearRelease);
export const featuredGames = (): Game[] => gamesSorted().filter((g) => g.featured);
export const newsSorted = () => [...news.articles].sort((a, b) => b.date.localeCompare(a.date));
export const mediaUrl = (src: string, w: number) => `${src}-${w}.webp`;
