import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import type { LocationOption } from '../context/LocationContext';
import { groupHolidays, type Holiday } from '../lib/holidayHours';
import EditRow from './EditRow';

const MOST_SHOWN = 3;

type HomeSalonCardProps = {
  salon: LocationOption;
  // Left out until they have loaded
  holidays?: Holiday[];
  onEditHolidays: () => void;
};

/** On Home, under the offers: the salon's details and holiday hours, where customers see them too. */
const HomeSalonCard = ({ salon, holidays, onEditHolidays }: HomeSalonCardProps) => {
  const address = [salon.address_line_1, salon.postcode].filter(Boolean).join(', ');
  const groups = groupHolidays(holidays ?? []);

  return (
    <View className="mx-4 mt-6 rounded-2xl border border-line bg-card p-4">
      <EditRow
        label={`Edit ${salon.name}'s details`}
        onEdit={() => router.push({ pathname: '/(extras)/location', params: { edit: salon.id } })}
      >
        <Text className="text-ink font-display text-xl">{salon.name}</Text>
        {address ? <Text className="mt-1 text-muted font-pregular text-sm">{address}</Text> : null}
        {salon.phone ? <Text className="mt-1 text-muted font-pregular text-sm">{salon.phone}</Text> : null}
      </EditRow>

      {holidays ? (
        <View className="mt-3 border-t border-line pt-3">
          <EditRow label={`Edit ${salon.name}'s holiday hours`} onEdit={onEditHolidays}>
            <Text className="text-ink font-psemibold text-sm">Holiday hours</Text>
            {groups.length === 0 ? <Text className="mt-1 text-muted font-pregular text-sm">None coming up</Text> : null}
            {groups.slice(0, MOST_SHOWN).map(({ days, hours }) => (
              <Text key={days} className="mt-1 text-muted font-pregular text-sm">{days}: {hours}</Text>
            ))}
            {groups.length > MOST_SHOWN ? (
              <Text className="mt-1 text-muted font-pregular text-sm">and {groups.length - MOST_SHOWN} more</Text>
            ) : null}
          </EditRow>
        </View>
      ) : null}

      <Text className="mt-3 border-t border-line pt-3 text-muted font-pregular text-xs">
        Customers also see if you're open here, and can tap to book, call or get directions.
      </Text>
    </View>
  );
};

export default HomeSalonCard;
