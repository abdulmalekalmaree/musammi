// A Back or Forward onto the app is served from Chrome's HTTP cache without asking the server (the document AND its
// script: `must-revalidate` is not honoured on a history navigation, only `no-store` is). On 2026-12-07 00:57 he opened
// «دليل البدء» (/guide) from the mushaf, pressed Back at 01:00, and the app came back as the 11-21 build
// (index-BFcY9nRn), cached under /mushaf two weeks earlier: the installed app starts at /mushaf?k=KEY and the address
// is rewritten to /mushaf, so /mushaf itself is fetched from the network only on a reload. Seven sessions ran the old
// code until his reload at 01:32 (archive/campaign-2026-12-15/I1.md, reproduced in headless Chrome: I1/exp*.mjs).
// Since then the app's HTML is sent `no-store` (client/public/_headers); a copy cached before that still answers a
// Back, so each load asks the server again for the addresses a Back can land on: an answer with `no-store` takes the
// old copy out of the cache, and the next Back goes to the network.

/** The addresses a Back/Forward onto the app can load: its two screens and the page's own address (query kept). */
export function entryUrls(pathname: string, search: string): string[] {
  return [...new Set(['/', '/mushaf', pathname + search])];
}

/** Ask the server for each address, bypassing the cache (the answer replaces or removes the cached copy). Never throws;
 *  run after load, off the session's path (two small HTML requests). */
export function refreshEntryCopies(
  pathname: string,
  search: string,
  get: (url: string, init: RequestInit) => Promise<unknown> = (u, i) => fetch(u, i),
): Promise<void> {
  return Promise.all(
    entryUrls(pathname, search).map((u) => get(u, { cache: 'reload', credentials: 'same-origin' }).catch(() => undefined)),
  ).then(() => undefined);
}

/** A load Chrome may have served from its cache without asking the server: Back/Forward, or a discarded app restored.
 *  The page checks its build at once then (update.ts reloadIfStale), not only when shown again (S1 §5, I1). */
export const cachedLoad = (pageLoad: string): boolean => pageLoad.startsWith('back_forward') || pageLoad.includes('discarded');
