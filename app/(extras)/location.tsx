import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  ScrollView,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import React, { useEffect, useRef, useState } from 'react';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { images, icons } from '../../constants';
import { supabase } from '../../lib/supabase';
import { getErrorText } from '../../lib/errors';
import { readPhoto } from '../../lib/photo';
import { useRetryOnReturn } from '../../lib/useRetryOnReturn';
import { useSheetBottom } from '../../lib/useSheetBottom';
import { useStillShowing } from '../../lib/useStillShowing';
import * as ImagePicker from 'expo-image-picker';
import LoadProblem from '../../components/LoadProblem';
import SalonLogo from '../../components/SalonLogo';

type LocationItem = {
  id: string;
  name: string;
  address_line_1: string;
  address_line_2: string;
  postcode: string;
  country: string;
  phone: string;
  email: string;
  opening_hours: string;
  image_url: string;
  sort_order: number;
};

type DaySchedule = {
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
};

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const defaultSchedule = (): DaySchedule[] =>
  DAY_NAMES.map((_, i) => ({ day_of_week: i, open_time: '09:00', close_time: '18:00', is_closed: false }));

// "9", "9.30", "0930" and "5:30pm" as the database keeps them ("09:30"), or null
// when it isn't a time.
const readTime = (text: string): string | null => {
  const match = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.]?(\d{2}))?(?::\d{2})?\s*(am|pm)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (match[3]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (match[3] === 'pm' ? 12 : 0);
  }
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

// The hours ready to save, or null after telling staff which day to correct.
const readSchedule = (schedule: DaySchedule[]): DaySchedule[] | null => {
  const ready: DaySchedule[] = [];
  for (const day of schedule) {
    const open_time = readTime(day.open_time);
    const close_time = readTime(day.close_time);
    if (!day.is_closed && (!open_time || !close_time)) {
      Alert.alert(`Check ${DAY_NAMES[day.day_of_week]}'s hours`, 'Type both times like 09:30 and 18:00.');
      return null;
    }
    if (!day.is_closed && open_time! >= close_time!) {
      Alert.alert(
        `Check ${DAY_NAMES[day.day_of_week]}'s hours`,
        'The closing time has to be after the opening time. Use the 24-hour clock, like 18:00 for 6pm.'
      );
      return null;
    }
    ready.push({ ...day, open_time: open_time ?? '09:00', close_time: close_time ?? '18:00' });
  }
  return ready;
};

const STORAGE_BUCKET = 'images';

