/**
 * src/services/adMobService.js
 * Clean, strictly offline-safe Google AdMob wrapper using official Google Test Ad Unit IDs.
 *
 * Non-negotiable UX rules:
 * - NEVER shows ads on the Gantt chart screen.
 * - NEVER shows ads while reading/parsing a file.
 * - NEVER breaks or blocks any core feature when offline or when ads fail to load.
 * - Interstitials appear ONLY on natural transitions (closing a project back to Home) with cooldown.
 */

import { Capacitor } from '@capacitor/core';

// Official Google AdMob Test Unit IDs (replace with production IDs only in Phase 5 release)
const TEST_AD_UNITS = {
  android: {
    banner: 'ca-app-pub-3940256099942544/6300978111',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
  },
  ios: {
    banner: 'ca-app-pub-3940256099942544/2934735716',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
  },
};

const INTERSTITIAL_COOLDOWN_MS = 180_000; // At most once every 3 minutes

let initialized = false;
let bannerVisible = false;
let lastInterstitialAt = 0;
let adMobModuleCache = null;

async function getAdMobPlugin() {
  if (!Capacitor.isNativePlatform()) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  if (adMobModuleCache) return adMobModuleCache;
  try {
    const mod = await import('@capacitor-community/admob');
    adMobModuleCache = mod;
    return mod;
  } catch {
    return null;
  }
}

export async function initializeAdMobSafe() {
  if (initialized) return false;
  const mod = await getAdMobPlugin();
  if (!mod?.AdMob) return false;
  try {
    await mod.AdMob.initialize({
      initializeForTesting: true,
    });
    initialized = true;
    return true;
  } catch {
    return false;
  }
}

export async function showHomeBannerSafe() {
  if (bannerVisible) return;
  const mod = await getAdMobPlugin();
  if (!mod?.AdMob) return;
  if (!initialized) {
    const ok = await initializeAdMobSafe();
    if (!ok) return;
  }
  const platform = Capacitor.getPlatform();
  const unitId = TEST_AD_UNITS[platform]?.banner;
  if (!unitId) return;

  try {
    await mod.AdMob.showBanner({
      adId: unitId,
      adSize: mod.BannerAdSize.ADAPTIVE_BANNER,
      position: mod.BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      isTesting: true,
    });
    bannerVisible = true;
  } catch {
    bannerVisible = false;
  }
}

export async function hideBannerSafe() {
  if (!bannerVisible) return;
  const mod = await getAdMobPlugin();
  if (!mod?.AdMob) {
    bannerVisible = false;
    return;
  }
  try {
    await mod.AdMob.hideBanner();
  } catch {
    // Ignore offline / uninitialized errors
  } finally {
    bannerVisible = false;
  }
}

/**
 * Shows an interstitial ONLY at safe navigation transitions (e.g., closing a project back to Home),
 * never during parsing or Gantt viewing, and silently no-ops when offline.
 */
export async function maybeShowTransitionInterstitialSafe() {
  const now = Date.now();
  if (now - lastInterstitialAt < INTERSTITIAL_COOLDOWN_MS) return false;
  const mod = await getAdMobPlugin();
  if (!mod?.AdMob) return false;
  if (!initialized) {
    const ok = await initializeAdMobSafe();
    if (!ok) return false;
  }

  const platform = Capacitor.getPlatform();
  const unitId = TEST_AD_UNITS[platform]?.interstitial;
  if (!unitId) return false;

  try {
    await mod.AdMob.prepareInterstitial({
      adId: unitId,
      isTesting: true,
    });
    await mod.AdMob.showInterstitial();
    lastInterstitialAt = Date.now();
    return true;
  } catch {
    return false;
  }
}
