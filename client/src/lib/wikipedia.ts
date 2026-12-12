// Looks up the lead photo of Wikipedia articles, plus the author and license needed to credit it,
// straight from the browser. Uses the public MediaWiki Action API (no API key; `origin=*` allows
// cross-site requests): https://www.mediawiki.org/wiki/API:Main_page
//
// Two batched requests (up to 50 titles each):
//   1. prop=pageimages  -> the article's lead image file name and a thumbnail URL
//   2. prop=imageinfo   -> that file's author, license, and Commons description page

const API_URL = 'https://en.wikipedia.org/w/api.php';
const THUMBNAIL_WIDTH = 640; // Wikimedia rounds this up to one of its standard sizes
const BATCH_SIZE = 50; // the API's limit for titles per request

export interface Photo {
  url: string;
  pageUrl: string | null; // the photo's Commons page (full author + license details)
  artist: string | null;
  license: string | null;
}

interface TitleMapping {
  from: string;
  to: string;
}

interface PageImagesResponse {
  query?: {
    normalized?: TitleMapping[];
    redirects?: TitleMapping[];
    pages?: { title: string; pageimage?: string; thumbnail?: { source: string } }[];
  };
}

interface ImageInfoResponse {
  query?: {
    normalized?: TitleMapping[];
    pages?: {
      title: string;
      imageinfo?: { descriptionurl?: string; extmetadata?: Record<string, { value?: string } | undefined> }[];
    }[];
  };
}

async function callApi<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    ...params,
  });
  const url = `${API_URL}?${query.toString()}`;
  let res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 429 || res.status === 503) {
    // Too many requests / busy: wait a moment and try once more.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  }
  if (!res.ok) throw new Error(`Wikipedia API returned HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Follows the API's "normalized" and "redirects" lists from a requested title to the final title. */
function resolveTitle(title: string, ...mappings: (TitleMapping[] | undefined)[]): string {
  let current = title;
  for (const list of mappings) current = list?.find((m) => m.from === current)?.to ?? current;
  return current;
}

/** Credit fields are HTML (usually a link to the user page); keep only the text. */
function htmlToText(html: string | undefined): string | null {
  if (!html) return null;
  const text = new DOMParser()
    .parseFromString(html, 'text/html')
    .body.textContent?.replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 200) : null;
}

/**
 * Tidies Commons "Artist" credits. Derivative works list the source file and both authors, e.g.
 * "File:Chicago River ferry.jpg: John Picken derivative work: Georgfotoart"; this becomes
 * "John Picken, edited by Georgfotoart" (both people still get credit).
 */
export function cleanArtist(html: string | undefined): string | null {
  const text = htmlToText(html);
  if (!text) return null;
  const cleaned = text
    .replace(/File:[^:]+?\.(?:jpe?g|png|gif|svg|tiff?|webp)\s*:\s*/gi, '')
    .replace(/\s*derivative work\s*:\s*/gi, ', edited by ')
    .replace(/^[,\s]+/, '')
    .trim();
  return cleaned || text;
}

async function lookupBatch(titles: string[]): Promise<Map<string, Photo | null>> {
  const result = new Map<string, Photo | null>(titles.map((t) => [t, null]));

  const pageData = await callApi<PageImagesResponse>({
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: String(THUMBNAIL_WIDTH),
    redirects: '1',
    titles: titles.join('|'),
  });
  const pages = new Map((pageData.query?.pages ?? []).map((p) => [p.title, p]));
  const fileForTitle = new Map<string, { file: string; thumbnail: string }>();
  for (const title of titles) {
    const page = pages.get(resolveTitle(title, pageData.query?.normalized, pageData.query?.redirects));
    if (page?.pageimage && page.thumbnail?.source) {
      fileForTitle.set(title, { file: `File:${page.pageimage}`, thumbnail: page.thumbnail.source });
    }
  }
  if (fileForTitle.size === 0) return result;

  const infoData = await callApi<ImageInfoResponse>({
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName',
    titles: [...new Set([...fileForTitle.values()].map((f) => f.file))].join('|'),
  });
  const infoPages = new Map((infoData.query?.pages ?? []).map((p) => [p.title, p]));
  for (const [title, { file, thumbnail }] of fileForTitle) {
    const info = infoPages.get(resolveTitle(file, infoData.query?.normalized))?.imageinfo?.[0];
    result.set(title, {
      url: thumbnail,
      pageUrl: info?.descriptionurl ?? null,
      artist: cleanArtist(info?.extmetadata?.Artist?.value),
      license: htmlToText(info?.extmetadata?.LicenseShortName?.value),
    });
  }
  return result;
}

/** Lead photo for each article title (null = the article has no photo or doesn't exist). */
export async function lookupWikiPhotos(titles: string[]): Promise<Map<string, Photo | null>> {
  const results = new Map<string, Photo | null>();
  for (let i = 0; i < titles.length; i += BATCH_SIZE) {
    for (const [title, photo] of await lookupBatch(titles.slice(i, i + BATCH_SIZE)))
      results.set(title, photo);
  }
  return results;
}
