import * as Haptics from 'expo-haptics';
import { BlurTargetView, BlurView } from 'expo-blur';
import React, { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/context/theme-context';
import { FrostedBackdrop } from '@/features/settings/frosted-backdrop';
import { AnimatedToggle, ReminderTimingPanel } from '@/features/settings/reminder-controls';
import { ImportClassesDialog, LogoutConfirmDialog, PrivacyDialog } from '@/features/settings/settings-dialogs';
import { ThemeDropdown } from '@/features/settings/theme-dropdown';
import { useTimetable } from '@/features/timetable/timetable-context';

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
  const suffix = number % 100 >= 11 && number % 100 <= 13
    ? 'th'
    : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[number % 10] ?? 'th';
  return `${number}${suffix}`;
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
  // Android's native blur needs API 31+; older devices fall back to a solid card.
  const glassSupported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(255, 255, 255, 0.85)'
    : colors.border;

  return (
    <View style={[styles.logoutButtonShadow, { shadowColor: colors.shadow }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Log out"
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
                  { backgroundColor: isDark ? '#151722' : '#E9ECF5' },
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
                    backgroundColor: isDark ? '#0D0E15' : '#D8DCEA',
                  },
                ]}
              />
            </BlurTargetView>
            <BlurView
              intensity={38}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurTarget={glassTarget}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: isDark
                    ? 'rgba(23, 25, 35, 0.34)'
                    : 'rgba(255, 255, 255, 0.34)',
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
        <Text style={[styles.logoutText, { color: isDark ? '#F87171' : '#C53B3B' }]}>Log out</Text>
      </Pressable>
    </View>
  );
}

