// Destination photos, looked up in the browser and cached there.
//
// Every component on a page that needs a photo calls useDestinationPhoto(city). The requests are
// collected and sent to Wikipedia as ONE batched lookup, and the results are kept in localStorage
// for a week, so repeat visits don't contact Wikipedia's API at all.
import { useEffect, useSyncExternalStore } from 'react';
import { lookupWikiPhotos, type Photo } from './wikipedia';

export type { Photo };

/** Cities whose Wikipedia article has a different title ("New York" is the state's article). */
const ARTICLE_TITLES: Record<string, string> = { 'New York': 'New York City' };
const articleTitle = (city: string) => ARTICLE_TITLES[city] ?? city;

const STORAGE_KEY = 'destination-photos-v1';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // one week

type Saved = Record<string, { photo: Photo | null; savedAt: number }>;

function loadSaved(): Map<string, Photo | null> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Saved;
    const fresh = Object.entries(saved).filter(([, entry]) => Date.now() - entry.savedAt < MAX_AGE_MS);
    return new Map(fresh.map(([city, entry]) => [city, entry.photo]));
  } catch {
    return new Map(); // storage unavailable (e.g. private mode) or corrupted: just look them up again
  }
}

function save(cities: string[]) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Saved;
    for (const city of cities) saved[city] = { photo: photos.get(city) ?? null, savedAt: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Not being able to cache is fine; the photos still show for this visit.
  }
}

const photos = loadSaved(); // city -> photo (null = none)
const failed = new Set<string>(); // lookups that failed this visit (e.g. offline): show the placeholder
const pending = new Set<string>(); // requested, waiting to be sent in the next batch
const inFlight = new Set<string>();
const listeners = new Set<() => void>();

function request(city: string) {
  if (!city || photos.has(city) || failed.has(city) || inFlight.has(city) || pending.has(city)) return;
  pending.add(city);
  if (pending.size === 1) setTimeout(() => void sendBatch(), 0); // collect this render's requests first
}

async function sendBatch() {
  const cities = [...pending];
  pending.clear();
  cities.forEach((city) => inFlight.add(city));
  try {
    const titles = cities.map(articleTitle);
    const found = await lookupWikiPhotos(titles);
    cities.forEach((city, i) => photos.set(city, found.get(titles[i]!) ?? null));
    save(cities);
  } catch {
    cities.forEach((city) => failed.add(city));
  } finally {
    cities.forEach((city) => inFlight.delete(city));
    listeners.forEach((notify) => notify());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The city's photo: undefined while loading, null if there is none (or Wikipedia is unreachable). */
export function useDestinationPhoto(city: string): Photo | null | undefined {
  useEffect(() => request(city), [city]);
  return useSyncExternalStore(subscribe, () => (failed.has(city) ? null : photos.get(city)));
}

/** Attribution text required by the photos' Creative Commons licenses. */
export function photoCredit(photo: Photo): string {
  const parts = [photo.artist ?? 'Unknown author', photo.license].filter(Boolean);
  return `Photo: ${parts.join(', ')}, via Wikimedia Commons`;
}
