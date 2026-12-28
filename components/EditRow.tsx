import React from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import { icons } from '../constants';

type EditRowProps = {
  // What a screen reader calls the button
  label: string;
  // Left out while there's nothing to change yet, which hides the button
  onEdit?: () => void;
  children: React.ReactNode;
};

/**
 * On Home: a part of the customers' Home page with an Edit button beside it, or
 * under it when the phone's text is too large for both.
 */
const EditRow = ({ label, onEdit, children }: EditRowProps) => (
  <View className="flex-row flex-wrap items-center" style={{ columnGap: 12, rowGap: 8 }}>
    <View style={{ flexBasis: '60%', flexGrow: 1 }}>{children}</View>
    {onEdit ? (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label}
        activeOpacity={0.7}
        onPress={onEdit}
        className="flex-row items-center justify-center rounded-full border border-line bg-card px-4"
        style={{ minHeight: 44 }}
      >
        <Image source={icons.upload} style={{ width: 12, height: 12, marginRight: 6 }} tintColor="#1A1817" resizeMode="contain" />
        <Text className="text-ink font-psemibold text-sm">Edit</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export default EditRow;
