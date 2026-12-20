-- =============================================================================
-- QEMS v7 — Migration 003: Bảng theo dõi phiên bản migration (idempotent)
-- Phục vụ quy ước 8.1: migration có phiên bản, KHÔNG DROP/RESET, lưu UTC.
-- Thứ tự chạy: 001_init.sql -> 002_soan_thao_patch.sql -> 003_schema_migrations_and_utc.sql
-- =============================================================================

SET search_path TO public;
SET TIME ZONE 'UTC';

BEGIN;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version text PRIMARY KEY,
    filename text NOT NULL UNIQUE,
    description text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_schema_migrations_version_format CHECK (version ~ '^[0-9]{3,}$')
);

INSERT INTO public.schema_migrations (version, filename, description)
VALUES
    ('001', 'db/migrations/001_init.sql', 'Khởi tạo 58 bảng cơ sở kế thừa (THUCTAPNGANH) — chỉ DDL'),
    ('002', 'db/migrations/002_soan_thao_patch.sql', 'Bổ sung evidence_draft, institution_profile, 2 view Soạn thảo, CHECK & INDEX'),
    ('003', 'db/migrations/003_schema_migrations_and_utc.sql', 'Thiết lập bảng theo dõi phiên bản migration và chuẩn UTC')
ON CONFLICT (version) DO NOTHING;

COMMIT;
