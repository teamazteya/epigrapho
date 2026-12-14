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

import assert from "node:assert/strict";
import { test } from "node:test";
import { compareWithBible, mostCitedBook } from "../src/year-summary.ts";

test("a year's words against the books of the Bible", () => {
  assert.equal(compareWithBible(293, "es"), undefined);
  assert.deepEqual(compareWithBible(294, "es"), { book: "2 Juan" });
  assert.deepEqual(compareWithBible(10300, "es"), { book: "Romanos" });
  assert.deepEqual(compareWithBible(10300, "en"), { book: "Nehemiah" });
  assert.deepEqual(compareWithBible(728460, "es"), { book: "Salmos" });
  assert.deepEqual(compareWithBible(728461, "es"), { bibles: 1 });
  assert.deepEqual(compareWithBible(1500000, "es"), { bibles: 2 });
});

test("the most cited book, and the first in the Bible when tied", () => {
  assert.equal(mostCitedBook({}, "es"), undefined);
  assert.deepEqual(mostCitedBook({ ROM: 2, "1SA": 3, GEN: 1 }, "es"), {
    book: "1 Samuel",
    count: 3
  });
  assert.deepEqual(mostCitedBook({ REV: 4, JHN: 4, XXX: 9 }, "en"), {
    book: "John",
    count: 4
  });
});
