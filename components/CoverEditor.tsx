import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { clamp, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { CENTRED, placeCover, type Cover, type Size } from '../lib/cover';
import { useSheetBottom } from '../lib/useSheetBottom';
import { PhotoSides } from './CoverPhoto';

type Photo = { id: string; image_url: string };

type CoverEditorProps = {
  // The collection's photos, and the one that's its cover now.
  photos: Photo[];
  coverId: string;
  cover: Cover;
  saving: boolean;
  onSave: (photoId: string, cover: Cover) => void;
  onClose: () => void;
  // What the real banner shows on top of its photo.
  children: React.ReactNode;
};

const CLOSEST_ZOOM = 3;
const ZOOM_STEP = 1.15;

// From as tall as the banner up to three times closer. Close to 1 it settles on
// just filling the banner, or there'd be a thin strip left at the sides.
const limitZoom = (zoom: number, photo: Size, banner: Size) => {
  'worklet';
  if (Math.abs(zoom - 1) < 0.04) return 1;
  const asTall = banner.height / photo.height;
  const furthest = asTall / Math.max(banner.width / photo.width, asTall);
  return clamp(zoom, Math.max(furthest, 0.1), CLOSEST_ZOOM);
};

const round = (value: number) => Math.round(value * 1000) / 1000;

// Chooses a collection's cover photo, and zooms and moves it on a copy of the
// real banner.
const CoverEditor = ({ photos, coverId, cover, saving, onSave, onClose, children }: CoverEditorProps) => {
  const sheetBottom = useSheetBottom();
  const [photoId, setPhotoId] = useState(coverId);
  const [banner, setBanner] = useState<Size | null>(null);
  // The chosen photo's own size, known once it has loaded.
  const [photo, setPhoto] = useState<Size | null>(null);
  const uri = photos.find((item) => item.id === photoId)?.image_url;
  // A photo in the row and the space after it. Sized so the last one in view is
  // cut in half, which shows there are more to the side.
  const rowWidth = useWindowDimensions().width - 16;
  const photoStep = rowWidth / (Math.round(rowWidth / 84) + 0.5);

  const zoom = useSharedValue(cover.zoom);
  const x = useSharedValue(cover.x);
  const y = useSharedValue(cover.y);
  const pinchStart = useSharedValue(cover.zoom);

  const drag = usePanGesture({
    // Android otherwise follows only the last finger, so a pinch would also push
    // the photo sideways.
    averageTouches: true,
    onUpdate: ({ changeX, changeY }) => {
      if (!photo || !banner) return;
      const spot = placeCover(photo, banner, { zoom: zoom.get(), x: x.get(), y: y.get() });
      const spareX = banner.width - spot.width;
      const spareY = banner.height - spot.height;
      // Where the photo just fits, there's nowhere to move it.
      if (Math.abs(spareX) > 1) x.set(clamp(x.get() + changeX / spareX, 0, 1));
      if (Math.abs(spareY) > 1) y.set(clamp(y.get() + changeY / spareY, 0, 1));
    },
  });

  const pinch = usePinchGesture({
    onActivate: () => {
      pinchStart.set(zoom.get());
    },
    onUpdate: ({ scale }) => {
      if (photo && banner) zoom.set(limitZoom(pinchStart.get() * scale, photo, banner));
    },
  });

  const gesture = useSimultaneousGestures(drag, pinch);

  // Laid out at its largest and scaled down from there: an iPhone loads a photo
  // again each time its real size changes.
  const largest = photo && banner ? placeCover(photo, banner, { ...CENTRED, zoom: CLOSEST_ZOOM }) : null;

  const photoStyle = useAnimatedStyle(() => {
    if (!photo || !banner || !largest) return { opacity: 0 };
    const { width, height, left, top } = placeCover(photo, banner, { zoom: zoom.get(), x: x.get(), y: y.get() });
    return {
      opacity: 1,
      // Shrinking keeps its middle in place, so it only moves by how far it is
      // from being centred.
      transform: [
        { translateX: left - (banner.width - width) / 2 },
        { translateY: top - (banner.height - height) / 2 },
        { scale: width / largest.width },
      ],
    };
  });

  const zoomBy = (step: number) => {
    if (!photo || !banner) return;
    const from = zoom.get();
    // Stops on the way past where the photo just fills the banner.
    const next = (from - 1) * (from * step - 1) < 0 ? 1 : limitZoom(from * step, photo, banner);
    zoom.set(withTiming(next, { duration: 150, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  };

  // The saved cover comes back the way it was saved; any other starts centred.
  const choosePhoto = (id: string) => {
    const start = id === coverId ? cover : CENTRED;
    zoom.set(start.zoom);
    x.set(start.x);
    y.set(start.y);
    if (id === photoId) return;
    setPhoto(null);
    setPhotoId(id);
  };

  const close = () => {
    if (!saving) onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      {/* Android only follows a finger inside a pop-up when the pop-up has its own one of these. */}
      <GestureHandlerRootView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <View className="bg-card rounded-t-2xl pt-5" style={{ maxHeight: '92%' }}>
          <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
          <Text className="text-ink font-psemibold text-xl px-4 mb-1">Cover Photo</Text>
          <Text className="text-muted font-pregular text-sm px-4 mb-4">
            Drag to move. Pinch, or tap − and +, to zoom.
          </Text>

          {/* The same size as the real banner. It's above the part that scrolls,
              so dragging the photo never scrolls the sheet. */}
          <GestureDetector gesture={gesture}>
            <View testID="cover-preview" style={styles.banner}>
              <View style={StyleSheet.absoluteFill} onLayout={({ nativeEvent }) => setBanner(nativeEvent.layout)}>
                <Animated.View style={[largest ? { position: 'absolute', ...largest } : StyleSheet.absoluteFill, photoStyle]}>
                  {largest ? <PhotoSides uri={uri} /> : null}
                  <Image
                    key={photoId}
                    source={{ uri }}
                    resizeMode="cover"
                    onLoad={({ nativeEvent }) => setPhoto((known) => known ?? nativeEvent.source)}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              </View>
              {children}
            </View>
          </GestureDetector>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: sheetBottom }}
          >
            <View className="flex-row items-center justify-center my-3">
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
                onPress={() => zoomBy(1 / ZOOM_STEP)}
                className="bg-field w-11 h-11 rounded-full items-center justify-center"
              >
                <Text allowFontScaling={false} className="text-ink font-psemibold text-2xl">−</Text>
              </TouchableOpacity>
              <Text className="text-ink font-psemibold text-sm mx-6">Zoom</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Zoom in"
                onPress={() => zoomBy(ZOOM_STEP)}
                className="bg-field w-11 h-11 rounded-full items-center justify-center"
              >
                <Text allowFontScaling={false} className="text-ink font-psemibold text-2xl">+</Text>
              </TouchableOpacity>
            </View>

            {photos.length > 1 && (
              <>
                <Text className="text-muted font-pregular text-xs mb-2 ml-1">Or use another photo</Text>
                <FlatList
                  horizontal
                  data={photos}
                  extraData={photoId}
                  keyExtractor={(item) => item.id}
                  // Starts one before the cover, so the photos before it aren't missed
                  initialScrollIndex={Math.max(0, photos.findIndex((item) => item.id === coverId) - 1)}
                  getItemLayout={(_, index) => ({ length: photoStep, offset: photoStep * index, index })}
                  showsHorizontalScrollIndicator={false}
                  // Out to the sheet's edges
                  style={{ marginHorizontal: -16, marginBottom: 12 }}
                  contentContainerStyle={{ paddingHorizontal: 16 }}
                  renderItem={({ item, index }) => (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Photo ${index + 1}`}
                      accessibilityState={{ selected: item.id === photoId }}
                      onPress={() => choosePhoto(item.id)}
                      style={[
                        styles.thumbnail,
                        { width: photoStep - 8, borderColor: item.id === photoId ? '#1A1817' : 'transparent' },
                      ]}
                    >
                      {/* Without "resize", Android keeps every photo in memory at its full size. */}
                      <Image source={{ uri: item.image_url }} resizeMode="cover" resizeMethod="resize" style={styles.thumbnailPhoto} />
                    </TouchableOpacity>
                  )}
                />
              </>
            )}

            <TouchableOpacity
              onPress={() => onSave(photoId, { zoom: round(zoom.get()), x: round(x.get()), y: round(y.get()) })}
              disabled={saving}
              className="bg-ink rounded-xl py-4 items-center mb-3"
            >
              {saving ? (
                <ActivityIndicator color="#F4F1EC" />
              ) : (
                <Text className="text-cream font-psemibold text-base">Save Cover</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={close} className="items-center py-2">
              <Text className="text-danger font-pregular">Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E4DDD3',
    borderRadius: 20,
    borderWidth: 1,
    height: 180,
    marginHorizontal: 16,
    overflow: 'hidden',
  },
  thumbnail: {
    borderRadius: 14,
    borderWidth: 2,
    marginRight: 8,
    padding: 2,
  },
  thumbnailPhoto: {
    aspectRatio: 0.75,
    borderRadius: 10,
  },
});

export default CoverEditor;
