import React, { useState, useEffect, useCallback, useRef } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import ReaderLanding from './components/ReaderLanding.jsx';
import MppSplitViewer from './components/MppSplitViewer.jsx';
import TaskInspectorModal from './components/TaskInspectorModal.jsx';
import {
  isNativeMobilePlatform,
  pickAndParseNativeMpp,
  parseNativeMppByUri,
  parseBrowserSelectedFile,
  buildDocumentFromRawResult,
  consumePendingNativeIntentFile,
  addIncomingMppFileListener,
  PARSER_ERROR_CODES,
} from './services/mppParserBridge.js';
import {
  getRecentMppFiles,
  saveRecentMppFile,
  removeRecentMppFile,
  getUserPreferences,
  saveUserPreferences,
} from './services/recentFilesStorage.js';
import {
  initializeAdMobSafe,
  showHomeBannerSafe,
  hideBannerSafe,
  maybeShowTransitionInterstitialSafe,
} from './services/adMobService.js';
import { buildDemoMppRawResult } from './data/demoSchedule.js';

export default function App() {
  const isNative = isNativeMobilePlatform();
  const webFileInputRef = useRef(null);

  const [theme, setTheme] = useState('light');
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [recentFiles, setRecentFiles] = useState([]);
  const [mppDoc, setMppDoc] = useState(null);
  const [parsingMessage, setParsingMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    if (isNative) {
      StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
      StatusBar.setBackgroundColor({ color: theme === 'dark' ? '#0b0f19' : '#ffffff' }).catch(() => {});
    }
  }, [theme, isNative]);

  const applyOpenedDocument = useCallback(async ({ document, fileRef }) => {
    setMppDoc(document);
    setSelectedTask(null);
    setErrorMessage('');
    if (fileRef) {
      const updated = await saveRecentMppFile(fileRef);
      setRecentFiles(updated);
    }
  }, []);

  const openNativeUri = useCallback(
    async (uri, fileName = '') => {
      await hideBannerSafe();
      setErrorMessage('');
      setParsingMessage(`Đang đọc ${fileName || 'file .mpp'}...`);
      try {
        const result = await parseNativeMppByUri(uri, {
          fileName,
          onProgress: (msg) => setParsingMessage(msg),
        });
        await applyOpenedDocument(result);
      } catch (err) {
        if (err?.code !== PARSER_ERROR_CODES.USER_CANCELLED) {
          setErrorMessage(err?.message || 'Không thể đọc file Microsoft Project.');
        }
      } finally {
        setParsingMessage('');
      }
    },
    [applyOpenedDocument]
  );

  // Startup: load preferences, recent history, hide splash, handle Android Open With / Share intent
  useEffect(() => {
    let mounted = true;
    let intentHandle = null;

    (async () => {
      const [prefs, recents] = await Promise.all([
        getUserPreferences(),
        getRecentMppFiles(),
      ]);
      if (!mounted) return;
      if (prefs?.theme === 'dark' || prefs?.theme === 'light') {
        setTheme(prefs.theme);
      }
      setRecentFiles(recents);

      if (isNative) {
        SplashScreen.hide().catch(() => {});
        initializeAdMobSafe().catch(() => {});
        const pending = await consumePendingNativeIntentFile();
        if (mounted && pending?.uri) {
          openNativeUri(pending.uri, pending.fileName);
        }
        intentHandle = await addIncomingMppFileListener((incoming) => {
          if (incoming?.uri) openNativeUri(incoming.uri, incoming.fileName);
        });
      }
    })();

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      mounted = false;
      intentHandle?.remove?.();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [isNative, openNativeUri]);

  // Strict AdMob rule: NEVER show banner while reading/viewing WBS+Gantt or parsing
  useEffect(() => {
    if (!isNative) return;
    if (!mppDoc && !parsingMessage) {
      showHomeBannerSafe().catch(() => {});
    } else {
      hideBannerSafe().catch(() => {});
    }
  }, [isNative, mppDoc, parsingMessage]);

  // Android hardware Back button
  useEffect(() => {
    if (!isNative) return undefined;
    const sub = CapacitorApp.addListener('backButton', () => {
      if (selectedTask) {
        setSelectedTask(null);
        return;
      }
      if (mppDoc) {
        setMppDoc(null);
        maybeShowTransitionInterstitialSafe().catch(() => {});
        return;
      }
      CapacitorApp.exitApp().catch(() => {});
    });
    return () => {
      sub.then((h) => h.remove()).catch(() => {});
    };
  }, [isNative, selectedTask, mppDoc]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      saveUserPreferences({ theme: next }).catch(() => {});
      return next;
    });
  }, []);

  const handlePickFile = useCallback(async () => {
    setErrorMessage('');
    if (!isNative) {
      webFileInputRef.current?.click();
      return;
    }
    await hideBannerSafe();
    setParsingMessage('Đang mở trình chọn tệp...');
    try {
      const result = await pickAndParseNativeMpp({
        onProgress: (msg) => setParsingMessage(msg),
      });
      await applyOpenedDocument(result);
    } catch (err) {
      if (err?.code !== PARSER_ERROR_CODES.USER_CANCELLED) {
        setErrorMessage(err?.message || 'Không thể đọc tệp .mpp đã chọn.');
      }
    } finally {
      setParsingMessage('');
    }
  }, [isNative, applyOpenedDocument]);

  const handleWebFileChange = useCallback(
    async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setErrorMessage('');
      setParsingMessage(`Đang đọc ${file.name}...`);
      try {
        const result = await parseBrowserSelectedFile(file, {
          onProgress: (msg) => setParsingMessage(msg),
        });
        await applyOpenedDocument(result);
      } catch (err) {
        setErrorMessage(err?.message || 'Không thể đọc tệp đã chọn.');
      } finally {
        setParsingMessage('');
      }
    },
    [applyOpenedDocument]
  );

  const handleOpenRecent = useCallback(
    async (item) => {
      if (item.uri && isNative) {
        await openNativeUri(item.uri, item.fileName);
        return;
      }
      setErrorMessage(`Không tìm thấy quyền truy cập tệp "${item.fileName}". Vui lòng chọn lại tệp.`);
    },
    [isNative, openNativeUri]
  );

  const handleRemoveRecent = useCallback(async (id) => {
    setRecentFiles(await removeRecentMppFile(id));
  }, []);

  const handleOpenSample = useCallback(async () => {
    await hideBannerSafe();
    const result = buildDocumentFromRawResult(buildDemoMppRawResult(), {
      fileName: 'TienDo_NhaCaoTang_25Tang_Demo.mpp',
      fileSizeBytes: 184320,
    });
    await applyOpenedDocument(result);
  }, [applyOpenedDocument]);

  const handleCloseFile = useCallback(() => {
    setSelectedTask(null);
    setMppDoc(null);
    maybeShowTransitionInterstitialSafe().catch(() => {});
  }, []);

  return (
    <div className="h-full w-full overflow-hidden bg-background text-foreground">
      <input
        ref={webFileInputRef}
        type="file"
        accept=".mpp,.xml,.json"
        className="hidden"
        onChange={handleWebFileChange}
      />

      {!mppDoc ? (
        <ReaderLanding
          recentFiles={recentFiles}
          parsingMessage={parsingMessage}
          errorMessage={errorMessage}
          theme={theme}
          isOffline={isOffline}
          isNative={isNative}
          onToggleTheme={handleToggleTheme}
          onPickFile={handlePickFile}
          onOpenRecentFile={handleOpenRecent}
          onRemoveRecentFile={handleRemoveRecent}
          onOpenSample={handleOpenSample}
          onDismissError={() => setErrorMessage('')}
        />
      ) : (
        <MppSplitViewer
          document={mppDoc}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onCloseFile={handleCloseFile}
          onOpenAnotherFile={handlePickFile}
          onSelectTask={setSelectedTask}
          selectedTaskId={selectedTask?.id || null}
        />
      )}

      <TaskInspectorModal
        task={selectedTask}
        document={mppDoc}
        onClose={() => setSelectedTask(null)}
        onJumpToTask={(nextTask) => setSelectedTask(nextTask)}
      />
    </div>
  );
}
