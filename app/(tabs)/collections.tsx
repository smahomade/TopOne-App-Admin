import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { CENTRED, type Cover } from '../../lib/cover';
import { supabase } from '../../lib/supabase';
import { getErrorText } from '../../lib/errors';
import { readPhoto } from '../../lib/photo';
import { useRetryOnReturn } from '../../lib/useRetryOnReturn';
import { useSheetBottom } from '../../lib/useSheetBottom';
import { useStillShowing } from '../../lib/useStillShowing';
import { icons, images } from '../../constants';
import ConfirmModal from '../../components/ConfirmModal';
import CoverEditor from '../../components/CoverEditor';
import CoverPhoto from '../../components/CoverPhoto';
import LoadProblem from '../../components/LoadProblem';
import SalonLogo from '../../components/SalonLogo';

const BUCKET = 'collection';

type CollectionEntry = {
  id: string;
  year: string;
  title: string;
  subtitle: string;
  category: string;
  image_url: string;
  sort_order: number;
  show_year: boolean;
  // Set for the whole bundle: whether customers see a line of text under each image.
  show_captions: boolean;
  // This image's own line of text. Empty means the customer app shows "year · subtitle".
  caption: string | null;
  // Only set on the image staff chose as its bundle's cover (see lib/cover.ts).
  cover_zoom: number | null;
  cover_x: number | null;
  cover_y: number | null;
};

type YearGroup = {
  year: string;
  title: string;
  subtitle: string;
  sort_order: number;
  show_year: boolean;
  show_captions: boolean;
  entries: CollectionEntry[];
};

// A bundle is every image with the same title (or year when there's no title).
const getGroupKey = (group: { title?: string | null; year?: string | number | null }) =>
  group.title?.trim() || String(group.year ?? '');

// A bundle's cover is the image staff chose for it, or else its first one.
const getCover = (entries: CollectionEntry[]) => {
  const chosen = entries.find((entry) => entry.cover_zoom != null);
  const cover: Cover | null = chosen
    ? { zoom: chosen.cover_zoom ?? CENTRED.zoom, x: chosen.cover_x ?? CENTRED.x, y: chosen.cover_y ?? CENTRED.y }
    : null;
  return { photo: chosen ?? entries[0], cover };
};

const CATEGORIES = ['mens', 'ladies'];

// The database only keeps a whole number.
const isYear = (text: string) => /^\d{4}$/.test(text.trim());

