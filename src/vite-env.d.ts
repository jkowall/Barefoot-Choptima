/// <reference types="vite/client" />
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** RevenueCat public SDK key for the iOS app (appl_...). Public, but kept out of the repository. */
  readonly VITE_REVENUECAT_IOS_API_KEY?: string;
  /** RevenueCat public SDK key for the Android app (goog_...). */
  readonly VITE_REVENUECAT_ANDROID_API_KEY?: string;
  /** "true" only for a local debug build that must not contact the store. Never for an upload. */
  readonly VITE_DEBUG_SUBSCRIPTION_BYPASS?: string;
}
