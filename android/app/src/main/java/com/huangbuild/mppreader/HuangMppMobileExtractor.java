package com.huangbuild.mppreader;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.mpxj.Duration;
import org.mpxj.MPXJException;
import org.mpxj.ProjectCalendar;
import org.mpxj.ProjectCalendarException;
import org.mpxj.ProjectFile;
import org.mpxj.ProjectProperties;
import org.mpxj.Relation;
import org.mpxj.RelationType;
import org.mpxj.Resource;
import org.mpxj.ResourceAssignment;
import org.mpxj.Task;
import org.mpxj.mpp.MPPReader;
import org.mpxj.reader.UniversalProjectReader;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 100% Offline Microsoft Project (.mpp / .xml) Extractor for Android Native (MPXJ 16.11.0).
 * Preserves exact extraction rules from HuangMPPParser (MppParserService + ProjectDataExtractor):
 * - Disables AWT presentation data (`setReadPresentationData(false)`).
 * - Validates OLE2 binary signature for .mpp files.
 * - Filters null task rows, hidden Resource(UniqueID=0, name=null), and unassigned placeholder assignments.
 * - Writes output JSON directly to a cache file to avoid Android Binder / WebView bridge size ceilings.
 */
public final class HuangMppMobileExtractor {

    private static final byte[] OLE2_MAGIC = new byte[]{
        (byte) 0xD0, (byte) 0xCF, (byte) 0x11, (byte) 0xE0,
        (byte) 0xA1, (byte) 0xB1, (byte) 0x1A, (byte) 0xE1
    };

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private HuangMppMobileExtractor() {}

    public static void parseStreamToJsonFile(
        InputStream rawStream,
        String fileName,
        String password,
        File outputJsonFile
    ) throws IOException, MPXJException {
        List<String> warnings = new ArrayList<>();
        List<String> errors = new ArrayList<>();
        String safeName = (fileName != null && !fileName.trim().isEmpty()) ? fileName.trim() : "schedule.mpp";
        String lower = safeName.toLowerCase(Locale.ROOT);
        boolean isMpp = lower.endsWith(".mpp");

        try (BufferedInputStream bis = new BufferedInputStream(rawStream, 64 * 1024)) {
            bis.mark(16);
            byte[] header = new byte[OLE2_MAGIC.length];
            int totalRead = 0;
            while (totalRead < header.length) {
                int r = bis.read(header, totalRead, header.length - totalRead);
                if (r < 0) break;
                totalRead += r;
            }
            bis.reset();

            boolean hasOle2 = totalRead == OLE2_MAGIC.length && matchesOle2(header);
            if (isMpp && !hasOle2) {
                throw new MPXJException("Tệp không phải định dạng nhị phân Microsoft Project (.mpp) hợp lệ (sai chữ ký OLE2).");
            }

            ProjectFile projectFile;
            if (isMpp || hasOle2) {
                MPPReader reader = new MPPReader();
                reader.setReadPresentationData(false);
                if (password != null && !password.isEmpty()) {
                    reader.setReadPassword(password);
                }
                projectFile = reader.read(bis);
            } else {
                UniversalProjectReader reader = new UniversalProjectReader();
                projectFile = reader.read(bis);
            }

            if (projectFile == null) {
                throw new MPXJException("Định dạng tệp không được MPXJ hỗ trợ hoặc không thể nhận diện.");
            }

            Map<String, Object> result = extractProjectMap(projectFile, safeName, warnings, errors);
            MAPPER.writeValue(outputJsonFile, result);
        }
    }

    private static boolean matchesOle2(byte[] header) {
        for (int i = 0; i < OLE2_MAGIC.length; i++) {
            if (header[i] != OLE2_MAGIC[i]) return false;
        }
        return true;
    }