const Location = () => {
  const insets = useSafeAreaInsets();
  const sheetBottom = useSheetBottom();
  const router = useRouter();
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  // The salon whose hours are loading before its Edit sheet opens.
  const [openingId, setOpeningId] = useState<string | null>(null);
  const openingRef = useRef(false);

  // Edit modal
  const [editModal, setEditModal] = useState(false);
  const [editing, setEditing] = useState<LocationItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editAddress2, setEditAddress2] = useState('');
  const [editPostcode, setEditPostcode] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editOpenHours, setEditOpenHours] = useState('');
  const [editImageUri, setEditImageUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // From the salon card on Home: that salon's sheet opens by itself, and Home
  // comes back once it has closed.
  const { edit: editId } = useLocalSearchParams<{ edit?: string }>();
  const openByItself = useRef(editId);
  const editPopUp = useStillShowing(editModal);
  const hasShownEdit = useRef(false);

  // Add modal
  const [addModal, setAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newAddress2, setNewAddress2] = useState('');
  const [newPostcode, setNewPostcode] = useState('');
  const [newCountry, setNewCountry] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newOpenHours, setNewOpenHours] = useState('');
  const [newImageUri, setNewImageUri] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Bucket picker
  const [bucketModal, setBucketModal] = useState(false);
  const [bucketImages, setBucketImages] = useState<{ name: string; url: string }[]>([]);
  const [loadingBucket, setLoadingBucket] = useState(false);
  const [bucketOnPick, setBucketOnPick] = useState<((url: string) => void) | null>(null);

  // Opening times
  const [editSchedule, setEditSchedule] = useState<DaySchedule[]>(defaultSchedule());
  const [newSchedule, setNewSchedule] = useState<DaySchedule[]>(defaultSchedule());

  useEffect(() => {
    fetchLocations();
  }, []);

  useEffect(() => {
    if (editPopUp.isShowing) hasShownEdit.current = true;
    else if (hasShownEdit.current && editId) router.back();
  }, [editPopUp.isShowing]);

  const fetchLocations = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('locations')
      .select('id, name, address_line_1, address_line_2, postcode, country, phone, email, opening_hours, image_url, sort_order')
      .order('sort_order', { ascending: true });
    setLoadFailed(!!error);
    if (!error) {
      setLocations(data ?? []);
      const salon = data?.find((item) => item.id === openByItself.current);
      openByItself.current = undefined;
      if (salon) void openEdit(salon);
    }
    setLoading(false);
  };
  useRetryOnReturn(loadFailed, fetchLocations);

  const pickImage = async (onPick: (uri: string) => void) => {
    try {
      // No need to ask for access to all their photos: the phone's own picker
      // only hands over the one that's chosen.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        onPick(result.assets[0].uri);
      }
    } catch (error: any) {
      Alert.alert('Image picker error', error?.message || 'Could not open image library.');
    }
  };

  const openBucketPicker = async (onPick: (url: string) => void) => {
    setBucketOnPick(() => onPick);
    setBucketModal(true);
    setLoadingBucket(true);
    try {
      const { data, error } = await supabase.storage.from(STORAGE_BUCKET).list('', {
        limit: 100,
        sortBy: { column: 'created_at', order: 'desc' },
      });
      if (error) throw error;
      const imgs = (data ?? [])
        .filter((f) => f.id != null)
        .map((f) => ({
          name: f.name,
          url: supabase.storage.from(STORAGE_BUCKET).getPublicUrl(f.name).data.publicUrl,
        }));
      setBucketImages(imgs);
    } catch (err: any) {
      Alert.alert("Couldn't load the uploads", getErrorText(err, 'Try again.'));
      setBucketModal(false);
    } finally {
      setLoadingBucket(false);
    }
  };

  const uploadImage = async (localUri: string, prefix: string) => {
    const fileName = `${prefix}-${Date.now()}.jpg`;
    const fileData = await readPhoto(localUri);
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(fileName, fileData, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    return supabase.storage.from(STORAGE_BUCKET).getPublicUrl(fileName).data.publicUrl;
  };

  const fetchOpeningTimes = async (locationId: string): Promise<DaySchedule[]> => {
    const { data, error } = await supabase
      .from('opening_times')
      .select('day_of_week, open_time, close_time, is_closed')
      .eq('location_id', locationId)
      .order('day_of_week', { ascending: true });
    // Made-up hours must never stand in for ones that couldn't be loaded:
    // pressing Save would put them in place of the salon's real ones. A salon
    // with none saved yet does start from the usual hours.
    if (error) throw error;
    const base = defaultSchedule();
    (data ?? []).forEach((row) => {
      const idx = row.day_of_week;
      if (idx >= 0 && idx < 7) {
        base[idx] = {
          day_of_week: row.day_of_week,
          // Without the seconds the database adds ("09:00:00").
          open_time: row.open_time?.slice(0, 5) ?? '09:00',
          close_time: row.close_time?.slice(0, 5) ?? '18:00',
          is_closed: row.is_closed ?? false,
        };
      }
    });
    return base;
  };

  const saveOpeningTimes = async (locationId: string, schedule: DaySchedule[]) => {
    const rows = schedule.map((d) => ({
      location_id: locationId,
      day_of_week: d.day_of_week,
      open_time: d.open_time,
      close_time: d.close_time,
      is_closed: d.is_closed,
    }));
    const { error } = await supabase
      .from('opening_times')
      .upsert(rows, { onConflict: 'location_id,day_of_week' });
    if (error) throw error;
  };

  const openEdit = async (item: LocationItem) => {
    // One at a time, so slow hours for one salon can't land in another's sheet.
    if (openingRef.current) return;
    openingRef.current = true;
    setOpeningId(item.id);
    try {
      setEditSchedule(await fetchOpeningTimes(item.id));
    } catch (error) {
      Alert.alert("Couldn't load the opening hours", getErrorText(error, 'Try again.'));
      return;
    } finally {
      openingRef.current = false;
      setOpeningId(null);
    }
    setEditing(item);
    setEditName(item.name ?? '');
    setEditAddress(item.address_line_1 ?? '');
    setEditAddress2(item.address_line_2 ?? '');
    setEditPostcode(item.postcode ?? '');
    setEditCountry(item.country ?? '');
    setEditPhone(item.phone ?? '');
    setEditEmail(item.email ?? '');
    setEditOpenHours(item.opening_hours ?? '');
    setEditImageUri(null);
    setEditModal(true);
  };

  const saveChanges = async () => {
    if (!editing) return;
    if (!editName.trim()) return Alert.alert('Name required', 'Please enter a name.');
    // Checked before anything is saved, or the details would save without them.
    const schedule = readSchedule(editSchedule);
    if (!schedule) return;
    setSaving(true);
    try {
      let image_url = editing.image_url;
      if (editImageUri) {
        image_url = editImageUri.startsWith('http')
          ? editImageUri
          : await uploadImage(editImageUri, `location-${editing.id}`);
      }
      const { error } = await supabase
        .from('locations')
        .update({
          name: editName.trim(),
          address_line_1: editAddress.trim(),
          address_line_2: editAddress2.trim(),
          postcode: editPostcode.trim(),
          country: editCountry.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim(),
          opening_hours: editOpenHours.trim(),
          image_url,
        })
        .eq('id', editing.id);
      if (error) throw error;
      await saveOpeningTimes(editing.id, schedule);
      setEditModal(false);
      setEditing(null);
      setEditImageUri(null);
      setEditAddress2('');
      setEditPostcode('');
      setEditCountry('');
      setEditPhone('');
      setEditEmail('');
      setEditOpenHours('');
      await fetchLocations();
    } catch (err: any) {
      Alert.alert('Save failed', getErrorText(err, 'Failed to save changes.'));
    } finally {
      setSaving(false);
    }
  };

  const deleteLocation = () => {
    if (!editing) return;
    Alert.alert('Remove location', 'Are you sure you want to delete this location?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('locations').delete().eq('id', editing.id);
          if (error) {
            // 23503: the database keeps a salon that other things still belong to.
            return Alert.alert(
              'Could not delete the location',
              error.code === '23503'
                ? 'It still has services or offers. Delete those first.'
                : getErrorText(error, 'Try again.')
            );
          }
          setEditModal(false);
          setEditing(null);
          setEditImageUri(null);
          setEditAddress2('');
          setEditPostcode('');
          setEditCountry('');
          setEditPhone('');
          setEditEmail('');
          setEditOpenHours('');
          await fetchLocations();
        },
      },
    ]);
  };

  const addLocation = async () => {
    if (!newName.trim()) return Alert.alert('Name required', 'Please enter a name.');
    if (!newImageUri) return Alert.alert('Image required', 'Please select an image.');
    const schedule = readSchedule(newSchedule);
    if (!schedule) return;
    setAdding(true);
    try {
      const image_url = newImageUri.startsWith('http')
        ? newImageUri
        : await uploadImage(newImageUri, 'location-new');
      const nextOrder =
        locations.length > 0 ? Math.max(...locations.map((l) => l.sort_order)) + 1 : 1;
      const { data: added, error } = await supabase.from('locations').insert({
        name: newName.trim(),
        address_line_1: newAddress.trim(),
        address_line_2: newAddress2.trim(),
        postcode: newPostcode.trim(),
        country: newCountry.trim(),
        phone: newPhone.trim(),
        email: newEmail.trim(),
        opening_hours: newOpenHours.trim(),
        image_url,
        sort_order: nextOrder,
      }).select('id').single();
      if (error) throw error;
      try {
        await saveOpeningTimes(added.id, schedule);
      } catch {
        // The sheet still closes: pressing Add again would add the salon twice.
        Alert.alert('Opening hours not saved', 'The location was added. Open it from the list and save its hours again.');
      }
      setAddModal(false);
      setNewName('');
      setNewAddress('');
      setNewAddress2('');
      setNewPostcode('');
      setNewCountry('');
      setNewPhone('');
      setNewEmail('');
      setNewOpenHours('');
      setNewImageUri(null);
      setNewSchedule(defaultSchedule());
      await fetchLocations();
    } catch (err: any) {
      Alert.alert('Upload failed', getErrorText(err, 'Failed to add location.'));
    } finally {
      setAdding(false);
    }
  };

  const updateScheduleDay = (schedule: DaySchedule[], setSchedule: (s: DaySchedule[]) => void, dayIndex: number, field: keyof DaySchedule, value: any) => {
    const updated = schedule.map((d) => d.day_of_week === dayIndex ? { ...d, [field]: value } : d);
    setSchedule(updated);
  };

  const renderScheduleEditor = (schedule: DaySchedule[], setSchedule: (s: DaySchedule[]) => void) => (
    <View className="mb-4">
      <Text className="text-ink font-psemibold text-base mb-3">Opening Hours</Text>
      {schedule.map((day) => (
        <View key={day.day_of_week} className="mb-3 bg-field rounded-xl px-4 py-3">
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-ink font-psemibold text-sm">{DAY_NAMES[day.day_of_week]}</Text>
            <View className="flex-row items-center">
              <Text className="text-muted font-pregular text-xs mr-2">
                {day.is_closed ? 'Closed' : 'Open'}
              </Text>
              <Switch
                value={!day.is_closed}
                onValueChange={(val) => updateScheduleDay(schedule, setSchedule, day.day_of_week, 'is_closed', !val)}
                trackColor={{ false: '#D5CDC2', true: '#1A1817' }}
                thumbColor={day.is_closed ? '#8A8178' : '#F4F1EC'}
              />
            </View>
          </View>
          {!day.is_closed && (
            <View className="flex-row" style={{ gap: 8 }}>
              <View className="flex-1">
                <Text className="text-muted font-pregular text-xs mb-1">Open</Text>
                <TextInput
                  value={day.open_time}
                  onChangeText={(v) => updateScheduleDay(schedule, setSchedule, day.day_of_week, 'open_time', v)}
                  placeholder="09:00"
                  placeholderTextColor="#8A8178"
                  className="bg-cream text-ink font-pregular rounded-lg px-3 py-2 text-sm"
                />
              </View>
              <View className="flex-1">
                <Text className="text-muted font-pregular text-xs mb-1">Close</Text>
                <TextInput
                  value={day.close_time}
                  onChangeText={(v) => updateScheduleDay(schedule, setSchedule, day.day_of_week, 'close_time', v)}
                  placeholder="18:00"
                  placeholderTextColor="#8A8178"
                  className="bg-cream text-ink font-pregular rounded-lg px-3 py-2 text-sm"
                />
              </View>
            </View>
          )}
        </View>
      ))}
    </View>
  );

  const renderLocation = ({ item }: { item: LocationItem }) => (
    <TouchableOpacity
      onPress={() => openEdit(item)}
      activeOpacity={0.85}
      className="mx-4 mb-4 rounded-2xl overflow-hidden"
      style={{ height: 200 }}
    >
      <Image
        source={{ uri: item.image_url }}
        style={{ width: '100%', height: '100%' }}
        resizeMode="cover"
      />
      <View
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(26, 24, 23, 0.5)', borderRadius: 16,
        }}
      />
      <View className="absolute top-3 right-3 bg-field px-2 py-1 rounded-lg flex-row items-center">
        {openingId === item.id ? (
          <ActivityIndicator size="small" color="#1A1817" style={{ width: 12, height: 12, marginRight: 4 }} />
        ) : (
          <Image source={icons.upload} className="w-3 h-3 mr-1" tintColor="#1A1817" resizeMode="contain" />
        )}
        <Text className="text-ink font-pregular text-xs">Edit</Text>
      </View>
      <View className="absolute bottom-0 left-0 right-0 px-4 pb-4">
        <Text className="text-white font-display text-[26px]">{item.name}</Text>
        {!!item.address_line_1 && (
          <Text className="text-[#E8E2DA] font-pregular text-sm mt-1">{item.address_line_1}</Text>
        )}
        {!!item.postcode && (
          <Text className="text-[#E8E2DA] font-pregular text-sm">{item.postcode}</Text>
        )}
      </View>
    </TouchableOpacity>
  );

  // Rendered inside the Add and Edit sheets' own Modals: an iPhone only shows
  // a pop-up on top of another one when it sits inside it.
  const bucketPickerModal = (
    <Modal visible={bucketModal} transparent animationType="slide" onRequestClose={() => setBucketModal(false)}>
      <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <View className="bg-card rounded-t-2xl px-5 pt-5" style={{ maxHeight: '75%', paddingBottom: sheetBottom }}>
          <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
          <Text className="text-ink font-psemibold text-xl mb-4">Choose from uploads</Text>

          {loadingBucket ? (
            <View className="py-16 items-center">
              <ActivityIndicator size="large" color="#1A1817" />
            </View>
          ) : bucketImages.length === 0 ? (
            <View className="py-16 items-center">
              <Text className="text-muted font-pregular text-sm">No images found in bucket.</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View className="flex-row flex-wrap">
                {bucketImages.map((img, index) => (
                  <TouchableOpacity
                    key={img.name}
                    accessibilityRole="button"
                    accessibilityLabel={`Picture ${index + 1}`}
                    onPress={() => {
                      bucketOnPick?.(img.url);
                      setBucketModal(false);
                    }}
                    activeOpacity={0.8}
                    style={{ width: '31%', aspectRatio: 1, margin: '1.1%' }}
                    className="rounded-xl overflow-hidden"
                  >
                    <Image source={{ uri: img.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          )}

          <TouchableOpacity onPress={() => setBucketModal(false)} className="items-center py-3 mt-3">
            <Text className="text-danger font-pregular">Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  return (
    // No bottom edge: the list runs to the bottom of the screen, and its last
    // card stops above the phone's bottom bar.
    <SafeAreaView edges={['top', 'left', 'right']} className="bg-cream flex-1">
      <FlatList
        data={locations}
        keyExtractor={(item) => item.id}
        renderItem={renderLocation}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        ListHeaderComponent={() => (
          <View className="px-4 pt-6 pb-4">
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => router.back()}
              className="mb-4 self-start"
              activeOpacity={0.7}
            >
              <Image
                source={icons.leftArrow}
                style={{ width: 28, height: 28, tintColor: '#1A1817' }}
                resizeMode="contain"
              />
            </TouchableOpacity>

            <View className="items-center mb-6">
              <SalonLogo
                style={{ width: 160, height: 64 }}
                resizeMode="contain"
              />
            </View>

            <Text className="text-ink font-display text-[28px] mb-4">Locations</Text>

            {loadFailed && !loading ? (
              <LoadProblem title="Your locations couldn't be loaded" onRetry={fetchLocations} />
            ) : (
              <TouchableOpacity
                onPress={() => setAddModal(true)}
                activeOpacity={0.8}
                className="bg-ink rounded-2xl h-16 items-center justify-center flex-row mb-3"
              >
                <View
                  className="w-8 h-8 rounded-full items-center justify-center mr-2"
                  style={{ backgroundColor: 'rgba(244, 241, 236, 0.18)' }}
                >
                  <Text className="text-cream font-psemibold text-xl">+</Text>
                </View>
                <Text className="text-cream font-psemibold text-base">Add New Location</Text>
              </TouchableOpacity>
            )}

            {loading && (
              <View className="py-10 items-center">
                <ActivityIndicator size="large" color="#1A1817" />
              </View>
            )}
          </View>
        )}
      />

      
      <Modal visible={addModal} transparent animationType="slide" onRequestClose={() => { if (!adding) setAddModal(false); }}>
        {/* So every box can be reached with the keyboard open: Android shrinks
            the pop-up, and an iPhone scrolls to the box being typed in. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
        <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
          <View className="bg-card rounded-t-2xl pt-5" style={{ maxHeight: '92%' }}>
            <View className="w-10 h-1 bg-field rounded-full self-center mb-3" />
            <Text className="text-ink font-psemibold text-xl px-5 mb-4">Add Location</Text>
            <ScrollView
              className="px-5"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: sheetBottom }}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
            >

              <TouchableOpacity
                onPress={() => pickImage(setNewImageUri)}
                className="rounded-xl overflow-hidden mb-2 items-center justify-center bg-field"
                style={{ height: 140 }}
              >
                {newImageUri ? (
                  <>
                    <Image source={{ uri: newImageUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    <View className="items-center justify-center" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)' }}>
                      <Image source={icons.upload} className="w-6 h-6 mb-1" tintColor="#fff" resizeMode="contain" />
                      <Text className="text-white font-pregular text-sm">Tap to change</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <Image source={icons.upload} className="w-8 h-8 mb-2" tintColor="#1A1817" resizeMode="contain" />
                    <Text className="text-ink font-pregular text-sm">Tap to upload image</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => openBucketPicker((url) => setNewImageUri(url))}
                className="bg-field rounded-xl py-3 items-center mb-4 flex-row justify-center"
              >
                <Image source={icons.bookmark} className="w-4 h-4 mr-2" tintColor="#1A1817" resizeMode="contain" />
                <Text className="text-ink font-pregular text-sm">Choose from uploads</Text>
              </TouchableOpacity>

              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="Location name"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={newAddress}
                onChangeText={setNewAddress}
                placeholder="Address line 1"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={newAddress2}
                onChangeText={setNewAddress2}
                placeholder="Address line 2 (optional)"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={newPostcode}
                onChangeText={setNewPostcode}
                placeholder="Postcode"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={newCountry}
                onChangeText={setNewCountry}
                placeholder="Country"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={newPhone}
                onChangeText={setNewPhone}
                placeholder="Phone"
                placeholderTextColor="#8A8178"
                keyboardType="phone-pad"
                returnKeyType="done"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={newEmail}
                onChangeText={setNewEmail}
                placeholder="Email"
                placeholderTextColor="#8A8178"
                keyboardType="email-address"
                autoCapitalize="none"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-4"
              />

              {renderScheduleEditor(newSchedule, setNewSchedule)}

              <TouchableOpacity
                onPress={addLocation}
                disabled={adding}
                className="bg-ink rounded-xl py-4 items-center mb-3"
              >
                {adding ? (
                  <ActivityIndicator color="#F4F1EC" />
                ) : (
                  <Text className="text-cream font-psemibold text-base">Add Location</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setAddModal(false)} className="items-center py-2">
                <Text className="text-danger font-pregular">Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
        </KeyboardAvoidingView>
        {bucketPickerModal}
      </Modal>

     
      <Modal
        visible={editModal}
        transparent
        animationType="slide"
        onDismiss={editPopUp.onDismiss}
        onRequestClose={() => { if (!saving) setEditModal(false); }}
      >
        {/* So every box can be reached with the keyboard open: Android shrinks
            the pop-up, and an iPhone scrolls to the box being typed in. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
        <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
          <View className="bg-card rounded-t-2xl pt-5" style={{ maxHeight: '92%' }}>
            <View className="w-10 h-1 bg-field rounded-full self-center mb-3" />
            <Text className="text-ink font-psemibold text-xl px-5 mb-4">Edit Location</Text>
            <ScrollView
              className="px-5"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: sheetBottom }}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
            >

              <TouchableOpacity
                onPress={() => pickImage(setEditImageUri)}
                className="rounded-xl overflow-hidden mb-2"
                style={{ height: 140 }}
              >
                <Image
                  source={
                    editImageUri
                      ? { uri: editImageUri }
                      : editing?.image_url
                      ? { uri: editing.image_url }
                      : images.logoTopOneWhite
                  }
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
                <View className="items-center justify-center" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.4)' }}>
                  <Image source={icons.upload} className="w-6 h-6 mb-1" tintColor="#fff" resizeMode="contain" />
                  <Text className="text-white font-pregular text-sm">Tap to change image</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => openBucketPicker((url) => setEditImageUri(url))}
                className="bg-field rounded-xl py-3 items-center mb-4 flex-row justify-center"
              >
                <Image source={icons.bookmark} className="w-4 h-4 mr-2" tintColor="#1A1817" resizeMode="contain" />
                <Text className="text-ink font-pregular text-sm">Choose from uploads</Text>
              </TouchableOpacity>

              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Location name"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={editAddress}
                onChangeText={setEditAddress}
                placeholder="Address line 1"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={editAddress2}
                onChangeText={setEditAddress2}
                placeholder="Address line 2 (optional)"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={editPostcode}
                onChangeText={setEditPostcode}
                placeholder="Postcode"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={editCountry}
                onChangeText={setEditCountry}
                placeholder="Country"
                placeholderTextColor="#8A8178"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="Phone"
                placeholderTextColor="#8A8178"
                keyboardType="phone-pad"
                returnKeyType="done"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TextInput
                value={editEmail}
                onChangeText={setEditEmail}
                placeholder="Email"
                placeholderTextColor="#8A8178"
                keyboardType="email-address"
                autoCapitalize="none"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-4"
              />

              {renderScheduleEditor(editSchedule, setEditSchedule)}

              <TouchableOpacity
                onPress={saveChanges}
                disabled={saving}
                className="bg-ink rounded-xl py-4 items-center mb-3"
              >
                {saving ? (
                  <ActivityIndicator color="#F4F1EC" />
                ) : (
                  <Text className="text-cream font-psemibold text-base">Save Changes</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity onPress={deleteLocation} className="items-center py-2 mb-1">
                <Text className="text-danger font-pregular">Delete Location</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => setEditModal(false)} className="items-center py-2">
                <Text className="text-ink font-pregular">Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
        </KeyboardAvoidingView>
        {bucketPickerModal}
      </Modal>

     
    </SafeAreaView>
  );
};

export default Location;
