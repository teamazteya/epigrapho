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

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CACHE_TTL_MS,
  HEADINGS_FORMAT,
  cacheKey,
  versesBetween,
  withCache,
  withChapterCache,
  type CachedVerse,
  type VerseCacheStore
} from "../src/cache.ts";
import type { ScriptureTextProvider } from "../src/provider.ts";

const JOHN = { book: "JHN", chapter: 3, verse: 16, versification: "default" };

/** A store that lives in a Map, so a test can read what was written. */
function memoryStore(): VerseCacheStore & { rows: Map<string, CachedVerse> } {
  const rows = new Map<string, CachedVerse>();
  return {
    rows,
    async get(key) {
      return rows.get(key);
    },
    async set(key, value) {
      rows.set(key, value);
    }
  };
}

/** A provider that counts how many times it was actually asked. */
function countingProvider(
  answer: (call: number) => string | Promise<string>
): ScriptureTextProvider & { calls: number } {
  const provider = {
    calls: 0,
    async getVerseText() {
      provider.calls++;
      return answer(provider.calls);
    }
  };
  return provider;
}

test("la segunda lectura no vuelve a pedir el verso", async () => {
  const store = memoryStore();
  const online = countingProvider(() => "[16] Porque de tal manera amó Dios");
  const clock = { now: 1_000_000 };
  const provider = withCache(online, { store, now: () => clock.now });

  const first = await provider.getVerseText(JOHN, "NBLA");
  const second = await provider.getVerseText(JOHN, "NBLA");

  assert.equal(online.calls, 1, "la segunda lectura salió a la red");
  assert.equal(first, second);
  assert.deepEqual([...store.rows.keys()], ["NBLA:JHN.3.16"]);
  assert.equal(store.rows.get("NBLA:JHN.3.16").fetchedAt, 1_000_000);
});

test("una copia antigua fresca se renueva para obtener números sin borrarla si falla", async () => {
  const store = memoryStore();
  store.rows.set(cacheKey(JOHN, "NBLA"), {
    text: "texto antiguo",
    fetchedAt: 1000
  });
  const failing = withCache(
    countingProvider(() => {
      throw new Error("offline");
    }),
    { store, now: () => 1001 }
  );
  await assert.rejects(() => failing.getVerseText(JOHN, "NBLA"), /offline/);
  assert.equal(store.rows.get(cacheKey(JOHN, "NBLA"))?.text, "texto antiguo");
  const fresh = withCache(
    countingProvider(() => "[16] texto nuevo"),
    { store, now: () => 1002 }
  );
  assert.equal(await fresh.getVerseText(JOHN, "NBLA"), "[16] texto nuevo");
  assert.equal(store.rows.get(cacheKey(JOHN, "NBLA"))?.format, 2);
});

test("pasados los 30 dias el verso se vuelve a pedir", async () => {
  const store = memoryStore();
  const online = countingProvider((call) => `[16] respuesta ${call}`);
  const clock = { now: 1_000_000 };
  const provider = withCache(online, { store, now: () => clock.now });

  assert.equal(await provider.getVerseText(JOHN, "NBLA"), "[16] respuesta 1");

  // One second short of the window: still the stored copy.
  clock.now += CACHE_TTL_MS - 1000;
  assert.equal(await provider.getVerseText(JOHN, "NBLA"), "[16] respuesta 1");
  assert.equal(online.calls, 1);

  // Past it: asked again, and the row is refreshed.
  clock.now += 2000;
  assert.equal(await provider.getVerseText(JOHN, "NBLA"), "[16] respuesta 2");
  assert.equal(online.calls, 2);
  assert.equal(store.rows.get("NBLA:JHN.3.16").fetchedAt, clock.now);
});

test("cada traduccion y cada rango tienen su propia fila", async () => {
  const store = memoryStore();
  const online = countingProvider(() => "texto");
  const provider = withCache(online, { store });

  await provider.getVerseText(JOHN, "NBLA");
  await provider.getVerseText(JOHN, "NTV");
  await provider.getVerseText({ ...JOHN, endVerse: 18 }, "NBLA");

  assert.deepEqual(
    [...store.rows.keys()],
    ["NBLA:JHN.3.16", "NTV:JHN.3.16", "NBLA:JHN.3.16-3.18"]
  );
  assert.equal(online.calls, 3);
  assert.equal(cacheKey(JOHN, "NBLA"), "NBLA:JHN.3.16");
});

// Empty means "not this provider's translation", not "no text": caching it
// would answer for a provider that never spoke.
test("una respuesta vacia no se guarda", async () => {
  const store = memoryStore();
  const online = countingProvider(() => "");
  const provider = withCache(online, { store });

  assert.equal(await provider.getVerseText(JOHN, "VBL"), "");
  assert.equal(await provider.getVerseText(JOHN, "VBL"), "");

  assert.deepEqual([...store.rows.keys()], []);
  assert.equal(online.calls, 2);
});

test("un servidor antiguo sin números no deja una copia marcada como actual", async () => {
  const store = memoryStore();
  const online = countingProvider(() => "Texto sin números");
  const provider = withCache(online, { store });
  await provider.getVerseText(JOHN, "NBLA");
  await provider.getVerseText(JOHN, "NBLA");
  assert.equal(online.calls, 2);
  assert.equal(store.rows.get(cacheKey(JOHN, "NBLA"))?.format, 1);
});

