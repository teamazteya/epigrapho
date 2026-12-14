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

import { expect, test } from "vitest";
import { databaseTest } from "./utils/index.js";

const cite = (...refs: string[]) =>
  `<p>${refs
    .map((ref) => `<span data-scripture-ref="${ref}">cita</span>`)
    .join(" ")}</p>`;

test("a passage counts once per note, outside the trash and the vault", () =>
  databaseTest().then(async (db) => {
    const add = async (data: string) =>
      (await db.notes.add({ content: { type: "tiptap", data } })) as string;

    await add(
      cite("ROM.5.8", "ROM.5.8") +
        '<div data-scripture-block="true" data-scripture-ref="ROM.5.8" data-translation-id="VBL"><p>Pero</p></div>' +
        '<div data-scripture-block="true" data-scripture-ref="ROM.8.1-ROM.8.4" data-translation-id="VBL"><p>Ahora</p></div>'
    );
    await add(cite("ROM.5.8", "1JN.4.8"));
    await add("<p>sin citas</p>");
    await db.notes.moveToTrash(await add(cite("GEN.1.1")));
    await db.vault.create("password");
    await db.vault.add(await add(cite("EXO.3.14")));

    const { citations, totalNotes } = await db.wrapped.get();
    expect(citations).toEqual({ ROM: 3, "1JN": 1 });
    expect(totalNotes).toBe(4);
  }));

test("months and days come as numbers, for the app to name", () =>
  databaseTest().then(async (db) => {
    await db.notes.add({ content: { type: "tiptap", data: "<p>a</p>" } });
    const now = new Date();
    const stats = await db.wrapped.get();
    expect(stats.mostNotesCreatedInMonth).toEqual({
      month: now.getMonth(),
      count: 1
    });
    expect(stats.mostNotesCreatedInDay).toEqual({
      day: now.getDay(),
      count: 1
    });
    expect(stats.monthlyStats).toEqual({ [now.getMonth()]: 1 });
  }));
