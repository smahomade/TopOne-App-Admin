import { View, Text, ScrollView, Image, AppState, Alert, KeyboardAvoidingView, Platform } from 'react-native'
import React, { useState, useEffect, useRef } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import { images } from '../../constants'
import FormField from '../../components/FormField'
import CustomButton from '../../components/CustomButton'
import PrivacyLink from '../../components/PrivacyLink'
import { router } from 'expo-router'
import { supabase } from '../../lib/supabase'
import { getErrorText } from '../../lib/errors'
import { getStaffCode } from '../../lib/staff'
import { useBoxInView } from '../../lib/useBoxInView'
import SalonLogo from '../../components/SalonLogo';


const SignIn = () => {
  const [form, setForm] = useState({
    email: '',
    password: '',
    adminCode: ''
  })

  const [isSubmitting, setIsSubmitting] = useState(false);
  const pageRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const keepBoxInView = useBoxInView(pageRef);

  useEffect(() => {
    const handleAppStateChange = (nextAppState: string) => {
      if (nextAppState === 'active') {
        supabase.auth.startAutoRefresh();
      } else {
        supabase.auth.stopAutoRefresh();
      }
    };
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, []);

  const submit = async () => {
    if (!form.adminCode.trim()) {
      Alert.alert('Auth Code required', 'Please enter your admin auth code.');
      return;
    }
    if (!form.email.trim() || !form.password.trim()) {
      Alert.alert('Missing fields', 'Please enter your email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const adminCodeInt = parseInt(form.adminCode, 10);

      const { data: { session }, error } = await supabase.auth.signInWithPassword({
        // Phone keyboards often add a space after a suggested email address.
        email: form.email.trim(),
        password: form.password,
      });

      if (error) {
        Alert.alert('Sign in failed', getErrorText(error, 'Try again.'));
        return;
      }

      if (session) {
        let staffCode: number | null;

        try {
          staffCode = await getStaffCode(session.user.id);
        } catch {
          // The code couldn't be checked, which doesn't make it wrong. 'local':
          // other phones that share this login stay signed in.
          await supabase.auth.signOut({ scope: 'local' });
          Alert.alert('Sign in failed', 'Could not check your admin code. Please try again.');
          return;
        }

        if (staffCode === null || staffCode !== adminCodeInt) {
          await supabase.auth.signOut({ scope: 'local' });
          Alert.alert('Access denied', 'Invalid admin code. Please try again.');
          return;
        }

        router.replace('/(tabs)/home');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView className="bg-cream flex-1">
      {/* Keeps the password field and Sign In button from hiding behind the
          keyboard: Android shrinks the form to the space above it, and an
          iPhone scrolls to the box being typed in. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? undefined : 'height'}>
      <ScrollView
        ref={pageRef}
        onLayout={keepBoxInView}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View className="flex-1 justify-center px-6 py-12">

          {/* Logo */}
          <View className="items-center mb-10">
            <SalonLogo
              resizeMode="contain"
              style={{ width: 160, height: 64 }}
            />
          </View>

          {/* Title */}
          <Text className="text-3xl text-ink font-display text-center mb-2">
            Admin Login
          </Text>
          <Text className="text-muted font-pregular text-center mb-10">
            TopOne Salon — Richmond
          </Text>

          {/* Fields */}
          <FormField
            title="Auth Code"
            value={form.adminCode}
            handleChangeText={(e: string) => setForm({ ...form, adminCode: e })}
            OtherStyles="mb-5"
            keyboardType="numeric"
            placeholder="Enter your auth code"
            secureTextEntry
          />

          <FormField
            title="Email"
            value={form.email}
            handleChangeText={(e: string) => setForm({ ...form, email: e })}
            OtherStyles="mb-5"
            keyboardType="email-address"
            placeholder="email@address.com"
          />

          <FormField
            title="Password"
            value={form.password}
            handleChangeText={(e: string) => setForm({ ...form, password: e })}
            OtherStyles="mb-8"
            secureTextEntry
            placeholder="Password"
          />

          <CustomButton
            title="Sign In"
            handlePress={submit}
            containerStyles="w-full"
            textStyles=""
            isLoading={isSubmitting}
          />

          <PrivacyLink containerStyles="mt-4" />

        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

export default SignIn