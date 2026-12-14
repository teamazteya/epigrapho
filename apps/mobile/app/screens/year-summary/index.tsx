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

import { formatBytes } from "@notesnook/common";
import { WrappedStats } from "@notesnook/core";
import { strings } from "@notesnook/intl";
import { compareWithBible, mostCitedBook } from "@notesnook/scripture-provider";
import { useThemeColors } from "@notesnook/theme";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { db } from "../../common/database";
import { getBookNameLocale, getUiLocale } from "../../common/ui-locale";
import { Header } from "../../components/header";
import Heading from "../../components/ui/typography/heading";
import Paragraph from "../../components/ui/typography/paragraph";
import { ToastManager } from "../../services/event-manager";
import Navigation from "../../services/navigation";
import { AppFontSize, defaultBorderRadius } from "../../utils/size";
import { DefaultAppStyles } from "../../utils/styles";

/**
 * Epigrapho: the year in review, with the same facts as the desktop's
 * (apps/web/src/views/wrapped.tsx), as cards read by scrolling down.
 */

const formatNumber = (value: number) => value.toLocaleString(getUiLocale());

const capitalize = (name: string) =>
  name.charAt(0).toLocaleUpperCase(getUiLocale()) + name.slice(1);

const monthName = (month: number, style: "long" | "narrow" = "long") =>
  capitalize(
    new Date(2000, month, 1).toLocaleDateString(getUiLocale(), {
      month: style
    })
  );

/** 0 is Sunday, as `Date` numbers them; 2 January 2000 was one. */
const dayName = (day: number) =>
  capitalize(
    new Date(2000, 0, 2 + day).toLocaleDateString(getUiLocale(), {
      weekday: "long"
    })
  );

function Card({
  icon,
  before,
  value,
  after,
  note
}: {
  icon: string;
  before?: string;
  value: string;
  after?: string;
  note?: string;
}) {
  const { colors } = useThemeColors();
  return (
    <View
      accessible
      style={{
        alignItems: "center",
        gap: 4,
        paddingVertical: 24,
        paddingHorizontal: DefaultAppStyles.GAP,
        borderWidth: 1,
        borderColor: colors.primary.border,
        borderRadius: defaultBorderRadius,
        backgroundColor: colors.secondary.background
      }}
    >
      <Paragraph size={AppFontSize.xxxl}>{icon}</Paragraph>
      {before ? <Paragraph>{before}</Paragraph> : null}
      <Heading
        size={AppFontSize.xxxl}
        color={colors.primary.accent}
        style={{ textAlign: "center" }}
      >
        {value}
      </Heading>
      {after ? <Paragraph>{after}</Paragraph> : null}
      {note ? (
        <Paragraph
          color={colors.secondary.paragraph}
          style={{ textAlign: "center", marginTop: 8 }}
        >
          {note}
        </Paragraph>
      ) : null}
    </View>
  );
}

