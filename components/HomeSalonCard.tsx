import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import type { LocationOption } from '../context/LocationContext';
import EditRow from './EditRow';

/** On Home, under the offers: the salon's details, where customers see them too. */
const HomeSalonCard = ({ salon }: { salon: LocationOption }) => {
  const address = [salon.address_line_1, salon.postcode].filter(Boolean).join(', ');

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
      <Text className="mt-3 border-t border-line pt-3 text-muted font-pregular text-xs">
        Customers also see if you're open here, and can tap to book, call or get directions.
      </Text>
    </View>
  );
};

export default HomeSalonCard;
