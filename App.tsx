import React from 'react';
import { StatusBar, useColorScheme } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { withStallion } from 'react-native-stallion';
import GradientBackground from './src/components/global/GradientBackground';
import AnimatedBootSplash from './src/components/global/AnimatedBootSplash';
import GlobalPlaylistModal from './src/components/global/GlobalPlaylistModal';
import StallionUpdateModal from './src/components/global/StallionUpdateModal';
import RootNavigator from './src/navigation';
import { ThemedContainer, useAppTheme } from './src/theme';
import { initializePlayer } from './src/service/player';
import { useCurrentSongStore, useUserStore } from './src/store';
import {
  captureAppError,
  initSentry,
  Sentry,
  setStartupDiagnosticContext,
} from './src/config/sentry';
import './global.css';

initSentry();

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [splashVisible, setSplashVisible] = React.useState(true);
  const [playerReady, setPlayerReady] = React.useState(false);
  const userHydrated = useUserStore((state) => state._hasHydrated);
  const hasCompletedOnboarding = useUserStore(
    (state) => state.hasCompletedOnboarding,
  );
  const themeId = useUserStore((state) => state.themeId);
  const hasPersistedSong = useCurrentSongStore((state) =>
    Boolean(state.currentSong),
  );
  const { theme } = useAppTheme();

  const navigationTheme = React.useMemo(
    () => ({
      ...DefaultTheme,
      colors: {
        ...DefaultTheme.colors,
        background: theme.colors.background.DEFAULT,
      },
    }),
    [theme.colors.background.DEFAULT],
  );

  React.useEffect(() => {
    initializePlayer()
      .catch((e) => {
        console.log('Init player error:', e);
        captureAppError(e, { phase: 'initializePlayer' });
      })
      .finally(() => setPlayerReady(true));
  }, []);

  React.useEffect(() => {
    if (!userHydrated) return;
    setStartupDiagnosticContext({
      hasCompletedOnboarding,
      hasPersistedSong,
      themeId,
      playerInitialized: playerReady,
    });
  }, [
    hasCompletedOnboarding,
    hasPersistedSong,
    playerReady,
    themeId,
    userHydrated,
  ]);

  return (
    <SafeAreaProvider>
      <ThemedContainer className="flex-1">
        <NavigationContainer theme={navigationTheme}>
          <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
          <GradientBackground>
            <RootNavigator />
          </GradientBackground>
        </NavigationContainer>
        <GlobalPlaylistModal />
        <StallionUpdateModal />
        {splashVisible && (
          <AnimatedBootSplash
            ready={playerReady && userHydrated}
            onAnimationEnd={() => setSplashVisible(false)}
          />
        )}
      </ThemedContainer>
    </SafeAreaProvider>
  );
}

export default Sentry.wrap(withStallion(App));
