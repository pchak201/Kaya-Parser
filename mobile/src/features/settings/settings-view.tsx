import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { BlurTargetView, BlurView } from 'expo-blur';
import React, { useRef, useState, type ComponentRef } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet } from 'react-native';

import { ThemePressable as Pressable, ThemeText as Text, ThemeView as View } from '@/components/theme-transition';
import { useAppTheme } from '@/context/theme-context';
import { FrostedBackdrop } from '@/features/settings/frosted-backdrop';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { AnimatedToggle, ReminderTimingPanel } from '@/features/settings/reminder-controls';
import { LogoutConfirmDialog, PrivacyDialog } from '@/features/settings/settings-dialogs';
import { ThemeDropdown } from '@/features/settings/theme-dropdown';
import { exportClassesToCalendar } from '@/features/settings/calendar-export';
import { useTimetable } from '@/features/timetable/timetable-context';
import { formatLastSynced, formatLastSyncedTimestamp } from '@/features/timetable/time-utils';
import { strings } from '@/i18n/strings';

const APP_VERSION = Constants.expoConfig?.version ?? '0.1.0';

export type StudentProfile = {
  student_name?: string;
  email?: string;
  roll_number?: string;
  section?: string;
  semester?: string;
  academic_session?: string;
  year?: string;
  term?: string;
  timetable_published?: string;
  last_updated?: string;
};

function formatSemester(value?: string) {
  const number = Number(value);
  if (!value || !Number.isInteger(number)) return value;
  return strings.settings.profile.semesterOrdinal(number);
}

/** Frosted-glass logout button: neutral blurred sheen behind a translucent glass tint. */
function GlassLogoutButton({
  onPress,
  colors,
  isDark,
}: {
  onPress: () => void;
  colors: ReturnType<typeof useAppTheme>['colors'];
  isDark: boolean;
}) {
  const glassTarget = useRef<ComponentRef<typeof View>>(null);
  const { reduceTransparency } = useAppTheme();
  // Android's native blur needs API 31+; older devices, Reduce Motion, and
  // "Reduce transparency" fall back to a solid card.
  const glassSupported = hasNativeBlurSupport() && !reduceTransparency;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(91, 105, 136, 0.3)'
    : colors.border;

  return (
    <View style={[styles.logoutButtonShadow, { shadowColor: colors.shadow }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={strings.settings.logout.buttonA11y}
        style={({ pressed }) => [
          styles.logoutButton,
          {
            borderColor: glassBorder,
            opacity: pressed ? 0.78 : 1,
          },
        ]}>
        {glassSupported ? (
          <>
            <BlurTargetView ref={glassTarget} style={StyleSheet.absoluteFill}>
              <View
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: isDark ? '#151722' : '#E4E9F5' },
                ]}
              />
              <View
                style={[
                  styles.logoutGlassShape,
                  {
                    top: -64,
                    left: -16,
                    backgroundColor: isDark ? '#2C3149' : '#FFFFFF',
                  },
                ]}
              />
              <View
                style={[
                  styles.logoutGlassShape,
                  {
                    bottom: -72,
                    right: -10,
                    backgroundColor: isDark ? '#0D0E15' : '#C8D2E6',
                  },
                ]}
              />
            </BlurTargetView>
            <BlurView
              intensity={38}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={glassTarget}
              tint="default"
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: isDark
                    ? 'rgba(15, 17, 26, 0.46)'
                    : 'rgba(255, 255, 255, 0.48)',
                },
              ]}
            />
          </>
        ) : (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }]}
          />
        )}
        <Text style={[styles.logoutText, { color: isDark ? '#F87171' : '#C53B3B' }]}>{strings.settings.logout.button}</Text>
      </Pressable>
    </View>
  );
}

