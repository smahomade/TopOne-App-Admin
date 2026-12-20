import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

// Google Play and the App Store both want the privacy policy linked inside the
// app, as well as on the store page. It opens in a browser sheet over the app.
const PRIVACY_URL = 'https://topone.co.uk/privacy/';

const openPrivacyPolicy = async () => {
  try {
    await WebBrowser.openBrowserAsync(PRIVACY_URL);
  } catch {
    Alert.alert('Could not open the page', `You can read it at ${PRIVACY_URL}`);
  }
};

const PrivacyLink = ({ containerStyles = '' }: { containerStyles?: string }) => (
  <View className={`items-center ${containerStyles}`}>
    <Pressable
      accessibilityRole="link"
      hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
      onPress={() => void openPrivacyPolicy()}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Text className="text-sm text-ink font-psemibold underline">Privacy Policy</Text>
    </Pressable>
  </View>
);

export default PrivacyLink;
