-- =============================================================================
-- QEMS v7 — Dữ liệu khởi tạo mẫu (mock/synthetic seed, idempotent)
-- KHÔNG chứa dữ liệu thật. Chạy sau khi hoàn tất db/migrations/001 & 002.
-- =============================================================================

SET search_path TO public;
SET TIME ZONE 'UTC';

BEGIN;

-- -----------------------------------------------------------------------------
-- 12. Dữ liệu khởi tạo mẫu (idempotent) cho phân hệ SOẠN THẢO
-- -----------------------------------------------------------------------------
INSERT INTO public.org_unit (code, name, unit_type, is_active)
VALUES
    ('DHM',   'Trường Đại học Công nghệ Mẫu QEMS', 'UNIVERSITY', true),
    ('DBCL',  'Phòng Đảm bảo chất lượng',          'DEPARTMENT', true),
    ('DT',    'Phòng Đào tạo',                     'DEPARTMENT', true),
    ('CNTT',  'Khoa Công nghệ Thông tin',          'FACULTY',    true),
    ('SDH',   'Khoa Sau đại học',                  'FACULTY',    true),
    ('VP',    'Văn phòng Trường',                  'OFFICE',     true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (code, name, description, can_download, require_watermark, sees_internal_log)
VALUES
    ('ADMIN',          'Quản trị hệ thống',         'Toàn quyền cấu hình và quản trị QEMS',         true,  false, true),
    ('QA_MANAGER',     'Quản lý ĐBCL',              'Điều phối, kiểm tra và phê duyệt minh chứng',  true,  false, true),
    ('APPROVER',       'Người phê duyệt ĐBCL',      'Phê duyệt hoặc trả lại phiên bản minh chứng',  true,  false, true),
    ('EVIDENCE_OWNER', 'Phụ trách minh chứng',      'Soạn thảo, tải lên và gửi duyệt minh chứng',   true,  false, true),
    ('VIEWER',         'Chuyên viên tra cứu',       'Chỉ xem minh chứng đã ban hành',               false, true,  false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, name)
VALUES
    ('evidence.view',              'SOAN_THAO', 'Xem danh sách và cây minh chứng'),
    ('evidence.generate',          'SOAN_THAO', 'Sinh minh chứng từ mẫu DOCX'),
    ('evidence.upload',            'SOAN_THAO', 'Tải lên tập tin minh chứng ngoài'),
    ('evidence.edit',              'SOAN_THAO', 'Biên tập và khôi phục phiên bản minh chứng'),
    ('evidence.download',          'SOAN_THAO', 'Tải xuống và xem trước tập tin minh chứng'),
    ('evidence.submit',            'SOAN_THAO', 'Gửi phê duyệt phiên bản minh chứng'),
    ('evidence.approve',           'SOAN_THAO', 'Phê duyệt phiên bản minh chứng'),
    ('evidence.reject',            'SOAN_THAO', 'Từ chối phiên bản minh chứng'),
    ('evidence.replace',           'SOAN_THAO', 'Thay thế phiên bản minh chứng'),
    ('evidence.audit.view',        'SOAN_THAO', 'Xem nhật ký thao tác minh chứng'),
    ('evidence.session.abort_any', 'SOAN_THAO', 'Hủy phiên biên tập của người khác'),
    ('template.view',              'SOAN_THAO', 'Xem danh sách mẫu văn bản')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.profiles (id, username, email, full_name, org_unit_id, account_type, is_active)
VALUES
    ('11111111-1111-4111-8111-111111111101', 'minhanh', 'minhanh@qems.edu.vn',  'Nguyễn Minh Anh',      (SELECT id FROM public.org_unit WHERE code = 'CNTT'), 'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111102', 'quocbao', 'quocbao@qems.edu.vn',  'TS. Trần Quốc Bảo',    (SELECT id FROM public.org_unit WHERE code = 'DBCL'), 'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111103', 'thuha',   'thuha@qems.edu.vn',    'TS. Phạm Thu Hà',      (SELECT id FROM public.org_unit WHERE code = 'SDH'),  'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111104', 'hoang',   'hoang@qems.edu.vn',    'PGS.TS Lê Minh Hoàng', (SELECT id FROM public.org_unit WHERE code = 'DBCL'), 'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111105', 'admin',   'admin@qems.edu.vn',    'Nguyễn Quản Trị',      (SELECT id FROM public.org_unit WHERE code = 'DHM'),  'INTERNAL', true)
ON CONFLICT DO NOTHING;

INSERT INTO public.major (code, name, level_code)
VALUES
    ('7480201', 'Công nghệ thông tin',  'DAI_HOC'),
    ('7480103', 'Kỹ thuật phần mềm',    'DAI_HOC'),
    ('7480109', 'Khoa học dữ liệu',     'DAI_HOC'),
    ('8480101', 'Khoa học máy tính',    'THAC_SI'),
    ('8480104', 'Hệ thống thông tin',   'THAC_SI')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.training_program (code, ministry_code, name, name_en, major_id, org_unit_id, is_active)
VALUES
    ('CNTT-UD',   '7480201', 'CNTT Ứng dụng',                 'Applied Information Technology', (SELECT id FROM public.major WHERE code = '7480201'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('CNTT-CLC',  '7480201', 'CNTT Chất lượng cao',           'Information Technology (High-Quality)', (SELECT id FROM public.major WHERE code = '7480201'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('KTPM-2025', '7480103', 'KTPM chuẩn AUN',                'Software Engineering (AUN-QA)',  (SELECT id FROM public.major WHERE code = '7480103'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('KHDL-2024', '7480109', 'Khoa học dữ liệu K2024',        'Data Science K2024',             (SELECT id FROM public.major WHERE code = '7480109'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('KHMT-THS',  '8480101', 'Thạc sĩ KHMT Ứng dụng',         'MSc Applied Computer Science',   (SELECT id FROM public.major WHERE code = '8480101'), (SELECT id FROM public.org_unit WHERE code = 'SDH'),  true),
    ('HTTT-2025', '8480104', 'Thạc sĩ Hệ thống thông tin',    'MSc Information Systems',        (SELECT id FROM public.major WHERE code = '8480104'), (SELECT id FROM public.org_unit WHERE code = 'SDH'),  true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.standard_set (code, name, issuing_agency)
VALUES
    ('MOET-CTDT', 'Bộ tiêu chuẩn kiểm định CTĐT (Bộ GD&ĐT)', 'Bộ Giáo dục và Đào tạo'),
    ('AUN-QA',    'ASEAN University Network - Quality Assurance', 'AUN')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.standard_set_version (set_id, version_code, name, effective_date, status)
VALUES
    ((SELECT id FROM public.standard_set WHERE code = 'MOET-CTDT'), 'MOET-04-2025', 'Bộ GD&ĐT (TT 04/2025) tích hợp AUN-QA v4.0', '2025-04-01', 'ACTIVE'),
    ((SELECT id FROM public.standard_set WHERE code = 'AUN-QA'),    'AUN-QA-V4',    'Bộ tiêu chuẩn AUN-QA v4.0 (2020)',           '2020-01-01', 'ACTIVE'),
    ((SELECT id FROM public.standard_set WHERE code = 'MOET-CTDT'), 'MOET-THS-2024','Bộ tiêu chuẩn kiểm định trình độ Thạc sĩ',   '2024-01-01', 'ACTIVE')
ON CONFLICT (version_code) DO NOTHING;

INSERT INTO public.system_setting (key, value, description)
VALUES
    ('nd30.rule_set_version', 'ND30-2020.1', 'Phiên bản bộ quy tắc thể thức Nghị định 30/2020/NĐ-CP đang áp dụng'),
    ('nd30.submit_gate_mode', 'warn',        'Chế độ cổng gửi duyệt NĐ 30: off | warn | block'),
    ('nd30.submit_min_score', '75',          'Điểm thể thức tối thiểu trước khi gửi duyệt không cần giải trình'),
    ('nd30.min_reason_len',   '10',          'Độ dài tối thiểu lý do giải trình khi điểm dưới ngưỡng')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.institution_profile (
    org_unit_id,
    ten_co_quan_chu_quan,
    ten_co_quan,
    ky_hieu_co_quan,
    dia_danh,
    dia_chi,
    email,
    website,
    dien_thoai,
    fax,
    danh_sach_nguoi_ky,
    danh_sach_don_vi_soan,
    noi_nhan_mac_dinh,
    is_default
)
SELECT
    (SELECT id FROM public.org_unit WHERE code = 'DHM'),
    'BỘ GIÁO DỤC VÀ ĐÀO TẠO',
    'TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS',
    'ĐHM',
    'TP. Hồ Chí Minh',
    'Số 01 Đường Mẫu, Phường Trung Tâm, TP. Mẫu',
    'vanthu@qems-example.edu.vn',
    'https://qems-example.edu.vn',
    '028-0000-0000',
    '028-0000-0001',
    '[
        {"ho_ten": "Nguyễn Văn An", "chuc_vu": "HIỆU TRƯỞNG", "quyen_han_mac_dinh": null},
        {"ho_ten": "Trần Thị Bình", "chuc_vu": "PHÓ HIỆU TRƯỞNG", "quyen_han_mac_dinh": "KT."},
        {"ho_ten": "Lê Minh Châu", "chuc_vu": "TRƯỞNG PHÒNG ĐBCL", "quyen_han_mac_dinh": "TL."}
    ]'::jsonb,
    '[
        {"ma_vt": "ĐBCL", "ten": "Phòng Đảm bảo chất lượng"},
        {"ma_vt": "ĐT",   "ten": "Phòng Đào tạo"},
        {"ma_vt": "CNTT", "ten": "Khoa Công nghệ Thông tin"},
        {"ma_vt": "VP",   "ten": "Văn phòng Trường"}
    ]'::jsonb,
    '{
        "QD":  ["Như Điều 3", "Ban Giám hiệu", "Phòng ĐBCL", "Lưu: VT, ĐBCL."],
        "CV":  ["Như trên", "Ban Giám hiệu (để b/c)", "Lưu: VT, VP."],
        "TB":  ["Các đơn vị thuộc Trường", "Ban Giám hiệu", "Lưu: VT, ĐT."],
        "KH":  ["Ban Giám hiệu", "Các Khoa, Phòng liên quan", "Lưu: VT, ĐBCL."],
        "BC":  ["Hội đồng Tự đánh giá", "Ban Giám hiệu", "Lưu: VT, ĐBCL."],
        "BB":  ["Thành viên dự họp", "Phòng ĐBCL", "Lưu: VT."],
        "TTR": ["Ban Giám hiệu", "Phòng Kế hoạch - Tài chính", "Lưu: VT, VP."],
        "HD":  ["Các Khoa, Bộ môn", "Phòng ĐBCL", "Lưu: VT, ĐBCL."]
    }'::jsonb,
    true
WHERE NOT EXISTS (
    SELECT 1 FROM public.institution_profile WHERE is_default = true
);

INSERT INTO public.document_template (code, name, description, standard_set_version_id, schema_fields, status, is_active)
VALUES
    (
        'BM-MC-01',
        'Biên bản rà soát & xác nhận minh chứng',
        'Mẫu DOCX chuẩn dùng cho các minh chứng họp Hội đồng Khoa học và Đào tạo.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '[
            {"key": "document_number", "label": "Số văn bản / Biên bản", "placeholder": "Ví dụ: 14/BB-HĐKHCNTT"},
            {"key": "issued_date", "label": "Ngày ban hành", "placeholder": "Ví dụ: 15/11/2026"},
            {"key": "signer_name", "label": "Người ký xác nhận", "placeholder": "Ví dụ: PGS.TS. Lê Hoàng Nam"},
            {"key": "summary_content", "label": "Nội dung tóm tắt minh chứng", "placeholder": "Tóm tắt kết luận cuộc họp...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    ),
    (
        'BM-MC-02',
        'Phiếu tổng hợp minh chứng phục vụ tự đánh giá',
        'Mẫu bảng tổng hợp nguồn minh chứng, nơi lưu trữ hộp hồ sơ và bản dịch tiếng Anh.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '[
            {"key": "document_number", "label": "Mã phiếu tổng hợp", "placeholder": "Ví dụ: PT-01.01/2026"},
            {"key": "issued_date", "label": "Ngày lập phiếu", "placeholder": "Ví dụ: 18/12/2026"},
            {"key": "signer_name", "label": "Trưởng nhóm chuyên trách", "placeholder": "Ví dụ: Nguyễn Minh Anh"},
            {"key": "summary_content", "label": "Phạm vi tổng hợp & ghi chú dịch thuật", "placeholder": "Liệt kê tài liệu gốc...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    ),
    (
        'BM-AUN-01',
        'Evidence Summary Sheet (AUN-QA Bilingual)',
        'Song ngữ Việt - Anh phục vụ đánh giá ngoài AUN-QA v4.0.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),
        '[
            {"key": "document_number", "label": "Document Reference No.", "placeholder": "e.g. AUN-ELO-2026-01"},
            {"key": "issued_date", "label": "Issue Date", "placeholder": "e.g. 2026-12-10"},
            {"key": "signer_name", "label": "Prepared / Verified By", "placeholder": "e.g. Dr. Tran Quoc Bao"},
            {"key": "summary_content", "label": "Bilingual Executive Summary", "placeholder": "Summary of alignment...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    )
ON CONFLICT (code) DO NOTHING;

COMMIT;
