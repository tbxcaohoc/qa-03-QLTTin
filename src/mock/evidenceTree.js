const ASSIGNEES = [
  "Nguyễn Minh Anh",
  "Trần Quốc Bảo",
  "Lê Thị Kim Ngân",
  "Phạm Gia Huy",
  "Vũ Hoàng Nam",
  "Đỗ Thanh Thảo",
  "Bùi Quang Khải",
  "TS. Phạm Thu Hà",
];

const STATUS_CYCLE = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "REJECTED",
  "EMPTY",
  "APPROVED",
  "DRAFT",
];

const EVIDENCE_TEMPLATES = [
  "Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT",
  "Biên bản họp rà soát chương trình đào tạo định kỳ",
  "Báo cáo khảo sát ý kiến doanh nghiệp và cựu sinh viên",
  "Bản mô tả chương trình đào tạo và cấu trúc học phần",
  "Tập đề cương chi tiết học phần cốt lõi và tự chọn",
  "Ma trận ánh xạ chuẩn đầu ra học phần với CĐR CTĐT (PLO-CLO)",
  "Báo cáo đánh giá hiệu quả phương pháp dạy học tích cực",
  "Bộ tiêu chí đánh giá (Rubric) khóa luận và đồ án tốt nghiệp",
  "Hồ sơ năng lực khoa học và danh sách giảng viên cơ hữu",
  "Báo cáo hoạt động cố vấn học tập và hỗ trợ người học",
  "Thống kê phòng thí nghiệm, thư viện số và học liệu chuyên ngành",
  "Báo cáo tỷ lệ sinh viên có việc làm sau 12 tháng tốt nghiệp",
];

const STANDARD_SPECS = [
  {
    num: 1,
    code: "TC 1",
    name: "Mục tiêu và chuẩn đầu ra của chương trình đào tạo",
    criteria: [
      { code: "1.1", name: "Mục tiêu CTĐT rõ ràng, phù hợp sứ mạng và tầm nhìn", count: 5 },
      { code: "1.2", name: "Chuẩn đầu ra phản ánh yêu cầu các bên liên quan", count: 4 },
      { code: "1.3", name: "CĐR được phổ biến công khai và rà soát định kỳ", count: 4 },
    ],
  },
  {
    num: 2,
    code: "TC 2",
    name: "Bản mô tả chương trình đào tạo",
    criteria: [
      { code: "2.1", name: "Bản mô tả CTĐT đầy đủ, cập nhật theo quy chuẩn", count: 5 },
      { code: "2.2", name: "Đề cương học phần thống nhất và công khai", count: 4 },
      { code: "2.3", name: "Cơ chế cập nhật bản mô tả và học liệu", count: 3 },
    ],
  },
  {
    num: 3,
    code: "TC 3",
    name: "Cấu trúc và nội dung chương trình dạy học",
    criteria: [
      { code: "3.1", name: "Cấu trúc CTĐT logic, đảm bảo tích hợp kiến thức", count: 5 },
      { code: "3.2", name: "Nội dung cập nhật tri thức khoa học và công nghệ mới", count: 4 },
      { code: "3.3", name: "Cân đối giữa lý thuyết, thực hành và thực tập", count: 4 },
      { code: "3.4", name: "Tính liên thông và linh hoạt cho người học", count: 3 },
    ],
  },
  {
    num: 4,
    code: "TC 4",
    name: "Phương pháp tiếp cận trong dạy và học",
    criteria: [
      { code: "4.1", name: "Triết lý giáo dục được tuyên bố và áp dụng nhất quán", count: 4 },
      { code: "4.2", name: "Hoạt động dạy và học lấy người học làm trung tâm", count: 5 },
      { code: "4.3", name: "Ứng dụng công nghệ thông tin và học tập trải nghiệm", count: 4 },
    ],
  },
  {
    num: 5,
    code: "TC 5",
    name: "Đánh giá kết quả học tập của người học",
    criteria: [
      { code: "5.1", name: "Đa dạng phương pháp đánh giá tương thích CĐR", count: 5 },
      { code: "5.2", name: "Quy trình tổ chức thi, chấm thi minh bạch và công bằng", count: 6 },
      { code: "5.3", name: "Phản hồi kết quả đánh giá kịp thời cho người học", count: 4 },
      { code: "5.4", name: "Cơ chế giải quyết khiếu nại và cải tiến đề thi", count: 3 },
    ],
  },
  {
    num: 6,
    code: "TC 6",
    name: "Đội ngũ giảng viên và nghiên cứu viên",
    criteria: [
      { code: "6.1", name: "Quy hoạch đội ngũ giảng viên đáp ứng quy mô đào tạo", count: 5 },
      { code: "6.2", name: "Trình độ chuyên môn, nghiệp vụ sư phạm và nghiên cứu", count: 5 },
      { code: "6.3", name: "Chính sách bồi dưỡng, đánh giá và đãi ngộ giảng viên", count: 4 },
      { code: "6.4", name: "Hoạt động nghiên cứu khoa học và chuyển giao công nghệ", count: 4 },
      { code: "6.5", name: "Tỷ lệ giảng viên cơ hữu và thỉnh giảng hợp lý", count: 3 },
    ],
  },
  {
    num: 7,
    code: "TC 7",
    name: "Đội ngũ nhân viên và hỗ trợ người học",
    criteria: [
      { code: "7.1", name: "Hệ thống cố vấn học tập và tư vấn nghề nghiệp", count: 4 },
      { code: "7.2", name: "Dịch vụ hỗ trợ học thuật, y tế và hoạt động ngoại khóa", count: 5 },
      { code: "7.3", name: "Đào tạo nâng cao năng lực đội ngũ chuyên viên hỗ trợ", count: 3 },
    ],
  },
  {
    num: 8,
    code: "TC 8",
    name: "Cơ sở vật chất, trang thiết bị và kết quả đầu ra",
    criteria: [
      { code: "8.1", name: "Giảng đường, phòng thực hành, phòng lab chuyên sâu", count: 5 },
      { code: "8.2", name: "Thư viện truyền thống, thư viện số và hạ tầng CNTT", count: 4 },
      { code: "8.3", name: "Tỷ lệ tốt nghiệp đúng hạn, việc làm và hài lòng xã hội", count: 5 },
    ],
  },
];

