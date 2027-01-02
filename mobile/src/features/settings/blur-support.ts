import { Platform } from 'react-native';

/** Android's native blur is only available from Android 12 (API 31). */
export function hasNativeBlurSupport() {
  return Platform.OS !== 'android' || Number(Platform.Version) >= 31;
}
