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

import { BOOK_NAMES } from "@notesnook/scripture-parser";

/**
 * Words per book, in Bible order: VBL for Spanish, BSB for English. Counted
 * over the embedded packs with `alfaaz`, which is also what counts a note's
 * words, so a year of notes and a book are measured the same way.
 */
const BOOK_WORDS = {
  // prettier-ignore
  es: [
    35588, 28248, 21108, 28509, 24571, 16212, 16662, 2292, 22184, 18452, 21945,
    21369, 18740, 23423, 6391, 9400, 5293, 16538, 40494, 14797, 5289, 2540,
    34313, 39034, 3331, 34479, 10245, 4794, 1803, 3904, 606, 1168, 2814, 1236,
    1410, 1461, 971, 5460, 1697, 23089, 14366, 24462, 18544, 23631, 10278,
    10059, 6201, 3340, 3140, 2307, 2155, 2062, 1108, 2661, 1853, 1140, 454,
    7318, 2397, 2559, 1602, 2512, 293, 318, 673, 11168
  ],
  // prettier-ignore
  en: [
    35477, 29208, 22066, 28802, 25811, 16353, 16988, 2426, 22948, 18964, 22534,
    22035, 18538, 24040, 6511, 9540, 5144, 16702, 39571, 14136, 5181, 2540,
    34229, 40004, 3226, 36181, 10675, 4914, 1857, 3933, 617, 1247, 2904, 1150,
    1354, 1514, 1058, 5882, 1753, 22625, 14100, 24332, 18837, 22718, 9464,
    9286, 6012, 3095, 3007, 2157, 1972, 1852, 1043, 2328, 1645, 918, 451, 6804,
    2252, 2378, 1535, 2500, 293, 309, 606, 11374
  ]
};

/** USFM codes in Bible order, the order the names are listed in. */
const BOOKS = Object.keys(BOOK_NAMES.es);

/**
 * What a year's words add up to, for "Tu año en Epigrapho": how many whole
 * Bibles, or else the longest book they surpass. Nothing below the shortest.
 */
export function compareWithBible(
  words: number,
  locale: "es" | "en"
): { bibles: number } | { book: string } | undefined {
  const counts = BOOK_WORDS[locale];
  const bibles = Math.floor(
    words / counts.reduce((total, count) => total + count, 0)
  );
  if (bibles) return { bibles };

  let longest = -1;
  counts.forEach((count, index) => {
    if (count < words && !(count <= counts[longest])) longest = index;
  });
  return longest < 0 ? undefined : { book: BOOK_NAMES[locale][BOOKS[longest]] };
}

/** The book cited most, by USFM code; a tie goes to the first in the Bible. */
export function mostCitedBook(
  citations: Record<string, number>,
  locale: "es" | "en"
): { book: string; count: number } | undefined {
  let most: string | undefined;
  for (const book of BOOKS)
    if ((citations[book] || 0) > (most ? citations[most] : 0)) most = book;
  return most
    ? { book: BOOK_NAMES[locale][most], count: citations[most] }
    : undefined;
}
