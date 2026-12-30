import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { getAppPalette } from "@/lib/videoOrganizer/ui";
import { useThemeContext } from "@/lib/theme-provider";

export default function OAuthCallback() {
  const router = useRouter();
  const { colorScheme } = useThemeContext();
  const colors = getAppPalette(colorScheme === "dark");

  return (
    <ScreenContainer>
      <View style={styles.content}>
        <View style={[styles.icon, { backgroundColor: colors.softAccent }]}>
          <MaterialCommunityIcons name="shield-lock-outline" size={28} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>التسجيل غير مستخدم</Text>
        <Text style={[styles.body, { color: colors.muted }]}>
          يعمل منظّم الفيديوهات محلياً على جهازك ولا يستقبل رموز تسجيل الدخول أو يطلب خدمات خادم.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace("/(tabs)")}
          style={[styles.button, { backgroundColor: colors.primary }]}
        >
          <Text style={[styles.buttonText, { color: colors.primaryText }]}>العودة إلى المكتبة</Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  icon: { width: 58, height: 58, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  body: { maxWidth: 340, fontSize: 14, lineHeight: 23, textAlign: "center", writingDirection: "rtl" },
  button: { minHeight: 48, borderRadius: 15, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", marginTop: 8 },
  buttonText: { fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
});
