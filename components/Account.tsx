import { useState, useEffect, useRef, type ComponentRef } from 'react';
import { supabase } from '../lib/supabase';
import { View, Alert, ScrollView, Text, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { Session } from '@supabase/supabase-js';
import { router } from 'expo-router';
import FormField from '../components/FormField';
import LoadProblem from '../components/LoadProblem';
import NotificationsRow from '../components/NotificationsRow';
import PhoneField, { isFullPhoneNumber } from '../components/PhoneField';
import PrivacyLink from '../components/PrivacyLink';
import { getErrorText } from '../lib/errors';
import { forgetPhone } from '../lib/phoneNotifications';
import { useBoxInView } from '../lib/useBoxInView';
import { useRetryOnReturn } from '../lib/useRetryOnReturn';

export default function Account({ session }: { session: Session }) {
  // The boxes only show once the details are here: saving empty ones, after a
  // profile couldn't be loaded, would wipe it.
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [saving, setSaving] = useState(false);
  const [adminCode, setAdminCode] = useState<number | null>(null); // Ensure adminCode is a number
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  // The number as saved, so an untouched older number can still be saved
  // alongside a name change without being rejected.
  const [savedPhoneNumber, setSavedPhoneNumber] = useState('');
  const [showPhoneError, setShowPhoneError] = useState(false);
  const pageRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const keepBoxInView = useBoxInView(pageRef);

  // By the person, not the session: that's renewed every hour, and loading
  // again would undo what's being typed.
  useEffect(() => {
    getProfile();
  }, [session.user.id]);
  useRetryOnReturn(loadState === 'failed', getProfile);

  async function getProfile() {
    setLoadState('loading');
    const { data, error } = await supabase
      .from('profiles')
      .select(`admin_code, first_name, last_name, phone_number`)
      .eq('id', session.user.id)
      .single();

    if (error) {
      setLoadState('failed');
      return;
    }

    setAdminCode(data.admin_code); // Treat as a number
    setFirstName(data.first_name ?? '');
    setLastName(data.last_name ?? '');
    setPhoneNumber(data.phone_number ?? '');
    setSavedPhoneNumber(data.phone_number ?? '');
    setLoadState('ready');
  }

  async function updateProfile({
    first_name,
    last_name,
    phone_number,
  }: {
    first_name: string;
    last_name: string;
    phone_number: string;
  }) {
    setSaving(true);

    // admin_code is deliberately left out: only the salon owner can set it,
    // from the Supabase dashboard.
    const { error } = await supabase.from('profiles').upsert({
      id: session.user.id,
      first_name,
      last_name,
      phone_number,
      updated_at: new Date(),
    });
    setSaving(false);

    if (error) {
      Alert.alert('Profile not saved', getErrorText(error, 'Try again.'));
      return;
    }

    setFirstName(first_name);
    setLastName(last_name);
    setSavedPhoneNumber(phone_number);
    Alert.alert('Profile saved', 'Your details have been updated.');
  }

  async function signOut() {
    // This phone only: the staff share a login, so the others stay signed in.
    const { error } = await supabase.auth.signOut({ scope: 'local' });

    // With no internet the phone stays signed in, so don't look signed out.
    if (error) {
      Alert.alert("You're not signed out yet", getErrorText(error, 'Try again.'));
      return;
    }

    void forgetPhone();
    router.replace('/');
  }

  return (
  // Keeps the boxes above the keyboard: Android shrinks the page, and an iPhone
  // scrolls it to the box being typed in.
  <KeyboardAvoidingView
    style={{ flex: 1, backgroundColor: '#F4F1EC' }}
    behavior={Platform.OS === 'ios' ? undefined : 'height'}
  >
    <ScrollView
      ref={pageRef}
      onLayout={keepBoxInView}
      contentContainerStyle={{ flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View className="px-4 pt-6 pb-10">

        <Text className="text-ink font-display text-[28px] mb-6">Profile</Text>

        {loadState === 'failed' ? (
          <LoadProblem title="Your profile couldn't be loaded" onRetry={getProfile} />
        ) : loadState === 'loading' ? (
          <ActivityIndicator size="large" color="#1A1817" style={{ paddingVertical: 80 }} />
        ) : (
        <>
        <FormField
          title="Admin Code"
          value={adminCode?.toString() || ''}
          placeholder="Admin Code"
          titleColor="text-muted"
          editable={false}
          textColor="#6B635A"
          secret
        />

        <FormField
          title="Email"
          value={session?.user?.email || ''}
          placeholder="User email"
          titleColor="text-muted"
          editable={false}
          textColor="#6B635A"
          OtherStyles="mt-5"
        />

        <FormField
          title="First Name"
          value={firstName}
          handleChangeText={setFirstName}
          placeholder="Enter your first name"
          OtherStyles="mt-5"
          titleColor="text-muted"
        />
        <FormField
          title="Last Name"
          value={lastName}
          handleChangeText={setLastName}
          placeholder="Enter your last name"
          OtherStyles="mt-5"
          titleColor="text-muted"
        />
        {/* The same field as the customer app, so the number shows with its
            flag and country code, and a new one is saved as +44… */}
        <PhoneField
          value={phoneNumber}
          onChangePhone={setPhoneNumber}
          OtherStyles="mt-5"
          hasError={showPhoneError}
        />
        {showPhoneError && (
          <Text className="mt-2 font-pregular text-sm text-[#B3261E]">
            Enter your full phone number.
          </Text>
        )}

        <TouchableOpacity
          onPress={() => {
            // Home greets staff by their first name.
            if (!firstName.trim()) {
              Alert.alert('First name needed', 'Type your first name.');
              return;
            }

            // A cleared field still reports its country code ("+44"), so a
            // changed number must be a whole one before it's saved
            if (phoneNumber !== savedPhoneNumber && !isFullPhoneNumber(phoneNumber)) {
              setShowPhoneError(true);
              return;
            }

            setShowPhoneError(false);
            updateProfile({
              first_name: firstName.trim(),
              last_name: lastName.trim(),
              phone_number: phoneNumber,
            });
          }}
          disabled={saving}
          activeOpacity={0.8}
          className="bg-ink rounded-2xl h-16 items-center justify-center mt-8 mb-3"
        >
          {saving ? (
            <ActivityIndicator color="#F4F1EC" />
          ) : (
            <Text className="text-cream font-psemibold text-base">Update Profile</Text>
          )}
        </TouchableOpacity>
        </>
        )}

        <NotificationsRow containerStyles="mb-3" userId={session.user.id} />

        <TouchableOpacity
          onPress={signOut}
          activeOpacity={0.8}
          className="rounded-2xl h-16 items-center justify-center border border-danger"
        >
          <Text className="text-danger font-psemibold text-base">Sign Out</Text>
        </TouchableOpacity>

        <PrivacyLink containerStyles="mt-4" />

      </View>
    </ScrollView>
  </KeyboardAvoidingView>
  );
}
