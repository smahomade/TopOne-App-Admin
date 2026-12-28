import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { formatDay, toDateValue } from '../lib/bannerOffer';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

// Seven days share a small phone's width, so the numbers only grow a little
// with large phone text sizes.
const MAX_DAY_TEXT_SCALE = 1.4;

export const getMonthStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

// The month's days, with empty spaces first so the 1st is under its weekday.
function getMonthDays(month: Date): (Date | null)[] {
  const emptyDays = (month.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  return [
    ...Array.from({ length: emptyDays }, () => null),
    ...Array.from({ length: dayCount }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1)),
  ];
}

type MonthCalendarProps = {
  // Its first day, as from getMonthStart. The same goes for lastMonth.
  month: Date;
  onChangeMonth: (month: Date) => void;
  // Days are like "2026-12-31"
  onPressDay: (day: string) => void;
  picked: string[];
  // Where the months stop. Without one they never do.
  lastMonth?: Date;
  // Days with a dot, and what a screen reader says about each
  notes?: Map<string, string>;
};

/** One month to pick days from. Days before today can't be. */
const MonthCalendar = ({ month, onChangeMonth, onPressDay, picked, lastMonth, notes }: MonthCalendarProps) => {
  const today = toDateValue(new Date());
  const canGoBack = month > getMonthStart(new Date());
  const canGoForward = !lastMonth || month < lastMonth;

  const changeMonth = (amount: number) => onChangeMonth(new Date(month.getFullYear(), month.getMonth() + amount, 1));

  return (
    <View className="border border-line rounded-xl p-2">
      <View className="flex-row items-center justify-between">
        <TouchableOpacity
          onPress={() => changeMonth(-1)}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="Month before"
          className="items-center justify-center"
          style={{ width: 44, height: 44, opacity: canGoBack ? 1 : 0.25 }}
        >
          <Text className="text-ink font-psemibold text-xl" maxFontSizeMultiplier={MAX_DAY_TEXT_SCALE}>‹</Text>
        </TouchableOpacity>
        <Text className="flex-1 text-center text-ink font-psemibold text-sm">
          {month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </Text>
        <TouchableOpacity
          onPress={() => changeMonth(1)}
          disabled={!canGoForward}
          accessibilityRole="button"
          accessibilityLabel="Month after"
          className="items-center justify-center"
          style={{ width: 44, height: 44, opacity: canGoForward ? 1 : 0.25 }}
        >
          <Text className="text-ink font-psemibold text-xl" maxFontSizeMultiplier={MAX_DAY_TEXT_SCALE}>›</Text>
        </TouchableOpacity>
      </View>

      <View className="flex-row">
        {WEEKDAYS.map((day) => (
          <Text
            key={day}
            maxFontSizeMultiplier={MAX_DAY_TEXT_SCALE}
            className="text-center text-muted font-pregular text-xs"
            style={{ width: '14.28%' }}
          >
            {day}
          </Text>
        ))}
      </View>

      <View className="flex-row flex-wrap">
        {getMonthDays(month).map((day, index) => {
          if (!day) return <View key={`empty-${index}`} style={{ width: '14.28%', height: 44 }} />;

          const dateValue = toDateValue(day);
          const isPicked = picked.includes(dateValue);
          const isPast = dateValue < today;
          const note = notes?.get(dateValue);

          return (
            <TouchableOpacity
              key={dateValue}
              onPress={() => onPressDay(dateValue)}
              disabled={isPast}
              accessibilityRole="button"
              accessibilityLabel={note ? `${formatDay(dateValue)}, ${note}` : formatDay(dateValue)}
              accessibilityState={{ selected: isPicked, disabled: isPast }}
              className="items-center justify-center"
              style={{ width: '14.28%', height: 44, opacity: isPast ? 0.3 : 1 }}
            >
              <View
                // Without this, Android draws a day picked while the calendar is open as a square
                collapsable={false}
                className={`items-center justify-center rounded-full ${isPicked ? 'bg-ink' : ''}`}
                style={{ width: 36, height: 36 }}
              >
                <Text
                  maxFontSizeMultiplier={MAX_DAY_TEXT_SCALE}
                  className={`font-psemibold text-sm ${isPicked ? 'text-cream' : 'text-ink'}`}
                >
                  {day.getDate()}
                </Text>
                {note ? (
                  <View
                    className="rounded-full"
                    style={{ position: 'absolute', bottom: 2, width: 5, height: 5, backgroundColor: isPicked ? '#F4F1EC' : '#B3261E' }}
                  />
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

export default MonthCalendar;
