# Hướng dẫn cài đặt hệ thống QEMS v7 — Phân hệ SOẠN THẢO (PostgreSQL & Local)

Tài liệu này hướng dẫn cài đặt và chạy phân hệ **SOẠN THẢO (Nghị định 30/2020)** trên máy tính Windows cục bộ với **PostgreSQL / pgAdmin 4**.

---

## 1. Thông số mặc định

| Thành phần | Giá trị mặc định |
| :--- | :--- |
| Máy chủ PostgreSQL | `127.0.0.1` (hoặc `localhost`) |
| Cổng PostgreSQL | `5432` |
| Tài khoản PostgreSQL | `postgres` |
| Mật khẩu cục bộ *(chỉ dùng trên máy nội bộ)* | `1` |
| Tên cơ sở dữ liệu | `qa_db` |
| Địa chỉ ứng dụng web | `http://localhost:8003` hoặc `http://127.0.0.1:8003` |
| File SQL trọn gói (CSDL trống) | `docs/db/QEMS_SOAN_THAO_FULL_POSTGRES.sql` *(60 bảng, 2 view, dữ liệu mẫu)* |
| File SQL bản vá (CSDL đã có `THUCTAPNGANH`) | `docs/db/THUCTAPNGANH_soan_thao_patch.sql` *(idempotent, chạy lại an toàn)* |

### Yêu cầu môi trường
- **Node.js**: phiên bản `18` trở lên (khuyên dùng LTS `20`/`22`).
- **PostgreSQL**: đã cài đặt và dịch vụ `postgresql-x64-XX` đang ở trạng thái **Running** (đã kiểm chứng tới **PostgreSQL 19**).
- **pgAdmin 4** (tùy chọn khi muốn tạo CSDL và kiểm tra dữ liệu thủ công).

---

## 2. Cách 1 — Cài đặt tự động bằng `setup.bat` và `run.bat`

1. Giải nén toàn bộ mã nguồn dự án ra một thư mục cục bộ.
2. Nhấp đúp **`setup.bat`** (hoặc chạy `setup.bat --defaults` trong Command Prompt để tự dùng toàn bộ thông số mặc định ở mục 1).
   - Script tự tìm `psql.exe` (từ `PATH`, thư mục PostgreSQL `12–20`, `pgAdmin 4\runtime\psql.exe` hoặc Registry Windows).
   - Tự kiểm tra kết nối, tạo CSDL `qa_db` (chuẩn `UTF8` với `template0` nếu cần).
   - Nếu CSDL trống → nạp `docs/db/QEMS_SOAN_THAO_FULL_POSTGRES.sql`.
   - Nếu bảng `public.evidence` đã tồn tại → chạy bản vá idempotent `docs/db/THUCTAPNGANH_soan_thao_patch.sql`.
   - Tự tạo thư mục `.private_evidence_storage/`, file `.env` và chạy `npm install`.
3. Nhấp đúp **`run.bat`** để khởi động ứng dụng. Trình duyệt sẽ tự mở tại **`http://127.0.0.1:8003`** (cũng truy cập được qua **`http://localhost:8003`**).

*(Tùy chọn: dùng `setup.bat --skip-install` nếu đã chạy `npm install` trước đó.)*

---

## 3. Cách 2 — Tự tạo CSDL và copy–dán script SQL trong pgAdmin 4

### Bước 1: Đăng nhập PostgreSQL trong pgAdmin 4
1. Mở **pgAdmin 4**.
2. Ở cây thư mục bên trái, mở rộng **Servers** → bấm vào **PostgreSQL 19** (hoặc phiên bản bạn đang cài).
3. Nhập mật khẩu `1` cho user mặc định `postgres` → bấm **OK**.
4. Nếu không kết nối được, mở `services.msc`, kiểm tra dịch vụ `postgresql-x64-XX` đang **Running** và đúng cổng `5432`.

### Bước 2: Tạo CSDL `qa_db` chuẩn UTF-8
1. Chuột phải vào mục **Databases** → chọn **Create** → **Database...**
2. Tab **General**:
   - **Database**: `qa_db`
   - **Owner**: `postgres`
