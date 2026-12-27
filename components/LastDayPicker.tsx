import React, { useState } from 'react';
import { Keyboard, Text, TouchableOpacity, View } from 'react-native';
import { formatDay, toDateValue } from '../lib/bannerOffer';
import MonthCalendar, { getMonthStart } from './MonthCalendar';

const LastDayPicker = ({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [month, setMonth] = useState(getMonthStart(new Date()));

  const today = toDateValue(new Date());
  const isOver = value !== null && value < today;

  const toggle = () => {
    Keyboard.dismiss();
    // Opens on the chosen month, or on this one if that has passed.
    if (!isOpen) setMonth(getMonthStart(value && !isOver ? new Date(`${value}T00:00:00`) : new Date()));
    setIsOpen(!isOpen);
  };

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
        <View className="mt-2">
          <MonthCalendar
            month={month}
            onChangeMonth={setMonth}
            onPressDay={(day) => {
              onChange(day);
              setIsOpen(false);
            }}
            picked={value ? [value] : []}
          />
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
