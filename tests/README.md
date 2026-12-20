# `tests/` — Kiểm thử cấu trúc, API và liên kết bộ test hiện có

Dự án có đầy đủ 3 lớp kiểm thử:

1. **`tests/test_structure_and_api.py`** — Kiểm tra cấu trúc bàn giao (`app.main:app`, `db/migrations/`, `db/seed.sql`, `docs/openapi.json`, không chứa mật khẩu hardcode trong `install.cmd` / `run.cmd`).
   - Chạy bằng stdlib: `python3 tests/test_structure_and_api.py`
   - Hoặc pytest: `pytest tests/test_structure_and_api.py`
2. **`src/test/*.test.tsx`** — 18 ca kiểm thử giao diện React / NĐ 30 Wizard / Cây minh chứng (Vitest).
   - Chạy: `npm test`
   - Kết quả gần nhất: **3/3 test files, 18/18 tests passed**.
3. **`evidence_files/tests/`** — Bộ kiểm thử pytest/Django cho module `evidence_files` gốc.
   - Chạy: `pytest evidence_files/tests`
