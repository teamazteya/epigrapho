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

import { SettingsGroup } from "./types";
import {
  editorConfig,
  onEditorConfigChange,
  useEditorManager
} from "../../components/editor/manager";
import {
  useStore as useSettingStore,
  type ScripturePreviewMode
} from "../../stores/setting-store";
import { getFonts } from "@notesnook/editor";
import { useSpellChecker } from "../../hooks/use-spell-checker";
import { CustomizeToolbar } from "./components/customize-toolbar";
import { DictionaryWords } from "./components/dictionary-words";
import { TemplatesList } from "./components/templates-list";
import { SpellCheckerLanguages } from "./components/spell-checker-languages";
import { strings } from "@notesnook/intl";
import { EDITOR_LINE_HEIGHT } from "../../components/editor/common";
import {
  TRANSLATIONS,
  availabilityGroup,
  getTranslation,
  setTranslation
} from "../../common/translation";

const IS_TOUCH = window.matchMedia("(pointer: coarse)").matches;

export const EditorSettings: SettingsGroup[] = [
  {
    key: "scripture",
    section: "editor",
    header: strings.scriptureTranslation(),
    settings: [
      {
        key: "scripture-translation",
        title: strings.scriptureTranslation(),
        description: strings.scriptureTranslationDesc(),
        components: [
          {
            type: "dropdown",
            options: TRANSLATIONS.map((translation) => ({
              value: translation.id,
              title: `${translation.name} (${translation.id})`,
              group: availabilityGroup(translation)
            })),
            selectedOption: () => getTranslation(),
            onSelectionChanged: (value) => setTranslation(value)
          }
        ]
      },
      {
        key: "scripture-preview-mode",
        title: strings.versePreviewMode(),
        // A finger has no hover: there the box opens on tap, and "both" would
        // open two previews at once.
        description: IS_TOUCH
          ? strings.versePreviewModeTouchDesc()
          : strings.versePreviewModeDesc(),
        onStateChange: (listener) =>
          useSettingStore.subscribe((c) => c.scripturePreviewMode, listener),
        components: [
          {
            type: "dropdown",
            options: IS_TOUCH
              ? [
                  { value: "inline", title: strings.versePreviewInserted() },
                  { value: "hover", title: strings.versePreviewTap() }
                ]
              : [
                  { value: "hover", title: strings.versePreviewHover() },
                  { value: "inline", title: strings.versePreviewInline() },
                  { value: "both", title: strings.versePreviewBoth() }
                ],
            selectedOption: () => {
              const mode = useSettingStore.getState().scripturePreviewMode;
              return IS_TOUCH && mode === "both" ? "inline" : mode;
            },
            onSelectionChanged: (value) =>
              useSettingStore
                .getState()
                .setScripturePreviewMode(value as ScripturePreviewMode)
          }
        ]
      }
    ]
  },
  {
    key: "editor",
    section: "editor",
    header: strings.editor(),
    settings: [
      {
        key: "default-title",
        title: strings.titleFormat(),
        description: strings.titleFormatDesc(),
        onStateChange: (listener) =>
          useSettingStore.subscribe((c) => c.titleFormat, listener),
        components: [
          {
            type: "input",
            inputType: "text",
            defaultValue: () => useSettingStore.getState().titleFormat || "",
            onChange: (value) =>
              useSettingStore.getState().setTitleFormat(value)
          }
        ]
      },
      {
        key: "default-font",
        title: strings.defaultFontFamily(),
        onStateChange: (listener) =>
          onEditorConfigChange((c) => c.fontFamily, listener),
        components: [
          {
            type: "dropdown",
            options: getFonts().map((font) => ({
              value: font.id,
              title: font.title
            })),
            selectedOption: () => editorConfig().fontFamily,
            onSelectionChanged: (value) => {
              useEditorManager
                .getState()
                .setEditorConfig({ fontFamily: value });
            }
          }
        ]
      },
      {
        key: "default-font-size",
        title: strings.defaultFontSize(),
        description: strings.defaultFontSizeDesc(),
        onStateChange: (listener) =>
          onEditorConfigChange((c) => c.fontSize, listener),
        components: [
          {
            type: "input",
            inputType: "number",
            max: 120,
            min: 8,
            defaultValue: () => editorConfig().fontSize,
            onChange: (value) =>
              useEditorManager.getState().setEditorConfig({ fontSize: value })
          }
        ]
      },
      {
        key: "line-height",
        title: strings.lineHeight(),
        description: strings.lineHeightDesc(),
        onStateChange: (listener) =>
          onEditorConfigChange((c) => c.lineHeight, listener),
        components: [
          {
            type: "input",
            inputType: "number",
            max: EDITOR_LINE_HEIGHT.MAX,
            min: EDITOR_LINE_HEIGHT.MIN,
            defaultValue: () => editorConfig().lineHeight,
            onChange: (value) =>
              useEditorManager.getState().setEditorConfig({ lineHeight: value })
          }
        ]
      },
      {
        key: "double-spacing",
        title: strings.doubleSpacedLines(),
        description: strings.doubleSpacedLinesDesc(),
        onStateChange: (listener) =>
          useSettingStore.subscribe((c) => c.doubleSpacedParagraphs, listener),
        components: [
          {
            type: "toggle",
            isToggled: () => useSettingStore.getState().doubleSpacedParagraphs,
            toggle: () =>
              useSettingStore.getState().toggleDoubleSpacedParagraphs()
          }
        ]
      },
      {
        key: "markdown-shortcuts",
        title: strings.mardownShortcuts(),
        description: strings.mardownShortcutsDesc(),
        onStateChange: (listener) =>
          useSettingStore.subscribe((c) => c.markdownShortcuts, listener),
        featureId: "markdownShortcuts",
        components: [
          {
            type: "toggle",
            isToggled: () => useSettingStore.getState().markdownShortcuts,
            toggle: () => useSettingStore.getState().toggleMarkdownShortcuts()
          }
        ]
      },
      {
        key: "font-ligatures",
        title: strings.fontLigatures(),
        description: strings.fontLigaturesDesc(),
        onStateChange: (listener) =>
          useSettingStore.subscribe((c) => c.fontLigatures, listener),
        featureId: "fontLigatures",
        components: [
          {
            type: "toggle",
            isToggled: () => useSettingStore.getState().fontLigatures,
            toggle: () => useSettingStore.getState().toggleFontLigatures()
          }
        ]
      }
    ]
  },
  {
    key: "spell-check",
    section: "editor",
    header: strings.spellCheck(),
    isHidden: () => !IS_DESKTOP_APP,
    onRender: () => {
      useSpellChecker.getState().refresh();
    },
    settings: [
      {
        key: "enable-spellchecker",
        title: strings.enableSpellChecker(),
        onStateChange: (listener) =>
          useSpellChecker.subscribe((c) => c.enabled, listener),
        components: [
          {
            type: "toggle",
            isToggled: () => useSpellChecker.getState().enabled,
            toggle: () => useSpellChecker.getState().toggleSpellChecker()
          }
        ]
      },
      {
        key: "spell-checker-languages",
        title: strings.languages(),
        description: strings.spellCheckerLanguagesDescription(),
        isHidden: () => !useSpellChecker.getState().enabled,
        onStateChange: (listener) =>
          useSpellChecker.subscribe((c) => c.enabled, listener),
        components: [{ type: "custom", component: SpellCheckerLanguages }]
      },
      {
        key: "grammar-checker",
        title: strings.grammarChecker(),
        description: () =>
          useSpellChecker.getState().grammar.failed
            ? strings.grammarCheckerFailed()
            : strings.grammarCheckerDesc(),
        onStateChange: (listener) =>
          useSpellChecker.subscribe((c) => c.grammar, listener),
        components: [
          {
            type: "toggle",
            isToggled: () => useSpellChecker.getState().grammar.enabled,
            toggle: () => useSpellChecker.getState().toggleGrammar()
          }
        ]
      },
      {
        key: "grammar-style",
        title: strings.grammarStyleRules(),
        description: strings.grammarStyleRulesDesc(),
        isHidden: () => !useSpellChecker.getState().grammar.enabled,
        onStateChange: (listener) =>
          useSpellChecker.subscribe((c) => c.grammar, listener),
        components: [
          {
            type: "toggle",
            isToggled: () => useSpellChecker.getState().grammar.style,
            toggle: () => useSpellChecker.getState().toggleGrammarStyle()
          }
        ]
      },
      {
        key: "custom-dictionay-words",
        title: strings.customDictionaryWords(),
        onStateChange: (listener) =>
          useSpellChecker.subscribe((c) => c.words, listener),
        components: [
          {
            type: "custom",
            component: DictionaryWords
          },
          {
            type: "button",
            title: strings.exportDictionary(),
            variant: "secondary",
            action: () => useSpellChecker.getState().exportWords()
          },
          {
            type: "button",
            title: strings.importDictionary(),
            variant: "secondary",
            action: () => useSpellChecker.getState().importWords()
          }
        ]
      }
    ]
  },
  {
    key: "templates",
    section: "editor",
    header: strings.templates.title(),
    settings: [
      {
        key: "note-templates",
        title: strings.templates.title(),
        description: strings.templates.desc(),
        components: [{ type: "custom", component: TemplatesList }]
      }
    ]
  },
  {
    key: "toolbar",
    section: "editor",
    header: strings.toolbar(),
    settings: [
      {
        key: "customize-toolbar",
        title: strings.customizeToolbar(),
        components: [
          {
            type: "custom",
            component: CustomizeToolbar
          }
        ]
      }
    ]
  }
];