export function SettingsView({ profile, active = true }: { profile: StudentProfile; active?: boolean }) {
  const { colors, isDark, reduceTransparencyPreference, setReduceTransparencyPreference } = useAppTheme();
  const {
    hasCredentials,
    error,
    syncStatus,
    syncing,
    needsLogin,
    remindersEnabled,
    reminderMinutes,
    notificationPermissionDenied,
    setRemindersEnabled,
    setReminderMinutes,
    logout,
    showLogin,
    refresh,
    classes,
    clearCustomClasses,
  } = useTimetable();
  const [reminderMessage, setReminderMessage] = useState('');
  const [notificationSettingsNeeded, setNotificationSettingsNeeded] = useState(false);
  const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const settingsBlurTarget = useRef<ComponentRef<typeof View>>(null);

  const handleReminderToggle = () => {
    if (!hasCredentials) {
      setNotificationSettingsNeeded(false);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setReminderMessage(strings.settings.reminders.loginRequired);
      return;
    }
    const enabling = !remindersEnabled;
    setReminderMessage('');
    setNotificationSettingsNeeded(false);
    setRemindersEnabled(enabling).catch((reminderError) => {
      const message = reminderError instanceof Error ? reminderError.message : strings.settings.reminders.enableFailed;
      setReminderMessage(message);
      setNotificationSettingsNeeded(enabling && /notifications are disabled/i.test(message));
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    });
  };

  const handleOpenNotificationSettings = () => {
    Linking.openSettings().catch(() => {});
  };

  const handleRefresh = () => {
    refresh().catch(() => {});
  };

  const handleSelectReminderMinutes = (minutes: 5 | 10 | 15) => {
    if (minutes === reminderMinutes) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setReminderMinutes(minutes).catch((reminderError) => {
      setReminderMessage(reminderError instanceof Error ? reminderError.message : strings.settings.reminders.updateTimingFailed);
    });
  };

  const handleConfirmLogout = () => {
    setLogoutConfirmVisible(false);
    setTimeout(() => {
      logout().catch(() => {});
    }, 260);
  };

  const handleResetCustomClasses = () => {
    Alert.alert(
      strings.settings.personalClasses.resetTitle,
      strings.settings.personalClasses.resetMessage,
      [
        { text: strings.common.cancel, style: 'cancel' },
        { text: strings.settings.personalClasses.resetConfirm, style: 'destructive', onPress: () => clearCustomClasses() },
      ],
    );
  };

  const handleExportToCalendar = async () => {
    const customClasses = classes.filter((item) => item.is_custom);
    if (customClasses.length === 0) {
      Alert.alert(strings.settings.personalClasses.calendarNoClassesTitle, strings.settings.personalClasses.calendarNoClassesMessage);
      return;
    }
    try {
      const created = await exportClassesToCalendar(customClasses);
      Alert.alert(
        strings.settings.personalClasses.calendarExportedTitle,
        strings.settings.personalClasses.calendarExportedMessage(created),
      );
    } catch {
      Alert.alert(strings.settings.personalClasses.calendarExportFailedTitle, strings.settings.personalClasses.calendarExportFailedMessage);
    }
  };

  const showPermissionWarning = remindersEnabled && notificationPermissionDenied;
  const visibleReminderMessage = hasCredentials
    ? reminderMessage || (showPermissionWarning ? strings.settings.reminders.notificationsDisabled : '')
    : reminderMessage === strings.settings.reminders.loginRequired
      ? reminderMessage
      : '';
  const showOpenSettingsButton = hasCredentials && Platform.OS !== 'web' &&
    (notificationSettingsNeeded || showPermissionWarning);

  const authError = needsLogin && hasCredentials;
  const offline = syncStatus === 'offline';
  const showSyncStatus = authError || offline || !!error;
  const syncStatusTitle = authError
    ? strings.settings.sync.sessionExpiredTitle
    : offline
      ? strings.settings.sync.offlineTitle
      : strings.settings.sync.failedTitle;
  const syncStatusMessage = authError
    ? strings.settings.sync.sessionExpiredMessage
    : offline
      ? strings.settings.sync.offlineMessage(profile.last_updated ? formatLastSynced(profile.last_updated) : '')
      : error || strings.settings.sync.fallbackError;
  const syncStatusPalette = authError || (!offline && !!error)
    ? {
        background: isDark ? 'rgba(239, 68, 68, 0.12)' : '#FDECEC',
        border: isDark ? 'rgba(248, 113, 113, 0.32)' : '#F3C4C4',
        title: isDark ? '#FCA5A5' : '#B42323',
      }
    : {
        background: isDark ? 'rgba(245, 158, 11, 0.12)' : '#FFF7E6',
        border: isDark ? 'rgba(251, 191, 36, 0.3)' : '#F1D9A8',
        title: isDark ? '#FCD34D' : '#9A5B0B',
      };
  const lastSyncedLabel = formatLastSyncedTimestamp(profile.last_updated);

  const profileRows = [
    { label: strings.settings.profile.name, value: profile.student_name || strings.common.missingValue },
    { label: strings.settings.profile.rollNo, value: profile.roll_number || strings.common.missingValue },
    { label: strings.settings.profile.email, value: profile.email || strings.common.missingValue },
    { label: strings.settings.profile.section, value: profile.section || strings.common.missingValue },
    { label: strings.settings.profile.year, value: profile.year || strings.common.missingValue },
    { label: strings.settings.profile.term, value: profile.term || strings.common.missingValue },
    { label: strings.settings.profile.semester, value: formatSemester(profile.semester) || strings.common.missingValue },
    { label: strings.settings.profile.lastSynced, value: lastSyncedLabel },
  ];

  return (
    <View style={styles.settingsRoot}>
      <BlurTargetView ref={settingsBlurTarget} style={styles.settingsTarget}>
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          bounces
          alwaysBounceVertical
          overScrollMode="always"
          removeClippedSubviews>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{strings.settings.title}</Text>
          </View>

          {showSyncStatus && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[
                styles.syncBanner,
                {
                  backgroundColor: syncStatusPalette.background,
                  borderColor: syncStatusPalette.border,
                },
              ]}>
              <View style={styles.syncBannerCopy}>
                <Text style={[styles.syncBannerTitle, { color: syncStatusPalette.title }]}>
                  {syncStatusTitle}
                </Text>
                <Text style={[styles.syncBannerMessage, { color: colors.secondaryText }]}>
                  {syncStatusMessage}
                </Text>
              </View>
              {authError ? (
                <Pressable
                  onPress={showLogin}
                  accessibilityRole="button"
                  accessibilityLabel={strings.settings.sync.signInAgainA11y}
                  style={({ pressed }) => [
                    styles.syncBannerAction,
                    {
                      backgroundColor: colors.selectedPill,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}>
                  <Text style={styles.syncBannerPrimaryActionText}>{strings.settings.sync.signInAgain}</Text>
                </Pressable>
              ) : hasCredentials ? (
                <Pressable
                  onPress={handleRefresh}
                  disabled={syncing}
                  accessibilityRole="button"
                  accessibilityLabel={strings.settings.sync.retryA11y}
                  accessibilityState={{ busy: syncing, disabled: syncing }}
                  style={({ pressed }) => [
                    styles.syncBannerAction,
                    {
                      backgroundColor: colors.accentSoft,
                      borderColor: colors.border,
                      opacity: syncing || pressed ? 0.68 : 1,
                    },
                  ]}>
                  <Text style={[styles.syncBannerActionText, { color: colors.accentText }]}>
                    {syncing ? strings.common.syncing : strings.settings.sync.retry}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}

          {profileRows.length > 0 && (
            <>
              <Text style={[styles.sectionLabel, { color: colors.secondaryText }]}>{strings.settings.sections.profile}</Text>
              <View
                style={[
                  styles.section,
                  styles.profileSection,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    shadowColor: colors.shadow,
                    shadowOpacity: isDark ? 0.24 : 0.04,
                  },
                ]}>
                <FrostedBackdrop isDark={isDark} intensity={20} />
                {profileRows.map((row, index) => (
                  <View
                    key={row.label}
                    style={[
                      styles.profileRow,
                      index !== profileRows.length - 1 && [
                        styles.rowBorder,
                        { borderBottomColor: colors.border },
                      ],
                    ]}>
                    <Text style={[styles.profileLabel, { color: colors.secondaryText }]}>
                      {row.label}
                    </Text>
                    <Text style={[styles.profileValue, { color: colors.text }]}>
                      {row.value}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}

          <Pressable
            onPress={handleReminderToggle}
            accessibilityRole="switch"
            accessibilityLabel={strings.settings.reminders.a11yLabel}
            accessibilityHint={strings.settings.reminders.a11yHint(reminderMinutes)}
            accessibilityState={{ checked: remindersEnabled }}
            style={[styles.reminderRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FrostedBackdrop isDark={isDark} intensity={20} />
            <View style={styles.optionCopy}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>{strings.settings.reminders.title}</Text>
              <Text style={[styles.optionDescription, { color: colors.secondaryText }]}>{strings.settings.reminders.description(reminderMinutes)}</Text>
            </View>
            <AnimatedToggle value={remindersEnabled} colors={colors} />
          </Pressable>
          {!!visibleReminderMessage && (
            <Text style={[styles.reminderMessage, { color: '#d14343' }]}>{visibleReminderMessage}</Text>
          )}
          {showOpenSettingsButton && (
            <Pressable
              onPress={handleOpenNotificationSettings}
              accessibilityRole="button"
              accessibilityLabel={strings.settings.reminders.openSettingsA11y}
              containerStyle={{ alignSelf: 'center' }}
              style={({ pressed }) => [
                styles.openSettingsButton,
                {
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}>
              <Text style={[styles.openSettingsButtonText, { color: colors.accentText }]}>
                {strings.settings.reminders.openSettings}
              </Text>
            </Pressable>
          )}
          <ReminderTimingPanel
            visible={remindersEnabled}
            reminderMinutes={reminderMinutes}
            onSelect={handleSelectReminderMinutes}
            colors={colors}
            isDark={isDark}
          />

          <Text style={[styles.sectionLabel, { color: colors.secondaryText, marginTop: 24 }]}>{strings.settings.sections.appearance}</Text>
          <ThemeDropdown active={active} />
          <Pressable
            onPress={() => setReduceTransparencyPreference(!reduceTransparencyPreference)}
            accessibilityRole="switch"
            accessibilityLabel={strings.settings.reduceTransparency.title}
            accessibilityHint={strings.settings.reduceTransparency.description}
            accessibilityState={{ checked: reduceTransparencyPreference }}
            style={[styles.optionRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FrostedBackdrop isDark={isDark} intensity={20} />
            <View style={styles.optionCopy}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>{strings.settings.reduceTransparency.title}</Text>
              <Text style={[styles.optionDescription, { color: colors.secondaryText }]}>{strings.settings.reduceTransparency.description}</Text>
            </View>
            <AnimatedToggle value={reduceTransparencyPreference} colors={colors} />
          </Pressable>

          {hasCredentials && !needsLogin ? (
            <GlassLogoutButton
              onPress={() => setLogoutConfirmVisible(true)}
              colors={colors}
              isDark={isDark}
            />
          ) : authError ? null : (
            <Pressable onPress={showLogin} accessibilityRole="button" accessibilityLabel={needsLogin ? strings.login.signInAgain : strings.login.logInToKaya} style={[styles.loginButton, { backgroundColor: colors.selectedPill }]}>
              <Text style={styles.loginButtonText}>{needsLogin ? strings.login.signInAgain : strings.login.logInToKaya}</Text>
            </Pressable>
          )}

          {classes.some((item) => item.is_custom) && (
            <Pressable onPress={handleResetCustomClasses} accessibilityRole="button" style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel={strings.settings.personalClasses.resetA11y}>
              <Text style={[styles.resetButtonText, { color: '#C53B3B' }]}>{strings.settings.personalClasses.resetButton}</Text>
            </Pressable>
          )}
          {classes.some((item) => item.is_custom) && (
            <Pressable onPress={handleExportToCalendar} accessibilityRole="button" style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel={strings.settings.personalClasses.calendarExportA11y}>
              <Text style={[styles.resetButtonText, { color: colors.secondaryText }]}>{strings.settings.personalClasses.calendarExportButton}</Text>
            </Pressable>
          )}

          <Text style={[styles.sectionLabel, { color: colors.secondaryText, marginTop: 28 }]}>{strings.settings.sections.about}</Text>
          <View style={[styles.aboutCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FrostedBackdrop isDark={isDark} intensity={20} />
            <Text style={[styles.aboutTitle, { color: colors.text }]}>{strings.settings.about.title}</Text>
            <Text style={[styles.aboutText, { color: colors.secondaryText }]}>{strings.settings.about.body(APP_VERSION)}</Text>
            <Pressable onPress={() => setPrivacyVisible(true)} accessibilityRole="button" accessibilityLabel={strings.settings.about.privacyA11y}>
              <Text style={[styles.privacyLink, { color: colors.accentText }]}>{strings.settings.about.privacyLink}</Text>
            </Pressable>
          </View>

          {!!profile.timetable_published && (
            <Text style={[styles.metaText, { color: colors.mutedText }]}>
              {strings.settings.about.published(profile.timetable_published)}
            </Text>
          )}
        </ScrollView>
      </BlurTargetView>

      <PrivacyDialog
        visible={privacyVisible}
        onClose={() => setPrivacyVisible(false)}
        blurTarget={settingsBlurTarget}
        colors={colors}
        isDark={isDark}
      />
      <LogoutConfirmDialog
        visible={logoutConfirmVisible}
        onCancel={() => setLogoutConfirmVisible(false)}
        onConfirm={handleConfirmLogout}
        blurTarget={settingsBlurTarget}
        colors={colors}
        isDark={isDark}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  settingsRoot: { flex: 1 },
  settingsTarget: { flex: 1 },
  container: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 124,
  },
  header: {
    marginBottom: 26,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 9,
    marginLeft: 4,
  },
  section: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 10,
    elevation: 2,
  },
  profileSection: {
    marginBottom: 22,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 14,
  },
  profileLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  profileValue: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 22,
    letterSpacing: 0.2,
  },

  syncBanner: {
    alignItems: 'flex-start',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  syncBannerCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0 },
  syncBannerTitle: { fontSize: 13, fontWeight: '800', letterSpacing: -0.1 },
  syncBannerMessage: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  syncBannerAction: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  syncBannerActionText: { fontSize: 12, fontWeight: '800' },
  syncBannerPrimaryActionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  optionCopy: { flex: 1, paddingRight: 12 },
  optionTitle: { fontSize: 15, fontWeight: '700', letterSpacing: -0.1 },
  optionDescription: { fontSize: 12.5, marginTop: 2 },
  optionRow: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexDirection: 'row', marginTop: 12, overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 14 },
  reminderRow: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexDirection: 'row', marginTop: 18, overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 14 },
  logoutButtonShadow: { borderRadius: 16, marginTop: 14, shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  logoutButton: { alignItems: 'center', justifyContent: 'center', borderRadius: 16, borderWidth: 1, overflow: 'hidden', minHeight: 52, paddingVertical: 14 },
  logoutGlassShape: { position: 'absolute', width: 140, height: 140, borderRadius: 70 },
  logoutText: { fontSize: 14, fontWeight: '800', letterSpacing: 0.2 },
  loginButton: { alignItems: 'center', borderRadius: 13, marginTop: 10, minHeight: 48, justifyContent: 'center' },
  loginButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  resetButton: { alignItems: 'center', borderRadius: 13, borderWidth: 1, marginTop: 12, minHeight: 44, justifyContent: 'center' },
  resetButtonText: { fontSize: 13, fontWeight: '700' },
  reminderMessage: { fontSize: 12, lineHeight: 17, marginTop: 8, textAlign: 'center' },
  openSettingsButton: { alignItems: 'center', alignSelf: 'center', borderRadius: 11, borderWidth: 1, justifyContent: 'center', marginTop: 9, minHeight: 40, paddingHorizontal: 16 },
  openSettingsButtonText: { fontSize: 13, fontWeight: '800' },
  aboutCard: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', padding: 16 },
  aboutTitle: { fontSize: 16, fontWeight: '800' },
  aboutText: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  privacyLink: { fontSize: 12, fontWeight: '800', marginTop: 12 },
});
