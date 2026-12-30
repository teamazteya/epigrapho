/*
This file is part of the Notesnook project (https://notesnook.com/)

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

import { LoaderFunctionArgs } from "@remix-run/node";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { LRUCache } from "lru-cache";
import { parseRef, type VerseRange } from "@notesnook/scripture-parser";
import {
  API_BIBLE_IDS,
  attributionOf,
  borrowHeadings,
  cacheKey,
  createApiBibleProvider,
  headingSourceOf,
  textInRange,
  toTranslation,
  withChapterCache,
  type CachedVerse,
  type Heading,
  type HeadingKind,
  type VerseCacheStore
} from "@notesnook/scripture-provider";

/**
 * Epigrapho: the verse behind a reference.
 *
 *   /api/verse?ref=JHN.3.16&t=VBL
 *
 * VBL and BSB ship with the page (both free to quote) and serve shared notes.
 * NTV, NBLA and NASB are fetched from API.Bible with the key in
 * API_BIBLE_KEY, which lives only on the server: the desktop app asks here so
 * no installer ever carries it. Without the key they answer 404 and the app
 * falls back to its embedded packs.
 *
 * &headings=1 (A7) adds the section titles as "[§s1] ..." lines. Only with
 * &numbers=1: an app that asks for one asks for both.
 */
type Pack = {
  verses: [string, number, number, string][];
  headings?: [string, number, number, HeadingKind, string][];
};
type LoadedPack = {
  books: Map<string, Map<string, string>>;
  headings: Map<string, Heading[]>;
};
const PACKS = ["VBL", "BSB"];
const packs = new Map<string, Promise<LoadedPack>>();

function load(translationId: string) {
  let pack = packs.get(translationId);
  if (!pack) {
    pack = (async () => {
      const name = `${translationId.toLowerCase()}.json`;
      // public/ while developing, build/client/ once built.
      const file = ["public", "build/client"]
        .map((dir) => path.join(process.cwd(), dir, name))
        .find((candidate) => existsSync(candidate));
      if (!file) throw new Error(`${name} is missing`);
      const pack = JSON.parse(await readFile(file, "utf-8")) as Pack;
      const books = new Map<string, Map<string, string>>();
      for (const [book, chapter, verse, text] of pack.verses) {
        if (!books.has(book)) books.set(book, new Map());
        books.get(book)!.set(`${chapter}:${verse}`, text);
      }
      const headings = new Map<string, Heading[]>();
      for (const [book, chapter, verse, kind, text] of pack.headings ?? []) {
        if (!headings.has(book)) headings.set(book, []);
        headings.get(book)!.push({ chapter, verse, kind, text });
      }
      return { books, headings };
    })();
    packs.set(translationId, pack);
  }
  return pack;
}

const apiBible = createApiBibleProvider({
  apiKey: () => process.env.API_BIBLE_KEY
});
// Every app shares one key and its 5000 calls a month, so chapters are fetched
// whole and kept for thirty days (withChapterCache), on disk to outlive a
// restart. One address can't spend the quota on its own.
const recent = new LRUCache<string, CachedVerse>({ max: 500 });
const hits = new LRUCache<string, number>({ max: 10_000, ttl: 60_000 });
const PER_MINUTE = 60;
/** The longest passage served, in chapters. The app shows one, or a few. */
const MAX_CHAPTERS = 10;

/** "NTV:JHN.3.1-3.36" is <VERSE_CACHE_DIR>/NTV/JHN.3.1-3.36.json. */
function cacheFile(key: string) {
  const dir = process.env.VERSE_CACHE_DIR || path.join(process.cwd(), "verses");
  return path.join(dir, `${key.replace(":", path.sep)}.json`);
}

/** Memory over disk. A disk that fails only costs what it would have saved. */
const chapters: VerseCacheStore = {
  async get(key) {
    const known = recent.get(key);
    if (known) return known;
    try {
      const saved = JSON.parse(
        await readFile(cacheFile(key), "utf-8")
      ) as CachedVerse;
      recent.set(key, saved);
      return saved;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        console.error("could not read a saved chapter", error);
    }
  },
  async set(key, value) {
    recent.set(key, value);
    const file = cacheFile(key);
    try {
      await mkdir(path.dirname(file), { recursive: true });
      // Renamed into place, so a restart never leaves half a chapter. Readers
      // who shared one call each save it, so each needs its own name.
      const temporary = `${file}.${randomUUID()}.tmp`;
      await writeFile(temporary, JSON.stringify(value));
      await rename(temporary, file);
    } catch (error) {
      console.error("could not save a chapter", error);
    }
  }
};

