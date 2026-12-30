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

import { Node, mergeAttributes } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { strings } from "@notesnook/intl";
import { formatVerseForClipboard } from "./copy.js";
import { renderCredit } from "./credit.js";
import {
  readVerseText,
  renderVerseText,
  verseTextMarkup
} from "./verse-text.js";

export type ScriptureBlockAttributes = {
  /** Canonical USFM reference, e.g. "JHN.3.16". */
  ref: string;
  /**
   * The reference as the person read it when the block was inserted, e.g.
   * "Juan 3:16". It is written into the block instead of being worked out
   * again on every render, so a later change of interface language leaves the
   * note exactly as it was.
   */
  label?: string;
  translationId: string;
  text: string;
  /**
   * More translations of the same passage, shown beside the first as columns
   * (A3, "Comparar"). Each keeps its own words, so the note reads the same
   * offline and outside the editor.
   */
  parallel?: ParallelColumn[];
};

export type ParallelColumn = { translationId: string; text: string };

/** Text with verse numbers, or a heading before them (A7): not the oldest format. */
const PORTABLE = /^\[(\d|§)/;

/** At most three columns: the block's own translation and two more. */
export const MAX_PARALLEL = 2;

export type ScriptureBlockOptions = {
  /**
   * The attribution line for a translation. This package must not depend on the
   * scripture packages, so the app injects the lookup; without it the block
   * credits the translation by its id alone.
   */
  /**
   * With the text, it also credits borrowed section titles (A7): "… ·
   * Títulos: PdDpt". It goes into the markup, so exports and shared notes
   * carry it too.
   */
  attributionOf: (translationId: string, text?: string) => string;
  /** Private editors upgrade old blocks; published snapshots never do. */
  resolve?: (
    ref: string,
    translationId: string
  ) => Promise<{ text: string; translationId: string; notice?: string }>;
  /**
   * Lets the person pick translations to compare (A3). The app owns the list
   * of translations and the words; `update` writes the columns to the block.
   * Without it, the block has no "Compare" button.
   */
  compare?: (
    block: ScriptureBlockAttributes,
    update: (parallel: ParallelColumn[]) => void
  ) => void;
  /**
   * Lets the person read this one passage in another translation, leaving the
   * general setting alone. Without it, the block has no "Change translation"
   * button.
   */
  changeTranslation?: (
    block: ScriptureBlockAttributes,
    update: (column: ParallelColumn) => void
  ) => void;
};

/** The block in another translation; one already compared trades places. */
function inTranslation(block: ScriptureBlockAttributes, next: ParallelColumn) {
  const { translationId, text, parallel = [] } = block;
  return {
    ...block,
    translationId: next.translationId,
    text: next.text,
    parallel: parallel.map((column) =>
      column.translationId === next.translationId
        ? { translationId, text }
        : column
    )
  };
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    scriptureBlock: {
      insertScriptureBlock: (
        attributes: ScriptureBlockAttributes
      ) => ReturnType;
    };
  }
}

