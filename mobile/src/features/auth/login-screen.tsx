import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, { Easing, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withTiming, withRepeat } from 'react-native-reanimated';

import { useAppTheme } from '@/context/theme-context';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { KAYA_LOGIN_URL } from '@/features/timetable/kaya-client';
import { useTimetable } from '@/features/timetable/timetable-context';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';
import { strings } from '@/i18n/strings';

export function LoginScreen({ visible, onClose, blurTarget }: { visible: boolean; onClose: () => void; blurTarget?: RefObject<ComponentRef<typeof View> | null> }) {
  const { colors, isDark, reduceTransparency } = useAppTheme();
  const blurEnabled = hasNativeBlurSupport() && !reduceTransparency;
  const reducedMotion = useReducedMotionPreference();
  const reduceMotionMode = reducedMotion ? ReduceMotion.Always : ReduceMotion.System;
  const { login, syncing } = useTimetable();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(visible);
  const passwordInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const progress = useSharedValue(visible ? 1 : 0);
  const shake = useSharedValue(0);

  const handleLogin = async () => {
    if (syncing) return;
    setError(null);
    try { await login(username, password); }
    catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : strings.login.failed);
      // Shake the inputs so the user knows something went wrong.
      // Reset to 0 first so the animation restarts on every error, not just the first.
      shake.value = 0;
      if (!reducedMotion) {
        shake.value = withRepeat(
          withTiming(12, { duration: 60, easing: Easing.out(Easing.cubic) }),
          3,
          true,
        );
      }
    }
  };

  const handleForgotPassword = async () => {
    try {
      await Linking.openURL('https://kaya.cse.kiit.ac.in/login/password_reset/');
    } catch {
      // Fall back to the login page if the reset URL cannot be opened.
      await Linking.openURL(KAYA_LOGIN_URL).catch(() => {});
    }
  };

  const handleUsernameChange = (value: string) => {
    setUsername(value);
    if (error) setError(null);
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (error) setError(null);
  };

  useEffect(() => {
    if (visible) {
      // Keep the login sheet mounted while its exit animation runs.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true);
      progress.value = 0;
      requestAnimationFrame(() => {
        progress.value = withTiming(1, {
          duration: 320,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          reduceMotion: reduceMotionMode,
        });
      });
    } else if (mounted) {
      progress.value = withTiming(0, {
        duration: 240,
        easing: Easing.bezier(0.4, 0, 1, 1),
        reduceMotion: reduceMotionMode,
      }, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [visible, mounted, progress, reduceMotionMode]);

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
    <Animated.View accessibilityViewIsModal style={styles.modalRoot}>
      <Animated.View style={[StyleSheet.absoluteFill, overlayStyle]}>
        {blurEnabled && (
          <BlurView intensity={50} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        )}
        <View
          style={[
            styles.modalTint,
            {
              backgroundColor: blurEnabled
                ? isDark
                  ? 'rgba(0, 0, 0, 0.34)'
                  : 'rgba(255, 255, 255, 0.28)'
                : isDark
                  ? 'rgba(0, 0, 0, 0.72)'
                  : 'rgba(233, 238, 247, 0.82)',
            },
          ]}
        />
      </Animated.View>
      <Pressable
        style={styles.modalDismiss}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={strings.login.closeA11y}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalCenter}
        pointerEvents="box-none">
        <Animated.View style={[styles.screen, { backgroundColor: colors.background, borderColor: colors.border }, cardStyle]}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}>
            <Text style={[styles.kicker, { color: colors.selectedPill }]}>{strings.login.kicker}</Text>
            <Text style={[styles.subtitle, { color: colors.secondaryText }]}>{strings.login.subtitle}</Text>
            <View style={styles.form}>
              <View style={styles.labelWrap}>
                <Text style={[styles.label, { color: colors.secondaryText }]}>{strings.login.usernameLabel}</Text>
              </View>
              <Animated.View
                style={[
                  styles.inputContainer,
                  {
                    transform: [{ translateX: shake }],
                    borderColor: error ? (isDark ? '#FCA5A5' : '#B42323') : colors.border,
                  },
                ]}>
                <TextInput
                  accessibilityLabel={strings.login.usernameA11y}
                  value={username}
                  onChangeText={handleUsernameChange}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                  placeholder={strings.login.usernamePlaceholder}
                  placeholderTextColor={colors.mutedText}
                  style={[styles.input, { color: colors.text, borderColor: 'transparent' }]}
                />
              </Animated.View>
              <View style={styles.labelWrap}>
                <Text style={[styles.label, { color: colors.secondaryText }]}>{strings.login.passwordLabel}</Text>
              </View>
              <Animated.View
                style={[
                  styles.inputContainer,
                  {
                    transform: [{ translateX: shake }],
                    borderColor: error ? (isDark ? '#FCA5A5' : '#B42323') : colors.border,
                  },
                ]}>
                <View style={styles.passwordWrap}>
                  <TextInput
                    ref={passwordInputRef}
                    accessibilityLabel={strings.login.passwordA11y}
                    value={password}
                    onChangeText={handlePasswordChange}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="done"
                    submitBehavior="blurAndSubmit"
                    onSubmitEditing={handleLogin}
                    placeholder={strings.login.passwordPlaceholder}
                    placeholderTextColor={colors.mutedText}
                    style={[styles.input, styles.passwordInput, { color: colors.text, borderColor: 'transparent' }]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((current) => !current)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? strings.login.hidePasswordA11y : strings.login.showPasswordA11y}
                    accessibilityState={{ selected: showPassword }}
                    hitSlop={8}
                    style={styles.passwordToggle}>
                    <Text style={[styles.passwordToggleText, { color: colors.secondaryText }]}>
                      {showPassword ? strings.login.hidePassword : strings.login.showPassword}
                    </Text>
                  </Pressable>
                </View>
              </Animated.View>
              {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: isDark ? '#FCA5A5' : '#B42323' }]}>{error}</Text>}
              <Pressable
                onPress={handleLogin}
                disabled={syncing}
                accessibilityRole="button"
                accessibilityLabel={strings.login.submitA11y}
                accessibilityState={{ busy: syncing, disabled: syncing }}
                style={[styles.button, { backgroundColor: colors.selectedPill, opacity: syncing ? 0.7 : 1 }]}>
                {syncing ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>{strings.login.submit}</Text>}
              </Pressable>
              <Pressable
                onPress={handleForgotPassword}
                disabled={syncing}
                accessibilityRole="button"
                accessibilityLabel={strings.login.forgotPasswordA11y}
                style={styles.forgotPasswordLink}>
                <Text style={[styles.forgotPasswordText, { color: colors.secondaryText }]}>{strings.login.forgotPassword}</Text>
              </Pressable>
              <Text style={[styles.note, { color: colors.mutedText }]}>{strings.login.note}</Text>
            </View>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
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
  labelWrap: { marginBottom: 2 },
  input: { borderRadius: 11, borderWidth: 1, fontSize: 16 },
  inputContainer: { borderRadius: 11, borderWidth: 1, overflow: 'hidden', paddingHorizontal: 13, paddingVertical: 12 },
  passwordWrap: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 68 },
  passwordToggle: { position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8 },
  passwordToggleText: { fontSize: 12.5, fontWeight: '800' },
  error: { fontSize: 13, lineHeight: 18, marginTop: 12 },
  button: { alignItems: 'center', borderRadius: 12, marginTop: 18, minHeight: 48, justifyContent: 'center' },
  buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  forgotPasswordLink: { alignItems: 'center', marginTop: 12 },
  forgotPasswordText: { fontSize: 12, color: '#4F46E5', textDecorationLine: 'underline' },
  note: { fontSize: 12, marginTop: 14, textAlign: 'center' },
});
