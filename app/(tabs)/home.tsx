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
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import React, { useEffect, useState, useCallback } from 'react';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { images, icons } from '../../constants';
import { router, useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { getErrorText } from '../../lib/errors';
import { readPhoto } from '../../lib/photo';
import { useHomeOffers } from '../../lib/useHomeOffers';
import { useHolidayHours } from '../../lib/useHolidayHours';
import { useHomePage } from '../../lib/useHomePage';
import { ORIGINAL_HOME_PAGE } from '../../lib/homePage';
import { useRetryOnReturn } from '../../lib/useRetryOnReturn';
import { useSheetBottom } from '../../lib/useSheetBottom';
import { useWaitingConversations } from '../../lib/useWaitingConversations';
import * as ImagePicker from 'expo-image-picker';
import { useLocation } from '../../context/LocationContext';
import EditRow from '../../components/EditRow';
import HolidayHoursEditor from '../../components/HolidayHoursEditor';
import HomeLooks from '../../components/HomeLooks';
import HomeSalonCard from '../../components/HomeSalonCard';
import LoadProblem from '../../components/LoadProblem';
import LooksEditor from '../../components/LooksEditor';
import NewTag from '../../components/NewTag';
import SalonLogo from '../../components/SalonLogo';
import ShowMoreOffers from '../../components/ShowMoreOffers';
import ChangeLogoModal from '../../components/ChangeLogoModal';
import OfferFields from '../../components/OfferFields';
import OffersHeadingModal from '../../components/OffersHeadingModal';
import WaitingMessages from '../../components/WaitingMessages';
import {
  EMPTY_OFFER,
  getOfferColumns,
  getOfferProblem,
  readOfferDraft,
  type OfferColumns,
  type OfferDraft,
} from '../../lib/bannerOffer';

type Banner = {
  id: string;
  title: string;
  description: string;
  long_description: string;
  image_url: string;
  location_id: string | null;
  sort_order: number;
  text_align: 'left' | 'right';
} & OfferColumns;

const STORAGE_BUCKET = 'images';

const Home = () => {
  const { selectedLocationId, selectedLocationName, locations, locationsFailed, setSelectedLocation, refreshLocations } = useLocation();
  const [locationPickerVisible, setLocationPickerVisible] = useState(false);
  const [logoModalVisible, setLogoModalVisible] = useState(false);
  const { top: topInset } = useSafeAreaInsets();
  const sheetBottom = useSheetBottom();

  const [userName, setUserName] = useState<string | null>(null);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loadingBanners, setLoadingBanners] = useState(true);
  const [bannersFailed, setBannersFailed] = useState(false);
  const { hiddenCount, isNew, isOpen, newHiddenCount, openList, shownOffers, toggleList } = useHomeOffers(banners);
  const { failed: messagesFailed, reload: reloadMessages, waiting } = useWaitingConversations();
  const selectedSalon = locations.find((location) => location.id === selectedLocationId);

  // The customers' Home page: the words above the offers, and the photos at the bottom
  const { home, reload: reloadHomePage, save: saveHomePage } = useHomePage();
  const { offersText, offersTitle } = home?.homePage ?? ORIGINAL_HOME_PAGE;
  const [headingModalVisible, setHeadingModalVisible] = useState(false);
  const [looksEditorVisible, setLooksEditorVisible] = useState(false);

  const { hours, reload: reloadHours, remove: removeHolidays, save: saveHolidays } = useHolidayHours(selectedLocationId);
  const [holidayEditorVisible, setHolidayEditorVisible] = useState(false);

  // Edit modal state
  const [editModal, setEditModal] = useState(false);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editImageUri, setEditImageUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Add banner modal state
  const [addModal, setAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLongDesc, setNewLongDesc] = useState('');
  const [newImageUri, setNewImageUri] = useState<string | null>(null);
  const [newAlign, setNewAlign] = useState<'left' | 'right'>('left');
  const [newOffer, setNewOffer] = useState<OfferDraft>(EMPTY_OFFER);
  const [adding, setAdding] = useState(false);

  // Edit alignment
  const [editAlign, setEditAlign] = useState<'left' | 'right'>('left');
  const [editLongDesc, setEditLongDesc] = useState('');
  const [editSortOrder, setEditSortOrder] = useState('');
  const [editOffer, setEditOffer] = useState<OfferDraft>(EMPTY_OFFER);

  // Bucket picker state
  const [bucketModal, setBucketModal] = useState(false);
  const [bucketImages, setBucketImages] = useState<{ name: string; url: string }[]>([]);
  const [loadingBucket, setLoadingBucket] = useState(false);
  const [bucketOnPick, setBucketOnPick] = useState<((url: string) => void) | null>(null);

  useEffect(() => {
    // Fetch name immediately for any existing session
    refreshUserName();

    // Re-fetch name whenever auth state changes (e.g. after login)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // Reading the name renews the login first when the phone's clock is over
      // an hour ahead, so doing it after every renewal would never stop.
      if (event === 'TOKEN_REFRESHED') return;

      if (session?.user) {
        fetchUserName(session.user.id);
      } else {
        setUserName(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (selectedLocationId) {
      fetchBanners();
    }
  }, [selectedLocationId]);

  const fetchUserName = async (uid: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('first_name')
        .eq('id', uid)
        .single();
      if (!error && data?.first_name) {
        setUserName(data.first_name);
      }
    } catch (error) {
      console.error('Error fetching user name:', error);
    }
  };

  const refreshUserName = () => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) fetchUserName(session.user.id);
    });
  };

  useFocusEffect(
    useCallback(() => {
      refreshUserName();
      refreshLocations();
    }, [])
  );

  const fetchBanners = async () => {
    setLoadingBanners(true);

    const { data, error } = await supabase
      .from('banners')
      .select('id, title, description, long_description, image_url, location_id, sort_order, text_align, discount_percent, discount_targets, new_clients_only, ends_on')
      .eq('location_id', selectedLocationId)
      .order('sort_order', { ascending: true });

    setBannersFailed(!!error);
    if (!error) setBanners(data ?? []);
    setLoadingBanners(false);
  };

  // Nothing can be added meanwhile either: without its salon, a new banner
  // would belong to none.
  const loadProblem = selectedLocationId ? bannersFailed && !loadingBanners : locationsFailed;

  const retryLoading = () => {
    refreshUserName();
    void reloadMessages();
    void reloadHomePage();
    void reloadHours();
    if (selectedLocationId) void fetchBanners();
    else void refreshLocations();
  };
  useRetryOnReturn(loadProblem, retryLoading);

  const openEdit = (banner: Banner) => {
    setEditing(banner);
    setEditTitle(banner.title ?? '');
    setEditDesc(banner.description ?? '');
    setEditLongDesc(banner.long_description ?? '');
    setEditImageUri(null);
    setEditAlign(banner.text_align ?? 'left');
    setEditSortOrder(String(banner.sort_order ?? ''));
    setEditOffer(readOfferDraft(banner));
    setEditModal(true);
  };

  const openAdd = () => {
    setNewTitle('');
    setNewDesc('');
    setNewLongDesc('');
    setNewImageUri(null);
    setNewAlign('left');
    setNewOffer(EMPTY_OFFER);
    setAddModal(true);
  };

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
      const images = (data ?? [])
        .filter((f) => f.name && /\.(jpg|jpeg|png|webp)$/i.test(f.name))
        .map((f) => ({
          name: f.name,
          url: supabase.storage.from(STORAGE_BUCKET).getPublicUrl(f.name).data.publicUrl,
        }));
      setBucketImages(images);
    } catch (err: any) {
      Alert.alert("Couldn't load the uploads", getErrorText(err, 'Try again.'));
      setBucketModal(false);
    } finally {
      setLoadingBucket(false);
    }
  };

  const uploadImageToStorage = async (localUri: string, filePrefix: string) => {
    const fileName = `${filePrefix}-${Date.now()}.jpg`;
    const fileData = await readPhoto(localUri);

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(fileName, fileData, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      throw uploadError;
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(fileName);

    return publicUrl;
  };

  const deleteBanner = () => {
    if (!editing) return;
    Alert.alert('Remove banner', 'Are you sure you want to delete this banner?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('banners').delete().eq('id', editing.id);
          if (error) return Alert.alert('Could not delete the banner', getErrorText(error, 'Try again.'));
          setEditModal(false);
          setEditing(null);
          setEditImageUri(null);
          await fetchBanners();
        },
      },
    ]);
  };

  const saveChanges = async () => {
    if (!editing) return;

    if (!editTitle.trim()) {
      Alert.alert('Title required', 'Please enter a banner title.');
      return;
    }

    if (!/^\d{0,4}$/.test(editSortOrder.trim())) {
      Alert.alert('Check the sort order', 'Type a whole number, like 2.');
      return;
    }

    const offerProblem = getOfferProblem(editOffer);
    if (offerProblem) {
      Alert.alert(offerProblem.title, offerProblem.message);
      return;
    }

    setSaving(true);

    try {
      let image_url = editing.image_url;

      if (editImageUri) {
        // If it's a remote URL from the bucket, use directly; otherwise upload
        if (editImageUri.startsWith('http')) {
          image_url = editImageUri;
        } else {
          image_url = await uploadImageToStorage(editImageUri, `banner-${editing.id}`);
        }
      }

      const { error } = await supabase
        .from('banners')
        .update({
          title: editTitle.trim(),
          description: editDesc.trim(),
          long_description: editLongDesc.trim(),
          image_url,
          text_align: editAlign,
          sort_order: editSortOrder.trim() !== '' ? Number(editSortOrder) : editing.sort_order,
          ...getOfferColumns(editOffer),
        })
        .eq('id', editing.id);

      if (error) throw error;

      setEditModal(false);
      setEditing(null);
      setEditImageUri(null);
      setEditLongDesc('');
      setEditSortOrder('');
      await fetchBanners();
    } catch (err: any) {
      Alert.alert('Save failed', getErrorText(err, 'Failed to save banner changes.'));
    } finally {
      setSaving(false);
    }
  };

  const addBanner = async () => {
    if (!newImageUri) {
      Alert.alert('Image required', 'Please select an image for the banner.');
      return;
    }

    if (!newTitle.trim()) {
      Alert.alert('Title required', 'Please enter a banner title.');
      return;
    }

    const offerProblem = getOfferProblem(newOffer);
    if (offerProblem) {
      Alert.alert(offerProblem.title, offerProblem.message);
      return;
    }

    setAdding(true);

    try {
      // If it's already a remote URL from the bucket, use directly; otherwise upload
      const image_url = newImageUri.startsWith('http')
        ? newImageUri
        : await uploadImageToStorage(newImageUri, 'banner-new');

      const nextOrder =
        banners.length > 0 ? Math.max(...banners.map((b) => b.sort_order)) + 1 : 1;

      const { error } = await supabase.from('banners').insert({
        title: newTitle.trim(),
        description: newDesc.trim(),
        long_description: newLongDesc.trim(),
        image_url,
        sort_order: nextOrder,
        text_align: newAlign,
        location_id: selectedLocationId,
        ...getOfferColumns(newOffer),
      });

      if (error) throw error;

      setAddModal(false);
      setNewTitle('');
      setNewDesc('');
      setNewLongDesc('');
      setNewImageUri(null);
      // It goes at the end, so open the list for them to see it there.
      openList();
      await fetchBanners();
    } catch (err: any) {
      Alert.alert('Upload failed', getErrorText(err, 'Failed to upload banner.'));
    } finally {
      setAdding(false);
    }
  };

  const renderBanner = ({ item }: { item: Banner }) => (
    <TouchableOpacity
      onPress={() => openEdit(item)}
      activeOpacity={0.85}
      className="mx-4 mb-4 rounded-2xl overflow-hidden"
      style={{ height: 180 }}
    >
      <Image
        source={{ uri: item.image_url }}
        style={{ width: '100%', height: '100%' }}
        resizeMode="cover"
      />

      <View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(26, 24, 23, 0.45)',
          borderRadius: 16,
        }}
      />

      {isNew(item) && (
        <View className="absolute top-3 left-3">
          <NewTag />
        </View>
      )}

      <View className="absolute top-3 right-3 bg-field px-2 py-1 rounded-lg flex-row items-center">
        <Image
          source={icons.upload}
          className="w-3 h-3 mr-1"
          tintColor="#1A1817"
          resizeMode="contain"
        />
        <Text className="text-ink font-pregular text-xs">Edit</Text>
      </View>

      <View
        className="absolute bottom-4 left-4 right-4"
        style={{ alignItems: item.text_align === 'right' ? 'flex-end' : 'flex-start' }}
      >
        <Text
          className="text-white font-display text-[22px]"
          style={{ textAlign: item.text_align ?? 'left' }}
        >
          {item.title}
        </Text>
        <Text
          className="text-[#E8E2DA] font-pregular text-sm mt-0.5"
          style={{ textAlign: item.text_align ?? 'left' }}
        >
          {item.description}
        </Text>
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
                    <Image
                      source={{ uri: img.url }}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="cover"
                    />
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          )}

          <TouchableOpacity
            onPress={() => setBucketModal(false)}
            className="items-center py-3 mt-3"
          >
            <Text className="text-danger font-pregular">Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  return (
    // No bottom edge: the tab bar already leaves room for the phone's bottom
    // bar, and leaving it twice cut the page off above the tabs.
    <SafeAreaView edges={['top', 'left', 'right']} className="bg-cream flex-1">
      <FlatList
        data={shownOffers}
        keyExtractor={(item) => item.id}
        renderItem={renderBanner}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
        // Not a function: that would build the whole top of the page again each
        // time something on it changes.
        ListHeaderComponent={(
          <View className="px-4 pt-6 pb-4">
            <View className="flex-row justify-between items-center mb-5">
              {/* A long name shrinks, so it can't push the logo off the side. */}
              <View className="mr-3 flex-1">
                <Text className="text-muted font-pregular text-sm">{userName ? 'Welcome back,' : 'Welcome to'}</Text>
                <Text
                  className="text-ink font-display text-[28px]"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                >
                  {userName ?? 'TopOne'}
                </Text>
              </View>

              {/* Tapping the logo opens a pop-up to change it in both apps. */}
              <TouchableOpacity
                onPress={() => setLogoModalVisible(true)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Change the logo"
              >
                <SalonLogo style={{ width: 150, height: 64 }} />
                {/* Just below the logo's corner, so it doesn't cover "SALON". */}
                <View
                  className="absolute w-6 h-6 rounded-full bg-card items-center justify-center"
                  style={{ borderWidth: 1, borderColor: '#E4DDD3', right: 0, bottom: -18 }}
                >
                  <Image source={icons.upload} style={{ width: 11, height: 11 }} tintColor="#1A1817" resizeMode="contain" />
                </View>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => setLocationPickerVisible(true)}
              className="flex-row items-center bg-card self-start px-4 py-2 rounded-full mb-5"
            >
              <Image
                source={icons.rightArrow}
                className="w-3 h-3 mr-2"
                tintColor="#1A1817"
                resizeMode="contain"
              />
              <Text className="text-ink font-psemibold text-sm">{selectedLocationName || 'Select Location'}</Text>
            </TouchableOpacity>

            <WaitingMessages conversations={waiting} failed={messagesFailed} onRetry={reloadMessages} />

            <View className="mb-3">
              <EditRow label="Edit the words above the offers" onEdit={home ? () => setHeadingModalVisible(true) : undefined}>
                <Text className="text-ink font-display text-[22px]">{offersTitle}</Text>
                {offersText ? <Text className="mt-1 text-muted font-pregular text-sm">{offersText}</Text> : null}
              </EditRow>
            </View>

            {loadProblem ? (
              <LoadProblem title="Your banners couldn't be loaded" onRetry={retryLoading} />
            ) : selectedLocationId ? (
              <TouchableOpacity
                onPress={openAdd}
                activeOpacity={0.8}
                className="bg-ink rounded-2xl h-16 items-center justify-center flex-row mb-3"
              >
                <View
                  className="w-8 h-8 rounded-full items-center justify-center mr-2"
                  style={{ backgroundColor: 'rgba(244, 241, 236, 0.18)' }}
                >
                  <Text className="text-cream font-psemibold text-xl">+</Text>
                </View>
                <Text className="text-cream font-psemibold text-base">Add New Banner</Text>
              </TouchableOpacity>
            ) : null}

            {loadingBanners && !loadProblem && (
              <View className="py-10 items-center">
                <ActivityIndicator size="large" color="#1A1817" />
              </View>
            )}
          </View>
        )}
        ListFooterComponent={(
          <>
            {hiddenCount > 0 ? (
              <ShowMoreOffers hiddenCount={hiddenCount} isOpen={isOpen} newCount={newHiddenCount} onPress={toggleList} />
            ) : null}
            {selectedSalon ? (
              <HomeSalonCard
                salon={selectedSalon}
                holidays={hours?.holidays}
                onEditHolidays={() => setHolidayEditorVisible(true)}
              />
            ) : null}
            {home ? <HomeLooks {...home} onEdit={() => setLooksEditorVisible(true)} /> : null}
          </>
        )}
      />

      {home && headingModalVisible ? (
        <OffersHeadingModal homePage={home.homePage} onSave={saveHomePage} onClose={() => setHeadingModalVisible(false)} />
      ) : null}
      {home && looksEditorVisible ? (
        <LooksEditor {...home} onSave={saveHomePage} onClose={() => setLooksEditorVisible(false)} />
      ) : null}
      {hours && selectedSalon && holidayEditorVisible ? (
        <HolidayHoursEditor
          salonName={selectedSalon.name}
          hours={hours}
          onSave={saveHolidays}
          onRemove={removeHolidays}
          onClose={() => setHolidayEditorVisible(false)}
        />
      ) : null}

      <Modal visible={addModal} transparent animationType="slide" onRequestClose={() => { if (!adding) setAddModal(false); }}>
        {/* So every field can be reached with the keyboard open: Android shrinks
            the page, and an iPhone scrolls to the box being typed in. It starts
            below the clock, so nothing scrolls underneath it. */}
        <KeyboardAvoidingView
          style={{ flex: 1, paddingTop: topInset, backgroundColor: 'rgba(0,0,0,0.6)' }}
          behavior={Platform.OS === 'ios' ? undefined : 'height'}
        >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingTop: 12 }}
        >
          <View className="bg-card rounded-t-2xl px-5 pt-5" style={{ paddingBottom: sheetBottom }}>
            <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
            <Text className="text-ink font-psemibold text-xl mb-4">Add Banner</Text>

            <TouchableOpacity
              onPress={() => pickImage(setNewImageUri)}
              className="rounded-xl overflow-hidden mb-2 items-center justify-center bg-field"
              style={{ height: 140 }}
            >
              {newImageUri ? (
                <>
                  <Image
                    source={{ uri: newImageUri }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                  <View
                    className="items-center justify-center"
                    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)' }}
                  >
                    <Image
                      source={icons.upload}
                      className="w-6 h-6 mb-1"
                      tintColor="#fff"
                      resizeMode="contain"
                    />
                    <Text className="text-white font-pregular text-sm">Tap to change</Text>
                  </View>
                </>
              ) : (
                <>
                  <Image
                    source={icons.upload}
                    className="w-8 h-8 mb-2"
                    tintColor="#1A1817"
                    resizeMode="contain"
                  />
                  <Text className="text-ink font-pregular text-sm">
                    Tap to upload image
                  </Text>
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
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="Banner title"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <TextInput
              value={newDesc}
              onChangeText={setNewDesc}
              placeholder="Short description (shown on banner)"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <TextInput
              value={newLongDesc}
              onChangeText={setNewLongDesc}
              placeholder="Long description (shown when tapped in guest app)"
              placeholderTextColor="#8A8178"
              multiline
              numberOfLines={4}
              style={{ textAlignVertical: 'top' }}
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            {/* Text alignment toggle */}
            <View className="flex-row mb-4">
              <TouchableOpacity
                onPress={() => setNewAlign('left')}
                className="flex-1 py-3 rounded-xl mr-2 items-center"
                style={{ backgroundColor: newAlign === 'left' ? '#1A1817' : '#EDE8E1' }}
              >
                <Text
                  className="font-psemibold text-sm"
                  style={{ color: newAlign === 'left' ? '#F4F1EC' : '#6B635A' }}
                >
                  Text Left
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setNewAlign('right')}
                className="flex-1 py-3 rounded-xl items-center"
                style={{ backgroundColor: newAlign === 'right' ? '#1A1817' : '#EDE8E1' }}
              >
                <Text
                  className="font-psemibold text-sm"
                  style={{ color: newAlign === 'right' ? '#F4F1EC' : '#6B635A' }}
                >
                  Text Right
                </Text>
              </TouchableOpacity>
            </View>

            <OfferFields
              locationId={selectedLocationId}
              offer={newOffer}
              onChange={(changes) => setNewOffer((offer) => ({ ...offer, ...changes }))}
            />

            <TouchableOpacity
              onPress={addBanner}
              disabled={adding}
              className="bg-ink rounded-xl py-4 items-center mb-3"
            >
              {adding ? (
                <ActivityIndicator color="#F4F1EC" />
              ) : (
                <Text className="text-cream font-psemibold text-base">Upload Banner</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setAddModal(false)} className="items-center py-2">
              <Text className="text-danger font-pregular">Cancel</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
        </KeyboardAvoidingView>
        {bucketPickerModal}
      </Modal>

      <Modal visible={editModal} transparent animationType="slide" onRequestClose={() => { if (!saving) setEditModal(false); }}>
        {/* So every field can be reached with the keyboard open: Android shrinks
            the page, and an iPhone scrolls to the box being typed in. It starts
            below the clock, so nothing scrolls underneath it. */}
        <KeyboardAvoidingView
          style={{ flex: 1, paddingTop: topInset, backgroundColor: 'rgba(0,0,0,0.6)' }}
          behavior={Platform.OS === 'ios' ? undefined : 'height'}
        >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', paddingTop: 12 }}
        >
          <View className="bg-card rounded-t-2xl px-5 pt-5" style={{ paddingBottom: sheetBottom }}>
            <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
            <Text className="text-ink font-psemibold text-xl mb-4">Edit Banner</Text>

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
              <View
                className="items-center justify-center"
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.4)' }}
              >
                <Image
                  source={icons.upload}
                  className="w-6 h-6 mb-1"
                  tintColor="#fff"
                  resizeMode="contain"
                />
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
              value={editTitle}
              onChangeText={setEditTitle}
              placeholder="Banner title"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <TextInput
              value={editDesc}
              onChangeText={setEditDesc}
              placeholder="Short description (shown on banner)"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <TextInput
              value={editLongDesc}
              onChangeText={setEditLongDesc}
              placeholder="Long description (shown when tapped in guest app)"
              placeholderTextColor="#8A8178"
              multiline
              numberOfLines={4}
              style={{ textAlignVertical: 'top' }}
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <Text className="text-muted font-pregular text-xs mb-2 ml-1">
              Sort order — lower number appears first (current: {editing?.sort_order})
            </Text>
            <TextInput
              value={editSortOrder}
              onChangeText={setEditSortOrder}
              placeholder={`Current: ${editing?.sort_order ?? ''}`}
              placeholderTextColor="#8A8178"
              keyboardType="numeric"
              returnKeyType="done"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            {/* Text alignment toggle */}
            <View className="flex-row mb-4">
              <TouchableOpacity
                onPress={() => setEditAlign('left')}
                className="flex-1 py-3 rounded-xl mr-2 items-center"
                style={{ backgroundColor: editAlign === 'left' ? '#1A1817' : '#EDE8E1' }}
              >
                <Text
                  className="font-psemibold text-sm"
                  style={{ color: editAlign === 'left' ? '#F4F1EC' : '#6B635A' }}
                >
                  Text Left
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setEditAlign('right')}
                className="flex-1 py-3 rounded-xl items-center"
                style={{ backgroundColor: editAlign === 'right' ? '#1A1817' : '#EDE8E1' }}
              >
                <Text
                  className="font-psemibold text-sm"
                  style={{ color: editAlign === 'right' ? '#F4F1EC' : '#6B635A' }}
                >
                  Text Right
                </Text>
              </TouchableOpacity>
            </View>

            <OfferFields
              locationId={selectedLocationId}
              offer={editOffer}
              onChange={(changes) => setEditOffer((offer) => ({ ...offer, ...changes }))}
            />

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

            <TouchableOpacity onPress={deleteBanner} className="items-center py-2 mb-1">
              <Text className="text-danger font-pregular">Delete Banner</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setEditModal(false)} className="items-center py-2">
              <Text className="text-ink font-pregular">Cancel</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
        </KeyboardAvoidingView>
        {bucketPickerModal}
      </Modal>
      {/* Location picker modal */}
      <Modal
        visible={locationPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLocationPickerVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 }}>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, width: '100%', overflow: 'hidden' }}>
            <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: '#E4DDD3' }}>
              <Text style={{ color: '#1A1817', fontFamily: 'DMSans-SemiBold', fontSize: 16 }}>Select Location</Text>
            </View>
            <FlatList
              data={locations}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => {
                    setSelectedLocation(item.id, item.name);
                    setLocationPickerVisible(false);
                  }}
                  style={{
                    padding: 18,
                    borderBottomWidth: 1,
                    borderBottomColor: '#E4DDD3',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text style={{ color: item.id === selectedLocationId ? '#1A1817' : '#6B635A', fontFamily: 'DMSans-SemiBold', fontSize: 14 }}>
                    {item.name}
                  </Text>
                  {item.id === selectedLocationId && (
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#1A1817' }} />
                  )}
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity
              onPress={() => {
                setLocationPickerVisible(false);
                router.push('/(extras)/location');
              }}
              style={{ padding: 16, alignItems: 'center', borderTopWidth: 1, borderTopColor: '#E4DDD3' }}
            >
              <Text style={{ color: '#1A1817', fontFamily: 'DMSans-SemiBold', fontSize: 14 }}>Manage Locations</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setLocationPickerVisible(false)}
              style={{ padding: 16, alignItems: 'center' }}
            >
              <Text style={{ color: '#B3261E', fontFamily: 'DMSans-Regular', fontSize: 14 }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ChangeLogoModal visible={logoModalVisible} onClose={() => setLogoModalVisible(false)} />
    </SafeAreaView>
  );
};

export default Home;