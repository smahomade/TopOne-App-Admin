import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { getErrorText } from '../lib/errors';
import type { HomePage } from '../lib/homePage';

type OffersHeadingModalProps = {
  homePage: HomePage;
  onSave: (changes: Partial<HomePage>) => Promise<void>;
  onClose: () => void;
};

// Changes the words above the offers, on this Home page and the customers'.
const OffersHeadingModal = ({ homePage, onSave, onClose }: OffersHeadingModalProps) => {
  const [heading, setHeading] = useState(homePage.offersTitle);
  const [line, setLine] = useState(homePage.offersText);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');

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
      await onSave({ offersTitle: heading.trim(), offersText: line.trim() });
      onClose();
    } catch (error) {
      setProblem(getErrorText(error, 'Could not save this. Try again.'));
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)' }}>
        {/* Keeps the pop-up in the space above the keyboard */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 }}
          >
            <View className="rounded-2xl bg-card p-5">
              <Text className="text-ink font-psemibold text-base">Words above the offers</Text>
              <Text className="mt-1 mb-4 text-muted font-pregular text-sm">Customers see these on their Home page.</Text>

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
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3 mb-4"
              />

              <Text className="text-muted font-pregular text-xs mb-2 ml-1">Line under it (leave empty for none)</Text>
              <TextInput
                accessibilityLabel="Line under it"
                value={line}
                onChangeText={setLine}
                placeholder="No line"
                placeholderTextColor="#8A8178"
                maxLength={120}
                multiline
                submitBehavior="blurAndSubmit"
                returnKeyType="done"
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3"
              />

              {problem ? <Text className="mt-3 ml-1 text-danger font-pregular text-sm">{problem}</Text> : null}

              <TouchableOpacity onPress={save} disabled={saving} className="mt-4 bg-ink rounded-xl py-4 items-center">
                {saving ? (
                  <ActivityIndicator color="#F4F1EC" />
                ) : (
                  <Text className="text-cream font-psemibold text-base">Save</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={close} className="mt-1 items-center py-3">
                <Text className="text-danger font-pregular">Cancel</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

export default OffersHeadingModal;
