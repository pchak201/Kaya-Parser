import { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useAppTheme } from '@/context/theme-context';
import { useTimetable } from '@/features/timetable/timetable-context';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';

export function LoginScreen({ visible, onClose, blurTarget }: { visible: boolean; onClose: () => void; blurTarget?: RefObject<ComponentRef<typeof View> | null> }) {
  const { colors, isDark } = useAppTheme();
  const { login, syncing } = useTimetable();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  const handleLogin = async () => {
    setError(null);
    try { await login(username, password); }
    catch (loginError) { setError(loginError instanceof Error ? loginError.message : 'Login failed.'); }
  };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = 0;
      requestAnimationFrame(() => {
        progress.value = withTiming(1, { duration: 320, easing: Easing.bezier(0.22, 1, 0.36, 1) });
      });
    } else if (mounted) {
      progress.value = withTiming(0, { duration: 240, easing: Easing.bezier(0.4, 0, 1, 1) }, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [visible, mounted, progress]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * 24 },
      { scale: 0.96 + progress.value * 0.04 },
    ],
  }));

  useAndroidBackHandler(mounted, () => {
    if (visible) onClose();
    return true;
  });

  if (!mounted) return null;

  return (
    <Animated.View style={styles.modalRoot}>
      <Animated.View style={[StyleSheet.absoluteFill, overlayStyle]}>
        <BlurView intensity={50} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[styles.modalTint, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.34)' : 'rgba(255, 255, 255, 0.28)' }]} />
      </Animated.View>
      <Pressable style={styles.modalDismiss} onPress={onClose} accessibilityLabel="Close login" />
      <View style={styles.modalCenter} pointerEvents="box-none">
        <Animated.View style={[styles.screen, { backgroundColor: colors.background, borderColor: colors.border }, cardStyle]}>
          <View style={styles.content}>
            <Text style={[styles.kicker, { color: colors.selectedPill }]}>KONNECT</Text>
            <Text style={[styles.subtitle, { color: colors.secondaryText }]}>Sign in to Kaya to view your timetable.</Text>
            <View style={styles.form}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>Username</Text>
              <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="Kaya username" placeholderTextColor={colors.mutedText} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
              <Text style={[styles.label, { color: colors.secondaryText }]}>Password</Text>
              <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Kaya password" placeholderTextColor={colors.mutedText} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
              {!!error && <Text style={styles.error}>{error}</Text>}
              <Pressable onPress={handleLogin} disabled={syncing} style={[styles.button, { backgroundColor: colors.selectedPill, opacity: syncing ? 0.7 : 1 }]}>
                {syncing ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Log in and sync</Text>}
              </Pressable>
              <Text style={[styles.note, { color: colors.mutedText }]}>Your password is stored securely on this device.</Text>
            </View>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  modalRoot: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 20 },
  modalTint: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  modalDismiss: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  modalCenter: { flex: 1, justifyContent: 'center', padding: 18 },
  screen: { borderRadius: 28, borderWidth: 1, maxHeight: '92%', overflow: 'hidden' },
  content: { padding: 24 },
  kicker: { fontSize: 14, fontWeight: '900', letterSpacing: 2.4, textAlign: 'left' },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 7 },
  form: { marginTop: 18 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 7, marginTop: 6 },
  input: { borderRadius: 11, borderWidth: 1, fontSize: 16, paddingHorizontal: 13, paddingVertical: 12 },
  error: { color: '#d14343', fontSize: 13, marginTop: 12 },
  button: { alignItems: 'center', borderRadius: 12, marginTop: 18, minHeight: 48, justifyContent: 'center' },
  buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  note: { fontSize: 12, marginTop: 14, textAlign: 'center' },
});
