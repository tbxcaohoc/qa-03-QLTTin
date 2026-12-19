## Mô tả thay đổi
- Tóm tắt ngắn gọn thay đổi và phạm vi tầng MVC (M / V / C):
- Liên kết issue / task (`feature/pX-<ten>`):

## Checklist bắt buộc trước khi merge
- [ ] Đã chạy `USE_SHARED_SCHEMA=0 pytest --reuse-db -q` và toàn bộ test xanh trên local.
- [ ] Không có file migration nào tạo/sửa/xóa bảng ngoài nhóm D + E (các bảng phân hệ khác giữ `managed = False`).
- [ ] Không sử dụng Django signal để đổi trạng thái hay phiên bản (toàn bộ nghiệp vụ nằm trong `services/` với `transaction.atomic()`).
- [ ] Không commit `.env`, mật khẩu, `DJANGO_SECRET_KEY`, `ONLYOFFICE_JWT_SECRET` hay bất kỳ bí mật nào.
- [ ] Đã kiểm tra `npm run lint && npm run build` (nếu có thay đổi frontend).
- [ ] Đã ghi `audit_log` (JSONB `old_values` / `new_values`) cho mọi thao tác ghi mới.
