import React from 'react';
import {
  FolderOpen,
  Clock,
  Trash2,
  AlertCircle,
  Loader2,
  Sun,
  Moon,
  WifiOff,
  FileText,
  ChevronRight,
} from 'lucide-react';
import { formatDateVN } from '../core/ganttTimelineMath.js';

function formatBytes(bytes) {
  if (!bytes || !Number.isFinite(Number(bytes))) return '';
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ReaderLanding({
  recentFiles = [],
  parsingMessage = '',
  errorMessage = '',
  theme,
  isOffline,
  isNative,
  onToggleTheme,
  onPickFile,
  onOpenRecentFile,
  onRemoveRecentFile,
  onOpenSample,
  onDismissError,
}) {
  const isLoading = Boolean(parsingMessage);

  return (
    <div className="h-full w-full flex flex-col bg-background text-foreground">
      {/* Top minimal bar */}
      <header className="safe-top shrink-0 h-13 px-4 bg-card border-b border-border/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/25 flex items-center justify-center shrink-0">
            <img src="./favicon.svg" alt="Huang MPP" className="w-6 h-6 object-contain" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-foreground truncate leading-tight">
              Huang MPP Reader
            </h1>
            <p className="text-[10.5px] text-muted-foreground truncate">
              Đọc file Microsoft Project (.mpp)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOffline && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-semibold">
              <WifiOff className="w-3 h-3" />
              Offline
            </span>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Đổi giao diện sáng/tối"
            className="w-8 h-8 rounded-lg border border-border/80 bg-muted/60 flex items-center justify-center text-foreground"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main simple PDF-reader style landing */}
      <main className="flex-1 overflow-y-auto mobile-scroll px-4 py-6 max-w-xl w-full mx-auto space-y-5">
        <section className="rounded-2xl bg-card border border-border/80 p-5 shadow-xs text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center">
            <FileText className="w-7 h-7 text-primary" />
          </div>

          <div className="space-y-1">
            <h2 className="text-base font-bold text-foreground">
              Mở tệp Microsoft Project (.mpp)
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Hiển thị nguyên bản <strong>WBS bên trái</strong> và <strong>Biểu đồ Gantt bên phải</strong> như Microsoft Project. Hoạt động 100% ngoại tuyến, không cần tài khoản.
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={onPickFile}
              data-testid="btn-open-mpp"
              className="w-full h-12 px-5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] disabled:opacity-60 transition"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FolderOpen className="w-5 h-5" />
              )}
              <span>{isLoading ? parsingMessage : 'Mở file .MPP từ điện thoại'}</span>
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={onOpenSample}
              data-testid="btn-open-sample"
              className="w-full h-10 px-4 rounded-xl bg-muted/70 border border-border/80 text-foreground font-medium text-xs active:scale-[0.99] disabled:opacity-60 transition"
            >
              Mở file mẫu để xem thử WBS + Gantt
            </button>
          </div>

          {errorMessage && !isLoading && (
            <div
              role="alert"
              className="rounded-xl bg-destructive/10 border border-destructive/30 p-3 text-left space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-xs text-foreground leading-relaxed">{errorMessage}</p>
              </div>
              <div className="flex items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={onPickFile}
                  className="px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                >
                  Chọn lại file
                </button>
                <button
                  type="button"
                  onClick={onDismissError}
                  className="px-3 py-1 rounded-lg bg-muted text-muted-foreground text-xs"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">
            Mẹo: Chạm trực tiếp file <code>.mpp</code> trong Tệp, Zalo hoặc Gmail → chọn <strong>Mở bằng Huang MPP Reader</strong>.
            {!isNative && ' (Bản xem trước trình duyệt hỗ trợ mở file .XML, .JSON hoặc file mẫu.)'}
          </p>
        </section>

        {/* Tệp mở gần đây */}
        {recentFiles.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Đã mở gần đây</span>
            </div>
            <div className="rounded-2xl bg-card border border-border/80 divide-y divide-border/60 overflow-hidden">
              {recentFiles.map((item) => (
                <div key={item.id} className="flex items-center gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onOpenRecentFile(item)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="text-xs font-semibold text-foreground truncate">
                      {item.fileName}
                    </div>
                    <div className="text-[10.5px] text-muted-foreground truncate mt-0.5">
                      {item.totalTasks} dòng
                      {item.fileSizeBytes ? ` · ${formatBytes(item.fileSizeBytes)}` : ''}
                      {item.startDate && item.finishDate
                        ? ` · ${formatDateVN(item.startDate)} – ${formatDateVN(item.finishDate)}`
                        : ''}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label="Xóa khỏi lịch sử"
                    onClick={() => onRemoveRecentFile(item.id)}
                    className="w-7 h-7 rounded-lg text-muted-foreground hover:text-destructive flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <ChevronRight className="w-4 h-4 text-muted-foreground/60 shrink-0" />
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
