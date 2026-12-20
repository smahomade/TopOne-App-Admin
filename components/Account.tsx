import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { View, Alert, ScrollView, SafeAreaView, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Session } from '@supabase/supabase-js';
import { router } from 'expo-router';
import FormField from '../components/FormField';
import PhoneField, { isFullPhoneNumber } from '../components/PhoneField';
import PrivacyLink from '../components/PrivacyLink';

export default function Account({ session }: { session: Session }) {
  const [loading, setLoading] = useState(true);
  const [adminCode, setAdminCode] = useState<number | null>(null); // Ensure adminCode is a number
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  // The number as saved, so an untouched older number can still be saved
  // alongside a name change without being rejected.
  const [savedPhoneNumber, setSavedPhoneNumber] = useState('');
  const [showPhoneError, setShowPhoneError] = useState(false);

  useEffect(() => {
    if (session) {
      getProfile();
    }
  }, [session]);

  async function getProfile() {
    try {
      setLoading(true);
      if (!session?.user) throw new Error('No user on the session!');

      const { data, error, status } = await supabase
        .from('profiles')
        .select(`admin_code, first_name, last_name, phone_number`)
        .eq('id', session?.user.id)
        .single();
      if (error && status !== 406) {
        throw error;
      }

      if (data) {
        setAdminCode(data.admin_code); // Treat as a number
        setFirstName(data.first_name);
        setLastName(data.last_name);
        setPhoneNumber(data.phone_number ?? '');
        setSavedPhoneNumber(data.phone_number ?? '');
      }
    } catch (error) {
      if (error instanceof Error) {
        Alert.alert(error.message);
      }
    } finally {
      setLoading(false);
    }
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
    try {
      setLoading(true);
      if (!session?.user) throw new Error('No user on the session!');

      // admin_code is deliberately left out: only the salon owner can set it,
      // from the Supabase dashboard.
      const updates = {
        id: session?.user.id,
        first_name,
        last_name,
        phone_number,
        updated_at: new Date(),
      };

      const { error } = await supabase.from('profiles').upsert(updates);

      if (error) {
        throw error;
      }

      setSavedPhoneNumber(phone_number);
    } catch (error) {
      if (error instanceof Error) {
        Alert.alert(error.message);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
  <SafeAreaView style={{ flex: 1, backgroundColor: '#F4F1EC' }}>
    <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
      <View className="px-4 pt-6 pb-10">

        <Text className="text-ink font-display text-[28px] mb-6">Profile</Text>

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
            // A cleared field still reports its country code ("+44"), so a
            // changed number must be a whole one before it's saved
            if (phoneNumber !== savedPhoneNumber && !isFullPhoneNumber(phoneNumber)) {
              setShowPhoneError(true);
              return;
            }

            setShowPhoneError(false);
            updateProfile({
              first_name: firstName,
              last_name: lastName,
              phone_number: phoneNumber,
            });
          }}
          disabled={loading}
          activeOpacity={0.8}
          className="bg-ink rounded-2xl h-16 items-center justify-center mt-8 mb-3"
        >
          {loading ? (
            <ActivityIndicator color="#F4F1EC" />
          ) : (
            <Text className="text-cream font-psemibold text-base">Update Profile</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={async () => {
            await supabase.auth.signOut();
            router.replace('/');
          }}
          activeOpacity={0.8}
          className="rounded-2xl h-16 items-center justify-center border border-danger"
        >
          <Text className="text-danger font-psemibold text-base">Sign Out</Text>
        </TouchableOpacity>

        <PrivacyLink containerStyles="mt-4" />

      </View>
    </ScrollView>
  </SafeAreaView>
  );
}
