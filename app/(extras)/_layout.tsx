import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function ExtrasLayout() {
  return (
    <>
      <Stack>
        <Stack.Screen name="location" options={{ headerShown: false }} />
      </Stack>
      <StatusBar style="dark" />
    </>
  );
}
