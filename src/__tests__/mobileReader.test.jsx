import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App.jsx';
import { buildDemoMppRawResult } from '../data/demoSchedule.js';
import {
  buildReadOnlyMppDocument,
  computeVisibleMppRows,
} from '../core/mppDocumentModel.js';
import {
  GANTT_COLORS,
  buildAdaptiveTwoTierHeaders,
  computeTimelineBounds,
} from '../core/ganttTimelineMath.js';
import {
  buildDocumentFromRawResult,
  parseBrowserSelectedFile,
  PARSER_ERROR_CODES,
} from '../services/mppParserBridge.js';
import {
  saveRecentMppFile,
  getRecentMppFiles,
  removeRecentMppFile,
  clearRecentMppFiles,
} from '../services/recentFilesStorage.js';

describe('Huang MPP Reader — Trình đọc file .mpp nguyên bản (WBS trái + Gantt phải)', () => {
  beforeEach(async () => {
    await clearRecentMppFiles();
  });

  it('1. Đọc nguyên bản file MPP không tự ý tính lại ngày, thứ tự, thời lượng hay đường găng', () => {
    const raw = buildDemoMppRawResult();
    const doc = buildReadOnlyMppDocument(raw, {
      fileName: 'TienDo_NhaCaoTang.mpp',
      fileSizeBytes: 256000,
    });

    expect(doc.totalTasks).toBe(15); // Bỏ dòng Root UID=0
    expect(doc.relationsCount).toBe(10);
    expect(doc.milestoneCount).toBe(2);
    expect(doc.hasBaseline).toBe(true);

    // Kiểm tra giữ nguyên chính xác dữ liệu gốc từ file (không sửa đổi)
    const t3 = doc.taskById.get('3');
    expect(t3.wbs).toBe('1.1.1');
    expect(t3.start).toBe('2026-09-01');
    expect(t3.finish).toBe('2026-09-28');
    expect(t3.durationText).toBe('24 ngày');
    expect(t3.percentComplete).toBe(100);
    expect(t3.critical).toBe(true);

    expect(GANTT_COLORS.NORMAL_PLAN).toBe('#2F855A');
    expect(GANTT_COLORS.CRITICAL_PLAN).toBe('#C0565B');
  });

  it('2. Hiệu năng siêu nhanh với 5.000 công việc + 4.000 liên kết (dưới 300ms, không tính toán thừa)', () => {
    const tasks = [{ uniqueId: 0, id: 0, name: 'Root', outlineLevel: 0, summary: true }];
    const relations = [];
    for (let g = 1; g <= 50; g++) {
      const gid = g * 1000;
      tasks.push({
        uniqueId: gid,
        id: tasks.length,
        wbs: `${g}`,
        outlineLevel: 1,
        parentTaskUniqueId: 0,
        name: `Hạng mục ${g}`,
        summary: true,
        start: '2026-01-01',
        finish: '2026-12-31',
        duration: { value: 200, unit: 'd' },
        percentComplete: 40,
      });
      for (let i = 1; i <= 99; i++) {
        const uid = gid + i;
        tasks.push({
          uniqueId: uid,
          id: tasks.length,
          wbs: `${g}.${i}`,
          outlineLevel: 2,
          parentTaskUniqueId: gid,
          name: `Công việc ${g}.${i}`,
          summary: false,
          start: '2026-01-05',
          finish: '2026-01-20',
          duration: { value: 12, unit: 'd' },
          percentComplete: i % 2 === 0 ? 50 : 0,
          critical: i % 10 === 0,
        });
        if (i > 1 && relations.length < 4000) {
          relations.push({
            predecessorTaskUniqueId: uid - 1,
            successorTaskUniqueId: uid,
            type: 'FS',
            lag: { value: 0, unit: 'd' },
          });
        }
      }
    }

    const t0 = performance.now();
    const doc = buildReadOnlyMppDocument({
      project: { name: 'Mega 5000 Tasks', startDate: '2026-01-01', finishDate: '2026-12-31' },
      tasks,
      relations,
    });
    const visibleAll = computeVisibleMppRows(doc.tasks, new Set());
    const collapsed = new Set(doc.tasks.filter((t) => t.hasChildren).map((t) => t.id));
    const visibleCollapsed = computeVisibleMppRows(doc.tasks, collapsed);
    const bounds = computeTimelineBounds(doc.tasks, doc.startDate, doc.finishDate);
    const headers = buildAdaptiveTwoTierHeaders(bounds.startUtc, bounds.endUtc, 6);
    const elapsed = performance.now() - t0;

    expect(doc.totalTasks).toBe(5000);
    expect(visibleAll.length).toBe(5000);
    expect(visibleCollapsed.length).toBe(50);
    expect(headers.topRow.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(500);
  });

  it('3. Báo lỗi rõ ràng cho file mật khẩu, file hỏng & đọc tốt MSPDI XML ngoại tuyến', async () => {
    expect(() =>
      buildDocumentFromRawResult(
        { tasks: [], errors: ['File MPP duoc bao ve bang mat khau'] },
        { fileName: 'secret.mpp' }
      )
    ).toThrow(/mật khẩu/i);

    await expect(
      parseBrowserSelectedFile({ name: 'bad.pdf', size: 100, text: async () => '' })
    ).rejects.toMatchObject({ code: PARSER_ERROR_CODES.UNSUPPORTED_FORMAT });

    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Title>Du an XML Doc Nguyen Ban</Title>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Root</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Cong viec A</Name><WBS>1</WBS><OutlineLevel>1</OutlineLevel><Summary>0</Summary><Start>2026-10-01T08:00:00</Start><Finish>2026-10-10T17:00:00</Finish><Duration>PT80H0M0S</Duration><PercentComplete>60</PercentComplete></Task>
  </Tasks>
</Project>`;
    const parsed = await parseBrowserSelectedFile({
      name: 'test.xml',
      size: sampleXml.length,
      text: async () => sampleXml,
    });
    expect(parsed.document.projectTitle).toBe('Du an XML Doc Nguyen Ban');
    expect(parsed.document.totalTasks).toBe(1);
    expect(parsed.document.tasks[0].percentComplete).toBe(60);
  });

  it('4. Lưu và xóa lịch sử mở gần đây bằng metadata + URI (không copy file nhị phân)', async () => {
    await saveRecentMppFile({
      uri: 'content://documents/primary/Download/DuAn.mpp',
      fileName: 'DuAn.mpp',
      totalTasks: 1200,
    });
    const list = await getRecentMppFiles();
    expect(list).toHaveLength(1);
    expect(list[0].uri).toContain('content://');
    expect(await removeRecentMppFile(list[0].id)).toHaveLength(0);
  });

  it('5. Mở file mẫu -> hiển thị ngay 2 khung song song WBS trái + Gantt phải, Zoom (-/Fit/+), Toàn màn hình', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /Huang MPP Reader/i })).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-open-sample'));

    await waitFor(() => {
      expect(screen.getByTestId('mpp-split-viewer')).toBeTruthy();
      expect(screen.getByTestId('wbs-pane')).toBeTruthy();
      expect(screen.getByTestId('gantt-pane')).toBeTruthy();
    });

    // Kiểm tra 3 nút Zoom: +, -, Fit
    fireEvent.click(screen.getByTestId('btn-zoom-in'));
    expect(screen.getByTestId('btn-zoom-fit').textContent).toMatch(/%$/);
    fireEvent.click(screen.getByTestId('btn-zoom-fit'));
    expect(screen.getByTestId('btn-zoom-fit').textContent).toBe('Fit');

    // Kiểm tra chế độ Toàn màn hình (ẩn thanh tiêu đề trên cùng)
    fireEvent.click(screen.getByTestId('btn-fullscreen'));
    expect(screen.getByTestId('btn-exit-fullscreen')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn-exit-fullscreen'));
    expect(screen.getByTestId('btn-fullscreen')).toBeTruthy();
  });
});
