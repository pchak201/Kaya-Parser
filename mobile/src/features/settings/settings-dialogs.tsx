import { BlurView } from 'expo-blur';
import { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import type { AppColors } from '@/context/theme-context';
import { useTimetable } from '@/features/timetable/timetable-context';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';

type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

const DIALOG_SPRING = { damping: 20, stiffness: 240, mass: 0.85 };

/**
 * Mounts the dialog while visible (to keep the exit animation running) and drives a
 * 0..1 shared value. The enter animation starts only after the dialog has mounted, so
 * it reliably plays instead of snapping straight to its final state.
 */
function useDialogTransition(visible: boolean) {
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) setMounted(true);
  }, [visible]);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      progress.value = withSpring(1, DIALOG_SPRING);
    } else {
      progress.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [visible, mounted, progress]);

  return { mounted, progress };
}

export function PrivacyDialog({
  visible,
  onClose,
  blurTarget,
  colors,
  isDark,
}: {
  visible: boolean;
  onClose: () => void;
  blurTarget?: BlurTarget;
  colors: AppColors;
  isDark: boolean;
}) {
  const { mounted, progress } = useDialogTransition(visible);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, progress.value)) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, progress.value)),
    transform: [
      { translateY: (1 - progress.value) * 18 },
      { scale: 0.97 + progress.value * 0.03 },
    ],
  }));

  useAndroidBackHandler(mounted, () => {
    if (visible) onClose();
    return true;
  });

  if (!mounted) return null;

  return (
    <Animated.View style={[styles.privacyOverlay, overlayStyle]}>
      <BlurView intensity={35} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[styles.logoutTint, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(255, 255, 255, 0.32)' }]} />
      <Pressable style={styles.logoutDismiss} onPress={onClose} accessibilityLabel="Close privacy information" />
      <View style={styles.logoutCenter} pointerEvents="box-none">
        <Animated.View style={[styles.privacyCard, { backgroundColor: colors.card, borderColor: colors.border }, cardStyle]}>
          <Text style={[styles.privacyEyebrow, { color: colors.accentText }]}>KONNECT · PRIVACY</Text>
          <Text style={[styles.logoutTitle, { color: colors.text }]}>Your data stays with you.</Text>
          <Text style={[styles.privacyBody, { color: colors.secondaryText }]}>
            Your Kaya username and password are stored in the device’s secure storage. Timetable data and personal classes are cached locally so Konnect can work offline.
          </Text>
          <Text style={[styles.privacyBody, { color: colors.secondaryText }]}>
            Konnect sends your credentials directly to Kaya when you sync. It does not use a separate backend, sell your data, or share it with third parties.
          </Text>
          <Text style={[styles.privacyBody, { color: colors.secondaryText }]}>
            Logging out removes your saved credentials, cached timetable, personal classes, reminders, and Kaya session cookies from the device.
          </Text>
          <Pressable onPress={onClose} style={[styles.privacyCloseButton, { backgroundColor: colors.selectedPill }]} accessibilityRole="button">
            <Text style={styles.primaryButtonText}>Done</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export function LogoutConfirmDialog({
  visible,
  onCancel,
  onConfirm,
  blurTarget,
  colors,
  isDark,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  blurTarget?: BlurTarget;
  colors: AppColors;
  isDark: boolean;
}) {
  const { mounted, progress } = useDialogTransition(visible);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, progress.value)) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.45], [0, 1], 'clamp'),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [30, 0]) },
      { scale: interpolate(progress.value, [0, 1], [0.9, 1]) },
    ],
  }));

  useAndroidBackHandler(mounted, () => {
    if (visible) onCancel();
    return true;
  });

  if (!mounted) return null;

  // Android's real blur is only available from Android 12 (API 31); fall back to a solid card below that.
  const glassSupported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(255, 255, 255, 0.7)'
    : colors.border;

  return (
    <Animated.View style={[styles.logoutOverlay, overlayStyle]}>
      <BlurView intensity={40} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <View style={[styles.logoutTint, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.34)' : 'rgba(255, 255, 255, 0.28)' }]} />
      <Pressable style={styles.logoutDismiss} onPress={onCancel} accessibilityLabel="Cancel logout" />
      <View style={styles.logoutCenter} pointerEvents="box-none">
        <Animated.View style={[styles.logoutCardShadow, cardStyle]}>
          <View style={[styles.logoutCard, { borderColor: glassBorder }]}>
            <BlurView
              intensity={70}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={blurTarget}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: glassSupported
                    ? isDark
                      ? 'rgba(23, 25, 35, 0.5)'
                      : 'rgba(255, 255, 255, 0.52)'
                    : colors.background,
                },
              ]}
            />
            <View style={styles.logoutCardContent}>
              <Text style={[styles.logoutTitle, { color: colors.text }]}>Log out?</Text>
              <Text style={[styles.logoutMessage, { color: colors.secondaryText }]}>You can sign in again whenever you want to view your timetable.</Text>
              <View style={styles.logoutActions}>
                <Pressable
                  onPress={onCancel}
                  style={[
                    styles.logoutAction,
                    {
                      backgroundColor: glassSupported
                        ? isDark
                          ? 'rgba(255, 255, 255, 0.1)'
                          : 'rgba(255, 255, 255, 0.5)'
                        : colors.surfaceMuted,
                      borderColor: glassBorder,
                      borderWidth: glassSupported ? 1 : 0,
                    },
                  ]}>
                  <Text style={[styles.logoutActionText, { color: colors.text }]}>Cancel</Text>
                </Pressable>
                <Pressable onPress={onConfirm} style={[styles.logoutAction, { backgroundColor: '#C53B3B' }]}>
                  <Text style={[styles.logoutActionText, { color: '#FFFFFF' }]}>Log out</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export function ImportClassesDialog({
  visible,
  onClose,
  onImported,
  colors,
}: {
  visible: boolean;
  onClose: () => void;
  onImported: () => void;
  colors: AppColors;
}) {
  const { importCustomClasses } = useTimetable();
  const [importText, setImportText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setImportText('');
    setError(null);
    onClose();
  };

  useAndroidBackHandler(visible, () => {
    handleClose();
    return true;
  });

  if (!visible) return null;

  const handleImport = async () => {
    setError(null);
    try {
      await importCustomClasses(importText);
      setImportText('');
      onImported();
      onClose();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Could not import personal classes.');
    }
  };

  return (
    <View style={[styles.importOverlay, { backgroundColor: colors.background }]}>
      <Text style={[styles.importTitle, { color: colors.text }]}>Import personal classes</Text>
      <Text style={[styles.importDescription, { color: colors.secondaryText }]}>Paste a Konnect personal-classes JSON export below.</Text>
      <TextInput
        value={importText}
        onChangeText={setImportText}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Paste JSON here"
        placeholderTextColor={colors.mutedText}
        style={[styles.importInput, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
      />
      {!!error && <Text style={styles.importError}>{error}</Text>}
      <View style={styles.importActions}>
        <Pressable onPress={handleClose} style={[styles.logoutAction, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.logoutActionText, { color: colors.text }]}>Cancel</Text>
        </Pressable>
        <Pressable onPress={handleImport} style={[styles.logoutAction, { backgroundColor: colors.selectedPill }]}>
          <Text style={[styles.logoutActionText, { color: '#FFFFFF' }]}>Import</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logoutOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 20 },
  logoutTint: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  logoutDismiss: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  logoutCenter: { flex: 1, justifyContent: 'center', padding: 20 },
  logoutCardShadow: { borderRadius: 26, shadowColor: '#000000', shadowOpacity: 0.24, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  logoutCard: { borderRadius: 26, borderWidth: 1, overflow: 'hidden' },
  logoutCardContent: { padding: 22 },
  logoutTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  logoutMessage: { fontSize: 14, lineHeight: 20, marginTop: 8 },
  logoutActions: { flexDirection: 'row', gap: 9, marginTop: 22 },
  logoutAction: { alignItems: 'center', borderRadius: 12, flex: 1, minHeight: 46, justifyContent: 'center' },
  logoutActionText: { fontSize: 14, fontWeight: '800' },
  privacyOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 25 },
  privacyCard: { borderRadius: 26, borderWidth: 1, padding: 22, shadowColor: '#000000', shadowOpacity: 0.22, shadowRadius: 24, elevation: 12 },
  privacyEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  privacyBody: { fontSize: 14, lineHeight: 21, marginTop: 13 },
  privacyCloseButton: { alignItems: 'center', borderRadius: 12, marginTop: 22, minHeight: 48, justifyContent: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  importOverlay: { bottom: 0, left: 0, padding: 20, position: 'absolute', right: 0, top: 0, zIndex: 30 },
  importTitle: { fontSize: 24, fontWeight: '800', marginTop: 30 },
  importDescription: { fontSize: 13, lineHeight: 19, marginTop: 7 },
  importInput: { borderRadius: 13, borderWidth: 1, flex: 1, fontSize: 13, marginTop: 18, padding: 13, textAlignVertical: 'top' },
  importError: { color: '#d14343', fontSize: 12, lineHeight: 17, marginTop: 8 },
  importActions: { flexDirection: 'row', gap: 9, marginBottom: 20, marginTop: 14 },
});
