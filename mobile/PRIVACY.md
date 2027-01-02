# Konnect privacy information

Konnect is a timetable companion for the Kaya portal.

- Kaya username and password are stored only in the device's secure storage
  (`expo-secure-store`).
- Timetable data, profile fields from Kaya, personal classes, and reminder
  preferences are cached in app-local storage (`AsyncStorage`) so the app can
  work offline. This cached data is removed when you log out.
- Credentials are sent directly to the Kaya portal over HTTPS when signing in
  or syncing. Konnect checks that responses stay on `kaya.cse.kiit.ac.in`.
- Kaya session cookies are held by the device's native networking layer while
  logged in and are cleared on logout.
- Class reminders are scheduled as local notifications on the device.
- Exporting personal classes to the calendar requests calendar permission and writes the events locally on the device. Calendar data is not sent anywhere.
- Konnect does not use a separate backend, analytics, or advertising, and does
  not sell or share personal data with third parties.
- Logging out removes the saved credentials, cached timetable and profile data,
  personal classes, reminder settings, scheduled notifications, and Kaya
  session cookies from the device.
- Uninstalling the app removes its local storage from the device.

The bundled `src/features/timetable/timetable.json` file is an empty template;
it does not contain any student or faculty personal data.
