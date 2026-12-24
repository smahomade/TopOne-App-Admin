import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

type NewCategoryModalProps = {
  visible: boolean;
  categories: string[];
  onAdd: (name: string) => void;
  onClose: () => void;
};

// Names a new main category, like Hair or Waxing.
const NewCategoryModal = ({ visible, categories, onAdd, onClose }: NewCategoryModalProps) => {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const boxRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const close = () => {
    setName('');
    setProblem('');
    onClose();
  };

  const add = () => {
    const newName = name.trim().replace(/\s+/g, ' ');
    if (!newName) {
      setProblem('Type a name first.');
      return;
    }
    const sameName = categories.find((category) => category.toLowerCase() === newName.toLowerCase());
    if (sameName) {
      setProblem(`You already have "${sameName}".`);
      return;
    }
    close();
    onAdd(newName);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      // Android ignores this until the pop-up is fully on screen
      onShow={() => {
        setTimeout(() => boxRef.current?.focus(), 150);
      }}
      onRequestClose={close}
    >
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)' }}>
        {/* Keeps the pop-up in the space above the keyboard */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 16 }}
          >
            <View className="rounded-2xl bg-card p-5">
              <Text className="text-ink font-psemibold text-base">New Category</Text>
              <Text className="mt-1 mb-4 text-muted font-pregular text-sm">Next, you'll add its first service.</Text>

              <TextInput
                ref={boxRef}
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  setProblem('');
                }}
                placeholder="Category name, e.g. Nails"
                placeholderTextColor="#8A8178"
                autoCapitalize="words"
                maxLength={30}
                returnKeyType="done"
                onSubmitEditing={add}
                className="bg-field text-ink font-pregular rounded-xl px-4 py-3"
              />
              {problem ? <Text className="mt-2 ml-1 text-danger font-pregular text-sm">{problem}</Text> : null}

              <TouchableOpacity onPress={add} className="mt-4 bg-ink rounded-xl py-4 items-center">
                <Text className="text-cream font-psemibold text-base">Add Category</Text>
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

export default NewCategoryModal;