// Ánh xạ 11 mã đầu tiên trùng khớp với dữ liệu chi tiết INITIAL_EVIDENCES
const KNOWN_EVIDENCE_OVERRIDES = {
  "H1.01.01.01": {
    id: "ev-1",
    title: "Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT CNTT Ứng dụng",
    assignee_name: "Nguyễn Minh Anh",
    status: "DRAFT",
  },
  "H1.01.01.02": {
    id: "ev-2",
    title: "Biên bản họp rà soát sứ mạng, tầm nhìn và mục tiêu CTĐT năm 2026",
    assignee_name: "Trần Quốc Bảo",
    status: "SUBMITTED",
  },
  "H1.01.02.01": {
    id: "ev-3",
    title: "Báo cáo tổng hợp khảo sát doanh nghiệp và cựu sinh viên về CĐR",
    assignee_name: "Lê Thị Kim Ngân",
    status: "APPROVED",
  },
  "H2.02.01.01": {
    id: "ev-4",
    title: "Bản mô tả chương trình đào tạo ngành CNTT Ứng dụng (bản song ngữ)",
    assignee_name: "Nguyễn Minh Anh",
    status: "REJECTED",
  },
  "H2.02.01.02": {
    id: "ev-5",
    title: "Tập đề cương chi tiết các học phần cốt lõi ngành CNTT",
    assignee_name: "Phạm Gia Huy",
    status: "EMPTY",
  },
  "H3.03.01.01": {
    id: "ev-6",
    title: "Ma trận tích hợp học phần và chuẩn đầu ra CTĐT (PLO-CLO Matrix)",
    assignee_name: "Nguyễn Minh Anh",
    status: "SUBMITTED",
  },
  "H4.04.01.01": {
    id: "ev-7",
    title: "Tuyên bố triết lý giáo dục và hướng dẫn phương pháp dạy học tích cực",
    assignee_name: "Vũ Hoàng Nam",
    status: "APPROVED",
  },
  "H5.05.01.01": {
    id: "ev-8",
    title: "Quy định kiểm tra đánh giá và bộ Rubric chấm đồ án tốt nghiệp",
    assignee_name: "Lê Thị Kim Ngân",
    status: "DRAFT",
  },
  "H6.06.01.01": {
    id: "ev-9",
    title: "Danh sách đội ngũ giảng viên cơ hữu và hồ sơ năng lực khoa học",
    assignee_name: "Trần Quốc Bảo",
    status: "APPROVED",
  },
  "H7.07.01.01": {
    id: "ev-10",
    title: "Báo cáo hoạt động cố vấn học tập và hỗ trợ sinh viên năm học 2025–2026",
    assignee_name: "Phạm Gia Huy",
    status: "EMPTY",
  },
  "H8.08.01.01": {
    id: "ev-11",
    title: "Báo cáo tình hình việc làm sinh viên tốt nghiệp sau 12 tháng",
    assignee_name: "Vũ Hoàng Nam",
    status: "DRAFT",
  },
};

