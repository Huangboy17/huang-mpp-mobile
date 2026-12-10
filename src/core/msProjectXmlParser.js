/**
 * server/msProjectXmlParser.js
 * Hardened, XXE-safe server-side Microsoft Project XML (MSPDI) parser.
 * Produces the canonical normalized JSON contract shared with the Java MPXJ microservice.
 * Zero browser-only or external XML dependencies — runs cleanly in Node.js (Vercel API),
 * Deno (Supabase Edge), and Vitest.
 */

export const MS_PROJECT_SCHEMA_VERSION = '1.0';
export const MAX_MS_PROJECT_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
export const DIRECT_INLINE_MS_PROJECT_MAX_BYTES = 4 * 1024 * 1024; // 4 MB raw binary inline threshold (files > 4 MB stream via temporary Supabase Storage)
export const MPP_TEMP_STORAGE_BUCKET = 'mpp-temp-uploads';

// MSPDI PredecessorLink <Type> numeric codes (Microsoft Project XML Schema)
const MSPDI_DEP_TYPE_MAP = {
  '0': 'FF',
  '1': 'FS',
  '2': 'SF',
  '3': 'SS',
  FF: 'FF',
  FS: 'FS',
  SF: 'SF',
  SS: 'SS',
};

function decodeXmlEntities(str = '') {
  if (!str) return '';
  return String(str)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

/**
 * Extract direct child tag text from an XML block (ignoring nested sub-blocks with same tag name).
 */
function extractDirectTagText(xmlBlock, tagName, stripBlocks = []) {
  let working = xmlBlock;
  for (const nestedTag of stripBlocks) {
    const nestedRe = new RegExp(`<${nestedTag}\\b[^>]*>[\\s\\S]*?<\\/${nestedTag}>`, 'gi');
    working = working.replace(nestedRe, '');
  }
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = working.match(re);
  if (!match) return null;
  const val = decodeXmlEntities(match[1]).trim();
  return val === '' ? null : val;
}

/**
 * Normalize an MS Project ISO datetime ('2026-04-01T08:00:00' or '2026-04-01T17:00:00+07:00')
 * strictly to 'YYYY-MM-DD' without introducing local timezone day-shift bugs.
 */
export function normalizeMsProjectDate(rawDate) {
  if (!rawDate) return null;
  const str = String(rawDate).trim();
  if (!str || str === 'NA' || str === '0001-01-01T00:00:00') return null;

  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
  }
  return null;
}

/**
 * Parse MSPDI ISO-8601 duration string (e.g. 'PT80H0M0S', 'P5DT0H0M0S', 'PT0H0M0S')
 * into whole working/calendar days using MinutesPerDay (default 480 = 8h/day).
 */
export function parseIsoDurationToDays(durationStr, minutesPerDay = 480) {
  if (!durationStr) return null;
  const str = String(durationStr).trim().toUpperCase();
  const match = str.match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!match) return null;

  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0);
  const mins = Number(match[3] || 0);
  const secs = Number(match[4] || 0);

  const safeMinsPerDay = Math.max(60, Number(minutesPerDay) || 480);
  const totalMinutes = days * safeMinsPerDay + hours * 60 + mins + secs / 60;
  if (totalMinutes <= 0) return 0;
  return Math.max(1, Math.round(totalMinutes / safeMinsPerDay));
}

/**
 * Convert MSPDI LinkLag (tenths of a minute, e.g. 4800 = 1 day of 8h) to integer days.
 * Supports negative values (Lead).
 */
export function parseMspdiLagDays(rawLag, rawLagFormat, minutesPerDay = 480) {
  if (rawLag === null || rawLag === undefined || rawLag === '') return 0;
  const num = Number(rawLag);
  if (Number.isNaN(num) || num === 0) return 0;

  const safeMinsPerDay = Math.max(60, Number(minutesPerDay) || 480);
  const fmt = Number(rawLagFormat);
  // LagFormat 19 / 20 / 51 / 52 represent percentage lag in MS Project (not fixed days)
  if ([19, 20, 51, 52].includes(fmt)) {
    return { days: 0, isPercentageLag: true };
  }
  // Standard MSPDI LinkLag is stored in tenths of a minute (1 min = 10 units)
  const minutes = num / 10;
  return Math.round(minutes / safeMinsPerDay);
}

