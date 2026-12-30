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

import { headingSourceOf } from "./embedded.ts";

/**
 * How the app gets the text of a translation:
 * - `embedded-offline`: it ships inside the app (VBL).
 * - `licensed-offline`: the user installs it as a Resource Pack.
 * - `online-cached`: it is fetched from a provider and cached.
 */
export type DeliveryMode =
  | "embedded-offline"
  | "licensed-offline"
  | "online-cached";

export type ResourceProvenance = {
  /** The id verses are stored under, e.g. "VBL". */
  id: string;
  /** The name a person reads in the UI. */
  name: string;
  /** BCP 47 language of the text itself, not of the UI. */
  language: string;
  licence: string;
  /** The line shown next to the verse and copied with it. */
  attribution: string;
  deliveryMode: DeliveryMode;
};

/**
 * Every translation the app knows, and the licence terms it carries. This is
 * the only place an attribution string is written: the popover, the scripture
 * block, the copy action and the pack builder all read it from here.
 */
export const PROVENANCE: Record<string, ResourceProvenance> = {
  VBL: {
    id: "VBL",
    name: "Versión Biblia Libre",
    language: "es",
    licence: "CC BY-SA 4.0",
    attribution: "VBL — CC BY-SA 4.0",
    deliveryMode: "embedded-offline"
  },
  BSB: {
    id: "BSB",
    name: "Berean Standard Bible",
    language: "en",
    licence: "Public Domain",
    attribution: "BSB — Public Domain",
    deliveryMode: "embedded-offline"
  },
  KJV: {
    id: "KJV",
    name: "King James Version",
    language: "en",
    // Public domain everywhere except the United Kingdom, where the Crown's
    // letters patent still restrict *printing* it. Shipping the text is not
    // printing it, and the restriction is on publishers, not readers.
    licence: "Public Domain",
    attribution: "KJV — Public Domain",
    deliveryMode: "embedded-offline"
  },
  PdDpt: {
    id: "PdDpt",
    name: "Palabra de Dios para ti",
    language: "es",
    licence: "CC BY 4.0",
    // CC BY asks for the licensor by name, so the line carries it. The
    // publisher's own abbreviation is mixed case; it is kept as they write it.
    attribution: "PdDpt — CC BY 4.0, © 2020 Asociación Bíblica Latinoamericana",
    deliveryMode: "embedded-offline"
  },
  // The brand translations. Their attribution is the copyright line their
  // publisher mandates, taken verbatim from what API.Bible serves for each
  // one: shortening it is not ours to do.
  NTV: {
    id: "NTV",
    name: "Nueva Traducción Viviente",
    language: "es",
    licence: "Tyndale House Foundation, licensed",
    attribution:
      "Santa Biblia, Nueva Traducción Viviente, copyright © 2010 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, a Division of Tyndale House Ministries, Carol Stream, Illinois 60188. All rights reserved.",
    deliveryMode: "online-cached"
  },
  NBLA: {
    id: "NBLA",
    name: "Nueva Biblia de las Américas",
    language: "es",
    licence: "The Lockman Foundation, licensed",
    attribution:
      "Nueva Biblia de las Américas Copyright © 2005 by The Lockman Foundation La Habra, California 90631 Sociedad no comercial Derechos Reservados (All Rights Reserved) http://www.NuevaBiblia.com (Español) http://www.lockman.org (English) Versión de texto 2019 Texto derivado de La Biblia de las Américas © Copyright 1986, 1995, 1997 by The Lockman Foundation",
    deliveryMode: "online-cached"
  },
  NASB: {
    id: "NASB",
    name: "New American Standard Bible 1995",
    language: "en",
    licence: "The Lockman Foundation, licensed",
    attribution:
      "NEW AMERICAN STANDARD BIBLE® NASB® Copyright © 1960,1962,1963,1968,1971,1972,1973,1975,1977,1995 by The Lockman Foundation A Corporation Not for Profit La Habra, CA All Rights Reserved www.lockman.org",
    deliveryMode: "online-cached"
  }
};

/**
 * The study data of A2 (ADR-0009): not translations, so kept apart from
 * PROVENANCE, whose every entry is offered as one. Settings → About lists
 * these, and the interlinear and lexicon credit them from here.
 */
