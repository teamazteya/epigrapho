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

const LINK = /(https?:\/\/[^\s()]+)/;

/**
 * Writes a translation's credit with its addresses as links. Publishers and
 * API.Bible ask for a link, not only for the address.
 */
export function renderCredit(element: HTMLElement, credit: string) {
  element.replaceChildren(
    ...credit.split(LINK).map((part) => {
      if (!LINK.test(part)) return document.createTextNode(part);
      const link = document.createElement("a");
      link.href = part;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = part.replace(/^https?:\/\//, "");
      return link;
    })
  );
}
