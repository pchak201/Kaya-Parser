import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAppTheme } from '@/context/theme-context';
import { useTimetable } from '@/features/timetable/timetable-context';

export function LoginScreen() {
  const { colors } = useAppTheme();
  const { login, syncing } = useTimetable();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    setError(null);
    try { await login(username, password); }
    catch (loginError) { setError(loginError instanceof Error ? loginError.message : 'Login failed.'); }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <Text style={[styles.kicker, { color: colors.selectedPill }]}>KAYA TIMETABLE</Text>
        <Text style={[styles.title, { color: colors.text }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { color: colors.secondaryText }]}>Log in once to sync your schedule.</Text>
        <View style={[styles.form, { backgroundColor: colors.card, borderColor: colors.border }]}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center' },
  content: { padding: 24 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1.5 },
  title: { fontSize: 34, fontWeight: '800', marginTop: 8 },
  subtitle: { fontSize: 16, marginTop: 8 },
  form: { borderRadius: 18, borderWidth: 1, marginTop: 28, padding: 18 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 7, marginTop: 6 },
  input: { borderRadius: 11, borderWidth: 1, fontSize: 16, paddingHorizontal: 13, paddingVertical: 12 },
  error: { color: '#d14343', fontSize: 13, marginTop: 12 },
  button: { alignItems: 'center', borderRadius: 12, marginTop: 18, minHeight: 48, justifyContent: 'center' },
  buttonText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  note: { fontSize: 12, marginTop: 14, textAlign: 'center' },
});