function NotesPerMonth({ monthly }: { monthly: Record<number, number> }) {
  const { colors } = useThemeColors();
  const most = Math.max(...Object.values(monthly), 1);
  return (
    <View
      style={{
        gap: 8,
        padding: DefaultAppStyles.GAP,
        borderWidth: 1,
        borderColor: colors.primary.border,
        borderRadius: defaultBorderRadius,
        backgroundColor: colors.secondary.background
      }}
    >
      <Paragraph style={{ textAlign: "center" }}>
        {strings.yearSummary.notesPerMonth()}
      </Paragraph>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {Array.from({ length: 12 }, (_, month) => {
          const count = monthly[month] || 0;
          return (
            <View
              key={month}
              accessible
              accessibilityLabel={`${monthName(month)}: ${strings.notes(
                count
              )}`}
              style={{ flex: 1, alignItems: "center", gap: 4 }}
            >
              <View style={{ height: 80, justifyContent: "flex-end" }}>
                <View
                  style={{
                    width: 14,
                    height: Math.max((count / most) * 80, 3),
                    borderRadius: 3,
                    backgroundColor:
                      count === most
                        ? colors.primary.accent
                        : colors.primary.icon
                  }}
                />
              </View>
              <Paragraph
                size={AppFontSize.xxxs}
                color={colors.secondary.paragraph}
              >
                {monthName(month, "narrow")}
              </Paragraph>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Totals({ stats }: { stats: WrappedStats }) {
  const { colors } = useThemeColors();
  const names = strings.dataTypesPluralCamelCase;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        rowGap: 16,
        paddingVertical: DefaultAppStyles.GAP,
        borderWidth: 1,
        borderColor: colors.primary.border,
        borderRadius: defaultBorderRadius,
        backgroundColor: colors.secondary.background
      }}
    >
      {(
        [
          ["📝", stats.totalNotes, names.note()],
          ["🎨", stats.totalColors, names.color()],
          ["📚", stats.totalNotebooks, names.notebook()],
          ["🏷️", stats.totalTags, names.tag()],
          ["📂", stats.totalAttachments, names.attachment()],
          ["☁️", stats.totalMonographs, names.monograph()]
        ] as const
      ).map(([icon, count, label]) => (
        <View
          key={icon}
          accessible
          style={{ width: "33%", alignItems: "center" }}
        >
          <Paragraph size={AppFontSize.lg}>{icon}</Paragraph>
          <Heading size={AppFontSize.lg}>{formatNumber(count)}</Heading>
          <Paragraph
            size={AppFontSize.xs}
            color={colors.secondary.paragraph}
            style={{ textAlign: "center" }}
          >
            {label}
          </Paragraph>
        </View>
      ))}
    </View>
  );
}

function YearSummary() {
  const { colors } = useThemeColors();
  const [stats, setStats] = useState<WrappedStats>();

  useEffect(() => {
    db.wrapped
      .get()
      .then(setStats)
      .catch((error) => {
        ToastManager.error(error as Error);
        Navigation.goBack();
      });
  }, []);

  const text = strings.yearSummary;
  const match =
    stats && compareWithBible(stats.totalWords, getBookNameLocale());
  const book = stats && mostCitedBook(stats.citations, getBookNameLocale());

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.primary.background }}
    >
      <Header title={text.menu(`${new Date().getFullYear()}`)} canGoBack />
      <ScrollView
        testID="year-summary"
        contentContainerStyle={{
          gap: DefaultAppStyles.GAP,
          padding: DefaultAppStyles.GAP,
          paddingBottom: 40
        }}
      >
        <View style={{ alignItems: "center", gap: 8, paddingVertical: 24 }}>
          <Paragraph size={48}>🎉</Paragraph>
          <Heading size={AppFontSize.xxl} style={{ textAlign: "center" }}>
            {text.title()}
          </Heading>
          <Paragraph style={{ textAlign: "center" }}>{text.intro()}</Paragraph>
        </View>
        {!stats ? (
          <ActivityIndicator color={colors.primary.accent} size="large" />
        ) : (
          <>
            <Card
              icon="📝"
              before={text.created()}
              value={formatNumber(stats.totalNotes)}
              after={text.notesThisYear(stats.totalNotes)}
              note={text.ideas()}
            />
            {stats.totalWords > 0 ? (
              <Card
                icon="✍️"
                before={text.wrote()}
                value={formatNumber(stats.totalWords)}
                after={text.wordsThisYear(stats.totalWords)}
                note={match && text.comparedWithBible(match)}
              />
            ) : null}
            {stats.mostNotesCreatedInMonth ? (
              <Card
                icon="📅"
                before={text.month()}
                value={monthName(stats.mostNotesCreatedInMonth.month)}
                after={strings.notes(stats.mostNotesCreatedInMonth.count)}
              />
            ) : null}
            {stats.mostNotesCreatedInDay ? (
              <Card
                icon="🗓️"
                before={text.day()}
                value={dayName(stats.mostNotesCreatedInDay.day)}
                after={strings.notes(stats.mostNotesCreatedInDay.count)}
              />
            ) : null}
            {book ? (
              <Card
                icon="📖"
                before={text.book()}
                value={book.book}
                after={text.citations(book.count)}
              />
            ) : null}
            {stats.largestNote?.length ? (
              <Card
                icon="📜"
                before={text.longestNote()}
                value={text.longestNoteWords(stats.largestNote.length)}
              />
            ) : null}
            {stats.largestAttachment ? (
              <Card
                icon="🔗"
                before={text.largestAttachment()}
                value={formatBytes(stats.largestAttachment.size)}
              />
            ) : null}
            <NotesPerMonth monthly={stats.monthlyStats} />
            <Totals stats={stats} />
            <Paragraph
              color={colors.secondary.paragraph}
              style={{ textAlign: "center" }}
            >
              {text.local()}
            </Paragraph>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default YearSummary;
