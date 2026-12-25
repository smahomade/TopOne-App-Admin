import React, { useRef } from 'react';
import { Image, ScrollView, TouchableOpacity, Text, View } from 'react-native';
import { icons } from '../constants';

type CategorySelectorProps = {
  categories: string[];
  selectedCategory: string;
  setSelectedCategory: (category: string) => void;
  onAddCategory: () => void;
};

const CategorySelector = ({ categories, selectedCategory, setSelectedCategory, onAddCategory }: CategorySelectorProps) => {
  const rowRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // A new category goes last, often off the screen, and cancelling it goes back
  // to the first one.
  const showSelected = () => {
    const position = categories.indexOf(selectedCategory);
    if (position === 0) rowRef.current?.scrollTo({ x: 0 });
    else if (position === categories.length - 1) rowRef.current?.scrollToEnd();
  };

  return (
    <View className="mb-2 flex-row pl-4">
      {/* Outside the row, so it's always in view */}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Add a new category"
        onPress={onAddCategory}
        className="mr-3 mb-2 w-11 items-center justify-center rounded-full border border-line bg-card"
      >
        <Image source={icons.plus} className="w-5 h-5" tintColor="#1A1817" resizeMode="contain" />
      </TouchableOpacity>
      <ScrollView
        ref={rowRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={showSelected}
        contentContainerStyle={{ paddingRight: 16, paddingBottom: 8 }}
      >
        {categories.map((category) => {
          const active = selectedCategory === category;
          return (
            <TouchableOpacity
              key={category}
              onPress={() => setSelectedCategory(category)}
              className={`mr-3 px-5 py-2 rounded-full border ${
                active ? 'bg-ink border-ink' : 'bg-card border-line'
              }`}
            >
              <Text
                className={`font-psemibold text-sm ${
                  active ? 'text-cream' : 'text-muted'
                }`}
              >
                {category}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

export default CategorySelector;
