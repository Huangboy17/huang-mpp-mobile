import React from 'react';
import {
  X,
  Flame,
  Flag,
  Layers,
  GitBranch,
  ArrowRight,
  Users,
  FileText,
} from 'lucide-react';
import { formatDateVN, GANTT_COLORS } from '../core/ganttTimelineMath.js';

export default function TaskInspectorModal({ task, document, onClose, onJumpToTask }) {
  if (!task || !document) return null;

  const preds = (document.predecessorsByTask?.get(task.id) || []).map((rel) => ({
    rel,
    linked: document.taskById?.get(rel.predecessorId) || null,
  }));
  const succs = (document.successorsByTask?.get(task.id) || []).map((rel) => ({
    rel,
    linked: document.taskById?.get(rel.successorId) || null,
  }));

  const formatRelTag = (rel) => {
    if (!rel.lagDays) return rel.type;
    return rel.lagDays > 0 ? `${rel.type} +${rel.lagDays}d` : `${rel.type} ${rel.lagDays}d`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thông tin công việc"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-card border-t sm:border border-border rounded-t-2xl sm:rounded-2xl max-h-[82vh] flex flex-col shadow-2xl safe-bottom"
      >
        <div className="shrink-0 px-4 py-3 border-b border-border/70 flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center flex-wrap gap-1.5">
              <span className="font-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-muted text-foreground">
                #{task.taskNumber} · WBS {task.wbs}
              </span>
              {task.summary && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-500/15 text-foreground inline-flex items-center gap-1">
                  <Layers className="w-3 h-3" /> Nhóm
                </span>
              )}
              {task.milestone && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/15 text-primary inline-flex items-center gap-1">
                  <Flag className="w-3 h-3" /> Mốc
                </span>
              )}
              {task.critical && !task.summary && (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded text-white inline-flex items-center gap-1"
                  style={{ backgroundColor: GANTT_COLORS.CRITICAL_PLAN }}
                >
                  <Flame className="w-3 h-3" /> Đường găng
                </span>
              )}
            </div>
            <h3 className="text-sm font-bold text-foreground leading-snug">{task.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto mobile-scroll px-4 py-3 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-muted/50 p-2.5">
              <div className="text-[10px] text-muted-foreground">Thời lượng</div>
              <div className="font-bold text-foreground mt-0.5">{task.durationText}</div>
            </div>
            <div className="rounded-xl bg-muted/50 p-2.5">
              <div className="text-[10px] text-muted-foreground">% Hoàn thành</div>
              <div className="font-bold mt-0.5" style={{ color: GANTT_COLORS.ACTUAL }}>
                {task.percentComplete}%
              </div>
            </div>
            <div className="rounded-xl bg-muted/50 p-2.5">
              <div className="text-[10px] text-muted-foreground">Bắt đầu</div>
              <div className="font-semibold text-foreground mt-0.5 tabular-nums">
                {formatDateVN(task.start)}
              </div>
            </div>
            <div className="rounded-xl bg-muted/50 p-2.5">
              <div className="text-[10px] text-muted-foreground">Kết thúc</div>
              <div className="font-semibold text-foreground mt-0.5 tabular-nums">
                {formatDateVN(task.finish)}
              </div>
            </div>
          </div>

          {(task.actualStart || task.actualFinish) && (
            <div className="rounded-xl border border-border/70 bg-muted/30 p-2.5 flex items-center justify-between">
              <span className="text-muted-foreground font-medium">Thực tế (trong file)</span>
              <span className="font-semibold text-foreground tabular-nums">
                {formatDateVN(task.actualStart)} → {formatDateVN(task.actualFinish)}
              </span>
            </div>
          )}

          {(task.baselineStart || task.baselineFinish) && (
            <div className="rounded-xl border border-border/70 bg-muted/30 p-2.5 flex items-center justify-between">
              <span className="text-muted-foreground font-medium">Baseline (trong file)</span>
              <span className="font-semibold text-foreground tabular-nums">
                {formatDateVN(task.baselineStart)} → {formatDateVN(task.baselineFinish)}
              </span>
            </div>
          )}

          {task.totalSlackText && (
            <div className="rounded-xl border border-border/70 bg-muted/30 p-2.5 flex items-center justify-between">
              <span className="text-muted-foreground font-medium">Dự trữ (Total Slack)</span>
              <span className="font-semibold text-foreground">{task.totalSlackText}</span>
            </div>
          )}

          {(preds.length > 0 || succs.length > 0) && (
            <div className="space-y-2 pt-1">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5" /> Liên kết phụ thuộc
              </div>
              {preds.map(({ rel, linked }) => (
                <button
                  key={rel.id}
                  type="button"
                  disabled={!linked}
                  onClick={() => linked && onJumpToTask(linked)}
                  className="w-full text-left rounded-lg bg-muted/50 border border-border/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="truncate">
                    <span className="text-muted-foreground mr-1">Tiền nhiệm:</span>
                    <strong className="font-mono text-primary mr-1">{linked?.wbs || rel.predecessorId}</strong>
                    {linked?.name || ''}
                  </span>
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-card border border-border shrink-0">
                    {formatRelTag(rel)}
                  </span>
                </button>
              ))}
              {succs.map(({ rel, linked }) => (
                <button
                  key={rel.id}
                  type="button"
                  disabled={!linked}
                  onClick={() => linked && onJumpToTask(linked)}
                  className="w-full text-left rounded-lg bg-muted/50 border border-border/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="truncate inline-flex items-center gap-1">
                    <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                    <span className="text-muted-foreground">Kế nhiệm:</span>
                    <strong className="font-mono text-primary">{linked?.wbs || rel.successorId}</strong>
                    <span className="truncate">{linked?.name || ''}</span>
                  </span>
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-card border border-border shrink-0">
                    {formatRelTag(rel)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {Array.isArray(task.resourceNames) && task.resourceNames.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <Users className="w-3.5 h-3.5" /> Nguồn lực
              </div>
              <div className="flex flex-wrap gap-1.5">
                {task.resourceNames.map((r, i) => (
                  <span key={i} className="px-2 py-0.5 rounded-full bg-muted border border-border/70 text-[11px]">
                    {r}
                  </span>
                ))}
              </div>
            </div>
          )}

          {task.notes && (
            <div className="space-y-1">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" /> Ghi chú gốc
              </div>
              <p className="rounded-xl bg-muted/40 border border-border/70 p-2.5 whitespace-pre-wrap text-foreground/90 leading-relaxed">
                {task.notes}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
