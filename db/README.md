# `db/` — Migrations SQL & Seed dữ liệu giả lập

Cấu trúc migration theo thứ tự cho PostgreSQL (không chứa dữ liệu thật):

1. `migrations/001_init.sql` — Tạo 58 bảng cơ sở, khóa chính, khóa ngoại (chỉ DDL, chuẩn `UTC`).
2. `migrations/002_soan_thao_patch.sql` — Bổ sung bảng `evidence_draft`, `institution_profile`, 2 view (`v_soan_thao_evidence_catalog`, `v_soan_thao_version_detail`), các cột NĐ 30/2020, `CHECK` và `INDEX` (idempotent).
3. `migrations/003_schema_migrations_and_utc.sql` — Tạo bảng `schema_migrations` theo dõi phiên bản migration (idempotent, chuẩn `UTC`).
4. `seed.sql` — Nạp dữ liệu mẫu giả lập (đơn vị, vai trò, tài khoản mẫu, CTĐT, bộ chuẩn, biểu mẫu DOCX mẫu; idempotent, không chứa hồ sơ HV hay minh chứng thật).
5. `verify_data_conventions.sql` — Kiểm tra chỉ đọc quy ước dữ liệu mục 8.1 sau migration.

## Sao lưu trước khi chạy migration (khuyến nghị)
```bash
pg_dump -U postgres -h 127.0.0.1 -p 5432 -Fc -d qa_db -f backup_qa_db.dump
```

## Chạy thủ công bằng `psql`
```bash
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/migrations/001_init.sql
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/migrations/002_soan_thao_patch.sql
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/migrations/003_schema_migrations_and_utc.sql
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/seed.sql
psql -U postgres -d qa_db -f db/verify_data_conventions.sql
```

Xem chi tiết rà soát quy ước dữ liệu & phân định sở hữu bảng tại `docs/QUY_UOC_DU_LIEU.md`.
*(Ngoài ra, file trọn gói `docs/db/QEMS_SOAN_THAO_FULL_POSTGRES.sql` vẫn được giữ nguyên để copy–dán 1 lần trong pgAdmin 4.)*
