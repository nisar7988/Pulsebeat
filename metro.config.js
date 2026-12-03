require('@expo/env').load(__dirname);
const { getDefaultConfig } = require('expo/metro-config');
const { mergeConfig } = require('@react-native/metro-config');
const { withNativeWind } = require('nativewind/metro');
const { withSentryConfig } = require('@sentry/react-native/metro');

const config = mergeConfig(getDefaultConfig(__dirname), {
  /* your config */
});

module.exports = withSentryConfig(
  withNativeWind(config, { input: './global.css' }),
  { optionsFile: false },
);