export function SettingsView({ profile, active = true }: { profile: StudentProfile; active?: boolean }) {
  const { colors, isDark } = useAppTheme();
  const {
    hasCredentials,
    error,
    syncStatus,
    needsLogin,
    remindersEnabled,
    reminderMinutes,
    setRemindersEnabled,
    setReminderMinutes,
    logout,
    showLogin,
    classes,
    clearCustomClasses,
    exportCustomClasses,
  } = useTimetable();
  const [reminderMessage, setReminderMessage] = useState('');
  const [importVisible, setImportVisible] = useState(false);
  const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const settingsBlurTarget = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (hasCredentials) setReminderMessage('');
  }, [hasCredentials]);

  const handleReminderToggle = () => {
    if (!hasCredentials) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setReminderMessage('Log in to Kaya before enabling class reminders.');
      return;
    }
    setReminderMessage('');
    setRemindersEnabled(!remindersEnabled).catch((reminderError) => {
      setReminderMessage(reminderError instanceof Error ? reminderError.message : 'Could not enable reminders.');
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    });
  };

  const handleSelectReminderMinutes = (minutes: 5 | 10 | 15) => {
    if (minutes === reminderMinutes) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setReminderMinutes(minutes).catch((reminderError) => {
      setReminderMessage(reminderError instanceof Error ? reminderError.message : 'Could not update reminder timing.');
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
      'Reset personal classes?',
      'This removes every class you added manually. Kaya timetable classes will not be affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove all', style: 'destructive', onPress: () => clearCustomClasses() },
      ],
    );
  };

  const handleExportClasses = async () => {
    await Share.share({
      title: 'Konnect personal classes',
      message: exportCustomClasses(),
    });
  };

  const profileRows = [
    { label: 'Name', value: profile.student_name || '—' },
    { label: 'Roll No', value: profile.roll_number || '—' },
    { label: 'Email', value: profile.email || '—' },
    { label: 'Section', value: profile.section || '—' },
    { label: 'Year', value: profile.year || '—' },
    { label: 'Term', value: profile.term || '—' },
    { label: 'Semester', value: formatSemester(profile.semester) || '—' },
    { label: 'Last synced', value: profile.last_updated || 'Not synced yet' },
  ];

  return (
    <View style={styles.settingsRoot}>
      <BlurTargetView ref={settingsBlurTarget} style={styles.settingsTarget}>
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          bounces
          alwaysBounceVertical
          overScrollMode="always">
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
          </View>

          {!!error && (
            <Text style={[styles.errorText, { color: syncStatus === 'offline' ? '#C98222' : '#d14343' }]}>
              {needsLogin ? 'Your Kaya session needs attention. Please log in again.' : error}
            </Text>
          )}

          {profileRows.length > 0 && (
            <>
              <Text style={[styles.sectionLabel, { color: colors.secondaryText }]}>PROFILE</Text>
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
                    <Text
                      style={[styles.profileValue, { color: colors.text }]}
                      numberOfLines={1}>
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
            accessibilityLabel="Class reminders"
            accessibilityState={{ checked: remindersEnabled }}
            style={[styles.reminderRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FrostedBackdrop isDark={isDark} intensity={20} />
            <View style={styles.optionCopy}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Class reminders</Text>
              <Text style={[styles.optionDescription, { color: colors.secondaryText }]}>Notify me {reminderMinutes} minutes before class</Text>
            </View>
            <AnimatedToggle value={remindersEnabled} colors={colors} />
          </Pressable>
          {!!reminderMessage && <Text style={[styles.reminderMessage, { color: '#d14343' }]}>{reminderMessage}</Text>}
          <ReminderTimingPanel
            visible={remindersEnabled}
            reminderMinutes={reminderMinutes}
            onSelect={handleSelectReminderMinutes}
            colors={colors}
            isDark={isDark}
          />

          <Text style={[styles.sectionLabel, { color: colors.secondaryText, marginTop: 24 }]}>APPEARANCE</Text>
          <ThemeDropdown active={active} />

          {hasCredentials && !needsLogin ? (
            <GlassLogoutButton
              onPress={() => setLogoutConfirmVisible(true)}
              colors={colors}
              isDark={isDark}
            />
          ) : (
            <Pressable onPress={showLogin} accessibilityRole="button" accessibilityLabel={needsLogin ? 'Sign in again' : 'Log in to Kaya'} style={[styles.loginButton, { backgroundColor: colors.selectedPill }]}>
              <Text style={styles.loginButtonText}>{needsLogin ? 'Sign in again' : 'Log in to Kaya'}</Text>
            </Pressable>
          )}

          {classes.some((item) => item.is_custom) && (
            <>
              <Pressable onPress={handleExportClasses} style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Export personal classes">
                <Text style={[styles.resetButtonText, { color: colors.secondaryText }]}>Export personal classes</Text>
              </Pressable>
              <Pressable onPress={() => setImportVisible(true)} style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Import personal classes">
                <Text style={[styles.resetButtonText, { color: colors.secondaryText }]}>Import personal classes</Text>
              </Pressable>
              <Pressable onPress={handleResetCustomClasses} style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Reset personal classes">
                <Text style={[styles.resetButtonText, { color: '#C53B3B' }]}>Reset personal classes</Text>
              </Pressable>
            </>
          )}

          <Text style={[styles.sectionLabel, { color: colors.secondaryText, marginTop: 28 }]}>ABOUT</Text>
          <View style={[styles.aboutCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FrostedBackdrop isDark={isDark} intensity={20} />
            <Text style={[styles.aboutTitle, { color: colors.text }]}>Konnect</Text>
            <Text style={[styles.aboutText, { color: colors.secondaryText }]}>Version 0.1.0 · A simple timetable companion for Kaya.</Text>
            <Pressable onPress={() => setPrivacyVisible(true)} accessibilityRole="button" accessibilityLabel="Privacy information">
              <Text style={[styles.privacyLink, { color: colors.accentText }]}>Privacy information</Text>
            </Pressable>
          </View>

          {!!profile.timetable_published && (
            <Text style={[styles.metaText, { color: colors.mutedText }]}>
              Timetable published {profile.timetable_published}
            </Text>
          )}
        </ScrollView>
      </BlurTargetView>

      <ImportClassesDialog
        visible={importVisible}
        onClose={() => setImportVisible(false)}
        onImported={() => setReminderMessage('')}
        colors={colors}
      />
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
    alignItems: 'center',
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
  errorText: { fontSize: 12, marginBottom: 14, textAlign: 'center' },
  optionCopy: { flex: 1, paddingRight: 12 },
  optionTitle: { fontSize: 15, fontWeight: '700', letterSpacing: -0.1 },
  optionDescription: { fontSize: 12.5, marginTop: 2 },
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
  aboutCard: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', padding: 16 },
  aboutTitle: { fontSize: 16, fontWeight: '800' },
  aboutText: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  privacyLink: { fontSize: 12, fontWeight: '800', marginTop: 12 },
});
