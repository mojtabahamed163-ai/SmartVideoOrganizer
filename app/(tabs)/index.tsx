import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { ScreenContainer } from "@/components/screen-container";
import { getVideoPermissionState, listVideoFolders, requestVideoPermission, type VideoPermissionState } from "@/lib/videoOrganizer/media";
import { formatBytes, getAppPalette } from "@/lib/videoOrganizer/ui";
import { getAndroidMediaPermissionMode } from "@/lib/videoOrganizer/android-media-compat";
import type { VideoFolder } from "@/lib/videoOrganizer/types";
import { useThemeContext } from "@/lib/theme-provider";

export default function HomeScreen() {
  const router = useRouter();
  const { colorScheme, setColorScheme } = useThemeContext();
  const dark = colorScheme === "dark";
  const colors = getAppPalette(dark);
  const [permission, setPermission] = useState<VideoPermissionState>({ granted: false, canAskAgain: true, librarySupported: true });
  const [folders, setFolders] = useState<VideoFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const state = await getVideoPermissionState();
      setPermission(state);
      if (state.granted) setFolders(await listVideoFolders());
      else setFolders([]);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setError(`تعذّر قراءة مكتبة الفيديو. لم يتم فحص أي صورة. التفاصيل: ${detail}`);
      setFolders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  const onGrantPermission = async () => {
    setRequesting(true);
    setError("");
    try {
      const granted = await requestVideoPermission();
      if (granted) await refresh();
      else setError("لم يتم منح إذن الفيديو. يمكنك تفعيله لاحقاً من إعدادات الجهاز.");
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setError(`تعذّر طلب إذن الفيديو على هذا الجهاز. التفاصيل: ${detail}`);
    } finally {
      setRequesting(false);
    }
  };

  const toggleTheme = () => setColorScheme(dark ? "light" : "dark");

  return (
    <ScreenContainer safeAreaClassName="bg-background">
      <ScrollView
        contentContainerStyle={[styles.content, { backgroundColor: colors.background }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} tintColor={colors.primary} />}
      >
        <View style={styles.topRow}>
          <View style={styles.brandWrap}>
            <View style={[styles.brandMark, { backgroundColor: colors.softAccent }]}>
              <MaterialCommunityIcons name="video-check-outline" size={23} color={colors.primary} />
            </View>
            <View style={styles.brandCopy}>
              <Text style={[styles.eyebrow, { color: colors.muted }]}>تنظيم محلي — بلا رفع</Text>
              <Text style={[styles.brandName, { color: colors.text }]}>منظّم الفيديوهات</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={dark ? "الوضع الفاتح" : "الوضع الداكن"} onPress={toggleTheme} style={[styles.themeButton, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MaterialCommunityIcons name={dark ? "white-balance-sunny" : "moon-waning-crescent"} size={20} color={colors.text} />
          </Pressable>
        </View>

        <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.heroOrb, { backgroundColor: colors.softAccent }]} />
          <Text style={[styles.heroKicker, { color: colors.primary }]}>مكتبتك، على جهازك</Text>
          <Text style={[styles.heroTitle, { color: colors.text }]}>رتّب الفيديوهات{ "\n" }واترك الصور خارج النطاق.</Text>
          <Text style={[styles.heroBody, { color: colors.muted }]}>يُفهرس التطبيق الفيديو فقط ولا يرسل ملفاتك للسحابة. في Android 12 يشمل إذن النظام الوسائط المشتركة، لكن التطبيق يستعلم عن الفيديوهات فقط.</Text>
          <View style={styles.privacyRow}>
            <View style={[styles.privacyPill, { backgroundColor: colors.softAccent }]}>
              <MaterialCommunityIcons name="shield-lock-outline" size={15} color={colors.primary} />
              <Text style={[styles.privacyText, { color: colors.primary }]}>محلي فقط</Text>
            </View>
            <Text style={[styles.heroFootnote, { color: colors.muted }]}>فهرسة الفيديوهات فقط</Text>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>مجلدات الفيديو</Text>
            <Text style={[styles.sectionSubtitle, { color: colors.muted }]}>ابدأ بمجلد واحد في كل مرة</Text>
          </View>
          {permission.granted && <Text style={[styles.folderTotal, { color: colors.primary }]}>{folders.length.toLocaleString("ar")} مجلد</Text>}
        </View>

        {Platform.OS === "web" ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.stateIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="cellphone-lock" size={26} color={colors.primary} /></View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>افتح التطبيق على جهاز Android</Text>
            <Text style={[styles.stateBody, { color: colors.muted }]}>معاينة الويب لا تصل إلى ملفات الهاتف، لذلك لا نعرض بيانات تجريبية على أنها مكتبتك.</Text>
          </View>
        ) : loading ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.stateBody, { color: colors.muted, marginTop: 12 }]}>جارٍ التحقق من إذن الفيديو...</Text>
          </View>
        ) : !permission.librarySupported ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.stateIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="shield-alert-outline" size={26} color={colors.primary} /></View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>يتطلب Android 11 أو أحدث</Text>
            <Text style={[styles.stateBody, { color: colors.muted }]}>الإصدارات الأقدم لا تدعم طريقة النقل الآمن المستخدمة. التطبيق يفهرس الفيديوهات فقط.</Text>
          </View>
        ) : !permission.granted ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.stateIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="movie-open-check-outline" size={26} color={colors.primary} /></View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>اسمح بالوصول إلى الفيديو فقط</Text>
            <Text style={[styles.stateBody, { color: colors.muted }]}>{getAndroidMediaPermissionMode(Platform.Version) === "legacy-shared-media" ? "على Android 12، إذن النظام يشمل الوسائط المشتركة لأن إذن الفيديو المنفصل غير متاح؛ التطبيق يستعلم عن الفيديوهات فقط ولا يفهرس الصور." : "سيطلب Android إذن الفيديو فقط. لا يطلب التطبيق الإذن الشامل لكل الملفات."}</Text>
            <Pressable disabled={requesting || !permission.canAskAgain} onPress={() => void onGrantPermission()} style={[styles.primaryButton, { backgroundColor: colors.primary, opacity: requesting ? 0.7 : 1 }]}>
              {requesting ? <ActivityIndicator color={colors.primaryText} /> : <MaterialCommunityIcons name="shield-check-outline" size={18} color={colors.primaryText} />}
              <Text style={[styles.primaryButtonText, { color: colors.primaryText }]}>{requesting ? "جارٍ طلب الإذن..." : permission.canAskAgain ? "منح إذن الفيديو" : "فعّل إذن الفيديو من الإعدادات"}</Text>
            </Pressable>
          </View>
        ) : error ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MaterialCommunityIcons name="alert-circle-outline" size={26} color={colors.danger} />
            <Text style={[styles.stateBody, { color: colors.text, textAlign: "center" }]}>{error}</Text>
            <Pressable onPress={() => void refresh()} style={[styles.secondaryButton, { borderColor: colors.border }]}><Text style={[styles.secondaryButtonText, { color: colors.text }]}>إعادة المحاولة</Text></Pressable>
          </View>
        ) : folders.length === 0 ? (
          <View style={[styles.stateCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.stateIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="movie-off-outline" size={26} color={colors.primary} /></View>
            <Text style={[styles.stateTitle, { color: colors.text }]}>لا توجد فيديوهات ظاهرة</Text>
            <Text style={[styles.stateBody, { color: colors.muted }]}>لم نعثر على فيديو داخل المجلدات المسموح بها. الصور لا تدخل في هذا الفهرس.</Text>
          </View>
        ) : (
          <View style={styles.folderList}>
            {folders.map((folder) => (
              <View key={folder.id} style={[styles.folderCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.folderInfo}>
                  <View style={[styles.folderIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="folder-play-outline" size={22} color={colors.primary} /></View>
                  <View style={styles.folderCopy}>
                    <Text numberOfLines={1} style={[styles.folderName, { color: colors.text }]}>{folder.name}</Text>
                    <Text style={[styles.folderMeta, { color: colors.muted }]}>{folder.videoCount.toLocaleString("ar")} فيديو · {folder.sizeComplete ? formatBytes(folder.totalSizeBytes) : `حجم معروف فقط: ${formatBytes(folder.totalSizeBytes)}`}</Text>
                  </View>
                </View>
                <Pressable onPress={() => router.push({ pathname: "/sort", params: { folderId: folder.id, folderName: folder.name } })} style={[styles.sortButton, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.sortButtonText, { color: colors.primaryText }]}>ابدأ الفرز</Text>
                  <MaterialCommunityIcons name="arrow-left" size={16} color={colors.primaryText} />
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.notice, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="information-outline" size={17} color={colors.primary} />
          <Text style={[styles.noticeText, { color: colors.muted }]}>يحتاج OCR واستخراج الإطارات إلى بناء Android أصلي؛ معاينة الويب تعرض الواجهة فقط. قد لا يقرأ نموذج ML Kit النص العربي بالكامل.</Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 30, gap: 22 },
  topRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  brandWrap: { flexDirection: "row-reverse", alignItems: "center", gap: 11 },
  brandMark: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  brandCopy: { alignItems: "flex-end", gap: 2 },
  eyebrow: { fontSize: 11, writingDirection: "rtl" },
  brandName: { fontSize: 17, fontWeight: "800", writingDirection: "rtl" },
  themeButton: { width: 42, height: 42, borderWidth: 1, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  hero: { position: "relative", overflow: "hidden", borderWidth: 1, borderRadius: 26, padding: 22, gap: 12 },
  heroOrb: { position: "absolute", width: 150, height: 150, borderRadius: 75, left: -76, top: -63, opacity: 0.55 },
  heroKicker: { fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  heroTitle: { fontSize: 27, lineHeight: 37, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  heroBody: { fontSize: 14, lineHeight: 23, textAlign: "right", writingDirection: "rtl", maxWidth: 340 },
  privacyRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  privacyPill: { flexDirection: "row-reverse", alignItems: "center", gap: 6, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6 },
  privacyText: { fontSize: 11, fontWeight: "700", writingDirection: "rtl" },
  heroFootnote: { fontSize: 11, writingDirection: "rtl" },
  sectionHeader: { flexDirection: "row-reverse", alignItems: "flex-end", justifyContent: "space-between", marginTop: 1 },
  sectionTitleWrap: { gap: 4, alignItems: "flex-end" },
  sectionTitle: { fontSize: 18, fontWeight: "800", writingDirection: "rtl" },
  sectionSubtitle: { fontSize: 12, writingDirection: "rtl" },
  folderTotal: { fontSize: 11, fontWeight: "700", writingDirection: "rtl" },
  stateCard: { minHeight: 190, borderWidth: 1, borderRadius: 22, padding: 22, alignItems: "center", justifyContent: "center", gap: 11 },
  stateIcon: { width: 54, height: 54, borderRadius: 19, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  stateTitle: { fontSize: 16, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  stateBody: { maxWidth: 320, fontSize: 13, lineHeight: 21, textAlign: "center", writingDirection: "rtl" },
  primaryButton: { marginTop: 6, borderRadius: 15, minHeight: 48, paddingHorizontal: 18, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 9 },
  primaryButtonText: { fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  secondaryButton: { borderWidth: 1, borderRadius: 13, paddingHorizontal: 16, paddingVertical: 10 },
  secondaryButtonText: { fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  folderList: { gap: 11 },
  folderCard: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 14 },
  folderInfo: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  folderIcon: { width: 43, height: 43, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  folderCopy: { flex: 1, alignItems: "flex-end", gap: 5 },
  folderName: { maxWidth: "100%", fontSize: 15, fontWeight: "700", writingDirection: "rtl" },
  folderMeta: { fontSize: 12, writingDirection: "rtl" },
  sortButton: { alignSelf: "flex-start", borderRadius: 13, paddingHorizontal: 13, paddingVertical: 9, flexDirection: "row-reverse", alignItems: "center", gap: 7 },
  sortButtonText: { fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  notice: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 9, borderWidth: 1, borderRadius: 16, padding: 12 },
  noticeText: { flex: 1, fontSize: 11, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
});
