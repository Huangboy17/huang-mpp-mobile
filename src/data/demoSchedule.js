/**
 * src/data/demoSchedule.js
 * Realistic Vietnamese construction project sample in HuangMPPParser ParseResult JSON format.
 * Used for offline demo inspection and automated testing across Web/Android/iOS.
 */

export function buildDemoMppRawResult() {
  return {
    metadata: {
      parser: 'HuangMPPParser',
      parserVersion: '1.0.0',
      mpxjVersion: '16.11.0',
      sourceFile: 'TienDo_NhaCaoTang_25Tang_Demo.mpp',
      parsedAt: new Date().toISOString(),
    },
    project: {
      name: 'Chung cư cao tầng Huang Tower (25 tầng + 2 hầm)',
      startDate: '2026-09-01T08:00:00',
      finishDate: '2027-04-30T17:00:00',
      statusDate: '2026-12-10T17:00:00',
      minutesPerDay: 480,
      minutesPerWeek: 2880,
      daysPerMonth: 26,
      defaultCalendar: {
        name: 'Lịch công trường 6 ngày/tuần',
        workingDays: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
        minutesPerDay: 480,
        exceptions: [],
      },
    },
    tasks: [
      { uniqueId: 0, id: 0, name: 'Root', outlineLevel: 0, summary: true },
      {
        uniqueId: 1, id: 1, wbs: '1', outlineNumber: '1', outlineLevel: 1, parentTaskUniqueId: 0,
        name: 'GIAI ĐOẠN 1: CHUẨN BỊ & PHẦN NGẦM', summary: true, milestone: false,
        start: '2026-09-01', finish: '2026-12-15', baselineStart: '2026-09-01', baselineFinish: '2026-12-15',
        actualStart: '2026-09-02', percentComplete: 82, duration: { value: 90, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 2, id: 2, wbs: '1.1', outlineNumber: '1.1', outlineLevel: 2, parentTaskUniqueId: 1,
        name: 'Tường vây & Cọc khoan nhồi D1200', summary: true, milestone: false,
        start: '2026-09-01', finish: '2026-10-25', baselineStart: '2026-09-01', baselineFinish: '2026-10-25',
        actualStart: '2026-09-02', actualFinish: '2026-10-27', percentComplete: 100, duration: { value: 47, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 3, id: 3, wbs: '1.1.1', outlineNumber: '1.1.1', outlineLevel: 3, parentTaskUniqueId: 2,
        name: 'Thi công tường vây D800 chu vi công trình', summary: false, milestone: false,
        start: '2026-09-01', finish: '2026-09-28', baselineStart: '2026-09-01', baselineFinish: '2026-09-28',
        actualStart: '2026-09-02', actualFinish: '2026-09-30', percentComplete: 100, duration: { value: 24, unit: 'd' }, critical: true,
        notes: 'Hoàn thành 48 panel tường vây, đạt 100% thí nghiệm siêu âm.',
      },
      {
        uniqueId: 4, id: 4, wbs: '1.1.2', outlineNumber: '1.1.2', outlineLevel: 3, parentTaskUniqueId: 2,
        name: 'Khoan cọc nhồi D1200 đại trà (112 cọc)', summary: false, milestone: false,
        start: '2026-09-29', finish: '2026-10-25', baselineStart: '2026-09-29', baselineFinish: '2026-10-25',
        actualStart: '2026-10-01', actualFinish: '2026-10-27', percentComplete: 100, duration: { value: 23, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 5, id: 5, wbs: '1.2', outlineNumber: '1.2', outlineLevel: 2, parentTaskUniqueId: 1,
        name: 'Đào đất & Kết cấu 2 tầng hầm (B2–B1)', summary: true, milestone: false,
        start: '2026-10-26', finish: '2026-12-15', baselineStart: '2026-10-26', baselineFinish: '2026-12-15',
        actualStart: '2026-10-28', percentComplete: 68, duration: { value: 44, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 6, id: 6, wbs: '1.2.1', outlineNumber: '1.2.1', outlineLevel: 3, parentTaskUniqueId: 5,
        name: 'Đào đất đợt 1-2 & Lắp hệ shoring chống văng', summary: false, milestone: false,
        start: '2026-10-26', finish: '2026-11-18', baselineStart: '2026-10-26', baselineFinish: '2026-11-18',
        actualStart: '2026-10-28', actualFinish: '2026-11-22', percentComplete: 100, duration: { value: 20, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 7, id: 7, wbs: '1.2.2', outlineNumber: '1.2.2', outlineLevel: 3, parentTaskUniqueId: 5,
        name: 'Bê tông đài móng, sàn B2 & vách hầm B2', summary: false, milestone: false,
        start: '2026-11-19', finish: '2026-12-15', baselineStart: '2026-11-19', baselineFinish: '2026-12-15',
        actualStart: '2026-11-23', percentComplete: 55, duration: { value: 23, unit: 'd' }, critical: true,
        notes: 'Đang thi công phân khu 2 và 3, chậm 4 ngày do mưa lớn cuối tháng 11.',
      },
      {
        uniqueId: 8, id: 8, wbs: '1.3', outlineNumber: '1.3', outlineLevel: 2, parentTaskUniqueId: 1,
        name: 'MỐC NGHIỆM THU ĐÓNG NẮP HẦM (CỐT ±0.00)', summary: false, milestone: true,
        start: '2026-12-15', finish: '2026-12-15', baselineStart: '2026-12-15', baselineFinish: '2026-12-15',
        percentComplete: 0, duration: { value: 0, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 9, id: 9, wbs: '2', outlineNumber: '2', outlineLevel: 1, parentTaskUniqueId: 0,
        name: 'GIAI ĐOẠN 2: KẾT CẤU PHẦN THÂN (TẦNG 1 – 25)', summary: true, milestone: false,
        start: '2026-12-16', finish: '2027-03-20', baselineStart: '2026-12-16', baselineFinish: '2027-03-20',
        percentComplete: 0, duration: { value: 82, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 10, id: 10, wbs: '2.1', outlineNumber: '2.1', outlineLevel: 2, parentTaskUniqueId: 9,
        name: 'Kết cấu khối đế thương mại (Tầng 1 – Tầng 5)', summary: false, milestone: false,
        start: '2026-12-16', finish: '2027-01-25', baselineStart: '2026-12-16', baselineFinish: '2027-01-25',
        percentComplete: 0, duration: { value: 35, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 11, id: 11, wbs: '2.2', outlineNumber: '2.2', outlineLevel: 2, parentTaskUniqueId: 9,
        name: 'Kết cấu tầng điển hình (Tầng 6 – Tầng 25 & Tum)', summary: false, milestone: false,
        start: '2027-01-26', finish: '2027-03-20', baselineStart: '2027-01-26', baselineFinish: '2027-03-20',
        percentComplete: 0, duration: { value: 47, unit: 'd' }, critical: true,
      },
      {
        uniqueId: 12, id: 12, wbs: '3', outlineNumber: '3', outlineLevel: 1, parentTaskUniqueId: 0,
        name: 'GIAI ĐOẠN 3: HOÀN THIỆN & MEP', summary: true, milestone: false,
        start: '2027-01-15', finish: '2027-04-30', baselineStart: '2027-01-15', baselineFinish: '2027-04-30',
        percentComplete: 0, duration: { value: 90, unit: 'd' }, critical: false,
      },
      {
        uniqueId: 13, id: 13, wbs: '3.1', outlineNumber: '3.1', outlineLevel: 2, parentTaskUniqueId: 12,
        name: 'Xây tường ngăn & Trát trong khối đế – tầng điển hình', summary: false, milestone: false,
        start: '2027-01-15', finish: '2027-03-25', baselineStart: '2027-01-15', baselineFinish: '2027-03-25',
        percentComplete: 0, duration: { value: 60, unit: 'd' }, critical: false,
      },
      {
        uniqueId: 14, id: 14, wbs: '3.2', outlineNumber: '3.2', outlineLevel: 2, parentTaskUniqueId: 12,
        name: 'Lắp đặt hệ thống cơ điện MEP, PCCC & Thang máy', summary: false, milestone: false,
        start: '2027-02-05', finish: '2027-04-20', baselineStart: '2027-02-05', baselineFinish: '2027-04-20',
        percentComplete: 0, duration: { value: 64, unit: 'd' }, critical: false,
      },
      {
        uniqueId: 15, id: 15, wbs: '3.3', outlineNumber: '3.3', outlineLevel: 2, parentTaskUniqueId: 12,
        name: 'MỐC BÀN GIAO HOÀN THÀNH DỰ ÁN', summary: false, milestone: true,
        start: '2027-04-30', finish: '2027-04-30', baselineStart: '2027-04-30', baselineFinish: '2027-04-30',
        percentComplete: 0, duration: { value: 0, unit: 'd' }, critical: true,
      },
    ],
    relations: [
      { predecessorTaskUniqueId: 3, successorTaskUniqueId: 4, type: 'FS', lag: { value: 0, unit: 'd' } },
      { predecessorTaskUniqueId: 4, successorTaskUniqueId: 6, type: 'FS', lag: { value: 0, unit: 'd' } },
      { predecessorTaskUniqueId: 6, successorTaskUniqueId: 7, type: 'FS', lag: { value: 0, unit: 'd' } },
      { predecessorTaskUniqueId: 7, successorTaskUniqueId: 8, type: 'FS', lag: { value: 0, unit: 'd' } },
      { predecessorTaskUniqueId: 8, successorTaskUniqueId: 10, type: 'FS', lag: { value: 0, unit: 'd' } },
      { predecessorTaskUniqueId: 10, successorTaskUniqueId: 11, type: 'FS', lag: { value: 0, unit: 'd' } },
      { predecessorTaskUniqueId: 10, successorTaskUniqueId: 13, type: 'SS', lag: { value: 20, unit: 'd' } },
      { predecessorTaskUniqueId: 13, successorTaskUniqueId: 14, type: 'SS', lag: { value: 15, unit: 'd' } },
      { predecessorTaskUniqueId: 11, successorTaskUniqueId: 15, type: 'FS', lag: { value: 5, unit: 'd' } },
      { predecessorTaskUniqueId: 14, successorTaskUniqueId: 15, type: 'FS', lag: { value: 0, unit: 'd' } },
    ],
    resources: [
      { uniqueId: 1, name: 'Nhà thầu phần ngầm Fecon' },
      { uniqueId: 2, name: 'Ban Chỉ Huy Kết Cấu' },
      { uniqueId: 3, name: 'Đội Cơ Điện MEP' },
    ],
    assignments: [
      { taskUniqueId: 3, resourceUniqueId: 1 },
      { taskUniqueId: 4, resourceUniqueId: 1 },
      { taskUniqueId: 7, resourceUniqueId: 1 },
      { taskUniqueId: 10, resourceUniqueId: 2 },
      { taskUniqueId: 11, resourceUniqueId: 2 },
      { taskUniqueId: 14, resourceUniqueId: 3 },
    ],
    warnings: [],
    errors: [],
  };
}
