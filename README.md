# QEMS v7 — Phân hệ Soạn thảo & Kho minh chứng (`qa-03-QLTTin`)

Hệ thống quản lý tạo lập văn bản theo **Nghị định 30/2020/NĐ-CP**, biên tập, tải lên, lịch sử phiên bản, phê duyệt và **kho thư mục vật lý cục bộ** (`kho_minh_chung/`) đồng bộ với CSDL **PostgreSQL**.

## 1. Cấu trúc thư mục chuẩn bàn giao

```text
qa-03-QLTTin/
  app/                      # Mã Python chuẩn (điểm khởi chạy app.main:app)
    __init__.py
    main.py                 # FastAPI app (`app.main:app`)
    config.py               # Đọc cấu hình từ môi trường / .env (không hardcode bí mật)
    db.py                   # Kết nối PostgreSQL qua DATABASE_URL
    routers/                # Tách router: health, evidence, nd30, physical_storage
    services/               # Xử lý nghiệp vụ: evidence, nd30, physical_storage
    models/                 # Tầng domain models (liên kết evidence_files/models)
    repositories/           # Tầng truy vấn dữ liệu (liên kết evidence_files/repositories)
    schemas/                # Tầng schema request/response
  db/
    migrations/
      001_init.sql          # DDL khởi tạo 58 bảng cơ sở (không chứa dữ liệu thật)
      002_soan_thao_patch.sql # DDL mở rộng Soạn thảo NĐ 30, 2 bảng mới & 2 view
    seed.sql                # Dữ liệu mẫu giả lập (idempotent, không dữ liệu thật)
  docs/
    openapi.json            # Đặc tả OpenAPI 3.0.3 (kèm ví dụ request/response)
    api_examples.md         # Ví dụ gọi API nhanh bằng curl
    HUONG_DAN_CAI_DAT_POSTGRES_LOCAL.md # Hướng dẫn chi tiết pgAdmin 4 step-by-step
    db/                     # Bản SQL trọn gói copy–dán 1 lần cho pgAdmin 4
  tests/
    test_structure_and_api.py # Kiểm thử cấu trúc, migration, OpenAPI & bảo mật mật khẩu
    README.md               # Tổng hợp kết quả Vitest (18/18) & pytest
  src/                      # Giao diện React + Vite + Tailwind CSS đang hoạt động
  server.ts                 # Máy chủ Node/Express phục vụ SPA + API Kho vật lý
  evidence_files/           # Module Django/DRF + bộ test pytest gốc
  kho_minh_chung/           # Thư mục vật lý tự tạo trên máy (đã bỏ qua trong .gitignore)
  requirements.in           # Thư viện Python trực tiếp
  requirements.txt          # Danh sách phiên bản thư viện Python
  .env.example              # Cấu hình mẫu không bí mật
  .gitignore                # Danh sách tệp không theo dõi
  install.cmd               # Lệnh cài đặt trên Windows (không hardcode mật khẩu)
  run.cmd                   # Lệnh khởi động trên Windows (cổng 8003)
  setup.bat / run.bat       # Script Windows tương thích hiện có
  README.md                 # Tài liệu này
```

> Toàn bộ luồng ứng dụng web (`src/`, `server.ts`, `evidence_files/`, `docs/db/`, `setup.bat`, `run.bat`) đều được **giữ nguyên hoạt động 100%**.

## 2. Yêu cầu môi trường

- **Node.js** `>= 18` (khuyên dùng LTS `20`/`22`)
- **PostgreSQL** `14–19` (đã kiểm chứng trên PostgreSQL 19 + pgAdmin 4)
- **Python** `>= 3.11` (tùy chọn nếu chạy `app.main:app` hoặc `pytest`)

## 3. Cài đặt & Cấu hình CSDL

### Cách A — Tự động trên Windows (`install.cmd` / `setup.bat`)
1. Sao chép `.env.example` thành `.env` (hoặc để script hỏi và tự tạo `.env` an toàn, không commit lên git).
2. Nhấp đúp **`install.cmd`** (hoặc `setup.bat`). Script tự tìm `psql.exe`, tạo CSDL UTF-8, nạp schema/seed, tạo `kho_minh_chung/` và chạy `npm install`.

### Cách B — Chạy migration SQL thủ công theo thứ tự
```bash
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/migrations/001_init.sql
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/migrations/002_soan_thao_patch.sql
psql -U postgres -d qa_db -v ON_ERROR_STOP=1 -f db/seed.sql
```
*(Nếu dùng pgAdmin 4 copy–dán 1 lần, xem chi tiết tại `docs/HUONG_DAN_CAI_DAT_POSTGRES_LOCAL.md`.)*

### Cài đặt thư viện Python (tùy chọn cho `app.main:app` & `pytest`)
```bash
python -m pip install -r requirements.in
```

## 4. Khởi động ứng dụng

- **Web app đầy đủ (React + Express + Kho vật lý `kho_minh_chung/`)**:
  Nhấp đúp **`run.cmd`** (hoặc `run.bat`). Ứng dụng chạy tại **`http://localhost:8003`** hoặc **`http://127.0.0.1:8003`**.
- **Python FastAPI entrypoint (`app.main:app`)**:
  ```bash
  uvicorn app.main:app --host 127.0.0.1 --port 8003 --reload
  ```

## 5. Biến môi trường chính (`.env.example`)

| Biến | Ý nghĩa |
| :--- | :--- |
| `PORT` | Cổng chạy web nội bộ (mặc định `8003`; preview cloud tự dùng `3000`) |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `PGHOST` / `PGPORT` / `PGUSER` / `PGDATABASE` | Thông số kết nối PostgreSQL rời |
| `LOCAL_PG_PASSWORD` | Mật khẩu PostgreSQL cục bộ (chỉ đặt trong `.env`, không commit) |
| `PHYSICAL_STORAGE_ROOT` | Thư mục vật lý lưu cây & tệp minh chứng (mặc định `kho_minh_chung`) |
| `STORAGE_ROOT` | Thư mục lưu tệp riêng nội bộ (`.private_evidence_storage`) |
| `VITE_USE_MOCK` | Giữ `true` khi chạy độc lập với `server.ts` cục bộ |

## 6. Kiểm thử

```bash
# Kiểm thử cấu trúc bàn giao, migration, OpenAPI & mật khẩu
python3 tests/test_structure_and_api.py

# Kiểm thử giao diện React / NĐ 30 / Cây minh chứng (18/18 tests)
npm test

# Kiểm tra TypeScript & build
npm run lint && npm run build

# Kiểm thử module Django gốc (khi đã cài requirements)
pytest evidence_files/tests
```

## 7. Xử lý lỗi thường gặp

- **`ERESOLVE` khi `npm install`**: đã sửa `esbuild@^0.28.0` trong `package.json`; tải lại mã nguồn mới và chạy `install.cmd`.
- **`cannot alter type of a column used by a view or rule`**: đã vá idempotent trong `db/migrations/002_soan_thao_patch.sql` và `docs/db/*.sql`.
- **`encoding "UTF8" does not match locale`**: khi tạo DB trên Windows, chọn `Template = template0` và `Encoding = UTF8`.
- **Cổng `8003` đang được sử dụng**: đóng terminal cũ hoặc đổi `PORT` trong `.env`.
- **Thiếu `tsx` trong `node_modules`**: xóa `node_modules` và chạy lại `install.cmd`.
