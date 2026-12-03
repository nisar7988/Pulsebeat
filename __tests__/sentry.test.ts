const mockInit = jest.fn();
const mockSetContext = jest.fn();
const mockSetTag = jest.fn();
const mockCaptureException = jest.fn();
const mockWithScope = jest.fn((cb: (scope: any) => void) => {
  cb({ setContext: mockSetContext });
});
const mockWrap = jest.fn((component: any) => component);

jest.mock('expo/virtual/env', () => ({
  env: process.env,
}));

jest.mock('@sentry/react-native', () => ({
  init: mockInit,
  setContext: mockSetContext,
  setTag: mockSetTag,
  captureException: mockCaptureException,
  withScope: mockWithScope,
  wrap: mockWrap,
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: {
    Stallion: {
      getActiveReleaseHash: jest.fn(() => 'ota-hash-123'),
    },
  },
}));

jest.mock('react-native-stallion', () => ({
  ACTIVE_RELEASE_HASH: 'ota-hash-123',
}));

describe('sentry config', () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const originalDsn = mutableEnv.EXPO_PUBLIC_SENTRY_DSN;

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  afterAll(() => {
    if (originalDsn === undefined) {
      delete mutableEnv.EXPO_PUBLIC_SENTRY_DSN;
    } else {
      mutableEnv.EXPO_PUBLIC_SENTRY_DSN = originalDsn;
    }
  });

  it('skips initialization when EXPO_PUBLIC_SENTRY_DSN is empty', () => {
    mutableEnv.EXPO_PUBLIC_SENTRY_DSN = '';
    const { initSentry, isSentryEnabled, captureAppError } = require('../src/config/sentry');

    expect(isSentryEnabled).toBe(false);
    expect(initSentry()).toBe(false);
    expect(mockInit).not.toHaveBeenCalled();

    captureAppError(new Error('ignored'));
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it('initializes Sentry once and tags Stallion release hash when DSN is set', () => {
    mutableEnv.EXPO_PUBLIC_SENTRY_DSN = 'https://public@example.ingest.sentry.io/1';
    const {
      initSentry,
      isSentryEnabled,
      setStartupDiagnosticContext,
      captureAppError,
    } = require('../src/config/sentry');

    expect(isSentryEnabled).toBe(true);
    expect(initSentry()).toBe(true);
    expect(initSentry()).toBe(true);
    expect(mockInit).toHaveBeenCalledTimes(1);

    const initArgs = mockInit.mock.calls[0][0];
    expect(initArgs.dsn).toBe('https://public@example.ingest.sentry.io/1');
    expect(initArgs.dist).toBe('ota-hash-123');
    expect(initArgs.enableNativeCrashHandling).toBe(true);

    const scopeSetTag = jest.fn();
    initArgs.initialScope({ setTag: scopeSetTag });
    expect(scopeSetTag).toHaveBeenCalledWith('platform', 'android');
    expect(scopeSetTag).toHaveBeenCalledWith('stallion.releaseHash', 'ota-hash-123');
    expect(scopeSetTag).toHaveBeenCalledWith('stallion.isOta', 'true');

    setStartupDiagnosticContext({
      hasCompletedOnboarding: true,
      hasPersistedSong: true,
      themeId: 'pulse',
      playerInitialized: true,
    });
    expect(mockSetTag).toHaveBeenCalledWith('startup.onboarded', 'true');
    expect(mockSetTag).toHaveBeenCalledWith('startup.hasPersistedSong', 'true');

    const err = new Error('boom');
    captureAppError(err, { phase: 'initializePlayer' });
    expect(mockWithScope).toHaveBeenCalledTimes(1);
    expect(mockCaptureException).toHaveBeenCalledWith(err);
  });
});