function extractXmlCalendarInfo(xmlText, minutesPerDay = 480) {
  const safeMins = Math.max(60, Number(minutesPerDay) || 480);
  const hoursPerDay = Math.round((safeMins / 60) * 100) / 100;
  let calName = 'Standard';
  let exceptionCount = 0;

  // MSPDI DayType: 1=Sun, 2=Mon, 3=Tue, 4=Wed, 5=Thu, 6=Fri, 7=Sat
  const dayWorkingMap = {
    mon: true,
    tue: true,
    wed: true,
    thu: true,
    fri: true,
    sat: false,
    sun: false,
  };
  const mspdiDayMap = {
    '1': 'sun',
    '2': 'mon',
    '3': 'tue',
    '4': 'wed',
    '5': 'thu',
    '6': 'fri',
    '7': 'sat',
  };

  const calsMatch = xmlText.match(/<Calendars\b[^>]*>([\s\S]*?)<\/Calendars>/i);
  if (calsMatch) {
    const firstCalMatch = calsMatch[1].match(/<Calendar\b[^>]*>([\s\S]*?)<\/Calendar>/i);
    if (firstCalMatch) {
      const calBlock = firstCalMatch[1];
      const parsedName = extractDirectTagText(calBlock, 'Name', ['WeekDays', 'Exceptions']);
      if (parsedName) calName = parsedName;

      const wdRe = /<WeekDay\b[^>]*>([\s\S]*?)<\/WeekDay>/gi;
      let wdMatch;
      while ((wdMatch = wdRe.exec(calBlock)) !== null) {
        const dt = extractDirectTagText(wdMatch[1], 'DayType');
        const dw = extractDirectTagText(wdMatch[1], 'DayWorking');
        const key = dt ? mspdiDayMap[dt] : null;
        if (key && dw !== null) {
          dayWorkingMap[key] = dw === '1' || dw.toLowerCase() === 'true';
        }
      }

      const excMatches = calBlock.match(/<Exception\b/gi);
      exceptionCount = excMatches ? excMatches.length : 0;
    }
  }

  const orderedKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const workingDays = orderedKeys.filter((k) => dayWorkingMap[k]);
  const finalWorkingDays = workingDays.length > 0 ? workingDays : ['mon', 'tue', 'wed', 'thu', 'fri'];

  return {
    name: calName,
    workingDays: finalWorkingDays,
    hoursPerDay,
    minutesPerDay: safeMins,
    exceptionCount,
    recommendedMode: finalWorkingDays.length >= 7 ? 'calendar_days' : 'working_days',
  };
}

/**
 * Validate binary/text file signature before parsing (anti-spoofing & anti-XXE).
 */
export function validateMsProjectFileBuffer(buffer, fileName = '') {
  if (!buffer || buffer.length === 0) {
    return { ok: false, code: 'EMPTY_FILE', message: 'File tải lên trống.' };
  }
  if (buffer.length > MAX_MS_PROJECT_FILE_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: `Dung lượng file vượt quá giới hạn cho phép (${Math.round(MAX_MS_PROJECT_FILE_BYTES / (1024 * 1024))} MB).`,
    };
  }

  const lowerName = String(fileName || '').trim().toLowerCase();
  const isMpp = lowerName.endsWith('.mpp');
  const isXml = lowerName.endsWith('.xml');
  if (!isMpp && !isXml) {
    return {
      ok: false,
      code: 'UNSUPPORTED_EXTENSION',
      message: 'Chỉ hỗ trợ định dạng Microsoft Project (.mpp hoặc .xml).',
    };
  }

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  if (isMpp) {
    // OLE2 Compound Document (D0 CF 11 E0 A1 B1 1A E1) or ZIP-based container (50 4B 03 04)
    const isOle2 =
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0;
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;
    if (!isOle2 && !isZip) {
      return {
        ok: false,
        code: 'INVALID_MPP_SIGNATURE',
        message: 'Chữ ký nhị phân không phải file Microsoft Project (.mpp) hợp lệ.',
      };
    }
    return { ok: true, format: 'mpp' };
  }

  // XML validation (strip UTF-8 BOM if present, check XML/Project header & block XXE)
  const headText = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 4096)))
    .replace(/^\uFEFF/, '')
    .trimStart();

  if (!headText.startsWith('<?xml') && !headText.startsWith('<Project')) {
    return {
      ok: false,
      code: 'INVALID_XML_SIGNATURE',
      message: 'Nội dung file không phải tài liệu Microsoft Project XML hợp lệ.',
    };
  }

  const fullHeadUpper = headText.toUpperCase();
  if (fullHeadUpper.includes('<!DOCTYPE') || fullHeadUpper.includes('<!ENTITY')) {
    return {
      ok: false,
      code: 'SECURITY_XXE_BLOCKED',
      message: 'Từ chối file XML chứa khai báo DOCTYPE/ENTITY không an toàn (chống tấn công XXE).',
    };
  }

  return { ok: true, format: 'xml' };
}

