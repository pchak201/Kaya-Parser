# Konnect

Konnect is an Expo/React Native timetable companion for the Kaya student portal.

## Features

- Sign in with Kaya credentials and sync the current timetable.
- Swipeable seven-day timetable with live "now"/"next" class highlighting.
- Add, edit, and delete personal classes.
- Export and import personal classes as JSON (validated before import).
- Local class reminders with configurable lead time.
- Light, dark, and system appearance modes.
- Offline access to the last cached timetable.

## Getting started

```bash
cd mobile
npm install
npx expo start
```

The project uses Expo SDK 58 and Continuous Native Generation, so native
`android/` and `ios/` directories are not checked in.

## Scripts

```bash
npx tsc --noEmit   # TypeScript check
npm run lint       # Expo ESLint
npm test           # Parser and import-validation tests (Node 22.6+)
```

## Data and privacy

- Kaya credentials are stored in the device's secure storage (`expo-secure-store`).
- Timetable data, personal classes, and reminder preferences are cached in
  app-local `AsyncStorage` for offline use.
- Sync requests go directly from the device to `https://kaya.cse.kiit.ac.in`;
  there is no Konnect backend.
- Logging out removes saved credentials, cached timetable data, personal
  classes, reminder settings, scheduled notifications, and Kaya session cookies.
- `src/features/timetable/timetable.json` is an empty template containing no
  personal data. Real timetable data comes from a sync or the local cache.

See [PRIVACY.md](./PRIVACY.md) for the full privacy summary.
