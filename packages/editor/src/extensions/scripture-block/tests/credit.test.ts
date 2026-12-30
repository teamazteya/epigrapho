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

// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { renderCredit } from "../credit.js";

test("a credit's addresses are links and its words stay the same", () => {
  const element = document.createElement("p");
  renderCredit(element, "© Editorial (http://a.test) · https://api.bible");
  const links = [...element.querySelectorAll("a")];
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "http://a.test",
    "https://api.bible"
  ]);
  expect(links[1].target).toBe("_blank");
  expect(element.textContent).toBe("© Editorial (a.test) · api.bible");

  renderCredit(element, "VBL — CC BY-SA 4.0");
  expect(element.querySelector("a")).toBeNull();
  expect(element.textContent).toBe("VBL — CC BY-SA 4.0");
});
