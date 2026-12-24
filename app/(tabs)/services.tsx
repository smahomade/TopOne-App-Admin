import React, { useState, useEffect, useRef } from 'react';
import { View, ScrollView, TouchableOpacity, Image, Text, Alert, ActivityIndicator, Modal, FlatList, TextInput, KeyboardAvoidingView, Platform, LayoutChangeEvent } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import CategorySelector from '../../components/CategorySelector';
import NewCategoryModal from '../../components/NewCategoryModal';
import ServiceList from '../../components/ServiceList';
import AddServiceForm from '../../components/AddServiceForm';
import RolesModal from '../../components/RolesModal';
import ConfirmModal from '../../components/ConfirmModal';
import LoadProblem from '../../components/LoadProblem';
import { icons } from '../../constants';
import { useLocation } from '../../context/LocationContext';
import { getErrorText } from '../../lib/errors';
import { useBoxInView } from '../../lib/useBoxInView';
import { useRetryOnReturn } from '../../lib/useRetryOnReturn';
import { useSheetBottom } from '../../lib/useSheetBottom';
import { useStillShowing } from '../../lib/useStillShowing';
import SalonLogo from '../../components/SalonLogo';

// A price in pounds or a duration in minutes. Empty is null: customers then see
// "Price on consultation", as on the salon's website. The database only keeps
// whole numbers, so anything else ("62.50", "62,50", "abc") is undefined, and
// staff are asked to correct it. It used to wipe the price without a word.
const readWholeNumber = (text: string): number | null | undefined => {
  const digits = text.trim().replace(/^£\s*/, '').replace(/,(?=\d{3}$)/, '').replace(/\.0{1,2}$/, '');
  if (digits === '') return null;
  return /^\d{1,4}$/.test(digits) ? Number(digits) : undefined;
};

const isPriceOk = (price: string) => {
  if (readWholeNumber(price) !== undefined) return true;
  Alert.alert('Check the price', 'Type whole pounds with no pence, like 65. Leave it empty to show "Price on consultation".');
  return false;
};

const isDurationOk = (duration: string) => {
  if (readWholeNumber(duration) !== undefined) return true;
  Alert.alert('Check the duration', 'Type whole minutes, like 45, or leave it empty.');
  return false;
};