    private static Map<String, Object> extractProjectMap(
        ProjectFile projectFile,
        String sourceFile,
        List<String> warnings,
        List<String> errors
    ) {
        List<Exception> ignoredErrors = projectFile.getIgnoredErrors();
        if (ignoredErrors != null) {
            for (Exception ignored : ignoredErrors) {
                if (ignored != null) {
                    warnings.add("MPXJ cảnh báo: " + ignored.getClass().getSimpleName() + " - " + ignored.getMessage());
                }
            }
        }

        Map<String, Object> root = new LinkedHashMap<>();

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("parser", "HuangMPPParser");
        metadata.put("parserVersion", "1.0.0-android");
        metadata.put("mpxjVersion", resolveMpxjVersion());
        metadata.put("sourceFile", sourceFile);
        metadata.put("parsedAt", OffsetDateTime.now().format(DateTimeFormatter.ISO_OFFSET_DATE_TIME));
        root.put("metadata", metadata);

        root.put("project", extractProjectProps(projectFile));
        root.put("tasks", extractTasks(projectFile, warnings));
        root.put("relations", extractRelations(projectFile));
        root.put("resources", extractResources(projectFile));
        root.put("assignments", extractAssignments(projectFile));
        root.put("timephasedData", new ArrayList<>());
        root.put("warnings", warnings);
        root.put("errors", errors);
        return root;
    }

    private static Map<String, Object> extractProjectProps(ProjectFile pf) {
        ProjectProperties props = pf.getProjectProperties();
        ProjectCalendar defaultCal = pf.getDefaultCalendar();
        if (defaultCal == null && props != null) {
            defaultCal = props.getDefaultCalendar();
        }

        String projectTitle = props != null ? emptyToNull(props.getProjectTitle()) : null;
        String propName = props != null ? emptyToNull(props.getName()) : null;
        String effectiveName = projectTitle != null ? projectTitle : propName;

        Map<String, Object> project = new LinkedHashMap<>();
        project.put("name", effectiveName);
        project.put("projectTitle", projectTitle);
        project.put("startDate", props != null ? formatDateTime(props.getStartDate()) : null);
        project.put("finishDate", props != null ? formatDateTime(props.getFinishDate()) : null);
        project.put("statusDate", props != null ? formatDateTime(props.getStatusDate()) : null);
        project.put("lastSaved", props != null ? formatDateTime(props.getLastSaved()) : null);
        project.put("minutesPerDay", props != null ? props.getMinutesPerDay() : 480);
        project.put("minutesPerWeek", props != null ? props.getMinutesPerWeek() : 2400);
        project.put("daysPerMonth", props != null ? props.getDaysPerMonth() : 20);
        project.put("defaultCalendar", defaultCal != null ? extractCalendar(defaultCal) : null);
        return project;
    }

    private static Map<String, Object> extractCalendar(ProjectCalendar cal) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("uniqueId", cal.getUniqueID());
        map.put("name", emptyToNull(cal.getName()));
        map.put("minutesPerDay", cal.getMinutesPerDay());

        List<String> workingDays = new ArrayList<>();
        for (DayOfWeek day : DayOfWeek.values()) {
            if (cal.isWorkingDay(day)) {
                workingDays.add(day.name());
            }
        }
        map.put("workingDays", workingDays);

