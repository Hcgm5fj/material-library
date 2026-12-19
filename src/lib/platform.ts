export const NATIVE_ANDROID_UA = 'MaterialLibraryAndroid/1.0';

export interface AndroidAppBridge {
  saveBase64File?: (base64: string, fileName: string, mimeType: string) => boolean;
}

declare global {
  interface Window {
    AndroidApp?: AndroidAppBridge;
  }
}

/**
 * The Android APK is a thin WebView wrapper. Its native side appends a marker
 * to the user agent, which lets the same bundle detect that it is already a
 * standalone app and that file exports should go through the Android bridge.
 */
export function isNativeAndroidApp(): boolean {
  return typeof navigator !== 'undefined' && /MaterialLibraryAndroid\//i.test(navigator.userAgent);
}

export function getAndroidBridge(): AndroidAppBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.AndroidApp;
  return bridge && typeof bridge.saveBase64File === 'function' ? bridge : null;
}

/**
 * API 29+ exports go to the public Downloads collection. On Android 8/9 they go
 * to the app-specific external Downloads directory instead.
 */
export function nativeExportLocationLabel(): string {
  if (!isNativeAndroidApp()) return '';
  const match = navigator.userAgent.match(/Android\s+(\d+)/i);
  const androidVersion = match ? Number(match[1]) : 10;
  return androidVersion >= 10 ? '手机“下载”目录' : '应用专属下载目录';
}
