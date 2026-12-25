import { View, Text, Image, Platform, type ColorValue, type ImageSourcePropType } from 'react-native';
import { Tabs } from 'expo-router';
import { icons } from '../../constants';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSavedPhone } from '../../lib/usePhoneNotifications';
import { useUnreadCount } from '../../lib/useUnreadCount';

// Height of the icon-and-label area, not counting the phone's own navigation
// bar or home indicator underneath it.
const TAB_BAR_CONTENT_HEIGHT = 64;

type TabIconProps = {
  // A number in the corner, such as unread messages. Hidden at 0.
  badge?: number;
  icon: ImageSourcePropType;
  color: ColorValue;
  name: string;
  focused: boolean;
  noTint?: boolean;
  size?: number;
};

const TabIcon = ({ badge = 0, icon, color, name, focused, noTint, size = 24 }: TabIconProps) => {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <View>
        <Image
          source={icon}
          resizeMode="contain"
          tintColor={noTint ? undefined : color}
          style={{ width: size, height: size }}
        />
        {badge > 0 && (
          <View
            style={{
              position: 'absolute', top: -7, left: size / 2 + 3,
              minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4,
              borderWidth: 1.5, borderColor: '#FFFFFF', backgroundColor: '#B3261E',
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }} numberOfLines={1} maxFontSizeMultiplier={1}>
              {badge > 99 ? '99+' : badge}
            </Text>
          </View>
        )}
      </View>
      {/* One line, and only a little bigger with large phone text sizes:
          five tabs share a small phone's width. */}
      <Text
        style={{
          fontWeight: focused ? '600' : '400',
          fontSize: 12,
          color
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.15}
      >
        {name}
      </Text>
    </View>
  );
};

const TabsLayout = () => {
  // Android now draws the app under the system navigation bar (as iOS always
  // has), and the tab bar pads itself by that much, so add it on top.
  const { bottom } = useSafeAreaInsets();
  useSavedPhone();
  const unread = useUnreadCount();

  return (
    <>
      <StatusBar style="dark" />

      <Tabs
        screenOptions={{
          tabBarShowLabel: false,
          // The tab bar now boxes icons to 31x28 at the top of each tab, which
          // wraps our labels and pushes icon and label up to the top edge.
          tabBarIconStyle: { width: '100%', height: '100%' },
          tabBarActiveTintColor: '#1A1817',
          tabBarInactiveTintColor: '#7A7168',
          tabBarStyle: {
            backgroundColor: '#FFFFFF',
            borderTopWidth: 1,
            borderTopColor: '#E4DDD3',
            height: TAB_BAR_CONTENT_HEIGHT + bottom,
          },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'Home',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon icon={icons.home} color={color} name="Home" focused={focused} />
            ),
          }}
        />

        <Tabs.Screen
          name="services"
          options={{
            title: 'Services',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon icon={icons.scissors} color={color} name="Services" focused={focused} />
            ),
          }}
        />

        <Tabs.Screen
          name="collections"
          options={{
            title: 'Collections',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon icon={icons.comb} color={color} name="Collections" focused={focused} size={24} />
            ),
          }}
        />

        <Tabs.Screen
          name="book"
          options={{
            title: 'Messages',
            headerShown: false,
            // Without a label to replace it, Android would go on reading out the last number.
            tabBarAccessibilityLabel: unread > 0 ? `Messages, tab, ${unread} unread` : Platform.select({ android: 'Messages' }),
            tabBarIcon: ({ color, focused }) => (
              <TabIcon icon={icons.bookmark} color={color} name="Messages" focused={focused} badge={unread} />
            ),
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            headerShown: false,
            tabBarIcon: ({ color, focused }) => (
              <TabIcon icon={icons.profile} color={color} name="Profile" focused={focused} />
            ),
          }}
        />
      </Tabs>
    </>
  );
};

export default TabsLayout;