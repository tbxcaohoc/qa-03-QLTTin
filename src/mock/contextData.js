export const ROLES = [
  { id: "admin", label: "Admin", fullName: "Nguyễn Quản Trị", roleCode: "ADMIN" },
  { id: "qa_manager", label: "Quản lý ĐBCL", fullName: "TS. Phạm Thu Hà", roleCode: "QA_MANAGER" },
  { id: "approver", label: "Phê duyệt", fullName: "PGS.TS Lê Minh Hoàng", roleCode: "APPROVER" },
  { id: "owner", label: "Phụ trách MC", fullName: "Nguyễn Minh Anh", roleCode: "EVIDENCE_OWNER" },
];

export const CONTEXT_HIERARCHY = {
  educationLevels: [
    { id: "edu-dh", name: "Đại học" },
    { id: "edu-ths", name: "Thạc sĩ" },
  ],
  majors: [
    { id: "maj-cntt", educationLevelId: "edu-dh", code: "7480201", name: "Công nghệ thông tin" },
    { id: "maj-ktpm", educationLevelId: "edu-dh", code: "7480103", name: "Kỹ thuật phần mềm" },
    { id: "maj-qtkd", educationLevelId: "edu-dh", code: "7340101", name: "Quản trị kinh doanh" },
    { id: "maj-khmt", educationLevelId: "edu-ths", code: "8480101", name: "Khoa học máy tính" },
  ],
  programs: [
    { id: "prg-cntt-ud", majorId: "maj-cntt", code: "CNTT-UD", name: "CNTT Ứng dụng" },
    { id: "prg-cntt-clc", majorId: "maj-cntt", code: "CNTT-CLC", name: "CNTT Chất lượng cao" },
    { id: "prg-ktpm-aun", majorId: "maj-ktpm", code: "KTPM-2025", name: "KTPM chuẩn AUN" },
    { id: "prg-qtkd-24", majorId: "maj-qtkd", code: "QTKD-2024", name: "QTKD Định hướng số" },
    { id: "prg-khmt-ths", majorId: "maj-khmt", code: "KHMT-THS", name: "Thạc sĩ KHMT Ứng dụng" },
  ],
  standardSets: [
    {
      id: "ssv-moet-2025",
      programIds: ["prg-cntt-ud", "prg-cntt-clc", "prg-qtkd-24"],
      shortName: "Bộ GD&ĐT (TT 04/2025)...",
      badgeLabel: "Bộ GD&ĐT -- AUN-QA v4.0",
      fullName: "Bộ GD&ĐT (TT 04/2025) tích hợp AUN-QA v4.0",
    },
    {
      id: "ssv-aun-v4",
      programIds: ["prg-cntt-ud", "prg-ktpm-aun"],
      shortName: "AUN-QA v4.0 (2020)",
      badgeLabel: "AUN-QA v4.0",
      fullName: "Bộ tiêu chuẩn đánh giá chất lượng CTĐT AUN-QA v4.0",
    },
    {
      id: "ssv-moet-ths",
      programIds: ["prg-khmt-ths"],
      shortName: "Bộ GD&ĐT (Sau ĐH)",
      badgeLabel: "Bộ GD&ĐT -- Sau ĐH",
      fullName: "Bộ tiêu chuẩn kiểm định CTĐT trình độ Thạc sĩ",
    },
  ],
};