function buildTree(prefix = "H", stdLimit = 8) {
  let seq = 0;
  return STANDARD_SPECS.slice(0, stdLimit).map((spec) => {
    const stdPad = String(spec.num).padStart(2, "0");
    return {
      id: `std-${prefix}-${spec.num}`,
      code: spec.code,
      name: spec.name,
      criteria: spec.criteria.map((crit, critIdx) => {
        const critPad = String(critIdx + 1).padStart(2, "0");
        const evidences = Array.from({ length: crit.count }, (_, evIdx) => {
          seq += 1;
          const evPad = String(evIdx + 1).padStart(2, "0");
          const code = `${prefix}${spec.num}.${stdPad}.${critPad}.${evPad}`;
          const override = prefix === "H" ? KNOWN_EVIDENCE_OVERRIDES[code] : null;
          const baseTitle = EVIDENCE_TEMPLATES[(seq - 1) % EVIDENCE_TEMPLATES.length];
          return {
            id: override?.id || `ev-${prefix.toLowerCase()}-${spec.num}-${critIdx + 1}-${evIdx + 1}`,
            code,
            title: override?.title || `${baseTitle} — Tiêu chí ${crit.code} (Mục ${evIdx + 1})`,
            assignee_name: override?.assignee_name || ASSIGNEES[(seq - 1) % ASSIGNEES.length],
            status: override?.status || STATUS_CYCLE[(seq - 1) % STATUS_CYCLE.length],
            criterion_code: crit.code,
          };
        });
        return {
          id: `crit-${prefix}-${spec.num}-${critIdx + 1}`,
          code: crit.code,
          name: crit.name,
          evidences,
        };
      }),
    };
  });
}

export const EVIDENCE_TREE_BY_SET = {
  "ssv-moet-2025": buildTree("H", 8),
  "ssv-aun-v4": buildTree("A", 8),
  "ssv-moet-ths": buildTree("M", 4),
};

export const EVIDENCE_TREE_MOCK = EVIDENCE_TREE_BY_SET["ssv-moet-2025"];

export function getEvidenceTreeForSet(standardSetId) {
  return EVIDENCE_TREE_BY_SET[standardSetId] || EVIDENCE_TREE_BY_SET["ssv-moet-2025"];
}

export function findTreeLocationByEvidenceId(evidenceId) {
  for (const [standardSetId, standards] of Object.entries(EVIDENCE_TREE_BY_SET)) {
    for (const std of standards) {
      for (const crit of std.criteria) {
        const found = crit.evidences.find((e) => e.id === evidenceId);
        if (found) {
          return {
            standardSetId,
            standard: std,
            criterion: crit,
            evidence: found,
          };
        }
      }
    }
  }
  return null;
}

export function findTreeEvidenceById(evidenceId) {
  return findTreeLocationByEvidenceId(evidenceId)?.evidence || null;
}