class TooManyRequests extends Error {}
/** Chapters on their way, so readers who ask at once share one call. */
const fetching = new Map<string, Promise<string>>();

function brandProvider(ip: string) {
  return withChapterCache(
    {
      async getVerseText(ref, translationId, options) {
        const key = cacheKey(ref, translationId);
        const going = fetching.get(key);
        if (going) return going;

        const count = (hits.get(ip) ?? 0) + 1;
        hits.set(ip, count, { noUpdateTTL: true });
        if (count > PER_MINUTE) throw new TooManyRequests();

        const text = apiBible
          .getVerseText(ref, translationId, options)
          .finally(() => fetching.delete(key));
        fetching.set(key, text);
        return text;
      }
    },
    { store: chapters }
  );
}

// Existing installers keep their plain-text response until they upgrade.
function displayText(request: Request, text: string | undefined) {
  return new URL(request.url).searchParams.get("numbers") === "1"
    ? text
    : text?.replace(/(^|\n)\[\d+[a-z]?(?:[-–]\d+[a-z]?)?\]\s*/gi, " ").trim();
}

function wantsHeadings(request: Request) {
  const { searchParams } = new URL(request.url);
  return (
    searchParams.get("headings") === "1" && searchParams.get("numbers") === "1"
  );
}

/** What embedded.ts headingsFor does, from the packs in memory. */
async function packHeadings(translationId: string, book: string) {
  const own = (await load(translationId)).headings.get(book) ?? [];
  const source = headingSourceOf(translationId);
  if (!source) return own;
  return borrowHeadings(
    translationId,
    book,
    own,
    (await load(source)).headings.get(book) ?? []
  );
}

async function brandVerse(
  request: Request,
  range: VerseRange,
  translationId: string
) {
  if (!process.env.API_BIBLE_KEY)
    return Response.json({ error: "Not available" }, { status: 404 });

  if ((range.endChapter ?? range.chapter) - range.chapter >= MAX_CHAPTERS)
    return Response.json({ error: "Bad request" }, { status: 400 });

  // Caddy overwrites X-Forwarded-For with the real address.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0] || "";
  let text: string;
  try {
    text = await brandProvider(ip).getVerseText(range, translationId, {
      headings: wantsHeadings(request)
    });
  } catch (error) {
    if (error instanceof TooManyRequests)
      return Response.json({ error: "Too many requests" }, { status: 429 });
    console.error(error);
    return Response.json({ error: "Upstream failed" }, { status: 502 });
  }
  return Response.json(
    {
      text: displayText(request, text),
      translationId,
      attribution: attributionOf(translationId)
    },
    // The app keeps its own thirty day copy; a second, hidden one in the HTTP
    // cache would blur when a verse was really fetched.
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const translationId = url.searchParams.get("t") || "VBL";
  const refParam = url.searchParams.get("ref") || "";
  const range = parseRef(refParam);
  if (!range) return Response.json({ error: "Bad request" }, { status: 400 });
  if (Object.hasOwn(API_BIBLE_IDS, translationId))
    return brandVerse(request, range, translationId);
  if (!PACKS.includes(translationId))
    return Response.json({ error: "Bad request" }, { status: 400 });

  // References are stored in the canonical numbering (ADR 0004).
  const ref = toTranslation(range, translationId);
  const book = (await load(translationId)).books.get(ref.book);
  const text = !book
    ? ""
    : wantsHeadings(request)
    ? textInRange(book, ref, await packHeadings(translationId, ref.book))
    : textInRange(book, ref);
  return Response.json(
    {
      text: displayText(request, text),
      translationId,
      attribution: attributionOf(translationId)
    },
    { headers: { "Cache-Control": "public, max-age=604800" } }
  );
}
