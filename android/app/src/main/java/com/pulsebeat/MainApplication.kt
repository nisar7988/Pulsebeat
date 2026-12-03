package com.pulsebeat
import android.content.res.Configuration
import expo.modules.ApplicationLifecycleDispatcher
import expo.modules.ExpoReactHostFactory

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.pulsebeat.lockscreen.LockScreenPackage
import com.stallion.Stallion
import io.sentry.react.RNSentrySDK

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    ExpoReactHostFactory.getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(LockScreenPackage())
        },
      jsBundleFilePath =
        if (BuildConfig.DEBUG) null else Stallion.getJSBundleFile(applicationContext),
    )
  }

  override fun onCreate() {
    super.onCreate()
    if (BuildConfig.SENTRY_DSN.isNotBlank()) {
      try {
        RNSentrySDK.init(this) { options ->
          options.dsn = BuildConfig.SENTRY_DSN
          options.environment = if (BuildConfig.DEBUG) "development" else "production"
          options.isEnableNdk = true
          options.isAttachStacktrace = true
        }
      } catch (_: Throwable) {
        // Ignore malformed DSN or early Sentry init failure so app launch continues
      }
    }
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    ApplicationLifecycleDispatcher.onConfigurationChanged(this, newConfig)
  }
}