export const STUDY_PROVENANCE: Record<string, ResourceProvenance> = {
  STEP: {
    id: "STEP",
    name: "STEPBible: TAHOT, TAGNT, TBESH, TBESG",
    // Hebrew, Aramaic and Greek.
    language: "mul",
    licence: "CC BY 4.0",
    attribution: "STEP Bible (STEPBible.org) — CC BY 4.0",
    deliveryMode: "embedded-offline"
  },
  RV09A: {
    id: "RV09A",
    name: "Clear Bible Alignments: RV1909",
    language: "es",
    licence: "CC BY 4.0",
    attribution:
      "Alineación RV1909 © 2024 BiblioNexus, Clear Bible — CC BY 4.0",
    deliveryMode: "embedded-offline"
  },
  ES419TW: {
    id: "ES419TW",
    name: "Palabras de Traducción (es-419)",
    language: "es",
    licence: "CC BY-SA 4.0",
    attribution:
      "Palabras de Traducción © 2022 Fundación Idiomas Puentes — CC BY-SA 4.0",
    deliveryMode: "embedded-offline"
  },
  NEUU: {
    id: "NEUU",
    name: "Easton (1897), Smith (1863), Hitchcock",
    language: "en",
    // The dictionaries are public domain; the parsed dataset is CC BY.
    licence: "Public Domain; dataset CC BY 4.0",
    attribution:
      "Easton, Smith, Hitchcock — dominio público; datos de NEUU (github.com/neuu-org) — CC BY 4.0",
    deliveryMode: "embedded-offline"
  },
  // A3: "See also" in the verse preview.
  OPENBIBLE: {
    id: "OPENBIBLE",
    name: "OpenBible.info: Cross References",
    language: "mul",
    licence: "CC BY",
    attribution: "Referencias cruzadas: OpenBible.info — CC BY",
    deliveryMode: "embedded-offline"
  },
  // A6: Easton machine-translated into Spanish, always marked as such.
  EASES: {
    id: "EASES",
    name: "Easton (1897), traducción automática al español",
    language: "es",
    licence: "Public Domain; dataset CC BY 4.0",
    attribution:
      "Easton's Bible Dictionary (1897) — dominio público; datos de NEUU (github.com/neuu-org) — CC BY 4.0. Traducción automática al español (IA), sin revisión humana",
    deliveryMode: "embedded-offline"
  },
  // A6: the general Spanish dictionary, through Kaikki's extraction. Each
  // entry's page is es.wiktionary.org/wiki/<lemma>.
  WIKT: {
    id: "WIKT",
    name: "Wikcionario en español",
    language: "es",
    licence: "CC BY-SA 4.0",
    attribution:
      "Wikcionario (es.wiktionary.org), extraído por Kaikki.org — CC BY-SA 4.0",
    deliveryMode: "embedded-offline"
  }
};

/**
 * The attribution line for a translation. An unknown id falls back to the id
 * itself, so a verse is never shown with no credit at all.
 *
 * Given the passage's text, it also credits the section titles it borrowed
 * (A7) when the passage shows one: "… · Títulos: PdDpt".
 */
export function attributionOf(translationId: string, text?: string): string {
  const provenance = PROVENANCE[translationId];
  const publisher = provenance?.attribution || translationId;
  // API.Bible asks for a visible link wherever its text is shown.
  const attribution =
    provenance?.deliveryMode === "online-cached"
      ? `${publisher} · https://api.bible`
      : publisher;
  const credit =
    text && /^\[§s[12]\]/m.test(text) ? headingsCreditOf(translationId) : "";
  return credit ? `${attribution} · ${credit}` : attribution;
}

/**
 * The credit for section titles a translation borrows (A7): "Títulos: PdDpt"
 * under VBL, "Headings: BSB" under KJV. Undefined when it borrows none.
 *
 * In the translation's language, not the interface's: the line is stored in
 * the note with the block, and a note must not change when the interface
 * changes language.
 */
export function headingsCreditOf(translationId: string): string | undefined {
  const source = headingSourceOf(translationId);
  if (!source) return;
  return PROVENANCE[translationId]?.language === "es"
    ? `Títulos: ${source}`
    : `Headings: ${source}`;
}
