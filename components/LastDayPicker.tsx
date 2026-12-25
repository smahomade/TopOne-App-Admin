import React, { useState } from 'react';
import { Keyboard, Text, TouchableOpacity, View } from 'react-native';
import { formatDay, toDateValue } from '../lib/bannerOffer';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

// Seven days share a small phone's width, so the numbers only grow a little
// with large phone text sizes.
const MAX_DAY_TEXT_SCALE = 1.4;

const getMonthStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

// The month's days, with empty spaces first so the 1st is under its weekday.
function getMonthDays(month: Date): (Date | null)[] {
  const emptyDays = (month.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  return [
    ...Array.from({ length: emptyDays }, () => null),
    ...Array.from({ length: dayCount }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1)),
  ];
}

const LastDayPicker = ({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [month, setMonth] = useState(getMonthStart(new Date()));

  const today = toDateValue(new Date());
  const isOver = value !== null && value < today;
  const canGoBack = month > getMonthStart(new Date());

  const toggle = () => {
    Keyboard.dismiss();
    // Opens on the chosen month, or on this one if that has passed.
    if (!isOpen) setMonth(getMonthStart(value && !isOver ? new Date(`${value}T00:00:00`) : new Date()));
    setIsOpen(!isOpen);
  };

  const changeMonth = (amount: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + amount, 1));

  return (
    <View className="mb-4">
      <Text className="text-ink font-psemibold text-base">Last day (optional)</Text>
      <Text className="text-muted font-pregular text-xs mt-0.5 mb-2">
        The banner leaves the customer app by itself the day after. Without one, it stays until you delete it.
      </Text>

      <TouchableOpacity
        onPress={toggle}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`Last day: ${value ? formatDay(value) : 'none'}`}
        accessibilityState={{ expanded: isOpen }}
        className="bg-field rounded-xl px-4 py-3 flex-row items-center justify-between"
        style={{ minHeight: 48 }}
      >
        <Text className={`flex-1 mr-3 font-pregular ${value ? 'text-ink' : 'text-muted'}`}>
          {value ? formatDay(value) : 'No last day'}
        </Text>
        <Text className="text-ink font-psemibold text-sm">{isOpen ? 'Close' : value ? 'Change' : 'Choose'}</Text>
      </TouchableOpacity>

      {isOver && (
        <Text className="text-danger font-pregular text-xs mt-2">
          This day has passed, so customers don't see this banner any more.
        </Text>
      )}

      {isOpen && (
        <View className="border border-line rounded-xl p-2 mt-2">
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
              accessibilityRole="button"
              accessibilityLabel="Month after"
              className="items-center justify-center"
              style={{ width: 44, height: 44 }}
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
              const isSelected = dateValue === value;
              const isPast = dateValue < today;

              return (
                <TouchableOpacity
                  key={dateValue}
                  onPress={() => {
                    onChange(dateValue);
                    setIsOpen(false);
                  }}
                  disabled={isPast}
                  accessibilityRole="button"
                  accessibilityLabel={formatDay(dateValue)}
                  accessibilityState={{ selected: isSelected, disabled: isPast }}
                  className="items-center justify-center"
                  style={{ width: '14.28%', height: 44, opacity: isPast ? 0.3 : 1 }}
                >
                  <View
                    className={`items-center justify-center rounded-full ${isSelected ? 'bg-ink' : ''}`}
                    style={{ width: 36, height: 36 }}
                  >
                    <Text
                      maxFontSizeMultiplier={MAX_DAY_TEXT_SCALE}
                      className={`font-psemibold text-sm ${isSelected ? 'text-cream' : 'text-ink'}`}
                    >
                      {day.getDate()}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {value && (
        <TouchableOpacity
          onPress={() => {
            onChange(null);
            setIsOpen(false);
          }}
          accessibilityRole="button"
          className="self-start justify-center"
          style={{ minHeight: 44 }}
        >
          <Text className="text-ink font-psemibold text-sm">Remove the last day</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

export default LastDayPicker;
