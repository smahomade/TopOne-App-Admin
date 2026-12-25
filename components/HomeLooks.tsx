import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { getLooks, type HomePage } from '../lib/homePage';
import type { CollectionPhoto } from '../lib/useHomePage';
import EditRow from './EditRow';
import LooksRow from './LooksRow';

type HomeLooksProps = {
  homePage: HomePage;
  // Every photo on the Collections page
  photos: CollectionPhoto[];
  onEdit: () => void;
};

/** At the bottom of Home: the same row of photos that customers see there. */
const HomeLooks = ({ homePage, photos, onEdit }: HomeLooksProps) => {
  const { width } = useWindowDimensions();

  return (
    <View className="mt-6">
      <View className="mb-3 px-4">
        <EditRow label="Edit the photos on Home" onEdit={photos.length > 0 ? onEdit : undefined}>
          <Text className="text-ink font-display text-[22px]">{homePage.looksTitle}</Text>
        </EditRow>
      </View>
      {photos.length > 0 ? (
        // Two and a bit on a phone, as in the customer app
        <LooksRow photos={getLooks(photos, homePage.lookIds)} photoWidth={Math.min(150, (width - 36) / 2.6)} onPress={onEdit} />
      ) : (
        <Text className="px-4 text-muted font-pregular text-sm">
          Customers see photos here once there are some on the Collections page.
        </Text>
      )}
    </View>
  );
};

export default HomeLooks;