3. Tab **Definition** *(bắt buộc để tránh lỗi dấu tiếng Việt trên Windows)*:
   - **Encoding**: `UTF8`
   - **Template**: `template0`
4. Bấm **Save**.

Hoặc mở **Query Tool** trên database `postgres`, dán lệnh sau rồi nhấn **F5**:

```sql
CREATE DATABASE qa_db
    WITH OWNER = postgres
         TEMPLATE = template0
         ENCODING = 'UTF8'
         LC_COLLATE = 'C'
         LC_CTYPE = 'C';
```

> Nếu `qa_db` đã tồn tại từ lần chạy lỗi trước và muốn tạo lại từ đầu: chuột phải `qa_db` → **Delete/Drop** (chọn **Drop with Cascade** hoặc **Force** nếu cần), sau đó tạo lại như trên.

### Bước 3: Mở Query Tool đúng vào `qa_db`
1. Ở cây bên trái, bấm chọn đúng database **`qa_db`**.
2. Bấm biểu tượng **Query Tool** (hoặc chuột phải `qa_db` → **Query Tool**).
3. Xác nhận tiêu đề tab hiển thị `qa_db/postgres@...` (không phải `postgres/postgres@...`).

### Bước 4: Nạp script SQL và thực thi
Cả hai file SQL đều là SQL thuần (đã loại bỏ các lệnh riêng của `psql` như `\restrict`, `\copy`, `OWNER TO`), chạy trực tiếp trong pgAdmin 4:

- **CSDL trống mới tạo:** mở file **`docs/db/QEMS_SOAN_THAO_FULL_POSTGRES.sql`** *(~149 KB, 4.364 dòng)*.
- **CSDL đã có sẵn bảng từ `THUCTAPNGANH`:** mở file **`docs/db/THUCTAPNGANH_soan_thao_patch.sql`** *(bản vá bổ sung, chạy lại nhiều lần không lỗi)*.

Thực hiện trong **Query Tool**:
1. **Cách 1 (khuyên dùng):** Bấm biểu tượng **Open File** (hình thư mục) → chọn file SQL tương ứng → chọn **Encoding: UTF8**.
2. **Cách 2 (copy–dán):** Mở file SQL bằng Notepad / VS Code → `Ctrl + A` → `Ctrl + C` → quay lại **Query Tool** → `Ctrl + V`.
3. Đảm bảo **không bôi đen riêng đoạn nào** (nếu bôi đen, pgAdmin chỉ chạy đoạn đó).
4. Nhấn **F5** (Execute / Refresh) và chờ khung **Messages** báo `Query returned successfully`.

### Bước 5: Kiểm tra bảng, view và dữ liệu mẫu
Chạy đoạn SQL sau trong **Query Tool** trên database `qa_db`:

```sql
-- 1. Đếm tổng số bảng và view trong schema public
SELECT table_type, count(*) AS so_luong
FROM information_schema.tables
WHERE table_schema = 'public'
GROUP BY table_type
ORDER BY table_type;

-- 2. Kiểm tra số dòng dữ liệu mẫu chính của phân hệ Soạn thảo
SELECT 'org_unit' AS bang, count(*) AS so_dong FROM public.org_unit
UNION ALL SELECT 'profiles', count(*) FROM public.profiles
UNION ALL SELECT 'training_program', count(*) FROM public.training_program
UNION ALL SELECT 'standard', count(*) FROM public.standard
UNION ALL SELECT 'criterion', count(*) FROM public.criterion
UNION ALL SELECT 'evidence', count(*) FROM public.evidence
UNION ALL SELECT 'evidence_version', count(*) FROM public.evidence_version
UNION ALL SELECT 'evidence_draft', count(*) FROM public.evidence_draft
UNION ALL SELECT 'institution_profile', count(*) FROM public.institution_profile
UNION ALL SELECT 'document_template', count(*) FROM public.document_template
ORDER BY bang;

-- 3. Kiểm tra 2 view tương thích Soạn thảo
SELECT count(*) AS so_minh_chung FROM public.v_soan_thao_evidence_catalog;
SELECT count(*) AS so_phien_ban FROM public.v_soan_thao_version_detail;
```

