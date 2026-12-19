export const CONTEXT_DATA = {
  educationLevels: [
    { id: "edu-dh", name: "Đại học" },
    { id: "edu-ths", name: "Thạc sĩ" },
  ],
  majors: [
    { id: "maj-cntt", educationLevelId: "edu-dh", name: "Công nghệ thông tin" },
    { id: "maj-ktpm", educationLevelId: "edu-dh", name: "Kỹ thuật phần mềm" },
    { id: "maj-qtkd", educationLevelId: "edu-dh", name: "Quản trị kinh doanh" },
    { id: "maj-khmt", educationLevelId: "edu-ths", name: "Khoa học máy tính" },
  ],
  programs: [
    { id: "prg-cntt-ud", majorId: "maj-cntt", name: "CNTT Ứng dụng" },
    { id: "prg-cntt-clc", majorId: "maj-cntt", name: "CNTT Chất lượng cao" },
    { id: "prg-ktpm-chuan", majorId: "maj-ktpm", name: "Kỹ thuật phần mềm (Chuẩn)" },
    { id: "prg-qtkd-qt", majorId: "maj-qtkd", name: "Quản trị kinh doanh Quốc tế" },
    { id: "prg-khmt-ths", majorId: "maj-khmt", name: "Thạc sĩ KHMT ứng dụng" },
  ],
  standardSets: [
    {
      id: "ssv-moet-2025",
      programIds: ["prg-cntt-ud", "prg-cntt-clc", "prg-ktpm-chuan", "prg-qtkd-qt"],
      name: "Bộ GD&ĐT (TT 04/2025)",
      badgeLabel: "Bộ GD&ĐT (TT 04/2025) -- AUN-QA v4.0",
    },
    {
      id: "ssv-aun-v4",
      programIds: ["prg-cntt-ud", "prg-cntt-clc", "prg-ktpm-chuan"],
      name: "AUN-QA v4.0",
      badgeLabel: "AUN-QA v4.0 -- Kiểm định khu vực",
    },
    {
      id: "ssv-moet-ths",
      programIds: ["prg-khmt-ths"],
      name: "Bộ GD&ĐT — Thạc sĩ (TT 04/2025)",
      badgeLabel: "Bộ GD&ĐT Thạc sĩ -- TT 04/2025",
    },
  ],
};