        List<Map<String, Object>> exceptions = new ArrayList<>();
        if (cal.getCalendarExceptions() != null) {
            for (ProjectCalendarException ex : cal.getCalendarExceptions()) {
                if (ex == null) continue;
                Map<String, Object> exMap = new LinkedHashMap<>();
                exMap.put("name", emptyToNull(ex.getName()));
                exMap.put("fromDate", formatDate(ex.getFromDate()));
                exMap.put("toDate", formatDate(ex.getToDate()));
                exMap.put("working", ex.getWorking());
                exceptions.add(exMap);
            }
        }
        map.put("exceptions", exceptions);
        return map;
    }

    private static List<Map<String, Object>> extractTasks(ProjectFile pf, List<String> warnings) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (pf.getTasks() == null) return list;

        int skippedNull = 0;
        for (Task task : pf.getTasks()) {
            if (task == null) continue;
            if (task.getNull()) {
                skippedNull++;
                continue;
            }
            Task parent = task.getParentTask();
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("id", task.getID());
            t.put("uniqueId", task.getUniqueID());
            t.put("wbs", emptyToNull(task.getWBS()));
            t.put("outlineLevel", task.getOutlineLevel());
            t.put("outlineNumber", emptyToNull(task.getOutlineNumber()));
            t.put("name", emptyToNull(task.getName()));
            t.put("start", formatDateTime(task.getStart()));
            t.put("finish", formatDateTime(task.getFinish()));
            t.put("duration", formatDuration(task.getDuration()));
            t.put("actualStart", formatDateTime(task.getActualStart()));
            t.put("actualFinish", formatDateTime(task.getActualFinish()));
            t.put("percentComplete", toDouble(task.getPercentageComplete()));
            t.put("physicalPercentComplete", toDouble(task.getPhysicalPercentComplete()));
            t.put("baselineStart", formatDateTime(task.getBaselineStart()));
            t.put("baselineFinish", formatDateTime(task.getBaselineFinish()));
            t.put("summary", task.getSummary());
            t.put("milestone", task.getMilestone());
            t.put("parentTaskUniqueId", parent != null ? parent.getUniqueID() : null);
            t.put("critical", task.getCritical());
            t.put("totalSlack", formatDuration(task.getTotalSlack()));
            t.put("notes", emptyToNull(task.getNotes()));
            list.add(t);
        }

        if (skippedNull > 0) {
            warnings.add("Đã bỏ qua " + skippedNull + " dòng trống trong tệp .mpp.");
        }
        return list;
    }

    private static List<Map<String, Object>> extractRelations(ProjectFile pf) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (pf.getRelations() == null) return list;

        for (Relation rel : pf.getRelations()) {
            if (rel == null) continue;
            Task pred = rel.getPredecessorTask();
            Task succ = rel.getSuccessorTask();
            if (pred == null || succ == null) continue;

            Map<String, Object> r = new LinkedHashMap<>();
            r.put("uniqueId", rel.getUniqueID());
            r.put("predecessorTaskUniqueId", pred.getUniqueID());
            r.put("successorTaskUniqueId", succ.getUniqueID());
            r.put("type", mapRelationCode(rel.getType()));
            r.put("lag", formatDuration(rel.getLag()));
            list.add(r);
        }
        return list;
    }

    private static List<Map<String, Object>> extractResources(ProjectFile pf) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (pf.getResources() == null) return list;

        for (Resource res : pf.getResources()) {
            if (res == null || res.getNull()) continue;
            Integer uid = res.getUniqueID();
            String name = emptyToNull(res.getName());
            if ((uid != null && uid == 0) && name == null) continue;
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("uniqueId", uid);
            r.put("name", name);
            list.add(r);
        }
        return list;
    }

    private static List<Map<String, Object>> extractAssignments(ProjectFile pf) {
        List<Map<String, Object>> list = new ArrayList<>();
        if (pf.getResourceAssignments() == null) return list;

        for (ResourceAssignment a : pf.getResourceAssignments()) {
            if (a == null) continue;
            Integer taskUid = a.getTaskUniqueID();
            Integer resUid = a.getResourceUniqueID();
            if (taskUid == null || resUid == null || resUid <= 0) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("taskUniqueId", taskUid);
            m.put("resourceUniqueId", resUid);
            list.add(m);
        }
        return list;
    }

    private static Map<String, Object> formatDuration(Duration dur) {
        if (dur == null) return null;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("value", dur.getDuration());
        m.put("unit", dur.getUnits() != null ? dur.getUnits().getName() : "d");
        return m;
    }

    private static String mapRelationCode(RelationType type) {
        if (type == null) return null;
        switch (type) {
            case FINISH_START: return "FS";
            case START_START: return "SS";
            case FINISH_FINISH: return "FF";
            case START_FINISH: return "SF";
            default: return type.name();
        }
    }

    private static String formatDateTime(LocalDateTime dt) {
        return dt != null ? dt.format(DateTimeFormatter.ISO_LOCAL_DATE_TIME) : null;
    }

    private static String formatDate(LocalDate d) {
        return d != null ? d.format(DateTimeFormatter.ISO_LOCAL_DATE) : null;
    }

    private static Double toDouble(Number n) {
        return n != null ? n.doubleValue() : null;
    }

    private static String emptyToNull(String s) {
        if (s == null) return null;
        String trimmed = s.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String resolveMpxjVersion() {
        Package pkg = ProjectFile.class.getPackage();
        if (pkg != null && pkg.getImplementationVersion() != null && !pkg.getImplementationVersion().trim().isEmpty()) {
            return pkg.getImplementationVersion();
        }
        return "16.11.0";
    }
}
