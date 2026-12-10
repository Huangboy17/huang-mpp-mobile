import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowLeft,
  FolderOpen,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  ChevronRight,
  ChevronDown,
  Sun,
  Moon,
  GripVertical,
  ChevronsUpDown,
  ChevronsDownUp,
} from 'lucide-react';
import {
  GANTT_COLORS,
  computeTimelineBounds,
  dateToX,
  getBarMetrics,
  buildAdaptiveTwoTierHeaders,
  calculateOrthogonalPath,
  formatShortDateVN,
} from '../core/ganttTimelineMath.js';
import { computeVisibleMppRows } from '../core/mppDocumentModel.js';

const ROW_HEIGHT = 36;
const HEADER_HEIGHT = 44;
const WBS_TABLE_TOTAL_WIDTH = 520; // #, WBS, Tên CV, Thời lượng, Bắt đầu, Kết thúc, % HT
const MIN_SPLIT_PCT = 18;
const MAX_SPLIT_PCT = 76;
const MAX_PPD = 48; // Day-by-day zoom ceiling

export default function MppSplitViewer({
  document,
  theme,
  onToggleTheme,
  onCloseFile,
  onOpenAnotherFile,
  onSelectTask,
  selectedTaskId,
}) {
  const rootRef = useRef(null);
  const wbsScrollRef = useRef(null);
  const ganttScrollRef = useRef(null);
  const scrollSyncSourceRef = useRef(null);
  const pendingScrollLeftRef = useRef(null);
  const pinchRef = useRef(null);
  const splitterDragRef = useRef(null);

  const [containerWidth, setContainerWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const [splitPercent, setSplitPercent] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth > window.innerHeight ? 38 : 44
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState(() => new Set());
  const [pixelsPerDay, setPixelsPerDay] = useState(null); // null => auto-Fit on load

  // Reset viewer cleanly when opening a new file
  useEffect(() => {
    setCollapsedIds(new Set());
    setPixelsPerDay(null);
    if (wbsScrollRef.current) {
      wbsScrollRef.current.scrollTop = 0;
      wbsScrollRef.current.scrollLeft = 0;
    }
    if (ganttScrollRef.current) {
      ganttScrollRef.current.scrollTop = 0;
      ganttScrollRef.current.scrollLeft = 0;
    }
  }, [document?.fileName, document?.totalTasks]);

  // Track viewport size & portrait/landscape orientation seamlessly
  useEffect(() => {
    const updateDims = () => {
      const w = rootRef.current?.clientWidth || window.innerWidth || 390;
      const h = rootRef.current?.clientHeight || window.innerHeight || 700;
      setContainerWidth(w);
      const nextLandscape = w > h;
      setIsLandscape((prev) => {
        if (prev !== nextLandscape) {
          setSplitPercent(nextLandscape ? 38 : 44);
        }
        return nextLandscape;
      });
    };
    updateDims();
    if (typeof ResizeObserver !== 'undefined' && rootRef.current) {
      const ro = new ResizeObserver(updateDims);
      ro.observe(rootRef.current);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateDims);
    return () => window.removeEventListener('resize', updateDims);
  }, []);

  const visibleRows = useMemo(
    () => computeVisibleMppRows(document?.tasks || [], collapsedIds),
    [document?.tasks, collapsedIds]
  );

  const bounds = useMemo(
    () => computeTimelineBounds(document?.tasks || [], document?.startDate, document?.finishDate),
    [document]
  );

  const leftPaneWidth = Math.max(110, Math.round((containerWidth * splitPercent) / 100));
  const ganttPaneWidth = Math.max(140, containerWidth - leftPaneWidth - 6);

  // Exact Fit pixelsPerDay so the entire project fits neatly in the right Gantt pane
  const fitPixelsPerDay = useMemo(() => {
    const raw = (ganttPaneWidth - 16) / Math.max(1, bounds.totalDays);
    return Math.max(0.35, Math.min(28, raw));
  }, [ganttPaneWidth, bounds.totalDays]);

  const effectivePpd = pixelsPerDay !== null ? pixelsPerDay : fitPixelsPerDay;
  const minPpd = Math.max(0.25, fitPixelsPerDay * 0.65);
  const zoomPercent = Math.round((effectivePpd / Math.max(0.1, fitPixelsPerDay)) * 100);
  const chartWidth = Math.max(ganttPaneWidth, Math.ceil(bounds.totalDays * effectivePpd));

  const headers = useMemo(
    () => buildAdaptiveTwoTierHeaders(bounds.startUtc, bounds.endUtc, effectivePpd),
    [bounds.startUtc, bounds.endUtc, effectivePpd]
  );

  const todayX = useMemo(() => {
    const x = dateToX(document?.todayUtc, bounds.startUtc, effectivePpd);
    return typeof x === 'number' && x >= 0 && x <= chartWidth ? x : null;
  }, [document?.todayUtc, bounds.startUtc, effectivePpd, chartWidth]);

  // Apply focal-point scrollLeft synchronously after pixelsPerDay state commits (zero visual jump!)
  useLayoutEffect(() => {
    if (pendingScrollLeftRef.current !== null && ganttScrollRef.current) {
      ganttScrollRef.current.scrollLeft = Math.max(0, pendingScrollLeftRef.current);
      pendingScrollLeftRef.current = null;
    }
  }, [effectivePpd]);

  // Shared vertical virtualizer keeping WBS & Gantt 100% locked row-for-row
  const rowVirtualizer = useVirtualizer({
    count: visibleRows.length,
    getScrollElement: () => ganttScrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalBodyHeight = Math.max(ROW_HEIGHT * 4, rowVirtualizer.getTotalSize());

  // Bidirectional vertical scroll lock (WBS <-> Gantt) with zero drift
  const handleWbsScroll = useCallback(() => {
    if (scrollSyncSourceRef.current === 'gantt') return;
    const wbsEl = wbsScrollRef.current;
    const ganttEl = ganttScrollRef.current;
    if (!wbsEl || !ganttEl) return;
    if (Math.abs(ganttEl.scrollTop - wbsEl.scrollTop) > 0.5) {
      scrollSyncSourceRef.current = 'wbs';
      ganttEl.scrollTop = wbsEl.scrollTop;
      requestAnimationFrame(() => {
        if (scrollSyncSourceRef.current === 'wbs') scrollSyncSourceRef.current = null;
      });
    }
  }, []);

  const handleGanttScroll = useCallback(() => {
    if (scrollSyncSourceRef.current === 'wbs') return;
    const wbsEl = wbsScrollRef.current;
    const ganttEl = ganttScrollRef.current;
    if (!wbsEl || !ganttEl) return;
    if (Math.abs(wbsEl.scrollTop - ganttEl.scrollTop) > 0.5) {
      scrollSyncSourceRef.current = 'gantt';
      wbsEl.scrollTop = ganttEl.scrollTop;
      requestAnimationFrame(() => {
        if (scrollSyncSourceRef.current === 'gantt') scrollSyncSourceRef.current = null;
      });
    }
  }, []);

  // Focal-point zoom helper: keeps the date at viewport offset `focalViewportX` pinned in place
  const zoomAroundViewportX = useCallback(
    (nextPpdRaw, focalViewportX) => {
      const ganttEl = ganttScrollRef.current;
      const clampedNext = Math.max(minPpd, Math.min(MAX_PPD, nextPpdRaw));
      if (ganttEl) {
        const safeFocal = typeof focalViewportX === 'number' ? focalViewportX : ganttEl.clientWidth / 2;
        const contentXBefore = ganttEl.scrollLeft + safeFocal;
        const dayOffset = contentXBefore / Math.max(0.05, effectivePpd);
        pendingScrollLeftRef.current = Math.max(0, dayOffset * clampedNext - safeFocal);
      }
      setPixelsPerDay(clampedNext);
    },
    [effectivePpd, minPpd]
  );

  const handleZoomIn = useCallback(() => {
    zoomAroundViewportX(effectivePpd * 1.35);
  }, [effectivePpd, zoomAroundViewportX]);

  const handleZoomOut = useCallback(() => {
    zoomAroundViewportX(effectivePpd / 1.35);
  }, [effectivePpd, zoomAroundViewportX]);

  const handleZoomFit = useCallback(() => {
    pendingScrollLeftRef.current = 0;
    setPixelsPerDay(null);
  }, []);

  // True PDF-style 2-finger pinch-to-zoom focused right at the midpoint between both fingers
  const handleGanttTouchStart = useCallback(
    (e) => {
      if (e.touches && e.touches.length === 2 && ganttScrollRef.current) {
        const rect = ganttScrollRef.current.getBoundingClientRect();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
        const focalDay = (ganttScrollRef.current.scrollLeft + midX) / Math.max(0.05, effectivePpd);
        pinchRef.current = {
          initialDist: dist,
          initialPpd: effectivePpd,
          focalDay,
          midX,
        };
      }
    },
    [effectivePpd]
  );

  const handleGanttTouchMove = useCallback(
    (e) => {
      if (e.touches && e.touches.length === 2 && pinchRef.current && ganttScrollRef.current) {
        if (e.cancelable) e.preventDefault();
        const rect = ganttScrollRef.current.getBoundingClientRect();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
        const curMidX = (t0.clientX + t1.clientX) / 2 - rect.left;
        const ratio = dist / pinchRef.current.initialDist;
        const nextPpd = Math.max(minPpd, Math.min(MAX_PPD, pinchRef.current.initialPpd * ratio));
        pendingScrollLeftRef.current = Math.max(0, pinchRef.current.focalDay * nextPpd - curMidX);
        setPixelsPerDay(nextPpd);
      }
    },
    [minPpd]
  );

  const handleGanttTouchEnd = useCallback((e) => {
    if (!e.touches || e.touches.length < 2) {
      pinchRef.current = null;
    }
  }, []);

  // Desktop Ctrl+Wheel / trackpad pinch support
  const handleGanttWheel = useCallback(
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = ganttScrollRef.current?.getBoundingClientRect();
      const focalX = rect ? e.clientX - rect.left : undefined;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      zoomAroundViewportX(effectivePpd * factor, focalX);
    },
    [effectivePpd, zoomAroundViewportX]
  );

  // Draggable vertical splitter between WBS & Gantt (Touch + Mouse)
  const startSplitterDrag = useCallback((clientX) => {
    splitterDragRef.current = { startX: clientX, startPct: splitPercent };
    const onMove = (ev) => {
      const cx = ev.touches ? ev.touches[0].clientX : ev.clientX;
      if (!splitterDragRef.current || !containerWidth) return;
      const deltaPct = ((cx - splitterDragRef.current.startX) / containerWidth) * 100;
      const next = Math.max(MIN_SPLIT_PCT, Math.min(MAX_SPLIT_PCT, splitterDragRef.current.startPct + deltaPct));
      setSplitPercent(Math.round(next * 10) / 10);
    };
    const onEnd = () => {
      splitterDragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
  }, [splitPercent, containerWidth]);

  const toggleCollapse = useCallback((taskId) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const toggleExpandCollapseAll = useCallback(() => {
    if (collapsedIds.size > 0) {
      setCollapsedIds(new Set());
      return;
    }
    const allGroups = new Set(
      (document?.tasks || []).filter((t) => t.hasChildren).map((t) => t.id)
    );
    setCollapsedIds(allGroups);
  }, [collapsedIds.size, document?.tasks]);

  // Visible dependency SVG lines (only links touching visible window -> 60 FPS for 5,000+ rows)
  const rowIndexMap = useMemo(() => {
    const map = new Map();
    visibleRows.forEach((r, idx) => map.set(r.id, idx));
    return map;
  }, [visibleRows]);

  const visibleRelationLines = useMemo(() => {
    if (!document?.relations?.length || virtualItems.length === 0) return [];
    const minIdx = Math.max(0, virtualItems[0].index - 8);
    const maxIdx = Math.min(visibleRows.length - 1, virtualItems[virtualItems.length - 1].index + 8);
    const lines = [];

    for (const rel of document.relations) {
      const fromIdx = rowIndexMap.get(rel.predecessorId);
      const toIdx = rowIndexMap.get(rel.successorId);
      if (fromIdx === undefined || toIdx === undefined) continue;
      if ((fromIdx < minIdx && toIdx < minIdx) || (fromIdx > maxIdx && toIdx > maxIdx)) continue;

      const pred = visibleRows[fromIdx].task;
      const succ = visibleRows[toIdx].task;
      const pBar = getBarMetrics(pred.start, pred.finish, bounds.startUtc, effectivePpd, { isMilestone: pred.milestone });
      const sBar = getBarMetrics(succ.start, succ.finish, bounds.startUtc, effectivePpd, { isMilestone: succ.milestone });
      if (!pBar || !sBar) continue;

      const fromX = rel.type === 'SS' || rel.type === 'SF' ? pBar.left : pBar.left + pBar.width;
      const toX = rel.type === 'FF' || rel.type === 'SF' ? sBar.left + sBar.width : sBar.left;
      const fromY = fromIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
      const toY = toIdx * ROW_HEIGHT + ROW_HEIGHT / 2;

      lines.push({
        id: rel.id,
        path: calculateOrthogonalPath(fromX, fromY, toX, toY, rel.type, ROW_HEIGHT),
        isCritical: Boolean(pred.critical && succ.critical),
      });
    }
    return lines;
  }, [document?.relations, virtualItems, visibleRows, rowIndexMap, bounds.startUtc, effectivePpd]);

  if (!document) return null;

  return (
    <div ref={rootRef} className="h-full w-full flex flex-col bg-background text-foreground overflow-hidden relative">
      {/* Minimal PDF-Reader Top Bar (ẩn hoàn toàn khi Toàn màn hình) */}
      {!isFullscreen && (
        <header className="safe-top shrink-0 bg-card border-b border-border/80 z-30">
          <div className="h-11 px-2 flex items-center justify-between gap-1.5">
            {/* Trái: Đóng file + Tên file gốc */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={onCloseFile}
                aria-label="Đóng tệp"
                className="w-8 h-8 rounded-lg hover:bg-muted active:scale-95 flex items-center justify-center text-foreground shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="text-xs font-bold text-foreground truncate leading-tight">
                  {document.projectTitle}
                </div>
                <div className="text-[10px] text-muted-foreground truncate">
                  {document.fileName} · {visibleRows.length}/{document.totalTasks} dòng
                </div>
              </div>
            </div>

            {/* Phải: Zoom (- / Fit / +) + Toàn màn hình + Mở file + Sáng/Tối */}
            <div className="flex items-center gap-1 shrink-0">
              <div className="flex items-center rounded-lg bg-muted/70 border border-border/80 p-0.5">
                <button
                  type="button"
                  onClick={handleZoomOut}
                  aria-label="Thu nhỏ"
                  data-testid="btn-zoom-out"
                  className="w-7 h-6 rounded flex items-center justify-center text-foreground active:bg-card"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleZoomFit}
                  aria-label="Vừa màn hình"
                  data-testid="btn-zoom-fit"
                  className="px-2 h-6 rounded text-[10.5px] font-bold text-foreground active:bg-card tabular-nums"
                >
                  {pixelsPerDay === null ? 'Fit' : `${zoomPercent}%`}
                </button>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  aria-label="Phóng to"
                  data-testid="btn-zoom-in"
                  className="w-7 h-6 rounded flex items-center justify-center text-foreground active:bg-card"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsFullscreen(true)}
                aria-label="Toàn màn hình"
                data-testid="btn-fullscreen"
                className="w-8 h-8 rounded-lg border border-border/80 bg-muted/60 flex items-center justify-center text-foreground"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>

              {isLandscape && (
                <button
                  type="button"
                  onClick={onOpenAnotherFile}
                  aria-label="Mở file khác"
                  className="w-8 h-8 rounded-lg border border-border/80 bg-muted/60 flex items-center justify-center text-foreground"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Đổi sáng tối"
                className="w-8 h-8 rounded-lg border border-border/80 bg-muted/60 flex items-center justify-center text-foreground"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Nút nổi siêu gọn khi đang ở chế độ Toàn màn hình */}
      {isFullscreen && (
        <div className="fixed top-2 right-2 z-40 safe-top flex items-center gap-1 px-1.5 py-1 rounded-xl bg-card/90 backdrop-blur-md border border-border shadow-lg">
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Thu nhỏ"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-foreground active:bg-muted"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleZoomFit}
            className="px-1.5 h-7 rounded-lg text-[10.5px] font-bold text-foreground active:bg-muted"
          >
            Fit
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Phóng to"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-foreground active:bg-muted"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            aria-label="Thoát toàn màn hình"
            data-testid="btn-exit-fullscreen"
            className="w-7 h-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* HAI KHU VỰC SONG SONG CHUẨN MICROSOFT PROJECT: WBS TRÁI | SPLITTER | GANTT PHẢI */}
      <div
        data-testid="mpp-split-viewer"
        className="flex-1 flex min-h-0 w-full overflow-hidden bg-card"
      >
        {/* KHU VỰC TRÁI: BẢNG CÔNG VIỆC WBS NGUYÊN BẢN */}
        <div
          ref={wbsScrollRef}
          onScroll={handleWbsScroll}
          data-testid="wbs-pane"
          style={{ width: `${leftPaneWidth}px` }}
          className="shrink-0 h-full overflow-auto gantt-touch-surface no-scrollbar border-r border-border bg-card"
        >
          <div style={{ width: `${WBS_TABLE_TOTAL_WIDTH}px`, minHeight: `${HEADER_HEIGHT + totalBodyHeight}px`, position: 'relative' }}>
            {/* Sticky WBS Column Header */}
            <div
              className="sticky top-0 z-20 flex items-center bg-muted border-b border-border text-[10.5px] font-bold text-foreground select-none"
              style={{ height: `${HEADER_HEIGHT}px`, width: `${WBS_TABLE_TOTAL_WIDTH}px` }}
            >
              <div className="w-8 px-1 text-center border-r border-border/70 h-full flex items-center justify-center shrink-0">
                #
              </div>
              <div className="w-14 px-1.5 border-r border-border/70 h-full flex items-center shrink-0">
                WBS
              </div>
              <div className="w-[216px] px-2 border-r border-border/70 h-full flex items-center justify-between shrink-0">
                <span>Tên công việc</span>
                <button
                  type="button"
                  onClick={toggleExpandCollapseAll}
                  aria-label="Mở rộng / Thu gọn tất cả"
                  className="p-0.5 rounded hover:bg-background/60 text-muted-foreground"
                >
                  {collapsedIds.size > 0 ? (
                    <ChevronsUpDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronsDownUp className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <div className="w-16 px-1.5 text-right border-r border-border/70 h-full flex items-center justify-end shrink-0">
                Thời lượng
              </div>
              <div className="w-[68px] px-1.5 text-center border-r border-border/70 h-full flex items-center justify-center shrink-0">
                Bắt đầu
              </div>
              <div className="w-[68px] px-1.5 text-center border-r border-border/70 h-full flex items-center justify-center shrink-0">
                Kết thúc
              </div>
              <div className="w-12 px-1 text-right h-full flex items-center justify-end shrink-0">
                % HT
              </div>
            </div>

            {/* Virtualized WBS Rows — cùng tọa độ Y với Gantt */}
            <div style={{ height: `${totalBodyHeight}px`, position: 'relative' }}>
              {virtualItems.map((vRow) => {
                const row = visibleRows[vRow.index];
                const { task, depth, isCollapsed } = row;
                const isSelected = selectedTaskId === row.id;

                return (
                  <div
                    key={row.id}
                    onClick={() => onSelectTask(task)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: `${WBS_TABLE_TOTAL_WIDTH}px`,
                      height: `${ROW_HEIGHT}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className={`flex items-center border-b border-border/50 text-[11px] cursor-pointer select-none ${
                      isSelected
                        ? 'bg-primary/12'
                        : task.summary
                          ? 'bg-muted/40 font-bold'
                          : vRow.index % 2 === 1
                            ? 'bg-muted/10'
                            : 'bg-card'
                    }`}
                  >
                    <div className="w-8 px-1 text-center text-[10px] text-muted-foreground font-mono border-r border-border/40 h-full flex items-center justify-center shrink-0">
                      {task.taskNumber}
                    </div>
                    <div className="w-14 px-1.5 text-[10px] text-muted-foreground font-mono truncate border-r border-border/40 h-full flex items-center shrink-0">
                      {task.wbs}
                    </div>
                    <div
                      className="w-[216px] pr-1.5 border-r border-border/40 h-full flex items-center gap-0.5 min-w-0 shrink-0"
                      style={{ paddingLeft: `${4 + Math.min(depth * 11, 55)}px` }}
                    >
                      {task.hasChildren ? (
                        <button
                          type="button"
                          aria-label={isCollapsed ? 'Mở rộng' : 'Thu gọn'}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCollapse(row.id);
                          }}
                          className="w-5 h-5 rounded flex items-center justify-center text-muted-foreground shrink-0"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      ) : (
                        <span
                          className="w-1.5 h-1.5 rounded-full mx-1.5 shrink-0"
                          style={{
                            backgroundColor: task.critical
                              ? GANTT_COLORS.CRITICAL_PLAN
                              : GANTT_COLORS.NORMAL_PLAN,
                          }}
                        />
                      )}
                      <span
                        className={`truncate ${
                          task.critical && !task.summary ? 'text-[#B4464B] dark:text-[#F08A8F]' : 'text-foreground'
                        }`}
                      >
                        {task.name}
                      </span>
                    </div>
                    <div className="w-16 px-1.5 text-right text-[10.5px] text-muted-foreground truncate border-r border-border/40 h-full flex items-center justify-end shrink-0 tabular-nums">
                      {task.durationText}
                    </div>
                    <div className="w-[68px] px-1 text-center text-[10px] text-muted-foreground border-r border-border/40 h-full flex items-center justify-center shrink-0 tabular-nums">
                      {formatShortDateVN(task.start)}
                    </div>
                    <div className="w-[68px] px-1 text-center text-[10px] text-muted-foreground border-r border-border/40 h-full flex items-center justify-center shrink-0 tabular-nums">
                      {formatShortDateVN(task.finish)}
                    </div>
                    <div
                      className="w-12 px-1.5 text-right text-[10.5px] font-semibold h-full flex items-center justify-end shrink-0 tabular-nums"
                      style={{
                        color:
                          task.percentComplete >= 100
                            ? GANTT_COLORS.NORMAL_PLAN
                            : task.percentComplete > 0
                              ? GANTT_COLORS.ACTUAL
                              : undefined,
                      }}
                    >
                      {task.percentComplete}%
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* THANH KÉO CHIA TỶ LỆ WBS / GANTT (Hỗ trợ cả cảm ứng ngón tay và chuột) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo thay đổi chiều rộng WBS và Gantt"
          onMouseDown={(e) => {
            e.preventDefault();
            startSplitterDrag(e.clientX);
          }}
          onTouchStart={(e) => {
            if (e.touches?.[0]) startSplitterDrag(e.touches[0].clientX);
          }}
          className="w-[6px] shrink-0 bg-muted/80 hover:bg-primary/25 active:bg-primary/40 flex items-center justify-center cursor-col-resize select-none touch-none z-25 border-r border-border"
        >
          <GripVertical className="w-3 h-3 text-muted-foreground/70 pointer-events-none" />
        </div>

        {/* KHU VỰC PHẢI: BIỂU ĐỒ GANTT NGUYÊN BẢN (Focal-Point Pinch Zoom + Pan mượt) */}
        <div
          ref={ganttScrollRef}
          onScroll={handleGanttScroll}
          onTouchStart={handleGanttTouchStart}
          onTouchMove={handleGanttTouchMove}
          onTouchEnd={handleGanttTouchEnd}
          onWheel={handleGanttWheel}
          data-testid="gantt-pane"
          className="flex-1 h-full overflow-auto gantt-touch-surface relative bg-card"
        >
          <div style={{ width: `${chartWidth}px`, minHeight: `${HEADER_HEIGHT + totalBodyHeight}px`, position: 'relative' }}>
            {/* Sticky 2-Tier Calendar Header */}
            <div
              className="sticky top-0 z-20 bg-muted border-b border-border select-none"
              style={{ width: `${chartWidth}px`, height: `${HEADER_HEIGHT}px` }}
            >
              <div className="relative h-[22px] border-b border-border/70">
                {headers.topRow.map((cell, i) => (
                  <div
                    key={`t-${i}`}
                    style={{ left: `${cell.left}px`, width: `${cell.width}px` }}
                    className="absolute top-0 h-full border-r border-border/60 px-1.5 flex items-center text-[10px] font-bold text-foreground truncate"
                  >
                    {cell.label}
                  </div>
                ))}
              </div>
              <div className="relative h-[21px]">
                {headers.bottomRow.map((cell, i) => (
                  <div
                    key={`b-${i}`}
                    style={{ left: `${cell.left}px`, width: `${cell.width}px` }}
                    className={`absolute top-0 h-full border-r border-border/40 px-0.5 flex items-center justify-center text-[9.5px] font-medium truncate ${
                      cell.isWeekend ? 'bg-muted-foreground/10 text-muted-foreground/70' : 'text-muted-foreground'
                    }`}
                  >
                    {cell.label}
                  </div>
                ))}
              </div>
            </div>

            {/* Virtualized Gantt Canvas */}
            <div style={{ width: `${chartWidth}px`, height: `${totalBodyHeight}px`, position: 'relative' }}>
              {/* Đường mốc Hôm nay / Status Date */}
              {todayX !== null && (
                <div
                  style={{ left: `${todayX}px`, borderColor: GANTT_COLORS.TODAY_LINE }}
                  className="absolute top-0 bottom-0 border-l-[1.5px] border-dashed z-15 pointer-events-none"
                />
              )}

              {/* Mũi tên liên kết phụ thuộc FS / SS / FF / SF (chỉ vẽ vùng đang hiển thị) */}
              {visibleRelationLines.length > 0 && (
                <svg
                  className="absolute inset-0 pointer-events-none z-10"
                  style={{ width: `${chartWidth}px`, height: `${totalBodyHeight}px` }}
                >
                  <defs>
                    <marker id="mpp-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                      <path d="M 0 0 L 6 3 L 0 6 z" fill={GANTT_COLORS.DEPENDENCY} />
                    </marker>
                    <marker id="mpp-arrow-crit" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                      <path d="M 0 0 L 6 3 L 0 6 z" fill={GANTT_COLORS.CRITICAL_PLAN} />
                    </marker>
                  </defs>
                  {visibleRelationLines.map((line) => (
                    <path
                      key={line.id}
                      d={line.path}
                      fill="none"
                      stroke={line.isCritical ? GANTT_COLORS.CRITICAL_PLAN : GANTT_COLORS.DEPENDENCY}
                      strokeWidth={line.isCritical ? 1.3 : 1}
                      strokeOpacity={line.isCritical ? 0.8 : 0.55}
                      markerEnd={line.isCritical ? 'url(#mpp-arrow-crit)' : 'url(#mpp-arrow)'}
                    />
                  ))}
                </svg>
              )}

              {/* Các hàng Gantt Virtualized khớp 1-1 với WBS */}
              {virtualItems.map((vRow) => {
                const row = visibleRows[vRow.index];
                const { task } = row;
                const isSelected = selectedTaskId === row.id;
                const bar = getBarMetrics(task.start, task.finish, bounds.startUtc, effectivePpd, {
                  isMilestone: task.milestone,
                });
                const baseBar =
                  task.baselineStart && task.baselineFinish && !task.milestone
                    ? getBarMetrics(task.baselineStart, task.baselineFinish, bounds.startUtc, effectivePpd)
                    : null;

                const barColor = task.critical ? GANTT_COLORS.CRITICAL_PLAN : GANTT_COLORS.NORMAL_PLAN;

                return (
                  <div
                    key={row.id}
                    onClick={() => onSelectTask(task)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: `${chartWidth}px`,
                      height: `${ROW_HEIGHT}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className={`border-b border-border/50 cursor-pointer ${
                      isSelected
                        ? 'bg-primary/12'
                        : task.summary
                          ? 'bg-muted/25'
                          : vRow.index % 2 === 1
                            ? 'bg-muted/10'
                            : 'bg-card'
                    }`}
                  >
                    {/* Thanh Baseline gốc mảnh bên dưới (nếu file có lưu Baseline) */}
                    {baseBar && !task.summary && (
                      <div
                        style={{
                          left: `${baseBar.left}px`,
                          top: '27px',
                          width: `${baseBar.width}px`,
                          backgroundColor: GANTT_COLORS.BASELINE,
                        }}
                        className="absolute h-[3px] rounded-full opacity-70 pointer-events-none"
                      />
                    )}

                    {/* Thanh Gantt chính theo chuẩn Microsoft Project */}
                    {bar && (
                      task.milestone ? (
                        <div
                          style={{ left: `${bar.left}px`, top: '12px' }}
                          className="absolute z-15 flex items-center gap-1.5 pointer-events-none"
                        >
                          <div
                            style={{ backgroundColor: barColor }}
                            className="w-3 h-3 rotate-45 rounded-[2px] shrink-0"
                          />
                          <span className="text-[9.5px] font-semibold text-foreground/85 whitespace-nowrap">
                            {formatShortDateVN(task.start)}
                          </span>
                        </div>
                      ) : task.summary ? (
                        /* Thanh nhóm Summary dạng ngoặc đầu mút chuẩn Microsoft Project */
                        <div
                          style={{ left: `${bar.left}px`, top: '12px', width: `${bar.width}px` }}
                          className="absolute z-15 pointer-events-none"
                        >
                          <div className="h-[6px] w-full bg-slate-700 dark:bg-slate-300 rounded-t-[2px]" />
                          <div className="flex justify-between">
                            <div className="w-0 h-0 border-l-[4px] border-l-slate-700 dark:border-l-slate-300 border-b-[5px] border-b-transparent" />
                            <div className="w-0 h-0 border-r-[4px] border-r-slate-700 dark:border-r-slate-300 border-b-[5px] border-b-transparent" />
                          </div>
                        </div>
                      ) : (
                        /* Thanh công việc lá kèm vệt % hoàn thành bên trong */
                        <div
                          style={{
                            left: `${bar.left}px`,
                            top: '10px',
                            width: `${bar.width}px`,
                            height: '15px',
                            backgroundColor: barColor,
                          }}
                          className="absolute z-15 rounded-[3px] overflow-hidden shadow-2xs pointer-events-none"
                        >
                          {task.percentComplete > 0 && (
                            <div
                              style={{
                                width: `${task.percentComplete}%`,
                                backgroundColor: GANTT_COLORS.ACTUAL,
                              }}
                              className="h-[5px] mt-[5px] rounded-r-full opacity-95"
                            />
                          )}
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