const Services = () => {
  const { selectedLocationId, selectedLocationName, locations, locationsFailed, setSelectedLocation, refreshLocations } = useLocation();
  const [locationPickerVisible, setLocationPickerVisible] = useState(false);
  const { top: topInset } = useSafeAreaInsets();
  const sheetBottom = useSheetBottom();

  const [selectedCategory, setSelectedCategory] = useState<string>('Cuts');
  const [servicesData, setServicesData] = useState<Record<string, any[]>>({});
  // Named with the + button. A category is only saved as part of its services,
  // so until it has one it's kept here.
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [namingCategory, setNamingCategory] = useState(false);
  const savedCategories = Object.keys(servicesData);
  const isNewCategoryUnsaved = newCategory !== null && !savedCategories.includes(newCategory);
  const categories = isNewCategoryUnsaved ? [...savedCategories, newCategory] : savedCategories;
  const [selectedService, setSelectedService] = useState(null);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [listState, setListState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [saving, setSaving] = useState(false);
  // State changes a moment after a tap, so a quick double tap could save twice.
  const savingRef = useRef(false);

  const [mainCategory, setMainCategory] = useState('Cuts');
  const [serviceCategory, setServiceCategory] = useState('');
  const [service, setService] = useState('');
  const [price, setPrice] = useState('');
  const [role, setRole] = useState('');
  const [duration, setDuration] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const pageRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const keepBoxInView = useBoxInView(pageRef);
  // How far down the page the Add New Service form starts, once it's open
  const addFormTop = useRef<number | null>(null);

  // Edit state
  const [editModal, setEditModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editService, setEditService] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editDuration, setEditDuration] = useState('');
  const [editMainCategory, setEditMainCategory] = useState('');
  const [editServiceCategory, setEditServiceCategory] = useState('');
  // The group being edited, so renames and duration changes apply to every
  // option in it instead of splitting it in two.
  const [editOriginal, setEditOriginal] = useState<{ service: string; mainCategory: string; serviceCategory: string | null } | null>(null);

  // The "Delete this price?" / "Delete this service?" pop-ups
  const [pendingRoleDelete, setPendingRoleDelete] = useState<{ id: string; role: string; price: number | null } | null>(null);
  const [pendingServiceDelete, setPendingServiceDelete] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Both open on top of the options sheet, which has to close after them.
  const editSheet = useStillShowing(editModal);
  const deletePricePopUp = useStillShowing(!!pendingRoleDelete);

  useEffect(() => {
    if (selectedLocationId) {
      setListState('loading');
      setServicesData({});
      setNewCategory(null);
      fetchServices();
    }
  }, [selectedLocationId]);

  // Each location has its own categories, so fall back to its first one.
  useEffect(() => {
    // Its first service saved it, so now it's a category like the others.
    if (newCategory && savedCategories.includes(newCategory)) setNewCategory(null);
    if (savedCategories.length > 0 && !categories.includes(selectedCategory)) {
      setSelectedCategory(savedCategories[0]);
      setMainCategory(savedCategories[0]);
    }
  }, [servicesData]);

  // Keeps the list on screen while it refreshes, so staff don't lose their place.
  const fetchServices = async () => {
    try {
      // Hidden rows (is_active false) are left out, as in the customer app.
      // sort_order keeps the website's price-list order; new services go last.
      const { data, error } = await supabase
        .from('services')
        .select('id, main_category, service_category, service, role, price, duration, sort_order')
        .eq('location_id', selectedLocationId)
        .or('is_active.is.null,is_active.eq.true')
        .order('sort_order', { ascending: true, nullsFirst: false });

      if (error) throw error;

      const organizedData = data.reduce((acc: Record<string, any[]>, item: any) => {
        const { main_category, service_category, service: serviceName, role, price, duration, id, sort_order } = item;
        if (!acc[main_category]) acc[main_category] = [];
        // The same name can be in two sections (Ladies and Girls both have
        // "Wash, cut & finish"), so a service is its section plus its name.
        const existingGroup = acc[main_category].find(
          (g: any) => g.service === serviceName && g.serviceCategory === (service_category ?? null)
        );
        if (existingGroup) {
          existingGroup.roles.push({ role, price, id });
          if (sort_order != null) existingGroup.sortOrder = Math.max(existingGroup.sortOrder ?? sort_order, sort_order);
        } else {
          acc[main_category].push({
            service: serviceName,
            mainCategory: main_category,
            serviceCategory: service_category ?? null,
            duration,
            sortOrder: sort_order ?? null,
            roles: [{ role, price, id }],
          });
        }
        return acc;
      }, {});

      setServicesData(organizedData);
      setListState('ready');
    } catch {
      setListState((state) => (state === 'ready' ? state : 'failed'));
    }
  };

  // Without a salon there are no services to ask for, so that's loaded first.
  const retryLoading = () => {
    setListState('loading');
    if (selectedLocationId) void fetchServices();
    else void refreshLocations();
  };
  useRetryOnReturn(listState === 'failed' || (!selectedLocationId && locationsFailed), retryLoading);

  // Runs one save at a time. Returns whether it worked.
  const saveOnce = async (save: () => Promise<boolean>) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      return await save();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDetails = (group: any) => {
    setSelectedService(group);
    setShowRolesModal(true);
  };

  // The form opens under its button, which is often at the bottom of the screen,
  // so the page moves to the form. Without that, the tap seemed to do nothing.
  const openAddForm = () => {
    if (showAddForm && addFormTop.current !== null) {
      pageRef.current?.scrollTo({ y: addFormTop.current, animated: true });
      return;
    }
    addFormTop.current = null;
    setShowAddForm(true);
  };

  // Its first service is what saves a new category, so the form opens next.
  const addCategory = (name: string) => {
    setNewCategory(name);
    setSelectedCategory(name);
    setMainCategory(name);
    setServiceCategory('');
    addFormTop.current = null;
    setShowAddForm(true);
  };

  const cancelAddForm = () => {
    setShowAddForm(false);
    if (!isNewCategoryUnsaved) return;
    setNewCategory(null);
    if (selectedCategory === newCategory) setSelectedCategory(savedCategories[0] ?? '');
    if (mainCategory === newCategory) setMainCategory(savedCategories[0] ?? '');
  };

  // Moves the page only as the form opens: its place changes again later, when a
  // service is added above it.
  const handleAddFormLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (addFormTop.current === null) {
      pageRef.current?.scrollTo({ y: layout.y, animated: true });
    }
    addFormTop.current = layout.y;
  };

  const handleAddService = () => {
    if (!categories.includes(mainCategory)) {
      Alert.alert('Pick a category', 'Tap one under Main Category, or add a new one with + at the top of the page.');
      return;
    }
    if (!service.trim() || !role.trim()) {
      Alert.alert('Missing fields', 'Please fill in the service name and role.');
      return;
    }
    if (!isDurationOk(duration) || !isPriceOk(price)) return;
    void saveOnce(async () => {
      const { error } = await supabase.from('services').insert([{
        main_category: mainCategory,
        service_category: serviceCategory.trim() || null,
        service: service.trim(),
        price: readWholeNumber(price),
        role: role.trim(),
        duration: readWholeNumber(duration),
        location_id: selectedLocationId,
      }]);
      if (error) { Alert.alert('Could not add the service', getErrorText(error, 'Try again.')); return false; }
      Alert.alert('Success', 'Service added.');
      setService(''); setPrice(''); setRole(''); setDuration(''); setServiceCategory('');
      setShowAddForm(false);
      await fetchServices();
      return true;
    });
  };

  const openEditRole = (roleItem: any, group: any) => {
    setEditingId(roleItem.id);
    setEditService(group.service);
    setEditPrice(roleItem.price == null ? '' : String(roleItem.price));
    setEditRole(roleItem.role);
    setEditDuration(String(group.duration ?? ''));
    setEditMainCategory(group.mainCategory);
    setEditServiceCategory(group.serviceCategory ?? '');
    setEditOriginal({ service: group.service, mainCategory: group.mainCategory, serviceCategory: group.serviceCategory ?? null });
    // The options sheet stays open underneath; Cancel goes back to it.
    setEditModal(true);
  };

  const handleSaveEdit = () => {
    if (!editService.trim() || !editRole.trim()) {
      Alert.alert('Missing fields', 'Please fill in the service name and role.');
      return;
    }
    if (!isDurationOk(editDuration) || !isPriceOk(editPrice)) return;
    void saveOnce(async () => {
      // This option's own fields
      const { error } = await supabase.from('services').update({
        price: readWholeNumber(editPrice),
        role: editRole.trim(),
      }).eq('id', editingId);
      if (error) { Alert.alert('Could not save the changes', getErrorText(error, 'Try again.')); return false; }
      // Name, section and duration are shared by every option of the service
      const groupQuery = supabase.from('services').update({
        service: editService.trim(),
        main_category: editMainCategory,
        service_category: editServiceCategory.trim() || null,
        duration: readWholeNumber(editDuration),
      })
        .eq('service', editOriginal?.service ?? editService.trim())
        .eq('main_category', editOriginal?.mainCategory ?? editMainCategory)
        .eq('location_id', selectedLocationId);
      const { error: groupError } = editOriginal?.serviceCategory
        ? await groupQuery.eq('service_category', editOriginal.serviceCategory)
        : await groupQuery.is('service_category', null);
      if (groupError) {
        Alert.alert('Could not save the service name, section or duration', getErrorText(groupError, 'Try again.'));
        return false;
      }
      // Both sheets close: the options sheet would show the old values.
      setEditModal(false);
      setShowRolesModal(false);
      await fetchServices();
      return true;
    });
  };

  // Opens the "Delete this price?" pop-up; the delete runs from its red button.
  const handleDeleteRole = (roleId: string) => {
    const roleItem = (selectedService as any)?.roles.find((r: any) => r.id === roleId);
    if (!roleItem) return;
    setDeleteError(null);
    setPendingRoleDelete(roleItem);
  };

  const confirmDeleteRole = async () => {
    if (!pendingRoleDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const { error } = await supabase.from('services').delete().eq('id', pendingRoleDelete.id);
      if (error) { setDeleteError('Could not delete this price. Try again.'); return; }
      const remainingRoles = ((selectedService as any)?.roles ?? []).filter((r: any) => r.id !== pendingRoleDelete.id);
      setPendingRoleDelete(null);
      // With its last price gone the service is gone too, so close its sheet.
      if (remainingRoles.length === 0) setShowRolesModal(false);
      setSelectedService((prev: any) => prev ? { ...prev, roles: remainingRoles } : prev);
      await fetchServices();
    } finally {
      setDeleting(false);
    }
  };

  // Opens the "Delete this service?" pop-up; the delete runs from its red button.
  const handleDeleteService = (group: any) => {
    setDeleteError(null);
    setPendingServiceDelete(group);
  };

  const confirmDeleteService = async () => {
    const group = pendingServiceDelete;
    if (!group) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const deleteQuery = supabase
        .from('services')
        .delete()
        .eq('service', group.service)
        .eq('main_category', group.mainCategory)
        .eq('location_id', selectedLocationId);
      // Only this section's copy: Ladies and Girls can share a name.
      const { error } = group.serviceCategory
        ? await deleteQuery.eq('service_category', group.serviceCategory)
        : await deleteQuery.is('service_category', null);
      if (error) { setDeleteError('Could not delete this service. Try again.'); return; }
      setPendingServiceDelete(null);
      await fetchServices();
    } finally {
      setDeleting(false);
    }
  };

  const formatRolePrice = (price: number | null) => (price == null ? 'Price on consultation' : `£${price}`);

  // Returns whether it was added, so the pop-up keeps what was typed if not.
  const handleAddRole = async (group: any, newRole: string, newPrice: string) => {
    if (!isPriceOk(newPrice)) return false;
    const price = readWholeNumber(newPrice) ?? null;
    return saveOnce(async () => {
      const { data: inserted, error } = await supabase.from('services').insert([{
        main_category: group.mainCategory,
        service_category: group.serviceCategory ?? null,
        service: group.service,
        role: newRole,
        price,
        duration: group.duration ?? null,
        // Right after the service's other options in the list.
        sort_order: group.sortOrder != null ? group.sortOrder + 1 : null,
        location_id: selectedLocationId,
      }]).select('id').single();
      if (error) { Alert.alert('Could not add the option', getErrorText(error, 'Try again.')); return false; }
      // Refresh the selectedService so the modal reflects the new row. It needs
      // the real id, or the new option can't be edited or deleted until reopened.
      setSelectedService((prev: any) => prev ? {
        ...prev,
        roles: [...prev.roles, { role: newRole, price, id: inserted.id }],
      } : prev);
      await fetchServices();
      return true;
    });
  };

  // The edit sheet opens on top of the options sheet, inside its Modal: an
  // iPhone drops a pop-up that opens while another is still closing.
  const editServiceModal = (
    <Modal
      visible={editModal}
      transparent
      animationType="slide"
      onDismiss={editSheet.onDismiss}
      onRequestClose={() => setEditModal(false)}
    >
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
          <Text className="text-ink font-psemibold text-xl mb-4">Edit Service</Text>

          <Text className="text-muted font-pregular text-xs mb-1 ml-1">Section (e.g. Ladies, Gents, Face)</Text>
          <TextInput
            value={editServiceCategory}
            onChangeText={setEditServiceCategory}
            placeholder="Section (optional)"
            placeholderTextColor="#8A8178"
            className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
          />
          <Text className="text-muted font-pregular text-xs mb-1 ml-1">Service name</Text>
          <TextInput
            value={editService}
            onChangeText={setEditService}
            placeholder="Service name"
            placeholderTextColor="#8A8178"
            className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
          />
          <Text className="text-muted font-pregular text-xs mb-1 ml-1">Duration (minutes)</Text>
          <TextInput
            value={editDuration}
            onChangeText={setEditDuration}
            placeholder="Duration (minutes)"
            placeholderTextColor="#8A8178"
            keyboardType="numeric"
            returnKeyType="done"
            className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
          />
          <Text className="text-muted font-pregular text-xs mb-1 ml-1">Price (£) · empty shows "Price on consultation"</Text>
          <TextInput
            value={editPrice}
            onChangeText={setEditPrice}
            placeholder="Price"
            placeholderTextColor="#8A8178"
            keyboardType="numeric"
            returnKeyType="done"
            className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-3"
          />
          <Text className="text-muted font-pregular text-xs mb-1 ml-1">Role</Text>
          <TextInput
            value={editRole}
            onChangeText={setEditRole}
            placeholder="Role (e.g. Senior Stylist)"
            placeholderTextColor="#8A8178"
            className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-4"
          />

          <TouchableOpacity
            onPress={handleSaveEdit}
            disabled={saving}
            className="bg-ink rounded-xl py-4 items-center mb-3"
          >
            {saving ? (
              <ActivityIndicator color="#F4F1EC" />
            ) : (
              <Text className="text-cream font-psemibold text-base">Save Changes</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setEditModal(false)} className="items-center py-2">
            <Text className="text-danger font-pregular">Cancel</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );

  return (
    // No bottom edge: the tab bar already leaves room for the phone's bottom
    // bar, and leaving it twice cut the page off above the tabs.
    <SafeAreaView edges={['top', 'left', 'right']} className="bg-cream flex-1">
      {/* Keeps the Add New Service boxes above the keyboard: Android shrinks
          the page, and an iPhone scrolls it to the box being typed in. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
      <ScrollView
        ref={pageRef}
        onLayout={keepBoxInView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >

        {/* Header */}
        {/* Kept compact so the services start in the top half of a small phone. */}
        <View className="items-center pt-4 pb-3 px-4">
          <SalonLogo
            style={{ width: 150, height: 60 }}
            resizeMode="contain"
          />
          <Text className="text-ink font-display text-[26px] mt-2">TopOne Salon</Text>
          <TouchableOpacity
            onPress={() => setLocationPickerVisible(true)}
            className="flex-row items-center mt-1"
          >
            <Text className="text-ink font-psemibold text-sm mr-1">{selectedLocationName || 'Select Location'}</Text>
            <Image source={icons.rightArrow} style={{ width: 12, height: 12, transform: [{ rotate: '90deg' }] }} tintColor="#1A1817" resizeMode="contain" />
          </TouchableOpacity>
        </View>

        {/* Location Picker Modal */}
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
                onPress={() => setLocationPickerVisible(false)}
                style={{ padding: 16, alignItems: 'center' }}
              >
                <Text style={{ color: '#B3261E', fontFamily: 'DMSans-Regular', fontSize: 14 }}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Divider */}
        <View className="h-px bg-field mx-4 mb-4" />

        {listState === 'failed' || (!selectedLocationId && locationsFailed) ? (
          <LoadProblem title="Your services couldn't be loaded" onRetry={retryLoading} />
        ) : listState === 'loading' ? (
          <View className="py-20 items-center">
            <ActivityIndicator size="large" color="#1A1817" />
          </View>
        ) : (
          <>
            {/* Category Selector */}
            <CategorySelector
              categories={categories}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              onAddCategory={() => setNamingCategory(true)}
            />

            {/* Service List */}
            {isNewCategoryUnsaved && selectedCategory === newCategory ? (
              <View className="px-4 py-10 items-center">
                <Text className="text-muted font-pregular text-sm text-center">
                  "{newCategory}" will be saved when you add its first service.
                </Text>
              </View>
            ) : (
              <ServiceList
                servicesData={servicesData}
                selectedCategory={selectedCategory}
                handleDetails={handleDetails}
                handleDeleteService={handleDeleteService}
              />
            )}

            {/* Add Service Button */}
            <TouchableOpacity
              onPress={openAddForm}
              className="mx-4 mt-6 bg-ink rounded-xl py-4 flex-row items-center justify-center"
            >
              <Image source={icons.plus} className="w-5 h-5 mr-2" tintColor="#F4F1EC" resizeMode="contain" />
              <Text className="text-cream font-psemibold text-base">Add New Service</Text>
            </TouchableOpacity>
          </>
        )}

        {/* Add Service Form */}
        {showAddForm && (
          <View onLayout={handleAddFormLayout}>
          <AddServiceForm
            mainCategory={mainCategory}
            setMainCategory={setMainCategory}
            existingCategories={categories}
            serviceCategory={serviceCategory}
            setServiceCategory={setServiceCategory}
            existingSections={[...new Set((servicesData[mainCategory] ?? []).map((g: any) => g.serviceCategory).filter(Boolean))] as string[]}
            service={service}
            price={price}
            role={role}
            duration={duration}
            setService={setService}
            setPrice={setPrice}
            setRole={setRole}
            setDuration={setDuration}
            handleAddService={handleAddService}
            adding={saving}
            onCancel={cancelAddForm}
          />
          </View>
        )}

        <NewCategoryModal
          visible={namingCategory}
          categories={categories}
          onAdd={addCategory}
          onClose={() => setNamingCategory(false)}
        />

        {/* Roles Modal */}
        <RolesModal
          selectedService={selectedService}
          showRolesModal={showRolesModal || editSheet.isShowing || deletePricePopUp.isShowing}
          setShowRolesModal={setShowRolesModal}
          handleDeleteRole={handleDeleteRole}
          handleEditRole={openEditRole}
          handleAddRole={handleAddRole}
          adding={saving}
        >
          {/* Inside the sheet's own Modal, so it shows on top of the sheet. */}
          <ConfirmModal
            visible={!!pendingRoleDelete}
            title="Delete this price?"
            message={
              (selectedService as any)?.roles.length === 1
                ? `It's the only price for "${(selectedService as any)?.service}", so the service will be removed from the menu too.`
                : `"${pendingRoleDelete?.role} · ${formatRolePrice(pendingRoleDelete?.price ?? null)}" will be removed from "${(selectedService as any)?.service}". Customers won't see it any more.`
            }
            confirmText="Delete price"
            cancelText="Keep it"
            loadingText="Deleting ..."
            isLoading={deleting}
            errorText={deleteError}
            onConfirm={() => void confirmDeleteRole()}
            onCancel={() => setPendingRoleDelete(null)}
            onDismiss={deletePricePopUp.onDismiss}
          />
          {editServiceModal}
        </RolesModal>

        <ConfirmModal
          visible={!!pendingServiceDelete}
          title="Delete this service?"
          message={
            pendingServiceDelete
              ? `"${pendingServiceDelete.service}"${pendingServiceDelete.serviceCategory ? ` (${pendingServiceDelete.serviceCategory})` : ''} and its ${pendingServiceDelete.roles.length} ${pendingServiceDelete.roles.length === 1 ? 'price' : 'prices'} will be removed. Customers won't see it any more.`
              : ''
          }
          confirmText="Delete service"
          cancelText="Keep it"
          loadingText="Deleting ..."
          isLoading={deleting}
          errorText={deleteError}
          onConfirm={() => void confirmDeleteService()}
          onCancel={() => setPendingServiceDelete(null)}
        />

      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default Services;
