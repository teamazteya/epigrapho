/*
This file is part of the Epigrapho project, a fork of Notesnook
(https://notesnook.com/)

Copyright (C) 2023 Streetwriters (Private) Limited

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

import type { VerseRange } from "@notesnook/scripture-parser";
import type { ScriptureTextProvider, VerseTextOptions } from "./provider";
import {
  toTranslation,
  versification,
  versificationOf
} from "./versification.ts";

/**
 * Brand verses are cached apart from the embedded packs, in their own
 * database: the packs are a build artefact the app may rewrite wholesale,
 * while this is borrowed text with an expiry date. Neither is encrypted and
 * neither is synced — both are public scripture, not the person's notes.
 */
export const CACHE_DB = "epigrapho-scripture-cache";
export const CACHE_STORE = "verses";

/** Thirty days, the window the licence terms allow a copy to live for. */
export const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type CachedVerse = {
  text: string;
  /**
   * Version 2 keeps verse numbers; 3 also headings (HEADINGS_FORMAT). Legacy
   * rows remain usable offline.
   */
  format?: number;
  /** When the text was fetched, in milliseconds since the epoch. */
  fetchedAt: number;
};

/** The little of a key-value store this needs. Injectable so tests can see it. */
export type VerseCacheStore = {
  get(key: string): Promise<CachedVerse | undefined>;
  set(key: string, value: CachedVerse): Promise<void>;
};

/**
 * One row per translation and passage: "NBLA:JHN.3.16", "NBLA:JHN.3.16-3.18".
 * Built from the reference itself, not from any provider's id scheme: what is
 * cached is a reference in a translation, whoever happened to serve it.
 */
export function cacheKey(ref: VerseRange, translationId: string) {
  const start = `${ref.book}.${ref.chapter}.${ref.verse}`;
  if (!ref.endChapter && !ref.endVerse) return `${translationId}:${start}`;

  const endChapter = ref.endChapter ?? ref.chapter;
  const endVerse = ref.endVerse ?? ref.verse;
  return `${translationId}:${start}-${endChapter}.${endVerse}`;
}

function openCacheDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(CACHE_DB, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(CACHE_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function promisify<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The real store. A browser is needed; a test passes its own instead. */
export function indexedDbVerseCache(): VerseCacheStore {
  return {
    async get(key) {
      const db = await openCacheDb();
      try {
        return await promisify(
          db
            .transaction(CACHE_STORE, "readonly")
            .objectStore(CACHE_STORE)
            .get(key) as IDBRequest<CachedVerse | undefined>
        );
      } finally {
        db.close();
      }
    },
    async set(key, value) {
      const db = await openCacheDb();
      try {
        const transaction = db.transaction(CACHE_STORE, "readwrite");
        transaction.objectStore(CACHE_STORE).put(value, key);
        await new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
      } finally {
        db.close();
      }
    }
  };
}

export type CacheOptions = {
  store?: VerseCacheStore;
  ttlMs?: number;
  /** Injectable clock, so a test can age a row without waiting a month. */
  now?: () => number;
};

/**
 * Wraps a provider so a verse is asked for once and then read from disk until
 * it expires.
 *
 * An expired row is kept, not dropped: it is the last thing this app saw, and
 * Paso 4.3 offers it, clearly labelled, when there is no network. An empty
 * answer is never cached — it means "not this provider's translation", not "no
 * text" — and neither is a failure.
 */
export function withCache(
  provider: ScriptureTextProvider,
  { store, ttlMs = CACHE_TTL_MS, now = Date.now }: CacheOptions = {}
): ScriptureTextProvider {
  const cache = store ?? indexedDbVerseCache();
  return {
    async getVerseText(
      ref: VerseRange,
      translationId: string,
      options?: VerseTextOptions
    ) {
      const key = cacheKey(ref, translationId);
      const cached = await cache.get(key);
      const fresh = cached && now() - cached.fetchedAt < ttlMs;
      if (fresh && cached.format === HEADINGS_FORMAT)
        return options?.headings ? cached.text : withoutHeadings(cached.text);
      // A copy from before A7 still answers whoever does not want headings.
      if (fresh && cached.format === 2 && !options?.headings)
        return cached.text;

      const text = await provider.getVerseText(ref, translationId, options);
      if (text)
        await cache.set(key, {
          text,
          fetchedAt: now(),
          format: options?.headings
            ? HEADINGS_FORMAT
            : /^\[\d/.test(text)
            ? 2
            : 1
        });
      return text;
    }
  };
}

/**
 * Version 3 carries headings (A7). Their verse lines are the same as text
 * mode's — measured on 18 passages of the three translations on 2026-11-14 —
 * so one copy serves both kinds of caller.
 */
export const HEADINGS_FORMAT = 3;

/** The verse lines only, for a caller that did not ask for headings. */
export function withoutHeadings(text: string) {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("[§"))
    .join("\n");
}

/**
 * Wraps a provider so it is only ever asked for whole chapters, and any
 * passage is cut out of the copy kept here (1.8.1).
 *
 * API.Bible counts calls, 5000 a month for everyone who uses the app, and a
 * chapter costs the same single call as a verse. NTV, NBLA and NASB together
 * have 3567 chapters, so with a thirty day copy of each the quota holds however
 * many people read. For the server: a device keeps the passages it saw with
 * withCache instead.
 *
 * A chapter the translation does not have is answered with "" and never asked
 * for: a made-up reference must not cost a call.
 */
export function withChapterCache(
  provider: ScriptureTextProvider,
  {
    store,
    ttlMs = CACHE_TTL_MS,
    now = Date.now
  }: CacheOptions & { store: VerseCacheStore }
): ScriptureTextProvider {
  async function chapterText(
    book: string,
    chapter: number,
    translationId: string
  ) {
    const id = versificationOf(translationId);
    const last = versification(id).lastVerse.get(`${book} ${chapter}`);
    if (!last) return "";

    const whole: VerseRange = {
      book,
      chapter,
      verse: 1,
      endChapter: chapter,
      endVerse: last,
      versification: id
    };
    const key = cacheKey(whole, translationId);
    const cached = await store.get(key);
    if (cached && now() - cached.fetchedAt < ttlMs) return cached.text;

    const text = await provider.getVerseText(whole, translationId, {
      headings: true
    });
    if (text)
      await store.set(key, {
        text,
        fetchedAt: now(),
        format: HEADINGS_FORMAT
      });
    return text;
  }

  return {
    async getVerseText(canonical, translationId, options) {
      const ref = toTranslation(canonical, translationId);
      const endChapter = ref.endChapter ?? ref.chapter;
      const endVerse = ref.endChapter
        ? ref.endVerse ?? Infinity
        : Math.max(ref.endVerse ?? ref.verse, ref.verse);

      const parts: string[] = [];
      for (let chapter = ref.chapter; chapter <= endChapter; chapter++)
        parts.push(
          versesBetween(
            await chapterText(ref.book, chapter, translationId),
            chapter === ref.chapter ? ref.verse : 1,
            chapter === endChapter ? endVerse : Infinity
          )
        );
      const text = parts.filter(Boolean).join("\n");
      return options?.headings ? text : withoutHeadings(text);
    }
  };
}

/**
 * The lines of a chapter from one verse to another, both included. A heading
 * goes with the verse after it. A line with no number is the rest of the verse
 * before it, which a heading split in two. Verses written together
 * ("[17-18] ...") are included when the range touches either.
 */
export function versesBetween(chapter: string, first: number, last: number) {
  const lines: string[] = [];
  let headings: string[] = [];
  let included = false;
  for (const line of chapter.split("\n")) {
    if (line.startsWith("[§")) {
      headings.push(line);
      continue;
    }
    const number = /^\[(\d+)[a-z]?(?:[-–](\d+)[a-z]?)?\]/i.exec(line);
    if (number)
      included =
        Number(number[1]) <= last && Number(number[2] ?? number[1]) >= first;
    if (included) lines.push(...headings, line);
    headings = [];
  }
  return lines.join("\n");
}
