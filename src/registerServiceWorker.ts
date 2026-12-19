import { isNativeAndroidApp } from './lib/platform';

/**
 * Register the generated service worker only in production builds.
 * On a first visit it installs silently. When a later build replaces the
 * worker, an already-controlled page reloads once to pick up new assets.
 */
export function registerServiceWorker(): void {
  // The Android APK serves the same assets from its own package; it needs no web service worker.
  if (isNativeAndroidApp()) return;
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        const checkForUpdate = () => {
          void registration.update().catch(() => undefined);
        };
        checkForUpdate();
        window.setInterval(checkForUpdate, 60 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdate();
        });
      })
      .catch((error) => {
        console.warn('[material-library] Service worker registration failed', error);
      });
  });
}
