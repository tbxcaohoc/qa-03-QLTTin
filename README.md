# QEMS v7 — Module `evidence_files` (Nhóm D + E)

Module Django + PostgreSQL + React chạy độc lập quản lý tạo lập, biên tập OnlyOffice, tải lên ngoài, phiên bản bất biến và phê duyệt tập tin minh chứng trên CSDL PostgreSQL dùng chung.

## 1. Chạy LibreOffice Headless

Cài trực tiếp trên máy dev (Ubuntu/Debian):
```bash
sudo apt-get update && sudo apt-get install -y libreoffice-writer
which libreoffice
```
Hoặc khởi chạy qua Docker Compose (profile `libreoffice`):
```bash
docker compose --profile libreoffice up -d
```
Khởi tạo mẫu DOCX mặc định trạng thái `APPROVED`:
```bash
python manage.py seed_default_template
```

## 2. Biến môi trường OnlyOffice & Kho lưu trữ

Sao chép `.env.example` thành `.env` và cấu hình:

| Biến | Mô tả | Ví dụ |
| --- | --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL | `postgres://qems:qems@localhost:5432/qems_dev` |
| `USE_SHARED_SCHEMA` | `0` chạy độc lập (tự tạo bảng phụ thuộc trong `test_*`), `1` dùng schema chung | `0` |
| `ONLYOFFICE_URL` | URL máy chủ OnlyOffice DocumentServer | `http://localhost:8082` |
| `ONLYOFFICE_JWT_SECRET` | Khóa bí mật ký HS256 JWT (khớp `JWT_SECRET` trong container) | `change-me-strong-secret` |
| `STORAGE_ROOT` | Thư mục lưu tập tin vật lý (`LocalStorage`) | `./storage` |
| `ALLOW_DOCM` | Chặn `.docm` mặc định (`0`), cho phép (`1`) | `0` |
| `MAX_UPLOAD_MB` | Giới hạn dung lượng tải lên ngoài (MB) | `50` |

Khởi chạy PostgreSQL + OnlyOffice DocumentServer cục bộ:
```bash
docker compose up -d postgres onlyoffice
```

## 3. Ba lệnh kiểm tra nhanh

### (1) Tạo minh chứng DOCX + PDF từ mẫu
```bash
curl -sS -X POST http://localhost:8000/generate/ \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"requirement_id":"<REQUIREMENT_UUID>","context":{"evidence_code":"H1.01.01.01","title":"Quyết định ban hành CĐR","program_name":"CTĐT CNTT","criterion_code":"1.1","issued_date":"2026-12-17","assignee_name":"Nguyễn Minh Anh"}}'
```

### (2) Tải lên tập tin Word/PDF ngoài
```bash
curl -sS -X POST http://localhost:8000/api/evidences/<EVIDENCE_UUID>/upload/ \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@./H1.01.01.01_ngoai.pdf" -F "language_code=vi"
```

### (3) Gửi duyệt → Phê duyệt (submit → approve)
```bash
EVENT_ID=$(curl -sS -X POST http://localhost:8000/api/evidence-versions/<VERSION_UUID>/submit/ \
  -H "Authorization: Bearer $EDITOR_TOKEN" -H "Content-Type: application/json" \
  -d '{"comment":"Gửi phê duyệt v1"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['approval_event_id'])") \
&& curl -sS -X POST "http://localhost:8000/api/approval-events/${EVENT_ID}/approve/" \
  -H "Authorization: Bearer $APPROVER_TOKEN" -H "Content-Type: application/json" \
  -d '{"comment":"Đạt yêu cầu"}'
```