/**
 * Parse a Microsoft Project XML (MSPDI) string into the normalized Huang Build JSON payload.
 */
export function parseMsProjectXml(xmlText, { fileName = 'schedule.xml', fileSizeBytes = null } = {}) {
  if (!xmlText || typeof xmlText !== 'string') {
    throw new Error('Nội dung XML trống hoặc không hợp lệ.');
  }

  const cleaned = xmlText.replace(/^\uFEFF/, '').trim();
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(cleaned)) {
    throw new Error('Từ chối file XML chứa khai báo DOCTYPE/ENTITY không an toàn (XXE).');
  }
  if (!/<Project\b/i.test(cleaned)) {
    throw new Error('Không tìm thấy thẻ gốc <Project> của định dạng Microsoft Project XML (MSPDI).');
  }

  // Extract top-level Project header metadata (stripping Tasks/Resources/Assignments/Calendars)
  const projectHeaderBlock = cleaned
    .replace(/<Tasks\b[^>]*>[\s\S]*?<\/Tasks>/i, '')
    .replace(/<Resources\b[^>]*>[\s\S]*?<\/Resources>/i, '')
    .replace(/<Assignments\b[^>]*>[\s\S]*?<\/Assignments>/i, '')
    .replace(/<Calendars\b[^>]*>[\s\S]*?<\/Calendars>/i, '');

  const projectTitle =
    extractDirectTagText(projectHeaderBlock, 'Title') ||
    extractDirectTagText(projectHeaderBlock, 'Name') ||
    fileName.replace(/\.xml$/i, '');
  const projectGuid = extractDirectTagText(projectHeaderBlock, 'GUID') || null;
  const minutesPerDay = Number(extractDirectTagText(projectHeaderBlock, 'MinutesPerDay')) || 480;
  const projectStartDate = normalizeMsProjectDate(extractDirectTagText(projectHeaderBlock, 'StartDate'));
  const projectFinishDate = normalizeMsProjectDate(extractDirectTagText(projectHeaderBlock, 'FinishDate'));
  const lastSaved = extractDirectTagText(projectHeaderBlock, 'LastSaved') || null;

  // Extract default Calendar metadata (parity with Java MPXJ project.getDefaultCalendar())
  const calendarInfo = extractXmlCalendarInfo(cleaned, minutesPerDay);

  // Detect unsupported MS Project sections present in the file for Section XII transparency
  const unsupportedFields = [];
  if (/<Assignments\b[^>]*>[\s\S]*?<Assignment\b/i.test(cleaned)) {
    unsupportedFields.push('Resource Assignments (phân bổ nguồn lực chi tiết theo giờ/chi phí MS Project)');
  }
  if (/<Calendars\b[^>]*>[\s\S]*?<Exceptions\b/i.test(cleaned)) {
    unsupportedFields.push('Calendar Exceptions (lịch nghỉ lễ tùy chỉnh riêng từng tài nguyên MS Project)');
  }
  if (/<ExtendedAttributes\b[^>]*>[\s\S]*?<ExtendedAttribute\b/i.test(cleaned)) {
    unsupportedFields.push('Custom Extended Attributes (trường tùy chỉnh Text1..Text30 / Number1..20)');
  }
  if (/<Baseline\b[^>]*>[\s\S]*?<Number>\s*[1-9]\d*\s*<\/Number>/i.test(cleaned)) {
    unsupportedFields.push('Baseline 1–10 (hệ thống hiện ánh xạ Baseline 0 làm Kế hoạch chuẩn)');
  }

  const tasksSectionMatch = cleaned.match(/<Tasks\b[^>]*>([\s\S]*?)<\/Tasks>/i);
  const tasksSection = tasksSectionMatch ? tasksSectionMatch[1] : '';

  const rawTaskBlocks = [];
  const taskRe = /<Task\b[^>]*>([\s\S]*?)<\/Task>/gi;
  let taskMatch;
  while ((taskMatch = taskRe.exec(tasksSection)) !== null) {
    rawTaskBlocks.push(taskMatch[1]);
  }

  const tasks = [];
  const dependencies = [];
  const warnings = [];
  const outlineStack = []; // [{ level, uid }]
  let hasAnyBaseline = false;
  let baselineTaskCount = 0;

  rawTaskBlocks.forEach((block, idx) => {
    const uid = extractDirectTagText(block, 'UID', ['PredecessorLink', 'Baseline', 'ExtendedAttribute']);
    const taskId = extractDirectTagText(block, 'ID', ['PredecessorLink', 'Baseline', 'ExtendedAttribute']);
    const name = extractDirectTagText(block, 'Name', ['PredecessorLink', 'Baseline', 'ExtendedAttribute']);
    const outlineLevelRaw = extractDirectTagText(block, 'OutlineLevel', ['PredecessorLink', 'Baseline']);
    const outlineLevel = outlineLevelRaw !== null ? Number(outlineLevelRaw) : 1;
    const isNullTask = extractDirectTagText(block, 'IsNull', ['PredecessorLink', 'Baseline']) === '1';

    // Skip blank/null placeholder rows and MS Project synthetic Project Summary Row (UID=0 / OutlineLevel=0)
    if (isNullTask) return;
    if (uid === '0' || taskId === '0' || outlineLevel === 0) return;

    const wbsRaw = extractDirectTagText(block, 'WBS', ['PredecessorLink', 'Baseline']);
    const outlineNumber = extractDirectTagText(block, 'OutlineNumber', ['PredecessorLink', 'Baseline']);
    const summaryFlag = extractDirectTagText(block, 'Summary', ['PredecessorLink', 'Baseline']) === '1';
    const milestoneFlag = extractDirectTagText(block, 'Milestone', ['PredecessorLink', 'Baseline']) === '1';

    const startDate = normalizeMsProjectDate(
      extractDirectTagText(block, 'Start', ['PredecessorLink', 'Baseline'])
    );
    const finishDate = normalizeMsProjectDate(
      extractDirectTagText(block, 'Finish', ['PredecessorLink', 'Baseline'])
    );
    const actualStartDate = normalizeMsProjectDate(
      extractDirectTagText(block, 'ActualStart', ['PredecessorLink', 'Baseline'])
    );
    const actualFinishDate = normalizeMsProjectDate(
      extractDirectTagText(block, 'ActualFinish', ['PredecessorLink', 'Baseline'])
    );

    // Extract Baseline 0 (or first Baseline element)
    let baselineStartDate = null;
    let baselineFinishDate = null;
    const baselineBlocks = [];
    const baselineRe = /<Baseline\b[^>]*>([\s\S]*?)<\/Baseline>/gi;
    let blMatch;
    while ((blMatch = baselineRe.exec(block)) !== null) {
      baselineBlocks.push(blMatch[1]);
    }
    const primaryBaseline =
      baselineBlocks.find((b) => extractDirectTagText(b, 'Number') === '0') ||
      baselineBlocks[0] ||
      null;
    if (primaryBaseline) {
      baselineStartDate = normalizeMsProjectDate(extractDirectTagText(primaryBaseline, 'Start'));
      baselineFinishDate = normalizeMsProjectDate(extractDirectTagText(primaryBaseline, 'Finish'));
      if (baselineStartDate || baselineFinishDate) {
        hasAnyBaseline = true;
        baselineTaskCount += 1;
      }
    }

    const percentRaw = extractDirectTagText(block, 'PercentComplete', ['PredecessorLink', 'Baseline']);
    const percentComplete =
      percentRaw !== null && !Number.isNaN(Number(percentRaw))
        ? Math.min(100, Math.max(0, Number(percentRaw)))
        : 0;

    const durationRaw = extractDirectTagText(block, 'Duration', ['PredecessorLink', 'Baseline']);
    const parsedDurationDays = parseIsoDurationToDays(durationRaw, minutesPerDay);
    const isMilestone = milestoneFlag || (!summaryFlag && parsedDurationDays === 0);
    const durationDays = isMilestone
      ? 0
      : (parsedDurationDays !== null ? Math.max(1, parsedDurationDays) : 1);

    const constraintTypeRaw = extractDirectTagText(block, 'ConstraintType', ['PredecessorLink', 'Baseline']);
    const constraintDate = normalizeMsProjectDate(
      extractDirectTagText(block, 'ConstraintDate', ['PredecessorLink', 'Baseline'])
    );
    const notes = extractDirectTagText(block, 'Notes', ['PredecessorLink', 'Baseline']);

    // Resolve parent UID from MS Project OutlineLevel stack
    while (outlineStack.length > 0 && outlineStack[outlineStack.length - 1].level >= outlineLevel) {
      outlineStack.pop();
    }
    const parentExternalUid = outlineStack.length > 0 ? outlineStack[outlineStack.length - 1].uid : null;
    if (uid) {
      outlineStack.push({ level: outlineLevel, uid });
    }

    // Parse PredecessorLink entries
    const predRe = /<PredecessorLink\b[^>]*>([\s\S]*?)<\/PredecessorLink>/gi;
    let predMatch;
    while ((predMatch = predRe.exec(block)) !== null) {
      const pBlock = predMatch[1];
      const predUid = extractDirectTagText(pBlock, 'PredecessorUID');
      const rawType = extractDirectTagText(pBlock, 'Type');
      const rawLag = extractDirectTagText(pBlock, 'LinkLag');
      const rawLagFormat = extractDirectTagText(pBlock, 'LagFormat');
      if (!predUid) continue;

      const mappedType = rawType !== null ? (MSPDI_DEP_TYPE_MAP[String(rawType).toUpperCase()] || null) : 'FS';
      const lagParsed = parseMspdiLagDays(rawLag, rawLagFormat, minutesPerDay);
      const isPercentageLag = typeof lagParsed === 'object' && lagParsed.isPercentageLag;
      const lagDays = typeof lagParsed === 'object' ? lagParsed.days : lagParsed;

      if (isPercentageLag) {
        warnings.push({
          code: 'PERCENTAGE_LAG_UNSUPPORTED',
          taskUid: uid,
          message: `Liên kết phụ thuộc (${predUid} → ${uid}) dùng Lag theo % chưa được hỗ trợ; hệ thống giữ nguyên lag = 0 ngày.`,
        });
      }

      dependencies.push({
        predecessorUid: String(predUid),
        successorUid: uid ? String(uid) : '',
        rawType: rawType !== null ? String(rawType) : '1',
        dependencyType: mappedType, // null if unsupported! NEVER auto-coerce to FS!
        isUnsupportedType: mappedType === null,
        lagDays,
        isPercentageLag: Boolean(isPercentageLag),
      });
    }

    tasks.push({
      externalTaskUid: uid ? String(uid) : null,
      taskNumber: taskId ? Number(taskId) : idx + 1,
      name: name || '',
      wbsCode: wbsRaw || outlineNumber || String(idx + 1),
      outlineNumber: outlineNumber || wbsRaw || String(idx + 1),
      outlineLevel: Math.max(1, outlineLevel || 1),
      parentExternalUid,
      isSummary: summaryFlag,
      isMilestone,
      nodeType: summaryFlag ? 'group' : (isMilestone ? 'milestone' : 'task'),
      baselineStart: baselineStartDate,
      baselineFinish: baselineFinishDate,
      start: startDate,
      finish: finishDate,
      actualStart: actualStartDate,
      actualFinish: actualFinishDate,
      percentComplete,
      durationDays,
      constraintTypeRaw,
      constraintDate,
      notes,
      orderIndex: tasks.length + 1,
    });
  });

  // Mark any task that has children in the parsed tree as summary/group automatically
  const parentUidSet = new Set(tasks.map((t) => t.parentExternalUid).filter(Boolean));
  tasks.forEach((t) => {
    if (t.externalTaskUid && parentUidSet.has(t.externalTaskUid)) {
      t.isSummary = true;
      t.nodeType = 'group';
    }
  });

  const sourceKey = projectGuid
    ? `msp_guid:${projectGuid}`
    : `msp_title:${String(projectTitle || fileName).trim().toLowerCase().replace(/\s+/g, '_')}`;

  if (!hasAnyBaseline && tasks.length > 0) {
    warnings.push({
      code: 'MISSING_BASELINE',
      message: 'File MS Project không có dữ liệu Baseline (Baseline Start / Baseline Finish). Bạn có thể chọn dùng Start/Finish làm ngày kế hoạch hoặc giữ nguyên ngày kế hoạch hiện hữu.',
    });
  }

  return {
    schemaVersion: MS_PROJECT_SCHEMA_VERSION,
    parserEngine: 'huangbuild-mspdi-xml-server',
    sourceType: 'ms_project',
    sourceFormat: 'xml',
    sourceKey,
    fileName,
    fileSizeBytes: fileSizeBytes ?? Buffer.byteLength(cleaned, 'utf8'),
    projectMeta: {
      title: projectTitle,
      guid: projectGuid,
      startDate: projectStartDate,
      finishDate: projectFinishDate,
      minutesPerDay,
      lastSaved,
      hasBaseline: hasAnyBaseline,
      baselineTaskCount,
      totalTasks: tasks.length,
      calendar: calendarInfo,
    },
    tasks,
    dependencies,
    warnings,
    unsupportedFields,
  };
}
