/**
 * src/services/mppParserBridge.js
 * Unified cross-platform bridge for reading Microsoft Project (.mpp / .xml) files 100% offline.
 * - Android Native: invokes embedded Java HuangMPPParser + MPXJ 16.11.0 via Capacitor Plugin.
 * - iOS Native: unified interface ready for Phase 3/4 native Swift plugin.
 * - Web preview: offline MSPDI .xml & HuangMPPParser .json support.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { parseMsProjectXml } from '../core/msProjectXmlParser.js';
import {
  buildReadOnlyMppDocument,
  sanitizeDisplayFilename,
} from '../core/mppDocumentModel.js';

export const MppParserNative = registerPlugin('MppParser');

export const PARSER_ERROR_CODES = {
  USER_CANCELLED: 'USER_CANCELLED',
  FILE_NOT_FOUND: 'FILE_NOT_FOUND',
  URI_PERMISSION_REVOKED: 'URI_PERMISSION_REVOKED',
  MPP_PASSWORD_REQUIRED: 'MPP_PASSWORD_REQUIRED',
  INVALID_MPP_FILE: 'INVALID_MPP_FILE',
  OUT_OF_MEMORY: 'OUT_OF_MEMORY',
  UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
  NATIVE_PLUGIN_UNAVAILABLE: 'NATIVE_PLUGIN_UNAVAILABLE',
  PARSE_FAILED: 'PARSE_FAILED',
};

export function isNativeMobilePlatform() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function buildFriendlyError(rawErr, fallbackCode = PARSER_ERROR_CODES.PARSE_FAILED) {
  const code = String(rawErr?.code || rawErr?.errorCode || fallbackCode).toUpperCase();
  const rawMsg = String(rawErr?.message || '');

  if (code === PARSER_ERROR_CODES.USER_CANCELLED || /cancel/i.test(rawMsg)) {
    const err = new Error('Đã hủy chọn tệp.');
    err.code = PARSER_ERROR_CODES.USER_CANCELLED;
    return err;
  }

  if (
    code === PARSER_ERROR_CODES.FILE_NOT_FOUND ||
    code === PARSER_ERROR_CODES.URI_PERMISSION_REVOKED ||
    /permission|securityexception|filenotfound|enoent|revoked/i.test(rawMsg)
  ) {
    const err = new Error(
      'Tệp gốc không còn tồn tại hoặc quyền truy cập tệp đã hết hiệu lực. Vui lòng chọn lại tệp .mpp.'
    );
    err.code = PARSER_ERROR_CODES.URI_PERMISSION_REVOKED;
    return err;
  }

  if (code === PARSER_ERROR_CODES.MPP_PASSWORD_REQUIRED || /password|mat khau|mật khẩu/i.test(rawMsg)) {
    const err = new Error(
      'Tệp .mpp được bảo vệ bằng mật khẩu. Vui lòng gỡ mật khẩu trong Microsoft Project rồi mở lại.'
    );
    err.code = PARSER_ERROR_CODES.MPP_PASSWORD_REQUIRED;
    return err;
  }

  if (code === PARSER_ERROR_CODES.OUT_OF_MEMORY || /outofmemory|oom/i.test(rawMsg)) {
    const err = new Error('Thiết bị không đủ RAM khả dụng để mở tệp .mpp này. Hãy đóng bớt ứng dụng nền và thử lại.');
    err.code = PARSER_ERROR_CODES.OUT_OF_MEMORY;
    return err;
  }

  if (code === PARSER_ERROR_CODES.INVALID_MPP_FILE || /ole2|corrupt|khong hop le|không hợp lệ/i.test(rawMsg)) {
    const err = new Error(
      rawMsg || 'Tệp không phải định dạng Microsoft Project (.mpp) hợp lệ hoặc đã bị hỏng.'
    );
    err.code = PARSER_ERROR_CODES.INVALID_MPP_FILE;
    return err;
  }

  const err = new Error(rawMsg || 'Không thể đọc tệp Microsoft Project.');
  err.code = code || fallbackCode;
  return err;
}

async function resolveNativeParseResultJson(nativeRes) {
  if (!nativeRes) {
    throw buildFriendlyError({ code: PARSER_ERROR_CODES.PARSE_FAILED, message: 'Phản hồi rỗng từ bộ đọc native.' });
  }
  if (nativeRes.parsedJson && typeof nativeRes.parsedJson === 'string') {
    return JSON.parse(nativeRes.parsedJson);
  }
  if (nativeRes.resultFilePath) {
    try {
      const fileUrl = Capacitor.convertFileSrc(nativeRes.resultFilePath);
      const resp = await fetch(fileUrl);
      if (!resp.ok) throw new Error(`Không thể đọc tệp kết quả tạm (HTTP ${resp.status}).`);
      return await resp.json();
    } finally {
      MppParserNative.cleanupTempResult({ resultFilePath: nativeRes.resultFilePath }).catch(() => {});
    }
  }
  throw buildFriendlyError({ code: PARSER_ERROR_CODES.PARSE_FAILED, message: 'Không tìm thấy dữ liệu kết quả.' });
}

export function buildDocumentFromRawResult(rawJson, { fileName, fileSizeBytes = null, uri = null } = {}) {
  if (Array.isArray(rawJson?.errors) && rawJson.errors.length > 0 && (!rawJson.tasks || rawJson.tasks.length === 0)) {
    const joined = rawJson.errors.join(' | ');
    const code = /password|mat khau|mật khẩu/i.test(joined)
      ? PARSER_ERROR_CODES.MPP_PASSWORD_REQUIRED
      : /ole2|khong hop le|không hợp lệ/i.test(joined)
        ? PARSER_ERROR_CODES.INVALID_MPP_FILE
        : PARSER_ERROR_CODES.PARSE_FAILED;
    throw buildFriendlyError({ code, message: joined });
  }

  const document = buildReadOnlyMppDocument(rawJson, {
    fileName: sanitizeDisplayFilename(fileName),
    fileSizeBytes,
  });

  return {
    document,
    fileRef: {
      uri: uri || null,
      fileName: document.fileName,
      fileSizeBytes: document.fileSizeBytes,
      projectTitle: document.projectTitle,
      totalTasks: document.totalTasks,
      startDate: document.startDate,
      finishDate: document.finishDate,
      sourceFormat: document.sourceFormat,
      openedAt: new Date().toISOString(),
    },
  };
}

export async function pickAndParseNativeMpp({ password = '', onProgress = null } = {}) {
  if (!isNativeMobilePlatform()) {
    throw buildFriendlyError({
      code: PARSER_ERROR_CODES.NATIVE_PLUGIN_UNAVAILABLE,
      message: 'Đang chạy trên trình duyệt Web.',
    });
  }
  try {
    onProgress?.('Đang mở trình chọn tệp...');
    const nativeRes = await MppParserNative.pickAndParseFile({
      password,
      includeTimephased: false,
    });
    onProgress?.('Đang đọc nội dung tệp .mpp...');
    const rawJson = await resolveNativeParseResultJson(nativeRes);
    return buildDocumentFromRawResult(rawJson, {
      fileName: nativeRes.fileName || 'schedule.mpp',
      fileSizeBytes: nativeRes.fileSizeBytes ?? null,
      uri: nativeRes.uri || null,
    });
  } catch (err) {
    throw buildFriendlyError(err);
  }
}

export async function parseNativeMppByUri(uri, { fileName = '', password = '', onProgress = null } = {}) {
  if (!uri) {
    throw buildFriendlyError({ code: PARSER_ERROR_CODES.FILE_NOT_FOUND, message: 'Thiếu đường dẫn tệp.' });
  }
  if (!isNativeMobilePlatform()) {
    throw buildFriendlyError({
      code: PARSER_ERROR_CODES.URI_PERMISSION_REVOKED,
      message: 'Vui lòng chọn lại tệp từ máy của bạn.',
    });
  }
  try {
    onProgress?.(`Đang đọc ${fileName || 'tệp .mpp'}...`);
    const nativeRes = await MppParserNative.parseFileUri({
      uri,
      fileName,
      password,
      includeTimephased: false,
    });
    const rawJson = await resolveNativeParseResultJson(nativeRes);
    return buildDocumentFromRawResult(rawJson, {
      fileName: nativeRes.fileName || fileName || 'schedule.mpp',
      fileSizeBytes: nativeRes.fileSizeBytes ?? null,
      uri: nativeRes.uri || uri,
    });
  } catch (err) {
    throw buildFriendlyError(err);
  }
}

export async function parseBrowserSelectedFile(file, { onProgress = null } = {}) {
  if (!file) {
    throw buildFriendlyError({ code: PARSER_ERROR_CODES.USER_CANCELLED, message: 'Chưa chọn tệp.' });
  }
  const name = sanitizeDisplayFilename(file.name);
  const lower = name.toLowerCase();

  if (lower.endsWith('.xml')) {
    onProgress?.(`Đang đọc ${name}...`);
    const xmlText = await file.text();
    const canonical = parseMsProjectXml(xmlText, { fileName: name, fileSizeBytes: file.size ?? null });
    return buildDocumentFromRawResult(canonical, { fileName: name, fileSizeBytes: file.size ?? null });
  }

  if (lower.endsWith('.json')) {
    onProgress?.(`Đang mở ${name}...`);
    const rawJson = JSON.parse(await file.text());
    return buildDocumentFromRawResult(rawJson, { fileName: name, fileSizeBytes: file.size ?? null });
  }

  if (lower.endsWith('.mpp')) {
    throw buildFriendlyError({
      code: PARSER_ERROR_CODES.NATIVE_PLUGIN_UNAVAILABLE,
      message:
        'Đọc nhị phân .MPP trực tiếp ngoại tuyến được thực thi trong ứng dụng Android/iOS đã cài đặt. Trên bản xem trước trình duyệt này, bạn có thể bấm "Mở file mẫu" hoặc mở tệp .XML / .JSON.',
    });
  }

  throw buildFriendlyError({
    code: PARSER_ERROR_CODES.UNSUPPORTED_FORMAT,
    message: 'Định dạng tệp chưa được hỗ trợ. Vui lòng chọn tệp Microsoft Project (.mpp hoặc .xml).',
  });
}

export async function consumePendingNativeIntentFile() {
  if (!isNativeMobilePlatform()) return null;
  try {
    const res = await MppParserNative.getPendingIntentFile();
    return res?.uri ? { uri: res.uri, fileName: res.fileName || 'schedule.mpp' } : null;
  } catch {
    return null;
  }
}

export async function addIncomingMppFileListener(callback) {
  if (!isNativeMobilePlatform() || typeof callback !== 'function') {
    return { remove: async () => {} };
  }
  try {
    return await MppParserNative.addListener('mppFileReceived', (payload) => {
      if (payload?.uri) {
        callback({ uri: payload.uri, fileName: payload.fileName || 'schedule.mpp' });
      }
    });
  } catch {
    return { remove: async () => {} };
  }
}
