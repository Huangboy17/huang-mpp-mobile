/**
 * src/core/ganttTimelineMath.js
 * Pure deterministic UTC timeline math & MS Project / Huang Build color palette
 * supporting continuous PDF-style pinch-to-zoom from multi-year Fit to day-by-day view.
 */

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const GANTT_COLORS = {
  CRITICAL_PLAN: '#C0565B',
  CRITICAL_PLAN_BORDER: '#9F4247',
  NORMAL_PLAN: '#2F855A',
  NORMAL_PLAN_BORDER: '#256B48',
  PROGRESS_FILL: '#1D4ED8',
  ACTUAL: '#3B82B6',
  BASELINE: '#94A3B8',
  SUMMARY: '#334155',
  SUMMARY_DARK: '#94A3B8',
  DEPENDENCY: '#64748B',
  TODAY_LINE: '#DC6B4A',
  TODAY_BADGE_BG: '#D15B3B',
};

export function parseDateToUtcMs(dateInput) {
  if (dateInput === null || dateInput === undefined || dateInput === '') return null;
  if (typeof dateInput === 'number' && Number.isFinite(dateInput)) return dateInput;
  if (dateInput instanceof Date) {
    if (Number.isNaN(dateInput.getTime())) return null;
    return Date.UTC(dateInput.getUTCFullYear(), dateInput.getUTCMonth(), dateInput.getUTCDate());
  }
  const str = String(dateInput).trim();
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]) - 1;
    const d = Number(iso[3]);
    const utc = Date.UTC(y, m, d);
    return Number.isNaN(utc) ? null : utc;
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return null;
  return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

