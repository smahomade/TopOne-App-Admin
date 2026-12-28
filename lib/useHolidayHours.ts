import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { toDateValue } from './bannerOffer';
import { readHolidays, type Holiday } from './holidayHours';
import { supabase } from './supabase';

export type UsualHours = {
  day_of_week: number;
  is_closed: boolean;
  open_time: string | null;
  close_time: string | null;
};

export type SalonHours = {
  salonId: string;
  // From today on
  holidays: Holiday[];
  usualWeek: UsualHours[];
};

/** A salon's holiday hours, for staff to change. */
export function useHolidayHours(salonId: string | null) {
  // null until they have loaded, so nobody adds days without seeing the ones there
  const [hours, setHours] = useState<SalonHours | null>(null);
  const newestLoad = useRef(0);

  const reload = useCallback(async () => {
    if (!salonId) return;

    newestLoad.current += 1;
    const load = newestLoad.current;
    const [holidays, usualWeek] = await Promise.all([
      supabase
        .from('holiday_hours')
        .select('day, is_closed, open_time, close_time')
        .eq('location_id', salonId)
        .gte('day', toDateValue(new Date())),
      supabase.from('opening_times').select('day_of_week, is_closed, open_time, close_time').eq('location_id', salonId),
    ]);

    // After a failure, what was here stays, and the next visit to Home tries again.
    if (load !== newestLoad.current || holidays.error || usualWeek.error) return;
    setHours({ salonId, holidays: readHolidays(holidays.data), usualWeek: usualWeek.data });
  }, [salonId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const replace = (days: string[], holidays: Holiday[]) => {
    // An answer still on its way could be from before this.
    newestLoad.current += 1;
    setHours((current) => current && {
      ...current,
      holidays: [...current.holidays.filter(({ day }) => !days.includes(day)), ...holidays].sort((left, right) =>
        left.day.localeCompare(right.day)
      ),
    });
  };

  const save = async (holidays: Holiday[]) => {
    const { error } = await supabase.from('holiday_hours').upsert(
      holidays.map(({ closeTime, day, isClosed, openTime }) => ({
        location_id: salonId,
        day,
        is_closed: isClosed,
        open_time: openTime,
        close_time: closeTime,
      }))
    );

    if (error) throw error;
    replace(holidays.map(({ day }) => day), holidays);
  };

  const remove = async (days: string[]) => {
    const { error } = await supabase.from('holiday_hours').delete().eq('location_id', salonId).in('day', days);

    if (error) throw error;
    replace(days, []);
  };

  // Not another salon's while this one's are still loading
  return { hours: hours?.salonId === salonId ? hours : null, reload, remove, save };
}