const Collections = () => {
  // Read the width on every render, so the photo grid resizes when an iPad
  // turns or its window is resized. 48 = the list's side padding plus each
  // photo's margins.
  const { width: windowWidth } = useWindowDimensions();
  const detailColWidth = (windowWidth - 48) / 2;
  const { top: topInset } = useSafeAreaInsets();
  const sheetBottom = useSheetBottom();

  const [entries, setEntries] = useState<CollectionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // Detail modal
  const [detailGroup, setDetailGroup] = useState<YearGroup | null>(null);

  // Add modal
  const [addModal, setAddModal] = useState(false);
  const [newYear, setNewYear] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newCategory, setNewCategory] = useState('mens');
  const [newImageUri, setNewImageUri] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [showNewYearInput, setShowNewYearInput] = useState(false);
  const [lockedYear, setLockedYear] = useState<string | null>(null);
  const [lockedTitle, setLockedTitle] = useState<string | null>(null);

  // Bucket picker state
  const [bucketModal, setBucketModal] = useState(false);
  const [bucketImages, setBucketImages] = useState<{ name: string; url: string }[]>([]);
  const [loadingBucket, setLoadingBucket] = useState(false);
  const [bucketOnPick, setBucketOnPick] = useState<((url: string) => void) | null>(null);

  // Edit bundle
  const [editBundleModal, setEditBundleModal] = useState(false);
  const [editingBundle, setEditingBundle] = useState<YearGroup | null>(null);
  const [editBundleYear, setEditBundleYear] = useState('');
  const [editBundleTitle, setEditBundleTitle] = useState('');
  const [editBundleShowYear, setEditBundleShowYear] = useState(true);
  const [editBundleSubtitle, setEditBundleSubtitle] = useState('');
  const [editBundleSortOrder, setEditBundleSortOrder] = useState('');
  const [editBundleShowCaptions, setEditBundleShowCaptions] = useState(false);
  const [editBundleSaving, setEditBundleSaving] = useState(false);

  // Delete bundle pop-up
  const [confirmDeleteBundle, setConfirmDeleteBundle] = useState(false);
  const [deletingBundle, setDeletingBundle] = useState(false);
  const [deleteBundleError, setDeleteBundleError] = useState<string | null>(null);

  // Remove image pop-up
  const [pendingRemoval, setPendingRemoval] = useState<CollectionEntry | null>(null);
  const [removingImage, setRemovingImage] = useState(false);
  const [removeImageError, setRemoveImageError] = useState<string | null>(null);

  // What's underneath has to close after these: the open bundle once its last
  // image is removed, and the Edit Bundle sheet once the bundle is deleted.
  const removeImagePopUp = useStillShowing(!!pendingRemoval);
  const deleteBundlePopUp = useStillShowing(confirmDeleteBundle);

  // Cover photo
  const [coverKey, setCoverKey] = useState<string | null>(null);
  const [coverSaving, setCoverSaving] = useState(false);

  // Edit individual image
  const [editImageId, setEditImageId] = useState<string | null>(null);
  const [editImageUri, setEditImageUri] = useState<string | null>(null);
  const [editImageCaption, setEditImageCaption] = useState('');
  const [editImageSaving, setEditImageSaving] = useState(false);

  useEffect(() => {
    fetchEntries();
  }, []);

  const fetchEntries = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('collections')
      .select('id, year, title, subtitle, category, image_url, sort_order, show_year, show_captions, caption, cover_zoom, cover_x, cover_y')
      .order('year', { ascending: false })
      // Same order inside a bundle as the customer app, so the cover matches.
      .order('created_at', { ascending: true });

    setLoadFailed(!!error);
    if (!error) setEntries(data ?? []);
    setLoading(false);
  };
  useRetryOnReturn(loadFailed, fetchEntries);

  // Group entries by title
  const yearGroups = useMemo<YearGroup[]>(() => {
    const map: Record<string, YearGroup> = {};
    for (const entry of entries) {
      const key = getGroupKey(entry);
      if (!map[key]) {
        map[key] = { year: String(entry.year ?? ''), title: entry.title, subtitle: entry.subtitle, sort_order: entry.sort_order ?? 0, show_year: entry.show_year !== false, show_captions: false, entries: [] };
      }
      // On for the bundle if any of its images has it on.
      if (entry.show_captions === true) map[key].show_captions = true;
      map[key].entries.push(entry);
    }
    return Object.values(map).sort((a, b) => {
      const sa = a.sort_order ?? 0;
      const sb = b.sort_order ?? 0;
      if (sa !== sb) return sa - sb;
      const ta = (a.title || String(a.year ?? '')).toLowerCase();
      const tb = (b.title || String(b.year ?? '')).toLowerCase();
      return ta.localeCompare(tb);
    });
  }, [entries]);

  // Keeps an open bundle in step with the latest list, so an image added a
  // moment ago gets its real id (needed to remove it or edit its subtext).
  useEffect(() => {
    setDetailGroup(prev => {
      if (!prev) return prev;
      return yearGroups.find(g => getGroupKey(g) === getGroupKey(prev)) ?? prev;
    });
  }, [yearGroups]);

  const pickImage = async (onPick: (uri: string) => void) => {
    try {
      // No need to ask for access to all their photos: the phone's own picker
      // only hands over the one that's chosen.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.85,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        onPick(result.assets[0].uri);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not open image library.');
    }
  };

  const openBucketPicker = async (onPick: (url: string) => void) => {
    setBucketOnPick(() => onPick);
    setBucketModal(true);
    setLoadingBucket(true);
    try {
      const { data, error } = await supabase.storage.from(BUCKET).list('', {
        limit: 200,
        sortBy: { column: 'created_at', order: 'desc' },
      });
      if (error) throw error;

      const images = (data ?? [])
        .filter((f) => f.id != null) // exclude folder placeholders
        .map((f) => ({
          name: f.name,
          url: supabase.storage.from(BUCKET).getPublicUrl(f.name).data.publicUrl,
        }));

      setBucketImages(images);
    } catch (err: any) {
      Alert.alert("Couldn't load the uploads", getErrorText(err, 'Try again.'));
      setBucketModal(false);
    } finally {
      setLoadingBucket(false);
    }
  };

  const uploadImage = async (localUri: string, year: string) => {
    // Not in a folder: "Choose from uploads" only lists the ones at the top.
    const fileName = `${year}-${Date.now()}.jpg`;
    const fileData = await readPhoto(localUri);
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(fileName, fileData, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    return supabase.storage.from(BUCKET).getPublicUrl(fileName).data.publicUrl;
  };

  const handleAdd = async () => {
    if (!(newYear ?? '').trim()) return Alert.alert('Year required', 'Please enter a collection year.');
    if (!isYear(newYear)) return Alert.alert('Check the year', 'Type it like 2025.');
    if (!newTitle.trim()) return Alert.alert('Title required', 'Please enter a title.');
    if (!newImageUri) return Alert.alert('Image required', 'Please select an image.');

    setAdding(true);
    try {
      const image_url = newImageUri.startsWith('http')
        ? newImageUri
        : await uploadImage(newImageUri, (newYear ?? '').trim() || 'misc');
      // A new image in an existing bundle follows that bundle's subtext setting.
      const show_captions = yearGroups.find(g => getGroupKey(g) === newTitle.trim())?.show_captions ?? false;
      const { error } = await supabase.from('collections').insert({
        year: (newYear ?? '').trim() || null,
        title: newTitle.trim(),
        subtitle: newSubtitle.trim(),
        category: newCategory,
        image_url,
        show_captions,
      });
      if (error) throw error;

      // Optimistically update local state so the detail view refreshes instantly
      const newEntry: CollectionEntry = {
        id: Math.random().toString(), // temp id, will be replaced by fetchEntries
        year: (newYear ?? '').trim() || '',
        title: newTitle.trim(),
        subtitle: newSubtitle.trim(),
        category: newCategory,
        image_url,
        sort_order: 0,
        show_year: true,
        show_captions,
        caption: null,
        cover_zoom: null,
        cover_x: null,
        cover_y: null,
      };
      setEntries(prev => [...prev, newEntry]);
      if (detailGroup) {
        setDetailGroup(prev => prev ? { ...prev, entries: [...prev.entries, newEntry] } : prev);
      }

      setAddModal(false);
      setNewYear(''); setNewTitle(''); setNewSubtitle('');
      setNewCategory('mens'); setNewImageUri(null); setShowNewYearInput(false); setLockedYear(null); setLockedTitle(null);
      fetchEntries(); // background refresh to get real id and sort_order
    } catch (err: any) {
      Alert.alert('Upload failed', getErrorText(err, 'Could not add image.'));
    } finally {
      setAdding(false);
    }
  };

  const closeAdd = () => {
    if (adding) return;
    setAddModal(false);
    setNewYear(''); setNewTitle(''); setNewSubtitle('');
    setNewCategory('mens'); setNewImageUri(null); setShowNewYearInput(false); setLockedYear(null); setLockedTitle(null);
  };

  // Opens the "Remove image?" pop-up for this image.
  const handleDelete = (entry: CollectionEntry) => {
    setRemoveImageError(null);
    setPendingRemoval(entry);
  };

  const closeRemoveImage = () => {
    setPendingRemoval(null);
    setRemoveImageError(null);
  };

  const confirmRemoveImage = async () => {
    if (!pendingRemoval) return;
    const id = pendingRemoval.id;
    setRemovingImage(true);
    setRemoveImageError(null);
    try {
      const { error } = await supabase.from('collections').delete().eq('id', id);
      if (error) {
        setRemoveImageError(`Couldn't remove it. ${getErrorText(error, 'Try again.')}`);
        return;
      }
      setEntries(prev => prev.filter(e => e.id !== id));
      setDetailGroup(prev => {
        if (!prev) return prev;
        const updated = prev.entries.filter(e => e.id !== id);
        return updated.length === 0 ? null : { ...prev, entries: updated };
      });
      setPendingRemoval(null);
    } finally {
      setRemovingImage(false);
    }
  };

  const openEditBundle = (group: YearGroup) => {
    setEditingBundle(group);
    setEditBundleYear(String(group.year ?? ''));
    setEditBundleTitle(group.title ?? '');
    setEditBundleShowYear(group.show_year !== false);
    setEditBundleSubtitle(group.subtitle ?? '');
    setEditBundleSortOrder(group.sort_order != null ? String(group.sort_order) : '');
    setEditBundleShowCaptions(group.show_captions === true);
    setEditBundleModal(true);
  };

  const handleSaveBundle = async () => {
    if (!editingBundle) return;
    if (!editBundleTitle.trim()) return Alert.alert('Title required', 'Please enter a collection title.');
    // A hidden year can't be typed in, so it's left as it was.
    if (editBundleShowYear && !isYear(editBundleYear)) {
      return Alert.alert('Check the year', 'Type it like 2025, or tap "Shown" to hide it from customers.');
    }
    if (!/^\d{0,4}$/.test(editBundleSortOrder.trim())) {
      return Alert.alert('Check the sort order', 'Type a whole number, like 2.');
    }
    setEditBundleSaving(true);
    try {
      const updates: Record<string, any> = {
        year: editBundleYear.trim() || null,
        title: editBundleTitle.trim(),
        subtitle: editBundleSubtitle.trim(),
        sort_order: editBundleSortOrder.trim() !== '' ? Number(editBundleSortOrder) : 0,
        show_year: editBundleShowYear,
        show_captions: editBundleShowCaptions,
      };
      const q = supabase.from('collections').update(updates);
      const { error } = editingBundle.title?.trim()
        ? await q.eq('title', editingBundle.title)
        : await q.eq('year', editingBundle.year);
      if (error) throw error;
      setEditBundleModal(false);
      if (detailGroup?.year === editingBundle.year) {
        setDetailGroup(prev => prev ? { ...prev, year: updates.year ?? '', title: updates.title, subtitle: updates.subtitle, show_captions: updates.show_captions } : prev);
      }
      await fetchEntries();
    } catch (err: any) {
      Alert.alert('Save failed', getErrorText(err, 'Could not update bundle.'));
    } finally {
      setEditBundleSaving(false);
    }
  };

  // Opens the "Delete bundle?" pop-up over the Edit Bundle sheet.
  const handleDeleteBundle = () => {
    if (!editingBundle) return;
    setDeleteBundleError(null);
    setConfirmDeleteBundle(true);
  };

  const confirmDeleteBundleNow = async () => {
    if (!editingBundle) return;
    setDeletingBundle(true);
    setDeleteBundleError(null);
    try {
      const deleteQ = editingBundle.title?.trim()
        ? supabase.from('collections').delete().eq('title', editingBundle.title)
        : supabase.from('collections').delete().eq('year', editingBundle.year);
      const { error } = await deleteQ;
      if (error) {
        setDeleteBundleError(`Couldn't delete it. ${getErrorText(error, 'Try again.')}`);
        return;
      }
      setConfirmDeleteBundle(false);
      setEditBundleModal(false);
      setDetailGroup(null);
      await fetchEntries();
    } finally {
      setDeletingBundle(false);
    }
  };

  const coverGroup = yearGroups.find(g => getGroupKey(g) === coverKey);
  const currentCover = coverGroup && getCover(coverGroup.entries);

  const handleSaveCover = async (photoId: string, { zoom, x, y }: Cover) => {
    if (!coverGroup) return;
    setCoverSaving(true);
    try {
      const { error } = await supabase
        .from('collections')
        .update({ cover_zoom: zoom, cover_x: x, cover_y: y })
        .eq('id', photoId);
      if (error) throw error;
      // Then the old cover stops being one. Asked of all the others, in case
      // someone else has changed the cover since this page loaded.
      const others = coverGroup.entries.filter(e => e.id !== photoId).map(e => e.id);
      if (others.length > 0) {
        const { error: othersError } = await supabase
          .from('collections')
          .update({ cover_zoom: null, cover_x: null, cover_y: null })
          .in('id', others)
          .not('cover_zoom', 'is', null);
        if (othersError) throw othersError;
      }
      await fetchEntries();
      setCoverKey(null);
    } catch (err: any) {
      Alert.alert('Save failed', getErrorText(err, 'Could not update the cover.'));
    } finally {
      setCoverSaving(false);
    }
  };

  // Opens the Edit Image sheet for one image of the open bundle.
  const openEditImage = (entry: CollectionEntry) => {
    setEditImageId(entry.id);
    setEditImageUri(null);
    setEditImageCaption(entry.caption ?? '');
  };

  const closeEditImage = () => {
    setEditImageId(null);
    setEditImageUri(null);
    setEditImageCaption('');
  };

  const editingImageEntry = editImageId
    ? detailGroup?.entries.find(e => e.id === editImageId) ?? entries.find(e => e.id === editImageId)
    : undefined;
  // The Subtext field only shows for bundles that have subtext switched on.
  const editImageShowsCaption = detailGroup?.show_captions === true;
  const editImageCaptionChanged =
    editImageShowsCaption && editImageCaption.trim() !== (editingImageEntry?.caption ?? '').trim();
  const canSaveImage = !!editImageUri || editImageCaptionChanged;

  const handleSaveImage = async () => {
    if (!editImageId || !canSaveImage) return;
    setEditImageSaving(true);
    try {
      const updates: Partial<CollectionEntry> = {};
      if (editImageUri) {
        updates.image_url = editImageUri.startsWith('http')
          ? editImageUri
          : await uploadImage(editImageUri, editingImageEntry?.year ?? 'misc');
        // The zoom and position were for the picture that was here before.
        if (editingImageEntry?.cover_zoom != null) {
          Object.assign(updates, { cover_zoom: CENTRED.zoom, cover_x: CENTRED.x, cover_y: CENTRED.y });
        }
      }
      if (editImageCaptionChanged) {
        updates.caption = editImageCaption.trim() || null;
      }
      const { error } = await supabase.from('collections').update(updates).eq('id', editImageId);
      if (error) throw error;
      setEntries(prev => prev.map(e => e.id === editImageId ? { ...e, ...updates } : e));
      setDetailGroup(prev => prev ? {
        ...prev,
        entries: prev.entries.map(e => e.id === editImageId ? { ...e, ...updates } : e),
      } : prev);
      closeEditImage();
    } catch (err: any) {
      Alert.alert('Save failed', getErrorText(err, 'Could not update image.'));
    } finally {
      setEditImageSaving(false);
    }
  };

  // ─── Year Card ───────────────────────────────────────────────
  // What's on top of the photo, here and in the Cover Photo sheet.
  const renderCardText = (item: YearGroup) => (
    <>
      <View style={styles.yearBundleOverlay} />
      <View style={styles.yearBundleContent}>
        <Text style={styles.yearBundleTitle}>{item.title || item.year}</Text>
        {/* Not repeated when the bundle is named after its year ("2021"). */}
        {item.show_year !== false && !!item.year && String(item.year) !== (item.title || '').trim() && (
          <Text style={styles.yearBundleSubtitle}>{item.year}</Text>
        )}
        {!!item.subtitle && (
          <Text style={styles.yearBundleSubtitle}>{item.subtitle}</Text>
        )}
        <Text style={styles.yearBundleMeta}>
          {item.entries.length} {item.entries.length === 1 ? 'image' : 'images'}
          <Text style={styles.yearBundleHint}>  ·  Tap to open</Text>
        </Text>
      </View>
    </>
  );

  const renderYearCard = ({ item }: { item: YearGroup }) => {
    const { photo, cover } = getCover(item.entries);

    return (
      <View style={styles.yearBundleCard}>
        <TouchableOpacity
          onPress={() => setDetailGroup(item)}
          activeOpacity={0.85}
          style={StyleSheet.absoluteFill}
        >
          <CoverPhoto key={photo.image_url} uri={photo.image_url} cover={cover} />
          {renderCardText(item)}
        </TouchableOpacity>
        {/* Next to the card's button, not in it, or a screen reader can't reach them. */}
        <View style={styles.yearBundleButtons}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Change the cover of ${item.title || item.year}`}
            onPress={() => setCoverKey(getGroupKey(item))}
            style={styles.yearBundleButton}
          >
            {/* A little picture: there's no icon for one. */}
            <View style={styles.coverIcon}>
              <View style={styles.coverIconSun} />
            </View>
            <Text style={styles.yearBundleButtonText}>Cover</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Edit ${item.title || item.year}`}
            onPress={() => openEditBundle(item)}
            style={styles.yearBundleButton}
          >
            <Image source={icons.upload} style={{ width: 12, height: 12 }} tintColor="#1A1817" resizeMode="contain" />
            <Text style={styles.yearBundleButtonText}>Edit</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // An iPhone only shows a pop-up on top of another one when it is rendered
  // inside it; as a sibling it silently never appears and the screen seems
  // frozen. So "Choose from uploads" sits inside the Add and Edit image
  // sheets, and those sit inside the open bundle when one is open.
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

  const addImageModal = (
    <Modal visible={addModal} transparent animationType="slide" onRequestClose={closeAdd}>
      {/* So every box can be reached with the keyboard open: Android shrinks the
          pop-up, and an iPhone scrolls to the box being typed in. It starts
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
            <Text className="text-ink font-psemibold text-xl mb-4">Add Collection Image</Text>

            {/* Image picker */}
            <TouchableOpacity
              onPress={() => pickImage(setNewImageUri)}
              className="rounded-xl overflow-hidden mb-2 items-center justify-center bg-field"
              style={{ height: 160 }}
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
                  <Text className="text-ink font-pregular text-sm">Tap to select image</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => openBucketPicker((url) => setNewImageUri(url))}
              className="bg-field rounded-xl py-3 items-center mb-4 flex-row justify-center"
            >
              <Image source={icons.scissors} className="w-4 h-4 mr-2" tintColor="#1A1817" resizeMode="contain" />
              <Text className="text-ink font-pregular text-sm">Choose from uploads</Text>
            </TouchableOpacity>

            {/* Collection selector */}
            <Text className="text-muted font-pregular text-xs mb-2 ml-1">Collection</Text>
            {lockedTitle ? (
              <View className="bg-field rounded-xl px-4 py-3 mb-3 flex-row items-center">
                <Text className="text-ink font-psemibold text-sm flex-1">{lockedTitle}</Text>
                <Text className="text-muted font-pregular text-xs">Auto-selected</Text>
              </View>
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3">
                  <View className="flex-row">
                    {/* First, or it's hidden past the edge once there are a few. */}
                    <TouchableOpacity
                      onPress={() => { setShowNewYearInput(true); setNewTitle(''); setNewYear(''); }}
                      className="py-2 px-4 rounded-xl mr-2 items-center justify-center"
                      style={{ backgroundColor: showNewYearInput ? '#1A1817' : '#EDE8E1' }}
                    >
                      <Text
                        className="font-psemibold text-sm"
                        style={{ color: showNewYearInput ? '#F4F1EC' : '#6B635A' }}
                      >
                        + New
                      </Text>
                    </TouchableOpacity>
                    {yearGroups.map((g) => {
                      const label = g.title || g.year;
                      const selected = newTitle === g.title && !!g.title && !showNewYearInput;
                      return (
                        <TouchableOpacity
                          key={label}
                          onPress={() => { setNewTitle(g.title); setNewYear(g.year ?? ''); setShowNewYearInput(false); }}
                          className="py-2 px-4 rounded-xl mr-2 items-center justify-center"
                          style={{ backgroundColor: selected ? '#1A1817' : '#EDE8E1' }}
                        >
                          <Text
                            className="font-psemibold text-sm"
                            style={{ color: selected ? '#F4F1EC' : '#6B635A' }}
                          >
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
                {showNewYearInput && (
                  <>
                    <TextInput
                      value={newTitle}
                      onChangeText={setNewTitle}
                      placeholder="Collection title"
                      placeholderTextColor="#8A8178"
                      className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
                    />
                    <TextInput
                      value={newYear}
                      onChangeText={setNewYear}
                      placeholder="Year (e.g. 2025)"
                      placeholderTextColor="#8A8178"
                      keyboardType="numeric"
                      returnKeyType="done"
                      className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
                    />
                  </>
                )}
              </>
            )}

            {/* Subtitle */}
            <TextInput
              value={newSubtitle}
              onChangeText={setNewSubtitle}
              placeholder="Subtitle (optional)"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            {/* Category toggle */}
            <View className="flex-row mb-4">
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setNewCategory(cat)}
                  className="flex-1 py-3 rounded-xl items-center mr-2 last:mr-0"
                  style={{ backgroundColor: newCategory === cat ? '#1A1817' : '#EDE8E1' }}
                >
                  <Text
                    className="font-psemibold text-sm"
                    style={{ color: newCategory === cat ? '#F4F1EC' : '#6B635A' }}
                  >
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              onPress={handleAdd}
              disabled={adding}
              className="bg-ink rounded-xl py-4 items-center mb-3"
            >
              {adding ? (
                <ActivityIndicator color="#F4F1EC" />
              ) : (
                <Text className="text-cream font-psemibold text-base">Add to Collection</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={closeAdd} className="items-center py-2">
              <Text className="text-danger font-pregular">Cancel</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {bucketPickerModal}
    </Modal>
  );

  const editImageModal = editImageId === null ? null : (
    <Modal visible={true} transparent animationType="slide" onRequestClose={closeEditImage}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
      <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <View className="bg-card rounded-t-2xl" style={{ maxHeight: '92%' }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: sheetBottom }}
        >
          <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
          <Text className="text-ink font-psemibold text-xl mb-4">
            {editImageShowsCaption ? 'Edit Image' : 'Replace Image'}
          </Text>

          <TouchableOpacity
            onPress={() => pickImage(setEditImageUri)}
            className="rounded-xl overflow-hidden mb-2 items-center justify-center bg-field"
            style={{ height: 160 }}
          >
            <Image
              source={{ uri: editImageUri ?? editingImageEntry?.image_url }}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
            <View className="items-center justify-center" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <Image source={icons.upload} className="w-6 h-6 mb-1" tintColor="#fff" resizeMode="contain" />
              <Text className="text-white font-pregular text-sm">{editImageUri ? 'Tap to change' : 'Tap to replace'}</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => openBucketPicker((url) => setEditImageUri(url))}
            className="bg-field rounded-xl py-3 items-center mb-4 flex-row justify-center"
          >
            <Image source={icons.scissors} className="w-4 h-4 mr-2" tintColor="#1A1817" resizeMode="contain" />
            <Text className="text-ink font-pregular text-sm">Choose from uploads</Text>
          </TouchableOpacity>

          {editImageShowsCaption && (
            <>
              <Text className="text-muted font-pregular text-xs mb-2 ml-1">Subtext</Text>
              <TextInput
                value={editImageCaption}
                onChangeText={setEditImageCaption}
                placeholder="e.g. Soft balayage with face-framing layers"
                placeholderTextColor="#8A8178"
                maxLength={120}
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-1"
              />
              <Text className="text-muted font-pregular text-xs mb-4 ml-1" style={{ opacity: 0.7 }}>
                Leave empty to show the year and subtitle.
              </Text>
            </>
          )}

          <TouchableOpacity
            onPress={handleSaveImage}
            disabled={!canSaveImage || editImageSaving}
            className="rounded-xl py-4 items-center mb-3"
            style={{ backgroundColor: canSaveImage ? '#1A1817' : '#EDE8E1' }}
          >
            {editImageSaving ? (
              <ActivityIndicator color="#F4F1EC" />
            ) : (
              <Text className="font-psemibold text-base" style={{ color: canSaveImage ? '#F4F1EC' : '#8A8178' }}>
                {editImageShowsCaption ? 'Save' : 'Save Image'}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={closeEditImage}
            className="items-center py-2"
          >
            <Text className="text-danger font-pregular">Cancel</Text>
          </TouchableOpacity>
        </ScrollView>
        </View>
      </View>
      </KeyboardAvoidingView>
      {bucketPickerModal}
    </Modal>
  );

  return (
    // No bottom edge: the tab bar already leaves room for the phone's bottom
    // bar, and leaving it twice cut the page off above the tabs.
    <SafeAreaView edges={['top', 'left', 'right']} className="bg-cream flex-1">
      {/* A list that's already here stays while it refreshes. */}
      {loading && entries.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color="#1A1817" />
        </View>
      ) : loadFailed && entries.length === 0 ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <LoadProblem title="Your collections couldn't be loaded" onRetry={fetchEntries} />
        </View>
      ) : (
        <FlatList
          data={yearGroups}
          keyExtractor={g => g.title || g.year}
          renderItem={renderYearCard}
          numColumns={1}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingTop: 80, paddingHorizontal: 32 }}>
              <Image source={icons.scissors} style={{ width: 64, height: 64, marginBottom: 16, opacity: 0.4 }} tintColor="#6B635A" resizeMode="contain" />
              <Text style={{ color: '#6B635A', fontSize: 15, lineHeight: 22, textAlign: 'center' }}>
                No collections yet.{'\n'}Tap + to add your first image.
              </Text>
            </View>
          }
          ListHeaderComponent={
            <View style={{ paddingTop: 8, paddingBottom: 4 }}>
              {/* On its own line, as on Messages. Beside the heading and the +,
                  it pushed the + off the side of a small or zoomed-in phone. */}
              <View style={{ alignItems: 'center', paddingBottom: 12 }}>
                <SalonLogo style={{ width: 160, height: 64 }} resizeMode="contain" />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={{ flex: 1, color: '#1A1817', fontSize: 28, fontFamily: 'PlayfairDisplay-SemiBold' }}
                >
                  Collections
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Add a collection image"
                  onPress={() => setAddModal(true)}
                  style={{ backgroundColor: '#1A1817', borderRadius: 999, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Image source={icons.plus} style={{ width: 20, height: 20 }} tintColor="#F4F1EC" resizeMode="contain" />
                </TouchableOpacity>
              </View>
              <Text style={{ color: '#6B635A', fontSize: 13, fontFamily: 'DMSans-Regular', marginBottom: 16, marginTop: 4 }}>
                Choose a collection to view all images in that bundle.
              </Text>
            </View>
          }
        />
      )}

      {/* ─── Detail Modal ─────────────────────────────────────── */}
      {/* Android keeps a grey strip behind the clock and the bottom bar unless
          the pop-up is allowed to draw there. */}
      <Modal
        visible={!!detailGroup || removeImagePopUp.isShowing}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setDetailGroup(null)}
      >
        <SafeAreaView className="bg-cream flex-1">
          {/* Detail header */}
          <View className="px-4 pt-4 pb-3 flex-row items-center">
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => setDetailGroup(null)}
              className="mr-3"
            >
              <Image source={icons.leftArrow} className="w-6 h-6" tintColor="#6B635A" resizeMode="contain" />
            </TouchableOpacity>
            <View className="flex-1">
              <Text className="text-ink font-display text-[28px]">{detailGroup?.title || detailGroup?.year}</Text>
              {detailGroup ? (
                <Text className="text-muted font-pregular text-sm" numberOfLines={1}>
                  {[
                    String(detailGroup.year ?? '') !== (detailGroup.title || '').trim() ? detailGroup.year : null,
                    detailGroup.subtitle,
                    `${detailGroup.entries.length} ${detailGroup.entries.length === 1 ? 'image' : 'images'}`,
                  ].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Add an image to this collection"
        onPress={() => { setLockedTitle(detailGroup!.title || null); setNewTitle(detailGroup!.title ?? ''); setLockedYear(detailGroup!.year ?? null); setNewYear(detailGroup!.year ?? ''); setShowNewYearInput(false); setAddModal(true); }}
              className="bg-ink rounded-full w-9 h-9 items-center justify-center"
            >
              <Image source={icons.plus} className="w-4 h-4" tintColor="#F4F1EC" resizeMode="contain" />
            </TouchableOpacity>
          </View>

          <FlatList
            data={detailGroup?.entries ?? []}
            extraData={detailGroup?.show_captions}
            keyExtractor={e => e.id}
            numColumns={2}
            contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24 }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <View
                style={{ width: detailColWidth, margin: 8 }}
                className="rounded-2xl overflow-hidden bg-card"
              >
                <View style={{ width: '100%', aspectRatio: 0.75 }}>
                  <Image
                    source={{ uri: item.image_url }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                  {/* Category badge */}
                  <View
                    className="absolute top-2 left-2 px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: item.category?.toLowerCase() === 'ladies' ? '#FF6BBB44' : '#4B8BFF44' }}
                  >
                    <Text className="text-ink font-pregular text-xs">{item.category}</Text>
                  </View>
                  {/* Edit & Delete */}
                  <View style={{ position: 'absolute', top: 8, right: 8, gap: 6 }}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Edit this image"
                      onPress={() => openEditImage(item)}
                      className="bg-field w-7 h-7 rounded-full items-center justify-center"
                    >
                      <Image source={icons.upload} className="w-3 h-3" tintColor="#1A1817" resizeMode="contain" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Remove this image"
                      onPress={() => handleDelete(item)}
                      className="bg-field w-7 h-7 rounded-full items-center justify-center"
                    >
                      <Image source={icons.logout} className="w-3 h-3" tintColor="#B3261E" resizeMode="contain" />
                    </TouchableOpacity>
                  </View>
                </View>
                {/* The line customers see under this image, when the bundle has subtext on. */}
                {detailGroup?.show_captions ? (
                  <TouchableOpacity onPress={() => openEditImage(item)} activeOpacity={0.7} className="px-3 py-2.5">
                    {item.caption?.trim() ? (
                      <Text className="text-ink font-pmedium text-xs" numberOfLines={2}>{item.caption}</Text>
                    ) : (
                      <Text className="font-pregular text-xs" style={{ color: '#8A8178' }}>+ Add subtext</Text>
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
          />

          {/* Inside the bundle's own Modal, so it shows on top of it on iPhone too. */}
          <ConfirmModal
            visible={!!pendingRemoval}
            title="Remove this image?"
            message={
              detailGroup && detailGroup.entries.length === 1
                ? `It's the last image in "${detailGroup.title || detailGroup.year}", so the bundle will go too. The picture stays in your uploads.`
                : `Customers won't see it in "${detailGroup?.title || detailGroup?.year}" any more. The picture stays in your uploads, so you can add it back later.`
            }
            imageUrl={pendingRemoval?.image_url}
            confirmText="Remove image"
            cancelText="Keep it"
            loadingText="Removing ..."
            isLoading={removingImage}
            errorText={removeImageError}
            onConfirm={() => void confirmRemoveImage()}
            onCancel={closeRemoveImage}
            onDismiss={removeImagePopUp.onDismiss}
          />
          {addImageModal}
          {editImageModal}
        </SafeAreaView>
      </Modal>

      {/* Opened from the + at the top. With a bundle open, it's inside that bundle's Modal. */}
      {detailGroup ? null : addImageModal}

      {coverGroup && currentCover ? (
        <CoverEditor
          photos={coverGroup.entries}
          coverId={currentCover.photo.id}
          cover={currentCover.cover ?? CENTRED}
          saving={coverSaving}
          onSave={(photoId, cover) => void handleSaveCover(photoId, cover)}
          onClose={() => setCoverKey(null)}
        >
          {renderCardText(coverGroup)}
        </CoverEditor>
      ) : null}

      {/* ─── Edit Bundle Modal ─────────────────────────────── */}
      <Modal
        visible={editBundleModal || deleteBundlePopUp.isShowing}
        transparent
        animationType="slide"
        onRequestClose={() => setEditBundleModal(false)}
      >
        {/* Android shrinks the sheet to the space above the keyboard; an iPhone
            scrolls to the box being typed in. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
        <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
          <View className="bg-card rounded-t-2xl" style={{ maxHeight: '92%' }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: sheetBottom }}
          >
            <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />
            <Text className="text-ink font-psemibold text-xl mb-4">Edit Bundle</Text>

            <Text className="text-muted font-pregular text-xs mb-2 ml-1">Title (main display text)</Text>
            <TextInput
              value={editBundleTitle}
              onChangeText={setEditBundleTitle}
              placeholder="Collection title"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text className="text-muted font-pregular text-xs ml-1">Year</Text>
              <TouchableOpacity
                onPress={() => setEditBundleShowYear(v => !v)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8,
                  backgroundColor: editBundleShowYear ? '#E6F4EA' : '#EDE8E1',
                  borderWidth: 1, borderColor: editBundleShowYear ? '#1D7A46' : '#8A8178' }}
              >
                <View style={{ width: 12, height: 12, borderRadius: 3, borderWidth: 1.5,
                  borderColor: editBundleShowYear ? '#1D7A46' : '#8A8178',
                  backgroundColor: editBundleShowYear ? '#1D7A46' : 'transparent',
                  alignItems: 'center', justifyContent: 'center' }}
                >
                  {editBundleShowYear && <Text style={{ color: '#F4F1EC', fontSize: 9, fontWeight: '700', lineHeight: 12 }}>✓</Text>}
                </View>
                <Text style={{ color: editBundleShowYear ? '#1D7A46' : '#8A8178', fontSize: 12, fontFamily: 'DMSans-Regular' }}>
                  {editBundleShowYear ? 'Shown' : 'Hidden'}
                </Text>
              </TouchableOpacity>
            </View>
            <TextInput
              value={editBundleYear}
              onChangeText={setEditBundleYear}
              placeholder="e.g. 2025"
              placeholderTextColor="#8A8178"
              keyboardType="numeric"
              returnKeyType="done"
              editable={editBundleShowYear}
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              style={{ opacity: editBundleShowYear ? 1 : 0.4 }}
            />

            <Text className="text-muted font-pregular text-xs mb-2 ml-1">Subtitle</Text>
            <TextInput
              value={editBundleSubtitle}
              onChangeText={setEditBundleSubtitle}
              placeholder="Subtitle (optional)"
              placeholderTextColor="#8A8178"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            <Text className="text-muted font-pregular text-xs mb-2 ml-1">Sort order — lower appears first</Text>
            <TextInput
              value={editBundleSortOrder}
              onChangeText={setEditBundleSortOrder}
              placeholder="e.g. 1, 2, 3 ..."
              placeholderTextColor="#8A8178"
              keyboardType="numeric"
              returnKeyType="done"
              className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
            />

            {/* Per-bundle switch for the line of text under each image in the customer app. */}
            <TouchableOpacity
              onPress={() => setEditBundleShowCaptions(v => !v)}
              activeOpacity={0.8}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: editBundleShowCaptions }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, marginBottom: 16,
                backgroundColor: editBundleShowCaptions ? '#E6F4EA' : '#E4DDD3',
                borderWidth: 1, borderColor: editBundleShowCaptions ? '#1D7A46' : '#8A8178' }}
            >
              <View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 1.5,
                borderColor: editBundleShowCaptions ? '#1D7A46' : '#8A8178',
                backgroundColor: editBundleShowCaptions ? '#1D7A46' : 'transparent',
                alignItems: 'center', justifyContent: 'center' }}
              >
                {editBundleShowCaptions && <Text style={{ color: '#F4F1EC', fontSize: 13, fontWeight: '700', lineHeight: 16 }}>✓</Text>}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: editBundleShowCaptions ? '#1D7A46' : '#1A1817', fontSize: 14, fontFamily: 'DMSans-SemiBold' }}>
                  Add subtext for each image
                </Text>
                <Text style={{ color: '#6B635A', fontSize: 12, fontFamily: 'DMSans-Regular', marginTop: 2 }}>
                  {editBundleShowCaptions
                    ? 'A line of text shows under every image. Write it per image from the bundle.'
                    : 'Off: customers see the images with no text under them.'}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSaveBundle}
              disabled={editBundleSaving}
              className="bg-ink rounded-xl py-4 items-center mb-3"
            >
              {editBundleSaving ? (
                <ActivityIndicator color="#F4F1EC" />
              ) : (
                <Text className="text-cream font-psemibold text-base">Save Changes</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={handleDeleteBundle} className="items-center py-2 mb-1">
              <Text className="text-danger font-pregular">Delete Bundle</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => setEditBundleModal(false)} className="items-center py-2">
              <Text className="text-ink font-pregular">Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
          </View>
        </View>
        </KeyboardAvoidingView>

        {/* Inside the Edit Bundle sheet's Modal, so it shows on top of the sheet. */}
        <ConfirmModal
          visible={confirmDeleteBundle}
          title="Delete this bundle?"
          message={
            editingBundle
              ? `"${editingBundle.title || editingBundle.year}" and all ${editingBundle.entries.length} ${editingBundle.entries.length === 1 ? 'image' : 'images'} in it will be taken out of the app. The pictures stay in your uploads.`
              : ''
          }
          imageUrl={editingBundle ? getCover(editingBundle.entries).photo.image_url : null}
          confirmText="Delete bundle"
          cancelText="Keep it"
          loadingText="Deleting ..."
          isLoading={deletingBundle}
          errorText={deleteBundleError}
          onConfirm={() => void confirmDeleteBundleNow()}
          onCancel={() => { setConfirmDeleteBundle(false); setDeleteBundleError(null); }}
          onDismiss={deleteBundlePopUp.onDismiss}
        />
      </Modal>

    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  yearBundleCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E4DDD3',
    borderRadius: 20,
    borderWidth: 1,
    height: 180,
    marginBottom: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  yearBundleButtons: {
    flexDirection: 'row',
    gap: 8,
    position: 'absolute',
    right: 12,
    top: 12,
  },
  yearBundleButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(244, 241, 236, 0.92)',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coverIcon: {
    borderColor: '#1A1817',
    borderRadius: 2.5,
    borderWidth: 1.25,
    height: 10,
    width: 13,
  },
  coverIconSun: {
    backgroundColor: '#1A1817',
    borderRadius: 1.5,
    height: 3,
    left: 1.75,
    position: 'absolute',
    top: 1.5,
    width: 3,
  },
  yearBundleButtonText: {
    color: '#1A1817',
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
  },
  yearBundleOverlay: {
    backgroundColor: 'rgba(26, 24, 23, 0.55)',
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  yearBundleContent: {
    bottom: 18,
    left: 18,
    position: 'absolute',
    right: 18,
  },
  yearBundleTitle: {
    color: '#ffffff',
    fontFamily: 'PlayfairDisplay-SemiBold',
    fontSize: 28,
  },
  yearBundleSubtitle: {
    color: '#E8E2DA',
    fontFamily: 'DMSans-Regular',
    fontSize: 13,
    marginTop: 2,
  },
  yearBundleMeta: {
    color: '#FFFFFF',
    fontFamily: 'DMSans-SemiBold',
    fontSize: 13,
    marginTop: 4,
  },
  yearBundleHint: {
    color: '#E8E2DA',
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    marginTop: 8,
  },
});

export default Collections;