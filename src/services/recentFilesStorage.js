/**
 * src/services/recentFilesStorage.js
 * Lightweight local persistence using @capacitor/preferences (with localStorage fallback).
 * Stores ONLY recent file metadata + OS document URI (NEVER duplicates binary .mpp files into SQLite).
 */

import { Preferences } from '@capacitor/preferences';

const RECENT_FILES_KEY = 'huang_mpp_recent_files_v1';
const USER_PREFS_KEY = 'huang_mpp_user_prefs_v1';
const MAX_RECENT_ITEMS = 15;

const DEFAULT_PREFS = {
  theme: 'light',
  showDependencies: true,
  showForecastLane: true,
  defaultZoom: 'auto',
};

async function readKey(key) {
  try {
    const res = await Preferences.get({ key });
    if (res && typeof res.value === 'string') return res.value;
  } catch {
    // Fallback to localStorage on non-Capacitor environments
  }
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

async function writeKey(key, value) {
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  try {
    await Preferences.set({ key, value: str });
    return;
  } catch {
    // Fallback to localStorage
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, str);
    }
  } catch {
    // Ignore quota errors
  }
}

export async function getRecentMppFiles() {
  const raw = await readKey(RECENT_FILES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveRecentMppFile(fileRef) {
  if (!fileRef || !fileRef.fileName) return [];
  const existing = await getRecentMppFiles();
  const entryId = fileRef.uri ? `uri:${fileRef.uri}` : `name:${fileRef.fileName}`;
  const normalized = {
    id: entryId,
    uri: fileRef.uri || null,
    fileName: fileRef.fileName,
    projectTitle: fileRef.projectTitle || fileRef.fileName,
    fileSizeBytes: fileRef.fileSizeBytes ?? null,
    totalTasks: Number(fileRef.totalTasks) || 0,
    overallProgress: Number(fileRef.overallProgress) || 0,
    startDate: fileRef.startDate || null,
    finishDate: fileRef.finishDate || null,
    sourceFormat: fileRef.sourceFormat || 'mpp',
    openedAt: fileRef.openedAt || new Date().toISOString(),
  };

  const next = [
    normalized,
    ...existing.filter((item) => item.id !== entryId),
  ].slice(0, MAX_RECENT_ITEMS);

  await writeKey(RECENT_FILES_KEY, next);
  return next;
}

export async function removeRecentMppFile(entryId) {
  const existing = await getRecentMppFiles();
  const next = existing.filter((item) => item.id !== entryId);
  await writeKey(RECENT_FILES_KEY, next);
  return next;
}

export async function clearRecentMppFiles() {
  await writeKey(RECENT_FILES_KEY, []);
  return [];
}

export async function getUserPreferences() {
  const raw = await readKey(USER_PREFS_KEY);
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function saveUserPreferences(patch) {
  const current = await getUserPreferences();
  const next = { ...current, ...(patch || {}) };
  await writeKey(USER_PREFS_KEY, next);
  return next;
}
