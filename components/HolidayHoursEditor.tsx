import React, { useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getErrorText } from '../lib/errors';
import { groupHolidays, type Holiday, type HolidayGroup } from '../lib/holidayHours';
import { readTime } from '../lib/readTime';
import type { SalonHours, UsualHours } from '../lib/useHolidayHours';
import MonthCalendar, { getMonthStart } from './MonthCalendar';

// The days are written without a year, so the calendar stops before the same
// month comes round again.
const MONTHS_AHEAD = 11;

// The usual times on that day of the week, or none when it's usually closed.
function getUsualTimes(usualWeek: UsualHours[], day: string | undefined) {
  const weekday = day ? (new Date(`${day}T00:00:00`).getDay() + 6) % 7 : null;
  const usual = usualWeek.find((hours) => hours.day_of_week === weekday && !hours.is_closed);

  return { open: usual?.open_time?.slice(0, 5) ?? '', close: usual?.close_time?.slice(0, 5) ?? '' };
}

type ChoiceProps = { label: string; isChosen: boolean; onPress: () => void };

const Choice = ({ label, isChosen, onPress }: ChoiceProps) => (
  <TouchableOpacity
    accessibilityRole="radio"
    accessibilityState={{ checked: isChosen }}
    activeOpacity={0.8}
    onPress={onPress}
    className={`flex-1 items-center justify-center rounded-xl border px-2 ${isChosen ? 'border-ink bg-ink' : 'border-line bg-card'}`}
    style={{ minHeight: 46 }}
  >
    <Text
      className={`font-psemibold text-sm ${isChosen ? 'text-cream' : 'text-ink'}`}
      numberOfLines={1}
      adjustsFontSizeToFit
    >
      {label}
    </Text>
  </TouchableOpacity>
);

type TimeBoxProps = { label: string; value: string; placeholder: string; onChange: (text: string) => void };

const TimeBox = ({ label, value, placeholder, onChange }: TimeBoxProps) => (
  <View className="flex-1">
    <Text className="mb-1 ml-1 text-muted font-pregular text-xs">{label}</Text>
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor="#8A8178"
      keyboardType="numbers-and-punctuation"
      returnKeyType="done"
      // So typing replaces the usual time
      selectTextOnFocus
      className="bg-field text-ink font-pregular rounded-xl px-4 py-3"
    />
  </View>
);

type HolidayHoursEditorProps = {
  salonName: string;
  hours: SalonHours;
  onSave: (holidays: Holiday[]) => Promise<void>;
  onRemove: (days: string[]) => Promise<void>;
  onClose: () => void;
};

