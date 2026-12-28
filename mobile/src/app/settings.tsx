import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeMode, useAppTheme } from '@/context/theme-context';

const MODES: { value: ThemeMode; label: string; description: string }[] = [
  { value: 'light', label: 'Light', description: 'Crisp, bright surface for daytime' },
  { value: 'dark', label: 'Dark', description: 'Low-glare palette for night reading' },
  { value: 'system', label: 'System', description: 'Automatically match device theme' },
];

/** Crisp geometric chevron back arrow */
function ChevronLeft({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 9,
        height: 9,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        transform: [{ rotate: '45deg' }, { translateX: 1.5 }],
      }}
    />
  );
}

/** Tiny preview swatch for each theme mode */
function ThemeSwatch({ mode, borderColor }: { mode: ThemeMode; borderColor: string }) {
  if (mode === 'light') {
    return (
      <View style={[swatchStyles.circle, { backgroundColor: '#F5F6FA', borderColor }]} />
    );
  }
  if (mode === 'dark') {
    return (
      <View style={[swatchStyles.circle, { backgroundColor: '#0D0E14', borderColor }]} />
    );
  }
  return (
    <View style={[swatchStyles.circle, { borderColor, overflow: 'hidden', flexDirection: 'row' }]}>
      <View style={{ flex: 1, backgroundColor: '#F5F6FA' }} />
      <View style={{ flex: 1, backgroundColor: '#0D0E14' }} />
    </View>
  );
}

const swatchStyles = StyleSheet.create({
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    marginRight: 14,
  },
});

export default function SettingsScreen() {
  const { mode, setMode, colors } = useAppTheme();
  const { width: screenWidth } = useWindowDimensions();

  const translateX = useSharedValue(screenWidth);
  const isClosing = useSharedValue(false);

  // Smooth spring entrance keeping Home fully mounted underneath
  useEffect(() => {
    translateX.value = withTiming(0, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
  }, [translateX]);

  const finishClose = useCallback(() => {
    router.back();
  }, []);

  const handleClose = useCallback(() => {
    if (isClosing.value) return;
    isClosing.value = true;
    translateX.value = withTiming(
      screenWidth,
      { duration: 200, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(finishClose)();
      }
    );
  }, [isClosing, translateX, screenWidth, finishClose]);

  const swipeBackGesture = Gesture.Pan()
    .activeOffsetX([10, 1000])
    .failOffsetY([-18, 18])
    .onUpdate((event) => {
      if (isClosing.value) return;
      translateX.value = Math.max(0, event.translationX);
    })
    .onEnd((event) => {
      if (isClosing.value) return;
      const shouldClose = event.translationX > screenWidth * 0.25 || event.velocityX > 700;

      if (shouldClose) {
        isClosing.value = true;
        translateX.value = withTiming(
          screenWidth,
          { duration: 180, easing: Easing.out(Easing.cubic) },
          (finished) => {
            if (finished) runOnJS(finishClose)();
          }
        );
      } else {
        translateX.value = withSpring(0, { damping: 24, stiffness: 320, mass: 0.7 });
      }
    });

  const backdropStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [0, screenWidth],
      [0.32, 0],
      Extrapolation.CLAMP
    );
    return { opacity };
  });

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View style={styles.root}>
      {/* Smooth scrim over Home so there's never a white flash or vanishing screen */}
      <Animated.View style={[styles.backdrop, backdropStyle]} pointerEvents="none" />

      <GestureDetector gesture={swipeBackGesture}>
        <Animated.View
          style={[
            styles.panel,
            { backgroundColor: colors.background },
            panelStyle,
          ]}>
          <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
            <View style={styles.container}>
              <View style={styles.header}>
                <Pressable
                  onPress={handleClose}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  style={({ pressed }) => [
                    styles.backButton,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}>
                  <ChevronLeft color={colors.text} />
                </Pressable>
                <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
                <View style={styles.headerSpacer} />
              </View>

              <Text style={[styles.sectionLabel, { color: colors.secondaryText }]}>
                APPEARANCE
              </Text>
              <View
                style={[
                  styles.section,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}>
                {MODES.map((item, index) => {
                  const isSelected = mode === item.value;

                  return (
                    <Pressable
                      key={item.value}
                      onPress={() => {
                        if (mode !== item.value && Platform.OS !== 'web') {
                          Haptics.selectionAsync().catch(() => {});
                        }
                        setMode(item.value);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                      style={({ pressed }) => [
                        styles.option,
                        index !== MODES.length - 1 && [
                          styles.optionBorder,
                          { borderBottomColor: colors.border },
                        ],
                        pressed && { backgroundColor: colors.surfaceMuted },
                      ]}>
                      <ThemeSwatch mode={item.value} borderColor={colors.border} />
                      <View style={styles.optionCopy}>
                        <Text style={[styles.optionTitle, { color: colors.text }]}>
                          {item.label}
                        </Text>
                        <Text style={[styles.optionDescription, { color: colors.secondaryText }]}>
                          {item.description}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.radio,
                          { borderColor: isSelected ? colors.selectedPill : colors.mutedText },
                        ]}>
                        {isSelected && (
                          <View
                            style={[styles.radioDot, { backgroundColor: colors.selectedPill }]}
                          />
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.footerText, { color: colors.mutedText }]}>
                Swipe right anywhere to go back
              </Text>
              <Text style={[styles.versionText, { color: colors.mutedText }]}>
                Timetable · v1.0
              </Text>
            </View>
          </SafeAreaView>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  panel: {
    flex: 1,
    shadowColor: '#000000',
    shadowOffset: { width: -6, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 16,
  },
  screen: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSpacer: {
    width: 40,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 9,
    marginLeft: 4,
  },
  section: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  optionBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionCopy: {
    flex: 1,
    paddingRight: 12,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  optionDescription: {
    fontSize: 12.5,
    marginTop: 2,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  footerText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 28,
  },
  versionText: {
    fontSize: 11.5,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 6,
    opacity: 0.7,
  },
});
