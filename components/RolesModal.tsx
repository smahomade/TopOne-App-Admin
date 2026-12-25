import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, View, Text, Modal, TouchableOpacity, ScrollView, TextInput } from 'react-native';
import { useSheetBottom } from '../lib/useSheetBottom';

type RoleItem = { id: string | null; role: string; price: number | null; };
type ServiceGroup = { service: string; mainCategory: string; serviceCategory?: string | null; duration?: number; sortOrder?: number | null; roles: RoleItem[]; };

const RolesModal = ({
  selectedService,
  showRolesModal,
  setShowRolesModal,
  handleDeleteRole,
  handleEditRole,
  handleAddRole,
  adding,
  children,
}: {
  // Shown inside this sheet's Modal, e.g. its "Delete this price?" pop-up.
  children?: React.ReactNode;
  selectedService: ServiceGroup | null;
  showRolesModal: boolean;
  setShowRolesModal: (v: boolean) => void;
  handleDeleteRole: (id: string) => void;
  handleEditRole: (roleItem: RoleItem, group: ServiceGroup) => void;
  // Whether it was added.
  handleAddRole: (group: ServiceGroup, role: string, price: string) => Promise<boolean>;
  adding: boolean;
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newRole, setNewRole] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const sheetBottom = useSheetBottom();

  const submitAdd = async () => {
    // An empty price is fine: customers see "Price on consultation".
    if (!newRole.trim()) return;
    if (!selectedService) return;
    if (!(await handleAddRole(selectedService, newRole.trim(), newPrice))) return;
    setNewRole('');
    setNewPrice('');
    setShowAddForm(false);
  };
  return (
    <Modal
      visible={showRolesModal}
      transparent
      animationType="slide"
      onRequestClose={() => setShowRolesModal(false)}
    >
      {/* Moves the sheet up for the keyboard, so the Add Option boxes stay in view. */}
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View className="bg-card rounded-t-2xl px-5 pt-5" style={{ maxHeight: '96%', paddingBottom: sheetBottom }}>
          {/* Handle bar */}
          <View className="w-10 h-1 bg-field rounded-full self-center mb-5" />

          <Text className="text-ink font-psemibold text-xl mb-1">
            {selectedService?.service}
          </Text>
          {selectedService?.serviceCategory ? (
            <Text className="text-ink font-pregular text-xs mb-1">{selectedService.serviceCategory}</Text>
          ) : null}
          {selectedService?.duration ? (
            <Text className="text-muted font-pregular text-xs mb-5">
              {selectedService.duration} mins
            </Text>
          ) : <View className="mb-5" />}

          {/* Gives up its space first when the keyboard needs some. */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: 320, flexShrink: 1 }}
          >
            {selectedService?.roles.map((roleItem, index) => (
              <View
                key={index}
                className="bg-field rounded-xl px-4 py-3 mb-3 flex-row justify-between items-center"
              >
                {/* A long role wraps, so it can't push Delete off the side. */}
                <View className="mr-3 flex-1">
                  <Text className="text-ink font-psemibold text-sm">{roleItem.role}</Text>
                  <Text className="text-ink font-pregular text-sm mt-0.5">
                    {roleItem.price == null ? 'Price on consultation' : `£${roleItem.price}`}
                  </Text>
                </View>
                <View className="flex-row gap-2">
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${roleItem.role}`}
                    onPress={() => handleEditRole(roleItem, selectedService)}
                    className="bg-ink rounded-lg px-3 py-2"
                  >
                    <Text className="text-cream font-psemibold text-xs">Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${roleItem.role}`}
                    onPress={() => roleItem.id && handleDeleteRole(roleItem.id)}
                    className="bg-card rounded-lg px-3 py-2"
                  >
                    <Text className="text-danger font-psemibold text-xs">Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </ScrollView>

          <TouchableOpacity
            onPress={() => { setShowAddForm(!showAddForm); setNewRole(''); setNewPrice(''); }}
            className="bg-field rounded-xl py-3 items-center mt-2 mb-2 flex-row justify-center"
          >
            <Text className="text-ink font-psemibold text-sm">{showAddForm ? 'Cancel' : '+ Add Option'}</Text>
          </TouchableOpacity>

          {showAddForm && (
            <View className="bg-field rounded-xl p-4 mb-2">
              <TextInput
                value={newRole}
                onChangeText={setNewRole}
                placeholder="Role (e.g. Senior Stylist)"
                placeholderTextColor="#8A8178"
                className="bg-card text-ink font-pregular rounded-xl px-4 py-3 mb-2"
              />
              <TextInput
                value={newPrice}
                onChangeText={setNewPrice}
                placeholder="Price (£), or empty for consultation"
                placeholderTextColor="#8A8178"
                keyboardType="numeric"
                returnKeyType="done"
                className="bg-card text-ink font-pregular rounded-xl px-4 py-3 mb-3"
              />
              <TouchableOpacity
                onPress={submitAdd}
                disabled={adding}
                className="bg-ink rounded-xl py-3 items-center"
              >
                {adding ? (
                  <ActivityIndicator color="#F4F1EC" />
                ) : (
                  <Text className="text-cream font-psemibold text-sm">Add</Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            onPress={() => { setShowAddForm(false); setShowRolesModal(false); }}
            className="bg-field rounded-xl py-4 items-center mt-2"
          >
            <Text className="text-ink font-psemibold text-base">Close</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      {children}
    </Modal>
  );
};

export default RolesModal;
