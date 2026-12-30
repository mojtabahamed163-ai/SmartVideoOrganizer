import { Tabs } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform } from "react-native";

import { HapticTab } from "@/components/haptic-tab";
import { useThemeContext } from "@/lib/theme-provider";

export default function TabLayout() {
  const { colorScheme } = useThemeContext();
  const insets = useSafeAreaInsets();
  const dark = colorScheme === "dark";
  const active = dark ? "#79DCC3" : "#087D68";
  const muted = dark ? "#8D9A9E" : "#6D7778";

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarActiveTintColor: active,
        tabBarInactiveTintColor: muted,
        tabBarLabelStyle: { fontFamily: "System", fontSize: 11, fontWeight: "600", writingDirection: "rtl" },
        tabBarStyle: {
          height: 60 + (Platform.OS === "web" ? 8 : Math.max(insets.bottom, 8)),
          paddingTop: 6,
          paddingBottom: Platform.OS === "web" ? 8 : Math.max(insets.bottom, 8),
          backgroundColor: dark ? "#101821" : "#F6F5F0",
          borderTopColor: dark ? "#25333C" : "#E3E4DE",
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "الفيديوهات",
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="video-box" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "السجل",
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="history" color={color as string} size={size} />,
        }}
      />
    </Tabs>
  );
}