export function formatDateVN(dateInput, fallback = '—') {
  const utc = parseDateToUtcMs(dateInput);
  if (utc === null) return fallback;
  const d = new Date(utc);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatShortDateVN(dateInput, fallback = '—') {
  const utc = parseDateToUtcMs(dateInput);
  if (utc === null) return fallback;
  const d = new Date(utc);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export function getVietnamTodayUtcMs(refDate = new Date()) {
  const vnMs = refDate.getTime() + 7 * 60 * 60 * 1000;
  const d = new Date(vnMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function computeTimelineBounds(tasks = [], projectStart = null, projectFinish = null) {
  let minUtc = parseDateToUtcMs(projectStart);
  let maxUtc = parseDateToUtcMs(projectFinish);

  for (const t of tasks) {
    const candidates = [t.start, t.finish, t.baselineStart, t.baselineFinish, t.actualStart, t.actualFinish];
    for (const c of candidates) {
      const ms = parseDateToUtcMs(c);
      if (ms === null) continue;
      if (minUtc === null || ms < minUtc) minUtc = ms;
      if (maxUtc === null || ms > maxUtc) maxUtc = ms;
    }
  }

  if (minUtc === null || maxUtc === null) {
    const today = getVietnamTodayUtcMs();
    minUtc = today - 15 * MS_PER_DAY;
    maxUtc = today + 60 * MS_PER_DAY;
  }

  const rawSpanDays = Math.max(1, Math.round((maxUtc - minUtc) / MS_PER_DAY) + 1);
  const padBefore = Math.max(7, Math.min(21, Math.round(rawSpanDays * 0.04)));
  const padAfter = Math.max(14, Math.min(45, Math.round(rawSpanDays * 0.08)));

  const startUtc = minUtc - padBefore * MS_PER_DAY;
  const endUtc = maxUtc + padAfter * MS_PER_DAY;
  const totalDays = Math.max(14, Math.round((endUtc - startUtc) / MS_PER_DAY) + 1);

  return { startUtc, endUtc, totalDays, rawSpanDays };
}

export function dateToX(dateInput, startUtc, pixelsPerDay) {
  const ms = parseDateToUtcMs(dateInput);
  if (ms === null || startUtc === null) return null;
  return ((ms - startUtc) / MS_PER_DAY) * pixelsPerDay;
}

export function getBarMetrics(startIso, finishIso, startUtc, pixelsPerDay, { isMilestone = false } = {}) {
  const sMs = parseDateToUtcMs(startIso);
  const eMs = parseDateToUtcMs(finishIso || startIso);
  if (sMs === null) return null;
  const effectiveEnd = eMs !== null && eMs >= sMs ? eMs : sMs;
  const left = ((sMs - startUtc) / MS_PER_DAY) * pixelsPerDay;
  if (isMilestone) {
    return { left, width: 10 };
  }
  const days = Math.max(1, Math.round((effectiveEnd - sMs) / MS_PER_DAY) + 1);
  const width = Math.max(5, days * pixelsPerDay);
  return { left, width };
}

/**
 * Dynamically generates MS Project style 2-tier calendar headers based on continuous pixelsPerDay.
 * Automatically transitions smoothly as user pinch-zooms:
 *   >= 20 px/day: Month / Day
 *   >= 5 px/day : Month / Week (T2..CN)
 *   >= 1.6 px/day: Year / Month
 *   < 1.6 px/day : Year / Quarter
 */
export function buildAdaptiveTwoTierHeaders(startUtc, endUtc, pixelsPerDay) {
  const topRow = [];
  const bottomRow = [];
  const totalWidth = Math.max(1, ((endUtc - startUtc) / MS_PER_DAY + 1) * pixelsPerDay);

  const clampCell = (cellStartUtc, cellEndUtc, label) => {
    const left = Math.max(0, ((cellStartUtc - startUtc) / MS_PER_DAY) * pixelsPerDay);
    const right = Math.min(totalWidth, ((cellEndUtc - startUtc) / MS_PER_DAY) * pixelsPerDay);
    const width = right - left;
    if (width <= 0.5) return null;
    return { left, width, label };
  };

  const startD = new Date(startUtc);
  const endD = new Date(endUtc);
  const startYear = startD.getUTCFullYear();
  const endYear = endD.getUTCFullYear();

  if (pixelsPerDay >= 20) {
    // Top: Tháng MM/YYYY, Bottom: Ngày DD
    let y = startYear;
    let m = startD.getUTCMonth();
    while (Date.UTC(y, m, 1) <= endUtc) {
      const mStart = Date.UTC(y, m, 1);
      const mNext = Date.UTC(y, m + 1, 1);
      const cell = clampCell(mStart, mNext, `Tháng ${m + 1}/${y}`);
      if (cell) topRow.push(cell);
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    for (let cur = startUtc; cur <= endUtc; cur += MS_PER_DAY) {
      const d = new Date(cur);
      const cell = clampCell(cur, cur + MS_PER_DAY, String(d.getUTCDate()));
      if (cell) bottomRow.push({ ...cell, isWeekend: d.getUTCDay() === 0 || d.getUTCDay() === 6 });
    }
  } else if (pixelsPerDay >= 5) {
    // Top: Tháng MM/YYYY, Bottom: Tuần (DD/MM)
    let y = startYear;
    let m = startD.getUTCMonth();
    while (Date.UTC(y, m, 1) <= endUtc) {
      const mStart = Date.UTC(y, m, 1);
      const mNext = Date.UTC(y, m + 1, 1);
      const cell = clampCell(mStart, mNext, `T${m + 1}/${y}`);
      if (cell) topRow.push(cell);
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    // Align to Monday
    const startDow = startD.getUTCDay();
    const diffToMon = startDow === 0 ? -6 : 1 - startDow;
    for (let cur = startUtc + diffToMon * MS_PER_DAY; cur <= endUtc; cur += 7 * MS_PER_DAY) {
      const d = new Date(cur);
      const label = `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const cell = clampCell(cur, cur + 7 * MS_PER_DAY, label);
      if (cell) bottomRow.push(cell);
    }
  } else if (pixelsPerDay >= 1.5) {
    // Top: Năm YYYY, Bottom: T1..T12
    for (let y = startYear; y <= endYear; y++) {
      const cell = clampCell(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1), `Năm ${y}`);
      if (cell) topRow.push(cell);
      for (let m = 0; m < 12; m++) {
        const mStart = Date.UTC(y, m, 1);
        const mNext = Date.UTC(y, m + 1, 1);
        if (mNext < startUtc || mStart > endUtc) continue;
        const mCell = clampCell(mStart, mNext, `T${m + 1}`);
        if (mCell) bottomRow.push(mCell);
      }
    }
  } else {
    // Top: Năm YYYY, Bottom: Q1..Q4
    for (let y = startYear; y <= endYear; y++) {
      const cell = clampCell(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1), `${y}`);
      if (cell) topRow.push(cell);
      for (let q = 0; q < 4; q++) {
        const qStart = Date.UTC(y, q * 3, 1);
        const qNext = Date.UTC(y, (q + 1) * 3, 1);
        if (qNext < startUtc || qStart > endUtc) continue;
        const qCell = clampCell(qStart, qNext, `Q${q + 1}`);
        if (qCell) bottomRow.push(qCell);
      }
    }
  }

  return { topRow, bottomRow };
}

/**
 * Orthogonal Microsoft Project dependency connector path (FS, SS, FF, SF).
 */
export function calculateOrthogonalPath(fromX, fromY, toX, toY, type, rowHeight = 36) {
  const stub = 10;
  if (type === 'SS') {
    const minX = Math.min(fromX, toX) - stub;
    return `M ${fromX} ${fromY} L ${minX} ${fromY} L ${minX} ${toY} L ${toX} ${toY}`;
  }
  if (type === 'FF') {
    const maxX = Math.max(fromX, toX) + stub;
    return `M ${fromX} ${fromY} L ${maxX} ${fromY} L ${maxX} ${toY} L ${toX} ${toY}`;
  }
  if (type === 'SF') {
    const exitX = fromX - stub;
    const enterX = toX + stub;
    const gutterY = fromY < toY ? fromY + rowHeight / 2 : fromY - rowHeight / 2;
    return `M ${fromX} ${fromY} L ${exitX} ${fromY} L ${exitX} ${gutterY} L ${enterX} ${gutterY} L ${enterX} ${toY} L ${toX} ${toY}`;
  }
  // FS default
  if (toX >= fromX + stub * 2) {
    const stepX = fromX + (toX - fromX) / 2;
    return `M ${fromX} ${fromY} L ${stepX} ${fromY} L ${stepX} ${toY} L ${toX} ${toY}`;
  }
  const gutterY = fromY < toY ? fromY + rowHeight / 2 : fromY - rowHeight / 2;
  return `M ${fromX} ${fromY} L ${fromX + stub} ${fromY} L ${fromX + stub} ${gutterY} L ${toX - stub} ${gutterY} L ${toX - stub} ${toY} L ${toX} ${toY}`;
}
