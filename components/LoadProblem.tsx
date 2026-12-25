import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

// Shown in place of a page's content when it couldn't be loaded, so it isn't
// taken for an empty page or one that's still loading.
const LoadProblem = ({ title, onRetry }: { title: string; onRetry: () => void }) => (
  <View className="items-center px-8 py-12">
    <Text className="text-center text-base text-ink font-psemibold">{title}</Text>
    <Text className="mt-2 text-center text-sm text-muted font-pregular">
      Check your internet connection and try again.
    </Text>
    <TouchableOpacity onPress={onRetry} activeOpacity={0.8} className="mt-5 rounded-xl bg-ink px-6 py-3">
      <Text className="text-sm text-cream font-psemibold">Try again</Text>
    </TouchableOpacity>
  </View>
);

export default LoadProblem;
