# QEMS v7 — Hướng dẫn Test Local cho `evidence_files`

## 1. Biến môi trường tối thiểu

```bash
export DATABASE_URL="postgres://qems_user:qems_pass@127.0.0.1:5432/qems_v7"
export SECRET_KEY="local-dev-secret-change-me"
```

Kiểm tra kết nối & bảng phụ thuộc trước khi chạy:

```bash
python manage.py check_shared_db
```

---

## 2. Ba lệnh chạy `pytest` local

1. **Tự khởi tạo bảng phụ thuộc trên `test_<dbname>` (khi DB test chưa có schema phân hệ A/B/C/G/H):**
   ```bash
   USE_SHARED_SCHEMA=0 pytest
   ```

2. **Dùng sẵn schema dùng chung trên `test_<dbname>` (`db_schema_dependencies` là no-op):**
   ```bash
   USE_SHARED_SCHEMA=1 pytest
   ```

3. **Chạy riêng 1 test case (smoke test import đủ tầng MVC):**
   ```bash
   USE_SHARED_SCHEMA=0 pytest evidence_files/tests/test_mvc_smoke.py::test_import_all_mvc_layers
   ```

> **Quy tắc an toàn CSDL dùng chung:** `pytest-django` luôn tạo DB riêng `test_<dbname>`. TUYỆT ĐỐI không dùng `--keepdb` trỏ trực tiếp vào CSDL thật; `conftest.py` tự chặn `--keepdb` và từ chối chạy fixture nếu tên DB không có tiền tố `test_`.

---

## 3. Sơ đồ kiến trúc MVC một trang (`evidence_files` + React)

```text
+---------------------------------------------------------------------------+
|                         V — VIEW (Presentation)                           |
|  frontend/src/pages/         (SoanThaoDichPage, PheDuyetLogPage)          |
|  frontend/src/components/    (CreateFromTemplate, EvidenceEditor, ...)    |
|  frontend/src/api/           (HTTP client gọi DRF endpoints)              |
|  evidence_files/serializers/ (DRF DTO JSON — không đổi trạng thái)        |
|  evidence_files/templates_docx/ (Mẫu Word Jinja2)                         |
+------------------------------------+--------------------------------------+
                                     | HTTP JSON / Multipart / Stream
                                     v
+---------------------------------------------------------------------------+
|                     C — CONTROLLER & BUSINESS RULES                       |
|  evidence_files/controllers/ (DRF APIView mỏng — KHÔNG SQL, KHÔNG RBAC if)|
|  evidence_files/services/    (Nơi DUY NHẤT đổi status/version trong       |
|                               transaction.atomic() + ghi audit_log JSONB) |
+------------------------------------+--------------------------------------+
                                     | Gọi truy vấn thuần
                                     v
+---------------------------------------------------------------------------+
|                     M — MODEL & DATA ACCESS (PostgreSQL)                  |
|  evidence_files/repositories/ (ORM query thuần — không nghiệp vụ/HTTP)    |
|  evidence_files/models/       (Nhóm D+E: managed=True | Khác: managed=False)
|  evidence_files/migrations/   (Chỉ migration cho 8 bảng nhóm D + E)       |
+------------------------------------+--------------------------------------+
                                     |
                                     v
           [ PostgreSQL Shared DB (Runtime) / test_<dbname> (Pytest) ]
```
