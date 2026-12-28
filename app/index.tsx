import { Link, router, useFocusEffect } from "expo-router";
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { images } from "../constants"; 
import CustomButton from "@/components/CustomButton";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { getStaffCode } from "@/lib/staff";
import { Session } from '@supabase/supabase-js'
import React from "react";
import SalonLogo from '../components/SalonLogo';


export default function Index() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  

  // Re-check on every focus so signing out elsewhere is picked up here.
  useFocusEffect(
    React.useCallback(() => {
      let active = true;

      const checkSession = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        let staffSession = session;

        if (session) {
          try {
            if ((await getStaffCode(session.user.id)) === null) {
              // A customer account: not allowed into the staff app. They stay
              // signed in to the customer app.
              await supabase.auth.signOut({ scope: 'local' });
              staffSession = null;
            }
          } catch {
            // Offline: keep the session. The database still blocks
            // non-staff from anything that matters.
          }
        }

        if (active) {
          setSession(staffSession);
          setLoading(false);
        }
      };

      checkSession();
      return () => {
        active = false;
      };
    }, [])
  );

  const handleBooking = () => {
    if (loading) return; // Prevent any navigation while loading
    if (session) {
      router.push('/home');  // Redirect to home if logged in
    } else {
      router.push('/sign-in');  // Redirect to sign-in if not logged in
    }
  };

  return (
    
    // A plain view, not SafeAreaView: the photo fills the whole screen, behind
    // the clock and battery at the top and the phone's bottom bar.
    <View className="bg-cream h-full">

      {/* Full-screen background photo (React Native has deprecated ImageBackground) */}
      <View style={{ flex: 1 }}>
      <Image
        source={images.backgroundImage}
        // Explicit size stops <Image> using the photo's own pixel size
        style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
        resizeMode="cover"
      />
      {/* Overlay or fade effect */}
      <View style={{ backgroundColor: 'rgba(26, 24, 23, 0.4)', flex: 1 }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          // Keeps the button above the phone's bottom bar
          paddingBottom: insets.bottom + 16,
        }}
      >

        {/* Top Logo Image - Positioned at the top */}
        <View className="w-full items-center justify-start pt-10">
          <SalonLogo
            onPhoto
            style={{ width: 200, height: 85 }}
            resizeMode="contain"
          />
        </View>

        {/* Keeps the words and the button low on the photo, clear of the face.
            On a short phone this space shrinks, so the button moves up instead
            of ending up behind the phone's bottom bar. What's left goes below. */}
        <View style={{ flexGrow: 100, minHeight: 24, maxHeight: height * 0.425 - 39 }} />

        <View className="w-full items-center px-4">

          <View>
            <Text className="text-7xl text-white font-display text-center">
              ADMIN 
            </Text>
            <Text className="text-5xl text-cream font-display text-center">
              TOP ONE
            </Text>
        </View>

          
          {/* Under Components, we are using CustomerButton tsx file with components */}
          {/* the orange button with "continue with email"*/}
          <CustomButton 
            title ="LOG IN HERE"
            handlePress={handleBooking}
            containerStyles="w-full mt-7"
            textStyles=""
            isLoading={loading}
            backgroundColor="#F4F1EC"
            textColor="#1A1817"
          />
      </View>

        <View style={{ flexGrow: 1 }} />
      </ScrollView>
      
      </View>
      </View>
      {/* White clock and battery, like the logo and text on the photo */}
      <StatusBar style='light'/>
    </View>
  );
}
