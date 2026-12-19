# Hướng dẫn đóng góp — Module evidence_files (QEMS v7)

## Quy ước nhánh
- `main`: nhánh phát hành (bảo vệ, chỉ merge qua PR xanh CI).
- `develop`: nhánh tích hợp chung.
- `feature/pX-<ten-ngan>`: nhánh phát triển từng tác vụ tách từ `develop`.

## Quy tắc kiến trúc & an toàn
- Tách rõ MVC: Model/Repository không chứa HTTP, Controller không chứa SQL/RBAC, Service là nơi duy nhất đổi trạng thái trong `transaction.atomic()`.
- Chỉ tạo migration cho bảng nhóm D + E; bảng phân hệ khác giữ `managed = False`.
- Không dùng Django signal để đổi trạng thái hoặc phiên bản.
- Không commit `.env` hay bí mật; không dùng `--keepdb` trỏ CSDL thật.

## Kiểm thử trước khi mở PR
1. `cp .env.example .env && docker compose up -d`
2. `python manage.py check_shared_db`
3. `USE_SHARED_SCHEMA=0 pytest --reuse-db -q`
4. `npm ci && npm run lint && npm run build`

## Commit message
- Dùng Conventional Commits: `feat|fix|test|chore(<scope>): <mô tả ngắn>`.
