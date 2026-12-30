import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { markHistoryMoveConfirmed, markHistoryUndone, readSortHistory } from "@/lib/videoOrganizer/history";
import { resolvePendingVideoMove, undoMovedVideo } from "@/lib/videoOrganizer/media";
import { getAppPalette } from "@/lib/videoOrganizer/ui";
import type { MovedVideo, SortHistoryEntry } from "@/lib/videoOrganizer/types";
import { useThemeContext } from "@/lib/theme-provider";

export default function HistoryScreen() {
  const { colorScheme } = useThemeContext();
  const colors = getAppPalette(colorScheme === "dark");
  const [history, setHistory] = useState<SortHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [undoing, setUndoing] = useState("");
  const [resolvingPending, setResolvingPending] = useState("");
  const [message, setMessage] = useState("");
  const [historyError, setHistoryError] = useState("");
  const undoActiveRef = useRef(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setHistory(await readSortHistory());
      setHistoryError("");
    } catch {
      setHistoryError("تعذر قراءة السجل المحلي؛ لم نعرضه كسجل فارغ ولم نعدّل بياناته.");
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const undoEntry = async (entry: SortHistoryEntry) => {
    if (undoActiveRef.current) return;
    const confirmedMoves = entry.moved.filter((move) => move.state !== "pending");
    if (confirmedMoves.length === 0) return;
    undoActiveRef.current = true;
    setUndoing(entry.id);
    setMessage("");
    try {
      const remainingMoved: MovedVideo[] = entry.moved.filter((move) => move.state === "pending");
      for (const moved of [...confirmedMoves].reverse()) {
        try {
          await undoMovedVideo(moved);
        } catch {
          remainingMoved.push(moved);
        }
      }
      await markHistoryUndone(entry.id, remainingMoved);
      const remainingConfirmedCount = remainingMoved.filter((move) => move.state !== "pending").length;
      const restoredCount = confirmedMoves.length - remainingConfirmedCount;
      const unresolvedCount = remainingMoved.filter((move) => move.state === "pending").length;
      setMessage(remainingMoved.length === 0
        ? `أُعيدت ${restoredCount.toLocaleString("ar")} فيديو إلى مواقعها الأصلية.`
        : `أُعيد ${restoredCount.toLocaleString("ar")} فيديو؛ بقيت ${remainingConfirmedCount.toLocaleString("ar")} حركات مؤكدة لتعذّر استرجاعها${unresolvedCount ? `، وهناك ${unresolvedCount.toLocaleString("ar")} نوايا نقل غير محسومة محفوظة دون محاولة التراجع عنها` : ""}.`);
      await refresh();
    } catch {
      setMessage("تعذّر حفظ نتيجة التراجع. لم تُحذف أي ملفات يدوياً؛ تحقق من مكتبة الوسائط ثم أعد المحاولة.");
    } finally {
      undoActiveRef.current = false;
      setUndoing("");
    }
  };

  const resolvePending = async (entry: SortHistoryEntry, move: MovedVideo) => {
    if (undoActiveRef.current || move.state !== "pending") return;
    undoActiveRef.current = true;
    const actionId = `${entry.id}:${move.videoId}`;
    setResolvingPending(actionId);
    setMessage("");
    try {
      await resolvePendingVideoMove(move);
      await markHistoryMoveConfirmed(entry.id, move.videoId);
      setMessage(`تم التحقق من حركة «${move.filename}». يمكنك التراجع عنها الآن من السجل.`);
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : "تعذر التحقق من الحالة الحالية.";
      setMessage(`تعذر حسم نية «${move.filename}»: ${detail} بقيت النية محفوظة في السجل، ولم يُحذف أي فيديو.`);
    } finally {
      await refresh();
      undoActiveRef.current = false;
      setResolvingPending("");
    }
  };

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={[styles.content, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          <Text style={[styles.kicker, { color: colors.primary }]}>كل شيء محفوظ على الجهاز</Text>
          <Text style={[styles.title, { color: colors.text }]}>السجل والإحصائيات</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>يمكنك مراجعة آخر عمليات الفرز والتراجع عن النقل.</Text>
        </View>
        {message ? <Text style={[styles.message, { color: colors.primary }]}>{message}</Text> : null}
        {loading ? (
          <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border }]}><ActivityIndicator color={colors.primary} /></View>
        ) : historyError ? (
          <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MaterialCommunityIcons name="alert-circle-outline" size={25} color={colors.danger} />
            <Text style={[styles.emptyBody, { color: colors.danger }]}>{historyError}</Text>
          </View>
        ) : history.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="history" size={26} color={colors.primary} /></View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>لا يوجد سجل بعد</Text>
            <Text style={[styles.emptyBody, { color: colors.muted }]}>بعد فرز مجلد فيديو، ستظهر هنا النتائج وخيار التراجع.</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {history.map((entry) => {
              const movedCount = entry.moved.filter((move) => move.state !== "pending").length;
              const pendingCount = entry.moved.filter((move) => move.state === "pending").length;
              const categorySummary = Object.entries(entry.categories).filter(([, count]) => Boolean(count)).map(([name, count]) => `${name} ${Number(count).toLocaleString("ar")}`).join(" · ");
              return (
                <View key={entry.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={styles.cardTop}>
                    <View style={[styles.folderIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="folder-check-outline" size={21} color={colors.primary} /></View>
                    <View style={styles.cardText}>
                      <Text numberOfLines={1} style={[styles.folderName, { color: colors.text }]}>{entry.folderName}</Text>
                      <Text style={[styles.date, { color: colors.muted }]}>{new Date(entry.startedAt).toLocaleString("ar")}</Text>
                    </View>
                    <Text style={[styles.count, { color: colors.primary }]}>{entry.processed.toLocaleString("ar")}</Text>
                  </View>
                  <View style={[styles.divider, { backgroundColor: colors.border }]} />
                  <Text style={[styles.detail, { color: colors.muted }]}>تمت معالجة {entry.processed.toLocaleString("ar")} فيديو{entry.cancelled ? " · أُوقفت العملية" : ""}</Text>
                  <Text style={[styles.detail, { color: colors.muted }]}>{categorySummary || "لم يُنقل أي فيديو"}</Text>
                  {pendingCount > 0 && <Text style={[styles.detail, { color: colors.danger }]}>{pendingCount.toLocaleString("ar")} نوايا نقل غير محسومة. افحص كل فيديو لمصالحة الحركة أو إعادة المحاولة؛ لن يُنقل أي أصل ما لم يطابق المعرّف والحجم والمسار المسجلين.</Text>}
                  {entry.moved.filter((move) => move.state === "pending").map((move) => {
                    const actionId = `${entry.id}:${move.videoId}`;
                    return (
                      <View key={actionId} style={[styles.pendingCard, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
                        <Text numberOfLines={2} style={[styles.detail, { color: colors.text }]}>{move.filename}</Text>
                        <Pressable
                          disabled={Boolean(undoing) || Boolean(resolvingPending)}
                          onPress={() => void resolvePending(entry, move)}
                          style={[styles.undoButton, { borderColor: colors.border, opacity: resolvingPending === actionId ? 0.6 : 1 }]}
                        >
                          {resolvingPending === actionId ? <ActivityIndicator size="small" color={colors.primary} /> : <MaterialCommunityIcons name="shield-check-outline" size={17} color={colors.primary} />}
                          <Text style={[styles.undoText, { color: colors.primary }]}>{resolvingPending === actionId ? "جارٍ التحقق..." : "تحقق من الحركة أو أعد المحاولة"}</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                  {movedCount > 0 && (
                    <Pressable disabled={Boolean(undoing) || Boolean(resolvingPending)} onPress={() => void undoEntry(entry)} style={[styles.undoButton, { borderColor: colors.border, opacity: undoing === entry.id || resolvingPending ? 0.6 : 1 }]}>
                      {undoing === entry.id ? <ActivityIndicator size="small" color={colors.primary} /> : <MaterialCommunityIcons name="undo-variant" size={17} color={colors.primary} />}
                      <Text style={[styles.undoText, { color: colors.primary }]}>{undoing === entry.id ? "جارٍ التراجع..." : `تراجع عن نقل ${movedCount.toLocaleString("ar")} فيديو`}</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}
        <View style={[styles.privacy, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="database-lock-outline" size={17} color={colors.primary} />
          <Text style={[styles.privacyText, { color: colors.muted }]}>السجل محلي على هذا الجهاز، ولا يُرسل إلى أي خادم.</Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32, gap: 18 },
  header: { alignItems: "flex-end", gap: 8 },
  kicker: { fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  title: { fontSize: 25, fontWeight: "800", writingDirection: "rtl" },
  subtitle: { maxWidth: 340, fontSize: 13, lineHeight: 21, textAlign: "right", writingDirection: "rtl" },
  message: { fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  empty: { minHeight: 210, borderWidth: 1, borderRadius: 23, alignItems: "center", justifyContent: "center", padding: 22, gap: 10 },
  emptyIcon: { width: 54, height: 54, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 16, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  emptyBody: { maxWidth: 310, fontSize: 13, lineHeight: 20, textAlign: "center", writingDirection: "rtl" },
  list: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 20, padding: 15, gap: 12 },
  cardTop: { flexDirection: "row-reverse", alignItems: "center", gap: 11 },
  pendingCard: { borderWidth: 1, borderRadius: 14, padding: 10, gap: 6 },
  folderIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cardText: { flex: 1, alignItems: "flex-end", gap: 4 },
  folderName: { maxWidth: "100%", fontSize: 14, fontWeight: "700", writingDirection: "rtl" },
  date: { fontSize: 10, writingDirection: "rtl" },
  count: { fontSize: 18, fontWeight: "800" },
  divider: { height: 1 },
  detail: { fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  undoButton: { alignSelf: "flex-start", flexDirection: "row-reverse", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 13, borderWidth: 1, marginTop: 2 },
  undoText: { fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  privacy: { flexDirection: "row-reverse", alignItems: "center", gap: 9, borderWidth: 1, borderRadius: 15, padding: 12, marginTop: 4 },
  privacyText: { flex: 1, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
});
