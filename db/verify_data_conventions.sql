-- =============================================================================
-- QEMS v7 — Kịch bản kiểm tra quy ước dữ liệu 8.1 (CHỈ ĐỌC — SELECT)
-- Chạy sau mỗi lần migration: psql -U postgres -d qa_db -f db/verify_data_conventions.sql
-- Không thay đổi cấu trúc hoặc dữ liệu trong CSDL.
-- =============================================================================

SET search_path TO public;
SET TIME ZONE 'UTC';

-- 1. Kiểm tra múi giờ phiên hiện tại (kỳ vọng: UTC)
SELECT 'session_timezone' AS check_name,
       current_setting('TimeZone') AS actual_value,
       CASE WHEN current_setting('TimeZone') IN ('UTC', 'Etc/UTC') THEN 'PASS' ELSE 'WARN' END AS status;

-- 2. Kiểm tra tên bảng/cột không tuân thủ snake_case chữ thường không dấu (kỳ vọng: 0 dòng)
SELECT 'non_snake_case_table' AS check_name,
       table_name AS detail
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
  AND table_name !~ '^[a-z][a-z0-9_]*$';

SELECT 'non_snake_case_column' AS check_name,
       table_name || '.' || column_name AS detail
FROM information_schema.columns
WHERE table_schema = 'public'
  AND column_name !~ '^[a-z][a-z0-9_]*$';

-- 3. Kiểm tra cột thời gian chưa dùng timestamptz (kỳ vọng: 0 dòng)
SELECT 'non_timestamptz_column' AS check_name,
       table_name || '.' || column_name || ' (' || data_type || ')' AS detail
FROM information_schema.columns
WHERE table_schema = 'public'
  AND data_type = 'timestamp without time zone';

-- 4. Kiểm kê bảng đang dùng khóa chính UUID vs BIGINT (đối chiếu với nhóm 02)
SELECT c.data_type AS pk_data_type,
       count(*) AS table_count
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name
 AND tc.table_schema = kcu.table_schema
JOIN information_schema.columns c
  ON c.table_schema = kcu.table_schema
 AND c.table_name = kcu.table_name
 AND c.column_name = kcu.column_name
WHERE tc.table_schema = 'public'
  AND tc.constraint_type = 'PRIMARY KEY'
  AND kcu.column_name = 'id'
GROUP BY c.data_type
ORDER BY c.data_type;

-- 5. Kiểm tra trùng mã nghiệp vụ evidence_code trong cùng chương trình đào tạo (kỳ vọng: 0 dòng)
SELECT program_id, evidence_code, count(*) AS dup_count
FROM public.evidence
GROUP BY program_id, evidence_code
HAVING count(*) > 1;

-- 6. Kiểm tra bảng evidence_draft không còn bản ghi tham chiếu sai evidence (kỳ vọng: 0)
SELECT 'orphan_evidence_draft' AS check_name,
       count(*) AS orphan_count
FROM public.evidence_draft d
LEFT JOIN public.evidence e ON e.id = d.evidence_id
WHERE e.id IS NULL;

-- 7. Kiểm tra phiên bản migration đã ghi nhận (nếu đã chạy migration 003)
SELECT version, filename, applied_at
FROM public.schema_migrations
ORDER BY version;
