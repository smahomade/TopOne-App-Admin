import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getErrorText } from '../lib/errors';
import { getChosenLooks, getLooks, type HomePage } from '../lib/homePage';
import type { CollectionPhoto } from '../lib/useHomePage';
import LooksRow from './LooksRow';

const GAP = 8;
const MOST_LOOKS = 20;

type GridRow = {
  collection: string;
  // Which of its collection's photos the first one here is, from 1
  firstNumber: number;
  photos: CollectionPhoto[];
};

// Each collection's photos together, a few to a row.
function getGridRows(photos: CollectionPhoto[], columns: number): GridRow[] {
  const names = [...new Set(photos.map((photo) => photo.collection))];

  return names.flatMap((collection) => {
    const inCollection = photos.filter((photo) => photo.collection === collection);
    const rows: GridRow[] = [];
    for (let start = 0; start < inCollection.length; start += columns) {
      rows.push({ collection, firstNumber: start + 1, photos: inCollection.slice(start, start + columns) });
    }
    return rows;
  });
}

type RowButtonProps = { label: string; color?: string; disabled?: boolean; onPress: () => void };

const RowButton = ({ label, color = '#1A1817', disabled = false, onPress }: RowButtonProps) => (
  <TouchableOpacity
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    activeOpacity={0.7}
    disabled={disabled}
    onPress={onPress}
    className="flex-1 items-center justify-center rounded-xl border border-line bg-card px-2"
    style={{ minHeight: 44, opacity: disabled ? 0.4 : 1 }}
  >
    <Text className="font-psemibold text-sm" numberOfLines={1} adjustsFontSizeToFit style={{ color }}>{label}</Text>
  </TouchableOpacity>
);

type LooksEditorProps = {
  homePage: HomePage;
  // Every photo on the Collections page
  photos: CollectionPhoto[];
  onSave: (changes: Partial<HomePage>) => Promise<void>;
  onClose: () => void;
};