// Marks the days when the salon is closed or has different hours.
const HolidayHoursEditor = ({ salonName, hours, onSave, onRemove, onClose }: HolidayHoursEditorProps) => {
  const thisMonth = getMonthStart(new Date());
  const [month, setMonth] = useState(thisMonth);
  // The days being changed, in order. With none, the page lists what's saved.
  const [picked, setPicked] = useState<string[]>([]);
  const [isClosed, setIsClosed] = useState(true);
  // null until staff type in that box. It shows the usual time meanwhile.
  const [typedOpen, setTypedOpen] = useState<string | null>(null);
  const [typedClose, setTypedClose] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  const isPicking = picked.length > 0;
  const groups = groupHolidays(hours.holidays);
  const notes = new Map(groups.flatMap((group) => group.holidays.map(({ day }) => [day, group.hours] as const)));
  const usual = getUsualTimes(hours.usualWeek, picked[0]);
  const open = typedOpen ?? usual.open;
  const close = typedClose ?? usual.close;

  const getChanged = (openTime: string | null, closeTime: string | null): Holiday[] =>
    picked.map((day) => ({ closeTime, day, isClosed, openTime }));

  // Starts from the hours the days have now, if they have any.
  const startOn = (days: string[], saved?: Holiday) => {
    setPicked(days);
    setIsClosed(saved?.isClosed ?? true);
    setTypedOpen(saved?.openTime?.slice(0, 5) ?? null);
    setTypedClose(saved?.closeTime?.slice(0, 5) ?? null);
    setProblem('');
  };

  const pressDay = (day: string) => {
    if (saving) return;
    if (!isPicking) startOn([day], hours.holidays.find((holiday) => holiday.day === day));
    else setPicked(picked.includes(day) ? picked.filter((other) => other !== day) : [...picked, day].sort());
  };

  const change = ({ holidays }: HolidayGroup) => {
    startOn(holidays.map(({ day }) => day), holidays[0]);
    setMonth(getMonthStart(new Date(`${holidays[0].day}T00:00:00`)));
  };

  // One step back: from the days being changed to the list, then to Home.
  const goBack = () => {
    if (saving) return;
    if (isPicking) setPicked([]);
    else onClose();
  };

  const save = async () => {
    const openTime = isClosed ? null : readTime(open);
    const closeTime = isClosed ? null : readTime(close);

    if (!isClosed && (!openTime || !closeTime)) {
      setProblem('Type both times, like 10:00 and 16:00.');
      return;
    }

    if (openTime && closeTime && openTime >= closeTime) {
      setProblem('The closing time has to be after the opening time. For 4pm, type 16:00 or 4pm.');
      return;
    }

    Keyboard.dismiss();
    setSaving(true);
    setProblem('');

    try {
      await onSave(getChanged(openTime, closeTime));
      setPicked([]);
    } catch (error) {
      setProblem(getErrorText(error, 'Could not save this. Try again.'));
    }

    setSaving(false);
  };

  const askToRemove = ({ days, holidays }: HolidayGroup) =>
    Alert.alert(`Remove ${days}?`, 'Customers will see your usual opening hours instead.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await onRemove(holidays.map(({ day }) => day));
          } catch (error) {
            Alert.alert("Couldn't remove it", getErrorText(error, 'Try again.'));
          }
        },
      },
    ]);

  return (
    // Android keeps a grey strip behind the clock and the bottom bar unless the
    // pop-up is allowed to draw there.
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={goBack}>
      <SafeAreaView className="bg-cream flex-1">
        {/* Keeps the times and Save in view above the keyboard */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text className="text-ink font-display text-[28px]">Holiday hours</Text>
            <Text className="mt-1 mb-4 text-muted font-pregular text-sm">
              Tap the days when {salonName} is closed or has different hours.
            </Text>

            <MonthCalendar
              month={month}
              onChangeMonth={setMonth}
              onPressDay={pressDay}
              picked={picked}
              lastMonth={new Date(thisMonth.getFullYear(), thisMonth.getMonth() + MONTHS_AHEAD, 1)}
              notes={notes}
            />

            {!isPicking && groups.length > 0 ? (
              <View className="mt-5">
                <Text className="text-ink font-psemibold text-base">Coming up</Text>
                <Text className="mt-1 text-muted font-pregular text-sm">Tap one to change it.</Text>
                {groups.map((group) => (
                  <View key={group.holidays[0].day} className="mt-2 flex-row rounded-xl border border-line bg-card">
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`${group.days}, ${group.hours}`}
                      activeOpacity={0.7}
                      onPress={() => change(group)}
                      className="flex-1 px-4 py-3"
                    >
                      <Text className="text-ink font-psemibold text-sm">{group.days}</Text>
                      <Text className="mt-0.5 text-muted font-pregular text-sm">{group.hours}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${group.days}`}
                      activeOpacity={0.7}
                      onPress={() => askToRemove(group)}
                      className="justify-center px-4"
                    >
                      <Text className="text-danger font-psemibold text-sm">Remove</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>

          <View className="border-t border-line px-4 py-3" style={{ flexShrink: 1 }}>
            {isPicking ? (
              <>
                {/* Scrolls when large text and the keyboard leave it no room */}
                <ScrollView
                  style={{ flexGrow: 0, flexShrink: 1 }}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  <Text className="text-ink font-psemibold text-base">
                    {groupHolidays(getChanged(null, null)).map(({ days }) => days).join(', ')}
                  </Text>
                  <View accessibilityRole="radiogroup" className="mt-2 flex-row" style={{ columnGap: 8 }}>
                    <Choice label="Closed" isChosen={isClosed} onPress={() => setIsClosed(true)} />
                    <Choice label="Different hours" isChosen={!isClosed} onPress={() => setIsClosed(false)} />
                  </View>
                  {isClosed ? null : (
                    <View className="mt-3 flex-row" style={{ columnGap: 8 }}>
                      <TimeBox label="Open" value={open} placeholder="10:00" onChange={setTypedOpen} />
                      <TimeBox label="Close" value={close} placeholder="16:00" onChange={setTypedClose} />
                    </View>
                  )}
                  {problem ? <Text className="mt-3 text-danger font-pregular text-sm">{problem}</Text> : null}
                </ScrollView>

                <View className="mt-3 flex-row" style={{ columnGap: 8 }}>
                  <TouchableOpacity onPress={goBack} className="flex-1 items-center justify-center" style={{ minHeight: 56 }}>
                    <Text className="text-danger font-pregular">Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={save}
                    disabled={saving}
                    className="bg-ink rounded-xl items-center justify-center"
                    style={{ flex: 2, minHeight: 56 }}
                  >
                    {saving ? (
                      <ActivityIndicator color="#F4F1EC" />
                    ) : (
                      <Text className="text-cream font-psemibold text-base">Save</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <TouchableOpacity
                onPress={goBack}
                className="bg-ink rounded-xl items-center justify-center"
                style={{ minHeight: 56 }}
              >
                <Text className="text-cream font-psemibold text-base">Done</Text>
              </TouchableOpacity>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

export default HolidayHoursEditor;