export const ScriptureBlock = Node.create<ScriptureBlockOptions>({
  name: "scriptureBlock",
  group: "block",
  // The verse is not the user's prose: it is read from the pack and shown whole,
  // so the block holds no editable content.
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { attributionOf: (translationId: string) => translationId };
  },

  addAttributes() {
    return {
      ref: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-scripture-ref"),
        renderHTML: (attributes) =>
          attributes.ref ? { "data-scripture-ref": attributes.ref } : {}
      },
      label: {
        default: null,
        parseHTML: (element) =>
          element.querySelector(".scripture-block-reference")?.textContent ||
          null,
        // Like the verse, it is the block's own markup and not an attribute:
        // an exported note has to stay readable outside the editor.
        renderHTML: () => ({})
      },
      translationId: {
        default: "VBL",
        parseHTML: (element) =>
          element.getAttribute("data-translation-id") || "VBL",
        renderHTML: (attributes) => ({
          "data-translation-id": attributes.translationId
        })
      },
      text: {
        default: "",
        parseHTML: (element) =>
          readVerseText(element.querySelector(".scripture-block-text")),
        // The text is rendered as the block's own markup, so it does not also
        // travel as an attribute: a note stays readable outside the editor.
        renderHTML: () => ({})
      },
      parallel: {
        default: [],
        parseHTML: (element) =>
          [...element.children]
            .filter((column) =>
              column.classList.contains("scripture-block-parallel")
            )
            .map((column) => ({
              translationId: column.getAttribute("data-translation-id") || "",
              text: readVerseText(column.querySelector(".scripture-block-text"))
            })),
        // Written as columns of markup (below), plus how many there are, which
        // is what the layout needs.
        renderHTML: (attributes) =>
          attributes.parallel?.length
            ? { "data-columns": String(attributes.parallel.length + 1) }
            : {}
      }
    };
  },

  parseHTML() {
    return [{ tag: "div[data-scripture-block]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Blocks written before this line existed have no label; the canonical
    // reference is what they can show, and it is still a reference.
    const label = node.attrs.label || node.attrs.ref;
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        // A value, not an empty string: mergeAttributes drops empty ones.
        "data-scripture-block": "true",
        class: "scripture-block"
      }),
      ["p", { class: "scripture-block-reference" }, label],
      [
        "p",
        { class: "scripture-block-text" },
        ...verseTextMarkup(node.attrs.text)
      ],
      [
        "p",
        { class: "scripture-block-attribution" },
        this.options.attributionOf(node.attrs.translationId, node.attrs.text)
      ],
      ...(node.attrs.parallel as ParallelColumn[]).map((column) => [
        "div",
        {
          class: "scripture-block-parallel",
          "data-translation-id": column.translationId
        },
        [
          "p",
          { class: "scripture-block-text" },
          ...verseTextMarkup(column.text)
        ],
        [
          "p",
          { class: "scripture-block-attribution" },
          this.options.attributionOf(column.translationId, column.text)
        ]
      ])
    ];
  },

  /**
   * The same block, plus the button that copies it.
   *
   * The button is drawn here and not in `renderHTML` on purpose. What
   * `renderHTML` returns is what gets stored in the note and what leaves in an
   * export, and the button's label is a piece of interface written in the
   * language of the moment: keeping it there put "Copiar versículo" inside the
   * note, changed the note when the interface changed language, and printed it
   * in the middle of an exported verse. Drawn from here it is only ever on
   * screen.
   */
  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const dom = document.createElement("div");
      const attributes = mergeAttributes(HTMLAttributes, {
        "data-scripture-block": "true",
        class: "scripture-block"
      });
      for (const [name, value] of Object.entries(attributes))
        if (value !== null && value !== undefined)
          dom.setAttribute(name, String(value));

      const label = node.attrs.label || node.attrs.ref;
      const reference = document.createElement("p");
      reference.className = "scripture-block-reference";
      reference.textContent = label;

      const text = document.createElement("p");
      text.className = "scripture-block-text";
      renderVerseText(text, node.attrs.text);

      const attribution = document.createElement("p");
      attribution.className = "scripture-block-attribution";
      renderCredit(
        attribution,
        this.options.attributionOf(node.attrs.translationId, node.attrs.text)
      );

      // Copying is a button, not the whole block: a click meant to select a
      // block should not quietly take over the clipboard, and a control has to
      // say what it does and which passage it does it to.
      const button = document.createElement("button");
      button.type = "button";
      button.className = "scripture-block-copy";
      button.contentEditable = "false";
      button.setAttribute("data-scripture-copy", "true");
      button.setAttribute("aria-label", `${strings.copyVerse()}: ${label}`);
      button.textContent = strings.copyVerse();

      const columns = (node.attrs.parallel as ParallelColumn[]).map(
        (column) => {
          const element = document.createElement("div");
          element.className = "scripture-block-parallel";
          element.setAttribute("data-translation-id", column.translationId);
          const words = document.createElement("p");
          words.className = "scripture-block-text";
          renderVerseText(words, column.text);
          const credit = document.createElement("p");
          credit.className = "scripture-block-attribution";
          renderCredit(
            credit,
            this.options.attributionOf(column.translationId, column.text)
          );
          element.append(words, credit);
          return element;
        }
      );

      const controls = document.createElement("div");
      controls.className = "scripture-block-controls";
      controls.contentEditable = "false";
      controls.append(button);
      const { compare, changeTranslation } = this.options;
      const block = node.attrs as ScriptureBlockAttributes;
      const write = (attributes: ScriptureBlockAttributes) => {
        const pos = typeof getPos === "function" ? getPos() : undefined;
        // The words can take a while to arrive, and the note may have changed
        // under them: never written over another block.
        if (
          typeof pos !== "number" ||
          editor.isDestroyed ||
          !editor.isEditable ||
          editor.state.doc.nodeAt(pos) !== node
        )
          return;
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, attributes)
        );
      };
      const addControl = (name: string, title: string, run: () => void) => {
        const control = document.createElement("button");
        control.type = "button";
        control.className = "scripture-block-copy";
        control.setAttribute(`data-scripture-${name}`, "true");
        control.setAttribute("aria-label", `${title}: ${label}`);
        control.textContent = title;
        control.addEventListener("click", run);
        controls.append(control);
      };
      if (changeTranslation && typeof getPos === "function")
        addControl("change-translation", strings.changeTranslation(), () =>
          changeTranslation(block, (next) => write(inTranslation(block, next)))
        );
      if (compare && typeof getPos === "function")
        addControl("compare", strings.compareTranslations(), () =>
          compare(block, (parallel) => write({ ...block, parallel }))
        );

      dom.append(reference, text, attribution, ...columns, controls);
      let destroyed = false;
      const { resolve } = this.options;
      if (resolve && typeof getPos === "function") {
        const primary = {
          translationId: node.attrs.translationId,
          text: node.attrs.text
        };
        const saved = [primary, ...(node.attrs.parallel as ParallelColumn[])];
        if (saved.some((column) => !PORTABLE.test(column.text))) {
          void Promise.all(
            saved.map(async (column) => {
              if (PORTABLE.test(column.text)) return column;
              const verse = await resolve(
                node.attrs.ref,
                column.translationId
              ).catch(() => undefined);
              return verse &&
                verse.translationId === column.translationId &&
                verse.notice !== "fallback" &&
                PORTABLE.test(verse.text)
                ? { translationId: column.translationId, text: verse.text }
                : column;
            })
          ).then(([first, ...parallel]) => {
            if (destroyed || editor.isDestroyed) return;
            const pos = getPos();
            if (
              typeof pos !== "number" ||
              editor.state.doc.nodeAt(pos) !== node
            )
              return;
            if (
              first.text === primary.text &&
              parallel.every((column, i) => column.text === saved[i + 1].text)
            )
              return;
            editor.view.dispatch(
              editor.state.tr
                .setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  text: first.text,
                  parallel
                })
                .setMeta("addToHistory", false)
            );
          });
        }
      }
      return {
        dom,
        destroy: () => {
          destroyed = true;
        }
      };
    };
  },

  extendNodeSchema(extension) {
    if (extension.name !== "scriptureBlock") return {};
    const { attributionOf } = extension.options as ScriptureBlockOptions;
    return {
      // The block holds no text children, so the clipboard finds nothing in it
      // and copying one used to yield an empty line. This is the hook
      // Notesnook's own serializer looks for (extensions/clipboard).
      toText: ({ node }: { node: ProseMirrorNode }) =>
        [
          { translationId: node.attrs.translationId, text: node.attrs.text },
          ...(node.attrs.parallel as ParallelColumn[])
        ]
          .map((column) =>
            formatVerseForClipboard(
              node.attrs.ref,
              column.text,
              column.translationId,
              {
                // The label is how this person read the reference when they
                // wrote it, which beats working the name out again at copy
                // time.
                formatReference: () => node.attrs.label || node.attrs.ref,
                attributionOf
              }
            )
          )
          .join("\n\n")
    };
  },

  addCommands() {
    return {
      insertScriptureBlock:
        (attributes) =>
        ({ commands, state }) => {
          const { selection } = state;
          // After a selected block, not over it. And with a paragraph behind,
          // so the next insert or keystroke does not replace the passage.
          return commands.insertContentAt(
            selection instanceof NodeSelection && selection.node.isBlock
              ? selection.to
              : { from: selection.from, to: selection.to },
            [{ type: this.name, attrs: attributes }, { type: "paragraph" }]
          );
        }
    };
  }
});