// Chooses the photos at the bottom of the customers' Home page, their order and
// the heading over them.
const LooksEditor = ({ homePage, photos, onSave, onClose }: LooksEditorProps) => {
  const { width } = useWindowDimensions();
  const [heading, setHeading] = useState(homePage.looksTitle);
  // null while it's the newest photos, whichever those are.
  const [chosen, setChosen] = useState<CollectionPhoto[] | null>(() => {
    const saved = getChosenLooks(photos, homePage.lookIds);
    return saved.length > 0 ? saved : null;
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

  const looks = chosen ?? getLooks(photos, []);
  const selectedIndex = looks.findIndex((photo) => photo.id === selectedId);
  const columns = Math.max(3, Math.floor(width / 140));
  const photoWidth = (width - 32 - GAP * (columns - 1)) / columns;
  const rows = useMemo(() => getGridRows(photos, columns), [photos, columns]);

  let note = 'These are your newest photos. New ones you add to Collections show here by themselves.';
  if (chosen) {
    note = chosen.length > 0
      ? "You chose these, so new photos won't show here until you add them."
      : 'With none chosen, customers will see your newest photos.';
  }

  const move = (by: -1 | 1) => {
    const next = [...looks];
    next.splice(selectedIndex + by, 0, ...next.splice(selectedIndex, 1));
    setChosen(next);
  };

  const takeOff = (id: string) => setChosen(looks.filter((photo) => photo.id !== id));

  const addOrTakeOff = (photo: CollectionPhoto) => {
    if (looks.some(({ id }) => id === photo.id)) takeOff(photo.id);
    else if (looks.length < MOST_LOOKS) setChosen([...looks, photo]);
    else Alert.alert(`${MOST_LOOKS} photos is the most`, 'Take one off first.');
  };

  const close = () => {
    if (!saving) onClose();
  };

  const save = async () => {
    if (!heading.trim()) {
      setProblem('Type a heading first.');
      return;
    }

    setSaving(true);
    setProblem('');

    try {
      await onSave({ looksTitle: heading.trim(), lookIds: (chosen ?? []).map((photo) => photo.id) });
      onClose();
    } catch (error) {
      setProblem(getErrorText(error, 'Could not save this. Try again.'));
      setSaving(false);
    }
  };

  const renderPhoto = (photo: CollectionPhoto, number: number) => {
    const place = looks.findIndex(({ id }) => id === photo.id) + 1;

    return (
      <TouchableOpacity
        key={photo.id}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${photo.collection}, photo ${number}`}
        accessibilityState={{ selected: place > 0 }}
        activeOpacity={0.82}
        onPress={() => addOrTakeOff(photo)}
        style={{ width: photoWidth }}
      >
        <Image source={{ uri: photo.imageUrl }} resizeMode="cover" resizeMethod="resize" style={styles.photo} />
        {place > 0 ? <View style={[StyleSheet.absoluteFill, styles.chosenPhoto]} /> : null}
        <View style={[styles.place, { backgroundColor: place > 0 ? '#1A1817' : 'rgba(26, 24, 23, 0.25)' }]}>
          {place > 0 ? <Text allowFontScaling={false} className="text-cream font-psemibold text-xs">{place}</Text> : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    // Android keeps a grey strip behind the clock and the bottom bar unless the
    // pop-up is allowed to draw there.
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <SafeAreaView className="bg-cream flex-1">
        {/* Keeps Save in view above the keyboard */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <FlatList
            data={rows}
            extraData={looks}
            keyExtractor={(row) => row.photos[0].id}
            initialNumToRender={5}
            windowSize={5}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
            // Not a function: that would build it again with every letter typed.
            ListHeaderComponent={(
              <View className="pt-4">
                <View className="px-4">
                  <Text className="text-ink font-display text-[28px]">Photos on Home</Text>
                  <Text className="mt-1 mb-5 text-muted font-pregular text-sm">
                    The row at the bottom of your customers' Home page.
                  </Text>

                  <Text className="text-muted font-pregular text-xs mb-2 ml-1">Heading</Text>
                  <TextInput
                    accessibilityLabel="Heading"
                    value={heading}
                    onChangeText={(text) => {
                      setHeading(text);
                      setProblem('');
                    }}
                    placeholder="Heading"
                    placeholderTextColor="#8A8178"
                    maxLength={40}
                    returnKeyType="done"
                    className="bg-field text-ink font-pregular rounded-xl px-4 py-3"
                  />

                  <Text className="mt-5 mb-2 text-ink font-psemibold text-base">Showing now ({looks.length})</Text>
                </View>

                {looks.length > 0 ? (
                  <LooksRow
                    photos={looks}
                    photoWidth={96}
                    selectedId={selectedId}
                    onPress={({ id }) => setSelectedId(id === selectedId ? null : id)}
                  />
                ) : null}

                <View className="px-4">
                  {selectedIndex >= 0 ? (
                    <View className="mt-3 flex-row" style={{ columnGap: 8 }}>
                      <RowButton label="Move left" disabled={selectedIndex === 0} onPress={() => move(-1)} />
                      <RowButton label="Move right" disabled={selectedIndex === looks.length - 1} onPress={() => move(1)} />
                      <RowButton label="Take off" color="#B3261E" onPress={() => takeOff(looks[selectedIndex].id)} />
                    </View>
                  ) : null}
                  {selectedIndex < 0 && looks.length > 0 ? (
                    <View className="mt-3 justify-center" style={{ minHeight: 44 }}>
                      <Text className="text-muted font-pregular text-sm">Tap a photo to move it or take it off.</Text>
                    </View>
                  ) : null}

                  <View className="mt-3 rounded-xl bg-field px-4 py-3">
                    <Text className="text-ink font-pregular text-sm">{note}</Text>
                    {chosen?.length ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => setChosen(null)}
                        className="justify-center"
                        style={{ minHeight: 44 }}
                      >
                        <Text className="text-ink font-psemibold text-sm" style={{ textDecorationLine: 'underline' }}>
                          Show the newest photos instead
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  <Text className="mt-6 text-ink font-psemibold text-base">All your photos</Text>
                  <Text className="mt-1 text-muted font-pregular text-sm">Tap one to add it. Tap it again to take it off.</Text>
                </View>
              </View>
            )}
            renderItem={({ item: row }) => (
              <View className="px-4" style={{ marginBottom: GAP }}>
                {row.firstNumber === 1 ? (
                  <Text className="mt-4 mb-2 text-ink font-display text-lg">{row.collection}</Text>
                ) : null}
                <View className="flex-row" style={{ columnGap: GAP }}>
                  {row.photos.map((photo, index) => renderPhoto(photo, row.firstNumber + index))}
                </View>
              </View>
            )}
          />

          <View className="border-t border-line px-4 py-3">
            {problem ? <Text className="mb-2 text-center text-danger font-pregular text-sm">{problem}</Text> : null}
            <View className="flex-row" style={{ columnGap: 8 }}>
              <TouchableOpacity onPress={close} className="flex-1 items-center justify-center" style={{ minHeight: 56 }}>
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
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  photo: {
    aspectRatio: 0.75,
    backgroundColor: '#E4DDD3',
    borderRadius: 12,
    width: '100%',
  },
  chosenPhoto: {
    borderColor: '#1A1817',
    borderRadius: 12,
    borderWidth: 3,
  },
  // Its number in the row, or an empty ring
  place: {
    alignItems: 'center',
    borderColor: '#F4F1EC',
    borderRadius: 13,
    borderWidth: 1.5,
    height: 26,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    top: 8,
    width: 26,
  },
});

export default LooksEditor;
