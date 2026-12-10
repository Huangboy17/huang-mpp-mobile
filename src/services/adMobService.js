/**
 * src/services/adMobService.js
 * AdMob integration seam for Huang MPP Reader.
 * - Release v1.0: disabled by default so the Google Play Console release has zero AD_ID permissions
 *   and zero Test Ad Unit ID policy risks ("No data collected" Data Safety approval).
 * - Ready for v1.1: install @capacitor-community/admob, add production App ID & Ad Unit IDs,
 *   and set VITE_ENABLE_ADMOB=true. Never shows ads on Gantt or during file parsing.
 */

export async function initializeAdMobSafe() {
  return false;
}

export async function showHomeBannerSafe() {
  return false;
}

export async function hideBannerSafe() {
  return false;
}

export async function maybeShowTransitionInterstitialSafe() {
  return false;
}
