import React, { useEffect, useRef } from 'react';
import { FlatList, Image, TouchableOpacity, useWindowDimensions } from 'react-native';
import type { LookPhoto } from '../lib/homePage';

const GAP = 6;
// The room for the border around the chosen photo
const EDGE = 4;
// So the photos themselves line up with the headings
const SIDE = 16 - EDGE;

type LooksRowProps<Photo> = {
  photos: Photo[];
  photoWidth: number;
  // The one staff are moving or taking off
  selectedId?: string | null;
  onPress: (photo: Photo) => void;
};

/** The row of photos at the bottom of the customers' Home page. */
function LooksRow<Photo extends LookPhoto>({ photos, photoWidth, selectedId = null, onPress }: LooksRowProps<Photo>) {
  const listRef = useRef<FlatList<Photo>>(null);
  const offset = useRef(0);
  const { width: windowWidth } = useWindowDimensions();
  const step = photoWidth + GAP;
  const selectedIndex = photos.findIndex((photo) => photo.id === selectedId);

  // Follows the chosen photo as it moves along.
  useEffect(() => {
    if (selectedIndex >= 0) listRef.current?.scrollToIndex({ index: selectedIndex, viewPosition: 0.5 });
  }, [selectedIndex]);

  // With fewer photos, Android stays where it was, which can be past the last one.
  const stayInRow = (contentWidth: number) => {
    const furthest = Math.max(0, contentWidth - windowWidth);
    if (offset.current > furthest) listRef.current?.scrollToOffset({ offset: furthest, animated: false });
  };

  return (
    <FlatList
      ref={listRef}
      horizontal
      data={photos}
      extraData={selectedId}
      keyExtractor={(photo) => photo.id}
      getItemLayout={(_, index) => ({ length: step, offset: SIDE + step * index, index })}
      initialNumToRender={5}
      windowSize={3}
      onContentSizeChange={stayInRow}
      onScroll={({ nativeEvent }) => {
        offset.current = nativeEvent.contentOffset.x;
      }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: SIDE }}
      renderItem={({ item, index }) => (
        <TouchableOpacity
          accessibilityRole="imagebutton"
          accessibilityLabel={`Photo ${index + 1} of ${photos.length}`}
          accessibilityState={{ selected: item.id === selectedId }}
          activeOpacity={0.82}
          onPress={() => onPress(item)}
          style={{
            borderColor: item.id === selectedId ? '#1A1817' : 'transparent',
            borderRadius: 16,
            borderWidth: EDGE / 2,
            marginRight: GAP,
            padding: EDGE / 2,
            width: photoWidth,
          }}
        >
          {/* Without "resize", Android keeps every photo in memory at its full size. */}
          <Image
            source={{ uri: item.imageUrl }}
            resizeMode="cover"
            resizeMethod="resize"
            style={{ aspectRatio: 0.71, backgroundColor: '#E4DDD3', borderRadius: 12 }}
          />
        </TouchableOpacity>
      )}
    />
  );
}

export default LooksRow;
