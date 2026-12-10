package com.huangbuild.mppreader;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.InputStream;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Capacitor 7 Native Plugin for offline Microsoft Project (.mpp / .xml) file picking & parsing on Android.
 * - Uses Android Storage Access Framework (ACTION_OPEN_DOCUMENT) with persistable URI permission.
 * - Supports incoming ACTION_VIEW / ACTION_SEND intents (Open with / Share from Files, Zalo, Gmail, Drive).
 * - Parses on a dedicated background ExecutorService thread so the WebView UI never freezes.
 * - Streams output JSON to cacheDir file and returns its path (converted via Capacitor.convertFileSrc)
 *   to support large multi-thousand-task schedules without hitting JS bridge size limits.
 */
@CapacitorPlugin(name = "MppParser")
public class MppParserPlugin extends Plugin {

    private static final ExecutorService PARSE_EXECUTOR = Executors.newSingleThreadExecutor();
    private static volatile MppParserPlugin activeInstance = null;
    private static volatile Uri pendingIntentUri = null;
    private static volatile String pendingIntentFileName = null;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    /**
     * Called from MainActivity onCreate / onNewIntent when user opens an .mpp via "Open with" or "Share".
     */
    public static void handleIncomingIntent(Activity activity, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;

        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }

        if (uri == null) return;
        String fileName = queryDisplayName(activity.getContentResolver(), uri);

        MppParserPlugin plugin = activeInstance;
        if (plugin != null && plugin.hasListeners("mppFileReceived")) {
            JSObject payload = new JSObject();
            payload.put("uri", uri.toString());
            payload.put("fileName", fileName);
            plugin.notifyListeners("mppFileReceived", payload);
        } else {
            pendingIntentUri = uri;
            pendingIntentFileName = fileName;
        }
    }

    @PluginMethod
    public void getPendingIntentFile(PluginCall call) {
        JSObject ret = new JSObject();
        if (pendingIntentUri != null) {
            ret.put("uri", pendingIntentUri.toString());
            ret.put("fileName", pendingIntentFileName != null ? pendingIntentFileName : "schedule.mpp");
            pendingIntentUri = null;
            pendingIntentFileName = null;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void pickAndParseFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "onFilePicked");
    }

    @ActivityCallback
    private void onFilePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Đã hủy chọn tệp.", "USER_CANCELLED");
            return;
        }

        Uri uri = result.getData().getData();
        try {
            int takeFlags = result.getData().getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION;
            if (takeFlags == 0) {
                takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION;
            }
            getContext().getContentResolver().takePersistableUriPermission(uri, takeFlags);
        } catch (Exception ignored) {
            // Some transient providers (e.g. certain messaging apps) do not support persistable URI permissions
        }

        String password = call.getString("password", "");
        String displayName = queryDisplayName(getContext().getContentResolver(), uri);
        parseUriInBackground(call, uri, displayName, password);
    }

    @PluginMethod
    public void parseFileUri(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.trim().isEmpty()) {
            call.reject("Thiếu đường dẫn tệp (URI).", "FILE_NOT_FOUND");
            return;
        }
        Uri uri = Uri.parse(uriStr.trim());
        String password = call.getString("password", "");
        String passedName = call.getString("fileName", "");
        String resolvedName = (passedName != null && !passedName.trim().isEmpty())
            ? passedName.trim()
            : queryDisplayName(getContext().getContentResolver(), uri);

        parseUriInBackground(call, uri, resolvedName, password);
    }

    @PluginMethod
    public void cleanupTempResult(PluginCall call) {
        String filePath = call.getString("resultFilePath");
        if (filePath != null && !filePath.trim().isEmpty()) {
            try {
                File f = new File(filePath);
                File cacheRoot = getContext().getCacheDir().getCanonicalFile();
                if (f.getCanonicalPath().startsWith(cacheRoot.getPath()) && f.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            } catch (Exception ignored) {
                // Best-effort cleanup
            }
        }
        call.resolve();
    }

    private void parseUriInBackground(PluginCall call, Uri uri, String displayName, String password) {
        final ContentResolver resolver = getContext().getContentResolver();
        final File cacheDir = getContext().getCacheDir();

        PARSE_EXECUTOR.execute(() -> {
            File outFile = new File(cacheDir, "mpp-parsed-" + UUID.randomUUID() + ".json");
            try {
                long fileSize = queryFileSize(resolver, uri);
                try (InputStream is = resolver.openInputStream(uri)) {
                    if (is == null) {
                        call.reject("Không thể mở luồng đọc tệp từ bộ nhớ thiết bị.", "FILE_NOT_FOUND");
                        return;
                    }
                    HuangMppMobileExtractor.parseStreamToJsonFile(is, displayName, password, outFile);
                }

                JSObject ret = new JSObject();
                ret.put("uri", uri.toString());
                ret.put("fileName", displayName);
                if (fileSize >= 0) {
                    ret.put("fileSizeBytes", fileSize);
                }
                ret.put("resultFilePath", outFile.getAbsolutePath());
                call.resolve(ret);
            } catch (SecurityException sec) {
                safeDelete(outFile);
                call.reject("Quyền truy cập tệp đã hết hiệu lực. Vui lòng chọn lại tệp.", "URI_PERMISSION_REVOKED", sec);
            } catch (FileNotFoundException fnf) {
                safeDelete(outFile);
                call.reject("Tệp gốc không còn tồn tại trên thiết bị.", "FILE_NOT_FOUND", fnf);
            } catch (OutOfMemoryError oom) {
                safeDelete(outFile);
                call.reject("Thiết bị không đủ RAM để giải mã tệp .mpp này.", "OUT_OF_MEMORY");
            } catch (Exception ex) {
                safeDelete(outFile);
                String msg = ex.getMessage() != null ? ex.getMessage() : "Không thể phân tích tệp Microsoft Project.";
                String lower = msg.toLowerCase();
                String code = lower.contains("password") || lower.contains("mật khẩu")
                    ? "MPP_PASSWORD_REQUIRED"
                    : lower.contains("ole2") || lower.contains("không hợp lệ")
                        ? "INVALID_MPP_FILE"
                        : "PARSE_FAILED";
                call.reject(msg, code, ex);
            }
        });
    }

    private static void safeDelete(File f) {
        try {
            if (f != null && f.exists()) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri) {
        if (uri == null) return "schedule.mpp";
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
            // Fallback to last path segment
        }
        String last = uri.getLastPathSegment();
        if (last != null && !last.trim().isEmpty()) {
            int slash = last.lastIndexOf('/');
            return slash >= 0 ? last.substring(slash + 1) : last;
        }
        return "schedule.mpp";
    }

    private static long queryFileSize(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (idx >= 0 && !cursor.isNull(idx)) {
                    return cursor.getLong(idx);
                }
            }
        } catch (Exception ignored) {
            // Unknown size
        }
        return -1L;
    }
}
