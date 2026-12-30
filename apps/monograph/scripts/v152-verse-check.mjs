// SPDX-License-Identifier: GPL-3.0-or-later
// The same saved chapter must work for old installers and numbered readers, and
// outlive a restart (1.8.1).
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const temporary = await mkdtemp(path.join(tmpdir(), "epigrapho-verse-api-"));
const output = path.join(temporary, "route.mjs");
const originalFetch = globalThis.fetch;
const originalKey = process.env.API_BIBLE_KEY;
try {
  await build({
    entryPoints: ["app/routes/api.verse.ts"],
    outfile: output,
    bundle: true,
    platform: "node",
    format: "esm"
  });
  let upstream = 0;
  process.env.API_BIBLE_KEY = "test-fixture";
  process.env.VERSE_CACHE_DIR = path.join(temporary, "verses");
  globalThis.fetch = async (url) => {
    assert.equal(
      new URL(url).searchParams.get("include-verse-numbers"),
      "true"
    );
    assert.match(String(url), /\/passages\/JHN\.3\.1-JHN\.3\.36\?/);
    upstream++;
    // API.Bible takes about this long or more.
    await new Promise((resolve) => setTimeout(resolve, 300));
    return Response.json({
      data: {
        content:
          '<p class="p"><span class="v">15</span>Antes. <span class="v">16</span>Primero. <span class="v">17</span>Segundo. <span class="v">18</span>Después.</p>'
      }
    });
  };
  let { loader } = await import(pathToFileURL(output).href);
  async function passage(translation, numbered) {
    const response = await loader({
      request: new Request(
        `https://example.test/api/verse?ref=JHN.3.16-JHN.3.17&t=${translation}${
          numbered ? "&numbers=1" : ""
        }`
      )
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.translationId, translation);
    assert.ok(result.attribution);
    return result.text;
  }
  for (const translation of ["VBL", "BSB", "NTV"]) {
    const legacy = await passage(translation, false);
    const numbered = await passage(translation, true);
    assert.ok(!legacy.includes("[16]"));
    assert.match(numbered, /^\[16\] .+\n\[17\] /);
    assert.equal(numbered.replace(/(^|\n)\[\d+\] /g, " ").trim(), legacy);
    assert.equal(await passage(translation, false), legacy);
  }
  assert.equal(upstream, 1, "every passage is cut from one saved chapter");

  const numbered = await passage("NTV", true);
  assert.equal(numbered, "[16] Primero.\n[17] Segundo.");
  const saved = JSON.parse(
    await readFile(
      path.join(temporary, "verses", "NTV", "JHN.3.1-3.36.json"),
      "utf-8"
    )
  );
  assert.ok(Date.now() - saved.fetchedAt < 60_000);

  // A second copy of the module has an empty memory, like a restart.
  ({ loader } = await import(`${pathToFileURL(output).href}?restarted`));
  assert.equal(await passage("NTV", true), numbered);
  assert.equal(upstream, 1, "the disk answers after a restart");

  // Two readers at once share the call and both save without a clash.
  await rm(path.join(temporary, "verses"), { recursive: true });
  ({ loader } = await import(`${pathToFileURL(output).href}?together`));
  const complaints = [];
  const consoleError = console.error;
  console.error = (...args) => complaints.push(args);
  await Promise.all([passage("NTV", true), passage("NTV", false)]);
  console.error = consoleError;
  assert.equal(upstream, 2, "readers at once share one call");
  assert.deepEqual(complaints, []);

  const tooLong = await loader({
    request: new Request(
      "https://example.test/api/verse?ref=PSA.1.1-PSA.150.6&t=NTV&numbers=1"
    )
  });
  assert.equal(tooLong.status, 400);
  console.log(
    "GREEN: API compatible con lectores antiguos y nuevos, con una sola caché."
  );
} finally {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.API_BIBLE_KEY;
  else process.env.API_BIBLE_KEY = originalKey;
  await rm(temporary, { recursive: true, force: true });
}