Ở cây bên trái, chuột phải vào **Schemas → public → Tables → Refresh** để xem toàn bộ **60 bảng**; mục **Views** sẽ có `v_soan_thao_evidence_catalog` và `v_soan_thao_version_detail`.

### Bước 6: Tạo file `.env` và chạy ứng dụng ở cổng `8003`
Tạo file `.env` tại thư mục gốc dự án (cùng cấp `package.json`; file này đã có trong `.gitignore`, **không commit lên git**) với nội dung:

```env
PORT=8003
PGHOST=127.0.0.1
PGPORT=5432
PGUSER=postgres
PGDATABASE=qa_db
LOCAL_PG_PASSWORD=1
DATABASE_URL=postgresql://postgres:1@127.0.0.1:5432/qa_db
USE_SHARED_SCHEMA=true
STORAGE_ROOT=.private_evidence_storage
MAX_UPLOAD_MB=50
ALLOW_DOCM=false
VITE_API_BASE_URL=http://127.0.0.1:8003
VITE_BASE_PATH=/
VITE_STATIC_DEMO=false
VITE_USE_MOCK=true
```

> **Quan trọng:** Giữ `VITE_USE_MOCK=true` khi chạy độc lập với máy chủ `server.ts` cục bộ. Chỉ đổi sang `false` khi kết nối với backend Django REST riêng.

Sau đó:
1. Mở terminal tại thư mục gốc dự án, chạy `npm install` *(chỉ cần chạy lần đầu nếu chưa có thư mục `node_modules`)*.
2. Nhấp đúp **`run.bat`** để khởi chạy ứng dụng tại **`http://localhost:8003`** (hoặc **`http://127.0.0.1:8003`**).

---

## 4. Xử lý sự cố thường gặp

| Lỗi / Hiện tượng | Nguyên nhân & Cách khắc phục |
| :--- | :--- |
| `cannot alter type of a column used by a view or rule` | Đã được khắc phục trong bản mới nhất của `docs/db/THUCTAPNGANH_soan_thao_patch.sql` và `docs/db/QEMS_SOAN_THAO_FULL_POSTGRES.sql`. Hãy tải/cập nhật lại file SQL mới nhất rồi chạy lại. |
| `current transaction is aborted, commands ignored until end of transaction block` | Lần chạy trước bị lỗi giữa `BEGIN;` và `COMMIT;`. Chạy lệnh `ROLLBACK;` trong Query Tool rồi chạy lại toàn bộ script. |
| `encoding "UTF8" does not match locale` | Template mặc định trên Windows không phải UTF-8. Khi tạo DB hãy chọn `Template = template0` và `Encoding = UTF8`. |
| Không thấy bảng nào sau khi chạy script | Kiểm tra Bước 3 đã chọn đúng database `qa_db` (không phải `postgres`), sau đó chuột phải **Tables → Refresh**. |
| `Cong 8003 dang duoc su dung` | Đóng cửa sổ terminal/tiến trình cũ đang giữ cổng `8003`, hoặc đổi giá trị `PORT` trong file `.env`. |
| `Thu vien node_modules chua duoc cai dat day du (thieu tsx)` | Xóa thư mục `node_modules`, chạy lại `npm install` hoặc `setup.bat`. |
| Không tìm thấy `psql.exe` khi chạy `setup.bat` | Nhập hoặc kéo–thả đường dẫn `psql.exe` vào cửa sổ (ví dụ: `C:\Program Files\PostgreSQL\19\bin\psql.exe` hoặc `C:\Program Files\pgAdmin 4\runtime\psql.exe`). |

---

## 5. Ghi chú kiến trúc hiện tại

Ở phiên bản hiện tại, máy chủ Node cục bộ (`server.ts`) phục vụ dữ liệu minh chứng từ bộ nhớ tạm kết hợp thư mục tệp riêng `.private_evidence_storage/`. CSDL PostgreSQL `qa_db` trên pgAdmin 4 được chuẩn hóa đồng bộ với phân hệ **SOẠN THẢO (NĐ 30/2020)** để quản trị schema, kiểm chứng dữ liệu và kết nối backend Django/API riêng khi triển khai.
