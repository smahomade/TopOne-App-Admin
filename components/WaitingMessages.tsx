import React from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { icons } from '../constants';
import { shortPreviewText, type Conversation } from '../lib/conversations';

// The rest are behind "See all".
const ROWS = 2;

// The time makes tapping the same customer twice count twice.
const openMessages = (conversationId = '') =>
  router.navigate({ pathname: '/book', params: { conversationId, tap: String(Date.now()) } });

type WaitingMessagesProps = {
  conversations: Conversation[];
  // They couldn't be loaded, which mustn't look like nobody is waiting.
  failed: boolean;
  onRetry: () => void;
};

/** On Home: the customers who haven't had an answer yet. */
const WaitingMessages = ({ conversations, failed, onRetry }: WaitingMessagesProps) => {
  if (conversations.length === 0) {
    return failed ? (
      <View className="mb-6 flex-row items-center rounded-2xl border border-line bg-card pl-4">
        <Text className="flex-1 py-3 text-sm text-muted font-pregular">Your messages couldn't be loaded</Text>
        <TouchableOpacity
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel="Try loading your messages again"
          className="justify-center px-4"
          style={{ minHeight: 48 }}
        >
          <Text className="text-sm text-ink font-psemibold">Try again</Text>
        </TouchableOpacity>
      </View>
    ) : null;
  }

  const hasMore = conversations.length > ROWS;

  return (
    <View className="mb-6 rounded-2xl border border-line bg-card px-4 pb-1 pt-4">
      <Text className="mb-1 text-xl text-ink font-display">Waiting for your reply</Text>

      {conversations.slice(0, ROWS).map((c, index) => {
        const name = `${c.first_name} ${c.last_name}`.trim();
        const preview = shortPreviewText(c.last_message);

        return (
          <TouchableOpacity
            key={c.conversation_id}
            onPress={() => openMessages(c.conversation_id)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${preview}${c.unread_count > 0 ? `, ${c.unread_count} unread` : ''}`}
            className={`flex-row items-center py-3 ${index > 0 ? 'border-t border-line' : ''}`}
          >
            <View className="mr-3 h-10 w-10 items-center justify-center rounded-full bg-line">
              <Text className="text-base text-ink font-pmedium">{name.charAt(0).toUpperCase()}</Text>
            </View>
            <View className="flex-1">
              <Text className="text-base text-ink font-pmedium" numberOfLines={1}>{name}</Text>
              <Text className="text-sm text-muted font-pregular" numberOfLines={2}>{preview}</Text>
            </View>
            {c.unread_count > 0 && (
              <View className="ml-2 items-center justify-center rounded-full bg-ink px-1.5" style={{ minHeight: 22, minWidth: 22 }}>
                <Text className="text-xs text-cream font-psemibold">{c.unread_count}</Text>
              </View>
            )}
            <Image source={icons.rightArrow} style={{ width: 14, height: 14, marginLeft: 10 }} tintColor="#8A8178" resizeMode="contain" />
          </TouchableOpacity>
        );
      })}

      {hasMore && (
        <TouchableOpacity
          onPress={() => openMessages()}
          activeOpacity={0.75}
          accessibilityRole="button"
          className="items-center justify-center border-t border-line"
          style={{ minHeight: 48 }}
        >
          <Text className="text-sm text-ink font-psemibold">See all ({conversations.length})</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

export default WaitingMessages;
