import { NativeModules, Platform } from 'react-native';
import * as Sentry from '@sentry/react-native';
import { ACTIVE_RELEASE_HASH } from 'react-native-stallion';

const SENTRY_DSN = (process.env.EXPO_PUBLIC_SENTRY_DSN || '').trim();

let initialized = false;

export const isSentryEnabled = Boolean(SENTRY_DSN);

function getActiveStallionHash(): string {
  try {
    const nativeHash = NativeModules.Stallion?.getActiveReleaseHash?.();
    if (typeof nativeHash === 'string' && nativeHash.trim()) {
      return nativeHash.trim();
    }
  } catch {
    // Ignore native Stallion lookup errors
  }
  return typeof ACTIVE_RELEASE_HASH === 'string' && ACTIVE_RELEASE_HASH.trim()
    ? ACTIVE_RELEASE_HASH.trim()
    : '';
}

/**
 * Initializes Sentry once on app startup when EXPO_PUBLIC_SENTRY_DSN is set.
 * Tags events with Stallion's active OTA release hash for crash attribution.
 */
export function initSentry(): boolean {
  if (initialized || !SENTRY_DSN) {
    return initialized;
  }

  const stallionHash = getActiveStallionHash();

  Sentry.init({
    dsn: SENTRY_DSN,
    debug: __DEV__,
    environment: __DEV__ ? 'development' : 'production',
    enableNativeCrashHandling: true,
    enableAutoSessionTracking: true,
    enableLogs: true,
    attachStacktrace: true,
    tracesSampleRate: __DEV__ ? 1.0 : 0.2,
    dist: stallionHash || 'base',
    initialScope: (scope) => {
      scope.setTag('platform', Platform.OS);
      scope.setTag('stallion.releaseHash', stallionHash || 'default');
      scope.setTag('stallion.isOta', String(Boolean(stallionHash)));
      return scope;
    },
  });

  initialized = true;
  return true;
}

/**
 * Records non-PII startup diagnostics onto the active Sentry scope so
 * crashes on hydrated/returning devices can be correlated with stored state.
 */
export function setStartupDiagnosticContext(context: {
  hasCompletedOnboarding: boolean;
  hasPersistedSong: boolean;
  themeId: string;
  playerInitialized: boolean;
}): void {
  if (!isSentryEnabled) return;
  Sentry.setContext('startup', context);
  Sentry.setTag('startup.onboarded', String(context.hasCompletedOnboarding));
  Sentry.setTag('startup.hasPersistedSong', String(context.hasPersistedSong));
}

export function captureAppError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  if (!isSentryEnabled) return;
  if (context) {
    Sentry.withScope((scope) => {
      scope.setContext('details', context);
      Sentry.captureException(error);
    });
    return;
  }
  Sentry.captureException(error);
}

export { Sentry };