test("un fallo no se guarda ni tapa lo que ya estaba", async () => {
  const store = memoryStore();
  const online = countingProvider((call) => {
    if (call === 2) throw new Error("API.Bible responded 429");
    return "texto bueno";
  });
  const clock = { now: 1_000_000 };
  const provider = withCache(online, { store, now: () => clock.now });

  await provider.getVerseText(JOHN, "NBLA");
  clock.now += CACHE_TTL_MS + 1;

  await assert.rejects(() => provider.getVerseText(JOHN, "NBLA"), /429/);
  // The expired copy survives: Paso 4.3 shows it, labelled, when there is no
  // network.
  assert.equal(store.rows.get("NBLA:JHN.3.16").text, "texto bueno");
});

// A7.
const WITH_HEADINGS = "[§s1] Un título\n[16] Porque de tal manera amó Dios";

test("una copia con títulos sirve también a quien no los pide", async () => {
  const store = memoryStore();
  const online = countingProvider(() => WITH_HEADINGS);
  const provider = withCache(online, { store });

  assert.equal(
    await provider.getVerseText(JOHN, "NBLA", { headings: true }),
    WITH_HEADINGS
  );
  assert.equal(store.rows.get(cacheKey(JOHN, "NBLA"))?.format, HEADINGS_FORMAT);
  assert.equal(
    await provider.getVerseText(JOHN, "NBLA"),
    "[16] Porque de tal manera amó Dios"
  );
  assert.equal(online.calls, 1);
});

test("una copia de antes de A7 se vuelve a pedir para tener títulos", async () => {
  const store = memoryStore();
  store.rows.set(cacheKey(JOHN, "NBLA"), {
    text: "[16] copia vieja",
    fetchedAt: 1000,
    format: 2
  });
  const options: { headings: boolean }[] = [];
  const online = {
    async getVerseText(_ref: unknown, _id: string, o?: { headings?: boolean }) {
      options.push({ headings: !!o?.headings });
      return WITH_HEADINGS;
    }
  };
  const provider = withCache(online, { store, now: () => 1001 });

  // Without headings the old copy still answers, without the network.
  assert.equal(await provider.getVerseText(JOHN, "NBLA"), "[16] copia vieja");
  assert.deepEqual(options, []);

  assert.equal(
    await provider.getVerseText(JOHN, "NBLA", { headings: true }),
    WITH_HEADINGS
  );
  assert.deepEqual(options, [{ headings: true }]);
});

test("sin red, la copia de antes de A7 se queda para mostrarse", async () => {
  const store = memoryStore();
  store.rows.set(cacheKey(JOHN, "NBLA"), {
    text: "[16] copia vieja",
    fetchedAt: 1000,
    format: 2
  });
  const provider = withCache(
    countingProvider(() => {
      throw new Error("offline");
    }),
    { store, now: () => 1001 }
  );
  await assert.rejects(
    () => provider.getVerseText(JOHN, "NBLA", { headings: true }),
    /offline/
  );
  // resolveVerse reads this row and shows it, marked as saved.
  assert.equal(
    store.rows.get(cacheKey(JOHN, "NBLA"))?.text,
    "[16] copia vieja"
  );
});

const CHAPTER = [
  "[§s1] Title",
  "[1] One.",
  "[2] Two,",
  "[§s2] Subtitle",
  "still two.",
  "[3-4] Three and four.",
  "[§s1] Another",
  "[5] Five."
].join("\n");

test("versesBetween cuts verses with the headings over them", () => {
  assert.equal(versesBetween(CHAPTER, 1, 1), "[§s1] Title\n[1] One.");
  assert.equal(
    versesBetween(CHAPTER, 2, 2),
    "[2] Two,\n[§s2] Subtitle\nstill two."
  );
  assert.equal(versesBetween(CHAPTER, 4, 4), "[3-4] Three and four.");
  assert.equal(versesBetween(CHAPTER, 5, Infinity), "[§s1] Another\n[5] Five.");
  assert.equal(versesBetween(CHAPTER, 1, Infinity), CHAPTER);
  assert.equal(versesBetween("", 1, 9), "");
});

test("a chapter is fetched whole, once, and every passage cut from it", async () => {
  const store = memoryStore();
  const asked: string[] = [];
  let clock = 0;
  const provider = withChapterCache(
    {
      async getVerseText(ref, translationId, options) {
        assert.equal(options?.headings, true);
        asked.push(cacheKey(ref, translationId));
        return Array.from(
          { length: ref.endVerse! },
          (_, index) => `[${index + 1}] ${ref.chapter}.${index + 1}`
        ).join("\n");
      }
    },
    { store, now: () => clock }
  );

  assert.equal(await provider.getVerseText(JOHN, "NTV"), "[16] 3.16");
  assert.equal(
    await provider.getVerseText({ ...JOHN, endVerse: 17 }, "NTV"),
    "[16] 3.16\n[17] 3.17"
  );
  assert.deepEqual(asked, ["NTV:JHN.3.1-3.36"]);

  assert.equal(
    await provider.getVerseText(
      { ...JOHN, verse: 36, endChapter: 4, endVerse: 1 },
      "NTV"
    ),
    "[36] 3.36\n[1] 4.1"
  );
  assert.deepEqual(asked, ["NTV:JHN.3.1-3.36", "NTV:JHN.4.1-4.54"]);

  clock = CACHE_TTL_MS;
  await provider.getVerseText(JOHN, "NTV");
  assert.equal(asked.length, 3, "a copy is renewed after thirty days");
});

test("a chapter that does not exist costs no call", async () => {
  const inner = countingProvider(() => "[1] Text.");
  const provider = withChapterCache(inner, { store: memoryStore() });
  assert.equal(
    await provider.getVerseText({ ...JOHN, chapter: 99 }, "NTV"),
    ""
  );
  assert.equal(
    await provider.getVerseText({ ...JOHN, book: "ZZZ" }, "NTV"),
    ""
  );
  assert.equal(inner.calls, 0);
});
