import { apiClient, isMockApiEnabled, isRequestCanceled } from "./client";
import {
  fetchInstitutionProfile,
  fetchNextDocumentNumber,
  getUploadedBlob,
  registerNd30VersionMock,
} from "./evidenceService";
import { extractTextFromDocumentBlob } from "../utils/docxTextExtractor";

/**
 * @typedef {"QD" | "CV" | "TB" | "KH" | "BC" | "BB" | "TTR" | "HD"} Nd30DocTypeCode
 */

/**
 * @typedef {Object} Nd30Block
 * @property {string} id
 * @property {"heading" | "paragraph" | "bullet" | "table"} type
 * @property {number} [level]
 * @property {"dieu" | "khoan" | "muc" | "normal"} [kind]
 * @property {string} text
 * @property {string[][]} [rows]
 * @property {boolean} [hasHeader]
 */

/**
 * @typedef {Object} Nd30Draft
 * @property {Nd30DocTypeCode} docType
 * @property {boolean} [rebuildMode]
 * @property {string} [sourceFileName]
 * @property {string} [sourceEvidenceCode]
 * @property {string} [sourceVersionId]
 * @property {number} [sourceVersionNo]
 * @property {string} coQuanChuQuan
 * @property {string} coQuanBanHanh
 * @property {string} so
 * @property {string} kyHieu
 * @property {string} diaDanh
 * @property {string} ngayBanHanh
 * @property {string} tenLoai
 * @property {string} trichYeu
 * @property {string} kinhGui
 * @property {string[]} canCu
 * @property {Nd30Block[]} noiDung
 * @property {string} quyenHanKy
 * @property {string} chucVuKy
 * @property {string} hoTenKy
 * @property {string[]} noiNhan
 * @property {string} diaChiCoQuan
 * @property {string} nguoiSoanSoBan
 * @property {string} ghiChuNoiBo
 */

/**
 * @typedef {Object} Nd30Issue
 * @property {string} id
 * @property {string} rule_id
 * @property {"format" | "text"} category
 * @property {"error" | "warning" | "info"} severity
 * @property {string} title
 * @property {string} message_vi
 * @property {string} location
 * @property {string} [targetLocationId]
 * @property {string} found
 * @property {string} expected
 * @property {boolean} auto_fixable
 */

/**
 * @typedef {Object} Nd30FullReport
 * @property {string} rule_set_version
 * @property {string} detected_doc_type
 * @property {number} format_score
 * @property {number} text_score
 * @property {number} total_score
 * @property {number} score
 * @property {"A" | "B" | "C" | "D"} grade
 * @property {{ error: number, warning: number, info: number }} counts
 * @property {Nd30Issue[]} issues
 */

export const ND30_DOC_TYPES = [
  {
    code: "QD",
    abbreviation: "QĐ",
    name: "Quyết định",
    tenLoaiText: "QUYẾT ĐỊNH",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Ban hành quy định, thành lập hội đồng, phân công nhiệm vụ.",
    exampleSoKyHieu: "Số: 01/QĐ-ĐHM",
    showCanCu: true,
    showKinhGui: false,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "can_cu", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
  {
    code: "CV",
    abbreviation: "CV",
    name: "Công văn",
    tenLoaiText: "",
    trichYeuStyle: "5b",
    trichYeuPrefix: "V/v ",
    description: "Trao đổi nghiệp vụ, đôn đốc, đề nghị phối hợp giữa các đơn vị.",
    exampleSoKyHieu: "Số: 01/ĐHM-VP",
    showCanCu: false,
    showKinhGui: true,
    showTenLoai: false,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
  {
    code: "TB",
    abbreviation: "TB",
    name: "Thông báo",
    tenLoaiText: "THÔNG BÁO",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Thông tin kết luận cuộc họp, chủ trương, lịch công tác hoặc kế hoạch.",
    exampleSoKyHieu: "Số: 01/TB-ĐHM",
    showCanCu: false,
    showKinhGui: false,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
  {
    code: "KH",
    abbreviation: "KH",
    name: "Kế hoạch",
    tenLoaiText: "KẾ HOẠCH",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Xác định mục tiêu, tiến độ, nguồn lực và phân công thực hiện.",
    exampleSoKyHieu: "Số: 01/KH-ĐHM",
    showCanCu: true,
    showKinhGui: false,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "can_cu", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
  {
    code: "BC",
    abbreviation: "BC",
    name: "Báo cáo",
    tenLoaiText: "BÁO CÁO",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Tổng hợp kết quả thực hiện, đánh giá tự đánh giá và kiến nghị.",
    exampleSoKyHieu: "Số: 01/BC-ĐHM",
    showCanCu: false,
    showKinhGui: true,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
  {
    code: "BB",
    abbreviation: "BB",
    name: "Biên bản",
    tenLoaiText: "BIÊN BẢN",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Ghi nhận thành phần, diễn biến và kết luận cuộc họp hoặc sự việc.",
    exampleSoKyHieu: "Số: 01/BB-ĐHM",
    showCanCu: false,
    showKinhGui: false,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "noi_dung", "nguoi_ky"],
  },
  {
    code: "TTR",
    abbreviation: "TTr",
    name: "Tờ trình",
    tenLoaiText: "TỜ TRÌNH",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Trình cấp có thẩm quyền xem xét, phê duyệt đề án hoặc phương án.",
    exampleSoKyHieu: "Số: 01/TTr-ĐHM",
    showCanCu: true,
    showKinhGui: true,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "can_cu", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
  {
    code: "HD",
    abbreviation: "HD",
    name: "Hướng dẫn",
    tenLoaiText: "HƯỚNG DẪN",
    trichYeuStyle: "5a",
    trichYeuPrefix: "",
    description: "Quy định chi tiết trình tự, thủ tục và biểu mẫu thực hiện nghiệp vụ.",
    exampleSoKyHieu: "Số: 01/HD-ĐHM",
    showCanCu: true,
    showKinhGui: false,
    showTenLoai: true,
    recommendedGroups: ["co_quan", "dia_danh_ngay", "ten_loai", "can_cu", "noi_dung", "nguoi_ky", "noi_nhan"],
  },
];

export const RECIPIENT_SUGGESTIONS = [
  "Như Điều 3",
  "Ban Giám hiệu",
  "Hội đồng Tự đánh giá",
  "Phòng ĐBCL",
  "Phòng Đào tạo",
  "Các Khoa, Bộ môn liên quan",
  "Lưu: VT",
  "Lưu: VT, ĐBCL.",
];

export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
const DRAFT_STORAGE_PREFIX = "qems_nd30_draft_";

const delay = (ms = 120, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
      return;
    }
    const t = window.setTimeout(() => resolve(true), ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(t);
        const err = new Error("Aborted");
        err.name = "AbortError";
        reject(err);
      },
      { once: true }
    );
  });

export function getDocTypeMeta(docType) {
  const code = String(docType || "QD").trim().toUpperCase();
  return ND30_DOC_TYPES.find((item) => item.code === code) || ND30_DOC_TYPES[0];
}

/**
 * Chuẩn hóa chuỗi ngày (`5/3/2026`, `05/03/2026`, `2026-03-05`) sang `{ day, month, year }` hoặc `null`.
 * @param {string} raw
 * @returns {{ day: number, month: number, year: number, iso: string } | null}
 */
export function parseFlexibleDate(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  let match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        day,
        month,
        year,
        iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      };
    }
  }
  match = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        day,
        month,
        year,
        iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      };
    }
  }
  return null;
}

/**
 * Định dạng ngày theo NĐ 30/2020/NĐ-CP Phụ lục I, Phần II, mục 4:
 * - Ngày < 10 thêm số 0 phía trước (`01`..`09`).
 * - Tháng 1 và 2 thêm số 0 phía trước (`01`, `02`); tháng 3..12 giữ nguyên (`3`..`12`).
 * @param {string} dateInput
 * @param {string} [diaDanh]
 * @returns {string}
 */
export function formatNd30Date(dateInput, diaDanh = "") {
  const parsed = parseFlexibleDate(dateInput);
  if (!parsed) {
    const place = String(diaDanh || "").trim();
    return place ? `${place}, ngày ... tháng ... năm ...` : "ngày ... tháng ... năm ...";
  }
  const dayStr = parsed.day < 10 ? `0${parsed.day}` : String(parsed.day);
  const monthStr = parsed.month <= 2 ? `0${parsed.month}` : String(parsed.month);
  const datePart = `ngày ${dayStr} tháng ${monthStr} năm ${parsed.year}`;
  const cleanPlace = String(diaDanh || "").trim();
  return cleanPlace ? `${cleanPlace}, ${datePart}` : datePart;
}

/**
 * Định dạng "Số: 01/QĐ-ĐHM" (thêm 0 với số < 10).
 * @param {string | number} so
 * @param {string} kyHieu
 * @returns {string}
 */
export function formatSoKyHieuText(so, kyHieu) {
  const rawSo = String(so ?? "").trim();
  let soStr = "...";
  if (rawSo) {
    if (/^\d+$/.test(rawSo)) {
      const n = Number(rawSo);
      soStr = n < 10 ? `0${n}` : String(n);
    } else {
      soStr = rawSo;
    }
  }
  const cleanKy = String(kyHieu || "").trim();
  return cleanKy ? `Số: ${soStr}/${cleanKy}` : `Số: ${soStr}`;
}

export function createBlockId() {
  return `blk-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
}

/**
 * Tự động đánh số lại các khối `Điều` và `Khoản` (cùng trích dẫn `Điều X`, `Khoản Y` trong văn bản & nơi nhận)
 * mỗi khi thêm, xóa hoặc thay đổi thứ tự các khối nội dung.
 * @param {Nd30Block[]} blocks
 * @param {{ noiNhan?: string[] }} [extras]
 * @returns {{ blocks: Nd30Block[], noiNhan: string[], dieuMapping: Record<number, number> }}
 */
export function renumberNoiDungBlocks(blocks, extras = {}) {
  let dieuCount = 0;
  let khoanCount = 0;
  /** @type {Record<number, number>} */
  const dieuMapping = {};
  /** @type {Record<string, number>} */
  const khoanMapping = {};

  const updatedBlocks = (blocks || []).map((block) => {
    if (block.type !== "heading") return block;
    const text = String(block.text || "");
    const dieuMatch = text.match(/^\s*Điều\s+(\d+)\s*([.:])?\s*(.*)$/i);
    const isDieu = block.kind === "dieu" || Boolean(dieuMatch);

    if (isDieu) {
      dieuCount += 1;
      khoanCount = 0;
      const oldNum = dieuMatch ? Number(dieuMatch[1]) : null;
      if (oldNum && oldNum !== dieuCount) {
        dieuMapping[oldNum] = dieuCount;
      }
      const sep = dieuMatch?.[2] || ".";
      const bodyPart = dieuMatch ? dieuMatch[3] : text.trim();
      const nextText = bodyPart ? `Điều ${dieuCount}${sep} ${bodyPart}` : `Điều ${dieuCount}.`;
      return { ...block, kind: "dieu", level: 1, text: nextText };
    }

    const khoanMatch = text.match(/^\s*(?:Khoản\s+)?(\d+)\s*([.)])\s*(.*)$/i);
    const isKhoan = block.kind === "khoan" || block.level === 2 || Boolean(khoanMatch);
    if (isKhoan) {
      khoanCount += 1;
      const oldK = khoanMatch ? Number(khoanMatch[1]) : null;
      if (oldK && oldK !== khoanCount) {
        khoanMapping[`${dieuCount}:${oldK}`] = khoanCount;
      }
      const bodyPart = khoanMatch ? khoanMatch[3] : text.trim();
      const hasKhoanWord = /^\s*Khoản\s+/i.test(text);
      const nextText = hasKhoanWord
        ? `Khoản ${khoanCount}. ${bodyPart}`.trim()
        : `${khoanCount}. ${bodyPart}`.trim();
      return { ...block, kind: "khoan", level: 2, text: nextText };
    }

    return block;
  });

  const rewriteCrossRefs = (str) => {
    if (!str || Object.keys(dieuMapping).length === 0) return str;
    return String(str).replace(/\bĐiều\s+(\d+)\b/g, (full, numStr) => {
      const oldNum = Number(numStr);
      const nextNum = dieuMapping[oldNum];
      return nextNum ? `Điều ${nextNum}` : full;
    });
  };

  const finalBlocks = updatedBlocks.map((block) => {
    if (block.type === "heading" && block.kind === "dieu") return block;
    if (block.type === "table" && Array.isArray(block.rows)) {
      return {
        ...block,
        rows: block.rows.map((row) => row.map((cell) => rewriteCrossRefs(cell))),
      };
    }
    return {
      ...block,
      text: rewriteCrossRefs(block.text),
    };
  });

  const updatedNoiNhan = (extras.noiNhan || []).map((item) => rewriteCrossRefs(item));

  return {
    blocks: finalBlocks,
    noiNhan: updatedNoiNhan,
    dieuMapping,
  };
}

/**
 * Tạo dữ liệu khởi tạo mặc định theo loại văn bản NĐ 30/2020/NĐ-CP.
 * @param {Nd30DocTypeCode} docType
 * @param {Record<string, any> | null} [evidence]
 * @returns {Nd30Draft}
 */
export function buildDefaultDraftForDocType(docType = "QD", evidence = null) {
  const meta = getDocTypeMeta(docType);
  const evTitle = evidence?.title || "Ban hành hồ sơ minh chứng phục vụ kiểm định chất lượng";
  const evCode = evidence?.code || "H1.01.01.01";
  const criterionCode = evidence?.criterionCode || "1.1";

  let canCu = [];
  /** @type {Nd30Block[]} */
  let noiDung = [];
  let kinhGui = "";
  let trichYeu = evTitle;

  if (meta.code === "QD") {
    canCu = [
      "Căn cứ Thông tư số 04/2025/TT-BGDĐT của Bộ Giáo dục và Đào tạo ban hành Quy định về kiểm định chất lượng chương trình đào tạo các trình độ của giáo dục đại học",
      `Căn cứ yêu cầu minh chứng ${evCode} thuộc Tiêu chí ${criterionCode}`,
    ];
    noiDung = [
      {
        id: createBlockId(),
        type: "heading",
        kind: "dieu",
        level: 1,
        text: `Điều 1. Ban hành kèm theo Quyết định này tài liệu minh chứng "${evTitle}" (Mã MC: ${evCode}).`,
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "khoan",
        level: 2,
        text: "1. Hồ sơ được lưu trữ thống nhất trên hệ thống QEMS và phục vụ công tác tự đánh giá.",
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "dieu",
        level: 1,
        text: "Điều 2. Quyết định này có hiệu lực kể từ ngày ký.",
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "dieu",
        level: 1,
        text: "Điều 3. Trưởng các đơn vị liên quan và các cá nhân có tên chịu trách nhiệm thi hành Quyết định này.",
      },
    ];
  } else if (meta.code === "CV") {
    trichYeu = evTitle.startsWith("V/v") ? evTitle : `V/v ${evTitle}`;
    kinhGui = "Các Khoa, Phòng, Trung tâm thuộc Trường";
    noiDung = [
      {
        id: createBlockId(),
        type: "paragraph",
        text: `Thực hiện kế hoạch bảo đảm chất lượng giáo dục năm học 2026–2027, Nhà trường đề nghị các đơn vị phối hợp cung cấp hồ sơ minh chứng ${evCode} thuộc Tiêu chí ${criterionCode}.`,
      },
      {
        id: createBlockId(),
        type: "bullet",
        text: "Rà soát tính đầy đủ, hợp lệ về thể thức văn bản hành chính theo Nghị định 30/2020/NĐ-CP.",
      },
      {
        id: createBlockId(),
        type: "bullet",
        text: "Cập nhật phiên bản hoàn chỉnh lên phân hệ Quản lý minh chứng QEMS trước thời hạn quy định.",
      },
    ];
  } else if (meta.code === "BB") {
    noiDung = [
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "I. Thời gian, địa điểm và thành phần tham dự",
      },
      {
        id: createBlockId(),
        type: "paragraph",
        text: `Cuộc họp rà soát minh chứng ${evCode} (Tiêu chí ${criterionCode}) được tổ chức tại Phòng họp Hội đồng với sự tham dự của đại diện Hội đồng Tự đánh giá và Phòng ĐBCL.`,
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "II. Nội dung thảo luận và thống nhất",
      },
      {
        id: createBlockId(),
        type: "bullet",
        text: `Thống nhất nội dung, nguồn gốc và tính xác thực của minh chứng ${evCode}.`,
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "III. Kết thúc biên bản",
      },
      {
        id: createBlockId(),
        type: "paragraph",
        text: "Biên bản được thông qua trước toàn thể thành viên tham dự và thống nhất ký xác nhận.",
      },
    ];
  } else if (meta.code === "TTR") {
    kinhGui = "Ban Giám hiệu Trường";
    canCu = [
      "Căn cứ Quy chế tổ chức và hoạt động của Nhà trường",
      `Căn cứ nhu cầu hoàn thiện minh chứng ${evCode} phục vụ đánh giá ngoài Tiêu chí ${criterionCode}`,
    ];
    noiDung = [
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "1. Sự cần thiết ban hành",
      },
      {
        id: createBlockId(),
        type: "paragraph",
        text: `Nhằm bảo đảm tiến độ hoàn thiện bộ minh chứng kiểm định chất lượng đối với mã ${evCode}, đơn vị soạn thảo kính trình Ban Giám hiệu xem xét phê duyệt nội dung đề xuất.`,
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "2. Nội dung trình duyệt và kiến nghị",
      },
      {
        id: createBlockId(),
        type: "paragraph",
        text: "Kính đề nghị Ban Giám hiệu phê duyệt để làm căn cứ lưu trữ chính thức trên hệ thống QEMS.",
      },
    ];
  } else {
    canCu = meta.showCanCu
      ? [`Căn cứ kế hoạch bảo đảm chất lượng và yêu cầu minh chứng ${evCode} (Tiêu chí ${criterionCode})`]
      : [];
    kinhGui = meta.showKinhGui ? "Hội đồng Tự đánh giá và Ban Giám hiệu" : "";
    noiDung = [
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "I. Mục đích, yêu cầu",
      },
      {
        id: createBlockId(),
        type: "paragraph",
        text: `Tài liệu phục vụ hồ sơ minh chứng ${evCode} (${evTitle}) đáp ứng yêu cầu của Tiêu chí ${criterionCode}.`,
      },
      {
        id: createBlockId(),
        type: "heading",
        kind: "muc",
        level: 1,
        text: "II. Nội dung thực hiện",
      },
      {
        id: createBlockId(),
        type: "bullet",
        text: "Tổ chức triển khai theo đúng quy trình, phân công trách nhiệm và mốc thời gian quy định.",
      },
    ];
  }

  return {
    docType: meta.code,
    rebuildMode: false,
    sourceFileName: "",
    coQuanChuQuan: "",
    coQuanBanHanh: "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS",
    so: "01",
    kyHieu: `${meta.abbreviation}-ĐHM`,
    diaDanh: "TP. Hồ Chí Minh",
    ngayBanHanh: "2026-03-05",
    tenLoai: meta.tenLoaiText,
    trichYeu,
    kinhGui,
    canCu,
    noiDung,
    quyenHanKy: "",
    chucVuKy: "HIỆU TRƯỞNG",
    hoTenKy: "Nguyễn Văn An",
    noiNhan: meta.code === "BB" ? ["Thành viên dự họp", "Lưu: VT."] : ["Như trên", "Ban Giám hiệu", "Lưu: VT, ĐBCL."],
    diaChiCoQuan: "",
    nguoiSoanSoBan: "",
    ghiChuNoiBo: "",
  };
}

/**
 * Chuyển đổi Draft sang chuỗi văn bản đại diện (dùng cho contentPreview / phiên bản).
 * @param {Nd30Draft} draft
 * @returns {string}
 */
export function draftToPlainText(draft) {
  const meta = getDocTypeMeta(draft.docType);
  const lines = [];
  if (draft.coQuanChuQuan) lines.push(draft.coQuanChuQuan.toUpperCase());
  if (draft.coQuanBanHanh) lines.push(draft.coQuanBanHanh.toUpperCase());
  lines.push(formatSoKyHieuText(draft.so, draft.kyHieu));
  lines.push(formatNd30Date(draft.ngayBanHanh, draft.diaDanh));
  lines.push("");
  if (meta.showTenLoai && (draft.tenLoai || meta.tenLoaiText)) {
    lines.push((draft.tenLoai || meta.tenLoaiText).toUpperCase());
  }
  if (draft.trichYeu) lines.push(draft.trichYeu);
  if (draft.kinhGui) lines.push(`Kính gửi: ${draft.kinhGui}`);
  lines.push("");
  for (const cc of draft.canCu || []) {
    if (cc.trim()) lines.push(cc.trim());
  }
  if (meta.code === "QD") {
    const firstText = String(draft.noiDung?.[0]?.text || "").trim();
    if (!/^QUYẾT\s+ĐỊNH\s*:?\s*$/i.test(firstText)) {
      lines.push("QUYẾT ĐỊNH:");
    }
  }
  for (const block of draft.noiDung || []) {
    if (block.type === "table" && Array.isArray(block.rows)) {
      lines.push(block.rows.map((r) => r.join(" | ")).join("\n"));
    } else if (block.type === "bullet") {
      lines.push(`- ${block.text}`);
    } else {
      lines.push(block.text);
    }
  }
  lines.push("");
  lines.push(`${draft.quyenHanKy ? `${draft.quyenHanKy} ` : ""}${draft.chucVuKy || ""}`.trim());
  if (draft.hoTenKy) lines.push(draft.hoTenKy);
  if ((draft.noiNhan || []).length > 0) {
    lines.push("Nơi nhận:");
    for (const r of draft.noiNhan) {
      lines.push(`- ${String(r).replace(/^-\s*/, "")}`);
    }
  }
  return lines.join("\n");
}

/**
 * Đánh giá thể thức và văn bản theo quy tắc NĐ 30/2020/NĐ-CP ở chế độ mock.
 * @param {Nd30Draft} draft
 * @returns {Nd30FullReport}
 */
export function evaluateDraftReportLocally(draft) {
  /** @type {Nd30Issue[]} */
  const issues = [];
  const meta = getDocTypeMeta(draft.docType);

  if (!String(draft.coQuanBanHanh || "").trim()) {
    issues.push({
      id: "iss-co-quan",
      rule_id: "ND30.ELEM.03",
      category: "format",
      severity: "error",
      title: "Thiếu tên cơ quan ban hành",
      message_vi: "Văn bản bắt buộc phải ghi rõ tên cơ quan, tổ chức ban hành.",
      location: "Đầu trang · Cơ quan ban hành",
      targetLocationId: "zone-co-quan",
      found: "(Trống)",
      expected: "Tên cơ quan ban hành viết HOA, đậm",
      auto_fixable: false,
    });
  } else if (draft.coQuanBanHanh !== draft.coQuanBanHanh.toUpperCase()) {
    issues.push({
      id: "iss-co-quan-upper",
      rule_id: "ND30.ELEM.03",
      category: "format",
      severity: "warning",
      title: "Tên cơ quan ban hành chưa viết HOA toàn bộ",
      message_vi: "Tên cơ quan ban hành phải trình bày bằng chữ in hoa, kiểu đứng, đậm.",
      location: "Đầu trang · Cơ quan ban hành",
      targetLocationId: "zone-co-quan",
      found: draft.coQuanBanHanh,
      expected: draft.coQuanBanHanh.toUpperCase(),
      auto_fixable: true,
    });
  }

  const rawSo = String(draft.so || "").trim();
  if (!rawSo || !String(draft.kyHieu || "").trim()) {
    issues.push({
      id: "iss-so-ky-hieu",
      rule_id: "ND30.ELEM.04",
      category: "format",
      severity: "error",
      title: "Thiếu số hoặc ký hiệu văn bản",
      message_vi: "Số và ký hiệu văn bản phải đầy đủ theo mẫu Số: 01/QĐ-ĐHM.",
      location: "Đầu trang · Số, ký hiệu",
      targetLocationId: "zone-so-ky-hieu",
      found: formatSoKyHieuText(draft.so, draft.kyHieu),
      expected: `Số: 01/${meta.abbreviation}-ĐHM`,
      auto_fixable: false,
    });
  } else if (/^\d$/.test(rawSo)) {
    issues.push({
      id: "iss-so-padding",
      rule_id: "ND30.ELEM.04",
      category: "format",
      severity: "warning",
      title: "Số văn bản nhỏ hơn 10 thiếu chữ số 0 đứng trước",
      message_vi: "Số thứ tự nhỏ hơn 10 phải ghi thêm số 0 phía trước (01..09).",
      location: "Đầu trang · Số, ký hiệu",
      targetLocationId: "zone-so-ky-hieu",
      found: `Số: ${rawSo}/${draft.kyHieu}`,
      expected: `Số: 0${rawSo}/${draft.kyHieu}`,
      auto_fixable: true,
    });
  }

  if (!parseFlexibleDate(draft.ngayBanHanh)) {
    issues.push({
      id: "iss-date",
      rule_id: "ND30.ELEM.05",
      category: "format",
      severity: "error",
      title: "Ngày ban hành chưa hợp lệ",
      message_vi: "Địa danh và ngày tháng ban hành phải theo mẫu ngày dd tháng m năm yyyy.",
      location: "Đầu trang · Địa danh, ngày",
      targetLocationId: "zone-dia-danh",
      found: draft.ngayBanHanh || "(Trống)",
      expected: "ngày 05 tháng 3 năm 2026",
      auto_fixable: false,
    });
  }

  if (!String(draft.trichYeu || "").trim()) {
    issues.push({
      id: "iss-trich-yeu",
      rule_id: "ND30.ELEM.07",
      category: "format",
      severity: "error",
      title: "Thiếu trích yếu nội dung văn bản",
      message_vi: "Văn bản bắt buộc phải có trích yếu nội dung.",
      location: "Tên loại & Trích yếu",
      targetLocationId: "zone-trich-yeu",
      found: "(Trống)",
      expected: "Trích yếu nội dung ngắn gọn, rõ ràng",
      auto_fixable: false,
    });
  } else if (meta.code === "CV" && !/^V\/v\s+/i.test(draft.trichYeu.trim())) {
    issues.push({
      id: "iss-cv-vv",
      rule_id: "ND30.ELEM.07",
      category: "format",
      severity: "warning",
      title: "Công văn thiếu tiền tố 'V/v' ở trích yếu",
      message_vi: "Trích yếu Công văn (mục 5b) cần bắt đầu bằng 'V/v '.",
      location: "Trích yếu Công văn",
      targetLocationId: "zone-trich-yeu",
      found: draft.trichYeu,
      expected: `V/v ${draft.trichYeu}`,
      auto_fixable: false,
    });
  }

  if (!String(draft.hoTenKy || "").trim() || !String(draft.chucVuKy || "").trim()) {
    issues.push({
      id: "iss-signer",
      rule_id: "ND30.ELEM.10",
      category: "format",
      severity: "warning",
      title: "Chưa đủ thông tin chức vụ hoặc họ tên người ký",
      message_vi: "Cần điền đầy đủ chức vụ ký (in HOA) và họ tên người ký.",
      location: "Khối chữ ký",
      targetLocationId: "zone-nguoi-ky",
      found: `${draft.chucVuKy || "(Thiếu chức vụ)"} / ${draft.hoTenKy || "(Thiếu họ tên)"}`,
      expected: "Chức vụ viết HOA + Họ tên đầy đủ",
      auto_fixable: false,
    });
  }

  if (meta.code !== "BB") {
    const hasLuu = (draft.noiNhan || []).some((n) => /lưu\s*:/i.test(n));
    if ((draft.noiNhan || []).length === 0 || !hasLuu) {
      issues.push({
        id: "iss-noi-nhan",
        rule_id: "ND30.ELEM.11",
        category: "format",
        severity: "info",
        title: "Nơi nhận chưa có dòng 'Lưu: VT'",
        message_vi: "Theo NĐ 30/2020, mục Nơi nhận nên có dòng cuối 'Lưu: VT' hoặc 'Lưu: VT, ...'.",
        location: "Nơi nhận",
        targetLocationId: "zone-noi-nhan",
        found: (draft.noiNhan || []).join(", ") || "(Trống)",
        expected: "Bổ sung '- Lưu: VT.'",
        auto_fixable: false,
      });
    }
  }

  // Kiểm tra văn bản (ND30.TEXT.*)
  (draft.noiDung || []).forEach((block, idx) => {
    const txt = String(block.text || "");
    if (!txt.trim()) return;
    const blockLocId = `block-${block.id}`;
    const label = `Nội dung · Khối ${idx + 1}`;

    if (/[ \t\u00A0]{2,}/.test(txt) || /[ \t]+([,.;:?!])/.test(txt) || /^\s+|\s+$/.test(txt)) {
      issues.push({
        id: `iss-ws-${block.id}`,
        rule_id: "ND30.TEXT.01",
        category: "text",
        severity: "warning",
        title: "Lỗi khoảng trắng thừa hoặc trước dấu câu",
        message_vi: "Không đặt hai khoảng trắng liên tiếp, không đặt khoảng trắng trước dấu câu và đầu/cuối đoạn.",
        location: label,
        targetLocationId: blockLocId,
        found: txt.slice(0, 60),
        expected: txt.replace(/[ \t\u00A0]{2,}/g, " ").replace(/\s+([,.;:?!])/g, "$1").trim().slice(0, 60),
        auto_fixable: true,
      });
    }

    if (/\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/.test(txt)) {
      const m = txt.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
      issues.push({
        id: `iss-date-inline-${block.id}`,
        rule_id: "ND30.TEXT.05",
        category: "text",
        severity: "warning",
        title: "Ngày tháng trong câu văn chưa viết bằng chữ",
        message_vi: "Trong câu văn hành chính nên viết 'ngày dd tháng m năm yyyy' thay cho dd/mm/yyyy.",
        location: label,
        targetLocationId: blockLocId,
        found: m ? m[0] : "",
        expected: m ? formatNd30Date(m[0]) : "ngày dd tháng m năm yyyy",
        auto_fixable: false,
      });
    }

    if (/[\u0300-\u036f]/.test(txt)) {
      issues.push({
        id: `iss-nfd-${block.id}`,
        rule_id: "ND30.TEXT.07",
        category: "text",
        severity: "warning",
        title: "Phát hiện ký tự Unicode tổ hợp rời (NFD)",
        message_vi: "Cần chuẩn hóa sang Unicode dựng sẵn NFC (TCVN 6909:2001).",
        location: label,
        targetLocationId: blockLocId,
        found: "Tổ hợp NFD",
        expected: "Unicode NFC",
        auto_fixable: true,
      });
    }

    if (block.type === "paragraph" && txt.trim().length > 10 && !/[.!?:;…)"”']$/.test(txt.trim())) {
      issues.push({
        id: `iss-punct-${block.id}`,
        rule_id: "ND30.TEXT.02",
        category: "text",
        severity: "info",
        title: "Đoạn văn chưa có dấu kết thúc câu",
        message_vi: "Đoạn văn xuôi nên kết thúc bằng dấu chấm (.) hoặc dấu câu phù hợp.",
        location: label,
        targetLocationId: blockLocId,
        found: `...${txt.trim().slice(-24)}`,
        expected: `...${txt.trim().slice(-24)}.`,
        auto_fixable: false,
      });
    }
  });

  const weights = { error: 10, warning: 4, info: 1 };
  const counts = { error: 0, warning: 0, info: 0 };
  const seenFormat = new Set();
  const seenText = new Set();
  let fmtPenalty = 0;
  let txtPenalty = 0;

  for (const iss of issues) {
    counts[iss.severity] = (counts[iss.severity] || 0) + 1;
    const key = `${iss.rule_id}:${iss.location}`;
    if (iss.category === "format") {
      if (!seenFormat.has(iss.rule_id)) {
        seenFormat.add(iss.rule_id);
        fmtPenalty += weights[iss.severity] || 4;
      }
    } else if (!seenText.has(key)) {
      seenText.add(key);
      txtPenalty += weights[iss.severity] || 4;
    }
  }

  const formatScore = Math.max(0, 100 - fmtPenalty);
  const textScore = Math.max(0, 100 - txtPenalty);
  const totalScore = Math.max(0, Math.min(100, Math.round(formatScore * 0.7 + textScore * 0.3)));
  const grade = totalScore >= 90 ? "A" : totalScore >= 75 ? "B" : totalScore >= 60 ? "C" : "D";

  return {
    rule_set_version: "ND30-2020.1",
    detected_doc_type: meta.code,
    format_score: formatScore,
    text_score: textScore,
    total_score: totalScore,
    score: totalScore,
    grade,
    counts,
    issues,
  };
}

function detectDocTypeFromLines(lines, fallback = "QD") {
  const headText = lines.slice(0, 18).join("\n").toUpperCase();
  if (/(?:^|\n)\s*QUYẾT\s+ĐỊNH\s*(?:\n|$)/.test(headText)) return "QD";
  if (/(?:^|\n)\s*TỜ\s+TRÌNH\s*(?:\n|$)/.test(headText)) return "TTR";
  if (/(?:^|\n)\s*BIÊN\s+BẢN\s*(?:\n|$)/.test(headText)) return "BB";
  if (/(?:^|\n)\s*THÔNG\s+BÁO\s*(?:\n|$)/.test(headText)) return "TB";
  if (/(?:^|\n)\s*KẾ\s+HOẠCH\s*(?:\n|$)/.test(headText)) return "KH";
  if (/(?:^|\n)\s*BÁO\s+CÁO\s*(?:\n|$)/.test(headText)) return "BC";
  if (/(?:^|\n)\s*HƯỚNG\s+DẪN\s*(?:\n|$)/.test(headText)) return "HD";
  if (lines.some((l) => /^V\/v\s+/i.test(l)) || lines.some((l) => /^Kính gửi\s*:/i.test(l))) {
    return "CV";
  }
  return fallback || "QD";
}

function isBoilerplateHeaderLine(line) {
  const up = line.toUpperCase();
  return (
    up.includes("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM") ||
    up.includes("ĐỘC LẬP - TỰ DO - HẠNH PHÚC") ||
    up.includes("ĐỘC LẬP – TỰ DO – HẠNH PHÚC") ||
    /^[-_=─—]{3,}$/.test(line)
  );
}

/**
 * Phân tích văn bản thuần (từ .docx/.txt/contentPreview) thành cấu trúc Nd30Draft
 * đúng thể thức Nghị định 30/2020/NĐ-CP.
 * @param {string} rawText
 * @param {{
 *   fallbackDocType?: string,
 *   evidence?: Record<string, any> | null,
 *   sourceFileName?: string,
 *   sourceVersionId?: string,
 *   sourceVersionNo?: number,
 *   sourceEvidenceCode?: string,
 * }} [metaOpts]
 * @returns {Nd30Draft}
 */
export function parseDocumentTextToNd30Draft(rawText, metaOpts = {}) {
  const {
    fallbackDocType = "QD",
    evidence = null,
    sourceFileName = "",
    sourceVersionId = "",
    sourceVersionNo = undefined,
    sourceEvidenceCode = "",
  } = metaOpts;

  const cleanLines = String(rawText || "")
    .normalize("NFC")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => Boolean(line) && !isBoilerplateHeaderLine(line));

  const detectedDocType = detectDocTypeFromLines(cleanLines, fallbackDocType);
  const base = buildDefaultDraftForDocType(detectedDocType, evidence);

  if (cleanLines.length === 0) {
    return {
      ...base,
      rebuildMode: true,
      sourceFileName,
      sourceVersionId,
      sourceVersionNo,
      sourceEvidenceCode: sourceEvidenceCode || evidence?.code || "",
    };
  }

  let coQuanChuQuan = base.coQuanChuQuan;
  let coQuanBanHanh = base.coQuanBanHanh;
  let so = base.so;
  let kyHieu = base.kyHieu;
  let diaDanh = base.diaDanh;
  let ngayBanHanh = base.ngayBanHanh;
  let tenLoai = base.tenLoai;
  let trichYeu = base.trichYeu;
  let kinhGui = base.kinhGui;
  const canCu = [];
  const noiNhan = [];
  let quyenHanKy = base.quyenHanKy;
  let chucVuKy = base.chucVuKy;
  let hoTenKy = base.hoTenKy;

  const usedIndices = new Set();

  // 1. Trích Số & Ký hiệu
  let soLineIdx = -1;
  for (let i = 0; i < Math.min(cleanLines.length, 15); i += 1) {
    const m = cleanLines[i].match(/^Số\s*:\s*([^/\s]*)\s*\/?\s*(.*)$/i);
    if (m) {
      so = m[1]?.trim() || so;
      kyHieu = m[2]?.trim() || kyHieu;
      soLineIdx = i;
      usedIndices.add(i);
      break;
    }
  }

  // 2. Cơ quan chủ quản / Cơ quan ban hành (trước dòng Số:)
  const agencyEnd = soLineIdx > 0 ? soLineIdx : Math.min(cleanLines.length, 3);
  const agencyLines = [];
  for (let i = 0; i < agencyEnd; i += 1) {
    const line = cleanLines[i];
    if (
      line === line.toUpperCase() &&
      /[A-ZÀ-Ỹ]/.test(line) &&
      !/^(QUYẾT ĐỊNH|THÔNG BÁO|KẾ HOẠCH|BÁO CÁO|BIÊN BẢN|TỜ TRÌNH|HƯỚNG DẪN)\s*:?$/i.test(line)
    ) {
      agencyLines.push({ idx: i, text: line });
    }
  }
  if (agencyLines.length === 1) {
    coQuanBanHanh = agencyLines[0].text;
    usedIndices.add(agencyLines[0].idx);
  } else if (agencyLines.length >= 2) {
    coQuanChuQuan = agencyLines[0].text;
    coQuanBanHanh = agencyLines.slice(1).map((x) => x.text).join(" ");
    agencyLines.forEach((x) => usedIndices.add(x.idx));
  }

  // 3. Địa danh, ngày ban hành
  for (let i = 0; i < Math.min(cleanLines.length, 18); i += 1) {
    if (usedIndices.has(i)) continue;
    const m = cleanLines[i].match(
      /^(?:(.+?),\s*)?ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/i
    );
    if (m) {
      if (m[1]) diaDanh = m[1].trim();
      const dd = String(m[2]).padStart(2, "0");
      const mm = String(m[3]).padStart(2, "0");
      ngayBanHanh = `${m[4]}-${mm}-${dd}`;
      usedIndices.add(i);
      break;
    }
  }

  // 4. Tìm vị trí tên loại văn bản
  const tenLoaiRegex = /^(QUYẾT\s+ĐỊNH|THÔNG\s+BÁO|KẾ\s+HOẠCH|BÁO\s+CÁO|BIÊN\s+BẢN|TỜ\s+TRÌNH|HƯỚNG\s+DẪN)\s*:?$/i;
  let tenLoaiIdx = -1;
  for (let i = 0; i < Math.min(cleanLines.length, 20); i += 1) {
    if (usedIndices.has(i)) continue;
    if (tenLoaiRegex.test(cleanLines[i])) {
      tenLoai = cleanLines[i].replace(/:$/, "").trim().toUpperCase();
      tenLoaiIdx = i;
      usedIndices.add(i);
      break;
    }
  }

  // 5. Tìm dòng Nơi nhận & Người ký từ nửa sau văn bản
  let noiNhanIdx = -1;
  for (let i = Math.max(0, cleanLines.length - 18); i < cleanLines.length; i += 1) {
    if (/^Nơi nhận\s*:/i.test(cleanLines[i])) {
      noiNhanIdx = i;
      usedIndices.add(i);
      const inlineRest = cleanLines[i].replace(/^Nơi nhận\s*:\s*/i, "").trim();
      if (inlineRest) noiNhan.push(inlineRest.replace(/^[-•–]\s*/, ""));
      for (let j = i + 1; j < cleanLines.length; j += 1) {
        const sub = cleanLines[j];
        if (/^[-•–]\s*/.test(sub) || sub.endsWith(";") || sub.endsWith(".")) {
          if (
            /^(TM\.|KT\.|TL\.|TUQ\.|HIỆU TRƯỞNG|PHÓ HIỆU TRƯỞNG|TRƯỞNG PHÒNG|TRƯỞNG KHOA|CHỦ TỊCH|GIÁM ĐỐC)/i.test(
              sub
            )
          ) {
            break;
          }
          noiNhan.push(sub.replace(/^[-•–]\s*/, "").trim());
          usedIndices.add(j);
        } else {
          break;
        }
      }
      break;
    }
  }

  // Chức vụ ký + quyền hạn + họ tên người ký
  const signerLimit = noiNhanIdx >= 0 ? noiNhanIdx : cleanLines.length;
  for (let i = cleanLines.length - 1; i >= Math.max(0, cleanLines.length - 14); i -= 1) {
    if (usedIndices.has(i)) continue;
    const line = cleanLines[i];
    const authMatch = line.match(
      /^(TM\.|KT\.|TL\.|TUQ\.)\s*(.+)$/i
    );
    if (authMatch && authMatch[2] === authMatch[2].toUpperCase()) {
      quyenHanKy = authMatch[1].toUpperCase();
      chucVuKy = authMatch[2].trim();
      usedIndices.add(i);
      if (i + 1 < cleanLines.length && !usedIndices.has(i + 1)) {
        const nextLine = cleanLines[i + 1];
        if (nextLine.split(" ").length >= 2 && nextLine.split(" ").length <= 6) {
          hoTenKy = nextLine;
          usedIndices.add(i + 1);
        }
      }
      break;
    }
    if (
      i < signerLimit &&
      line === line.toUpperCase() &&
      /^(HIỆU TRƯỞNG|PHÓ HIỆU TRƯỞNG|TRƯỞNG PHÒNG|TRƯỞNG KHOA|PHÓ TRƯỞNG KHOA|CHỦ TỊCH|GIÁM ĐỐC|THỦ TRƯỞNG|NGƯỜI LẬP|THƯ KÝ)/.test(
        line
      )
    ) {
      chucVuKy = line;
      usedIndices.add(i);
      if (i + 1 < cleanLines.length && !usedIndices.has(i + 1)) {
        const nextLine = cleanLines[i + 1];
        if (nextLine.split(" ").length >= 2 && nextLine.split(" ").length <= 6 && !/^Nơi nhận/i.test(nextLine)) {
          hoTenKy = nextLine;
          usedIndices.add(i + 1);
        }
      }
      break;
    }
  }

  // 6. Kính gửi, Trích yếu, Căn cứ và Nội dung
  const bodyStart = tenLoaiIdx >= 0 ? tenLoaiIdx + 1 : 0;
  let passedTrichYeu = false;
  const trichYeuParts = [];
  const bodyLines = [];

  for (let i = bodyStart; i < cleanLines.length; i += 1) {
    if (usedIndices.has(i)) continue;
    const line = cleanLines[i];

    // Bỏ qua dòng metadata của contentPreview mock
    if (/^(Tập tin tải lên ngoài|Ngôn ngữ|SHA-256|Ghi chú)\s*:/i.test(line)) {
      continue;
    }

    if (/^Kính gửi\s*:/i.test(line)) {
      kinhGui = line.replace(/^Kính gửi\s*:\s*/i, "").trim();
      passedTrichYeu = true;
      continue;
    }

    if (/^Căn cứ(?:\s|$)/i.test(line)) {
      canCu.push(line);
      passedTrichYeu = true;
      continue;
    }

    // Bỏ qua dòng chia "QUYẾT ĐỊNH:" đứng riêng sau căn cứ (A4Preview/export tự sinh đúng thể thức)
    if (detectedDocType === "QD" && /^QUYẾT\s+ĐỊNH\s*:?$/i.test(line)) {
      passedTrichYeu = true;
      continue;
    }

    const isContentStart =
      /^Điều\s+\d+[\.\:\s]/i.test(line) ||
      /^(I|II|III|IV|V|VI|VII|VIII|IX|X)\.\s+/.test(line) ||
      /^\d+\.\s+/.test(line) ||
      /^[-•–]\s+/.test(line);

    if (!passedTrichYeu && !isContentStart) {
      if (detectedDocType === "CV" && /^V\/v\s+/i.test(line)) {
        trichYeuParts.push(line);
        passedTrichYeu = true;
        continue;
      }
      if (tenLoaiIdx >= 0 && trichYeuParts.length < 2 && line.length <= 200) {
        trichYeuParts.push(line);
        continue;
      }
    }

    passedTrichYeu = true;
    bodyLines.push(line);
  }

  if (trichYeuParts.length > 0) {
    trichYeu = trichYeuParts.join(" ");
  } else if (detectedDocType === "CV" && cleanLines[0] && !usedIndices.has(0)) {
    trichYeu = cleanLines[0].slice(0, 180);
  }

  const parsedBlocks = bodyLines.map((line) => {
    if (/^Điều\s+\d+[\.\:\s]/i.test(line)) {
      return { id: createBlockId(), type: "heading", kind: "dieu", level: 1, text: line };
    }
    if (/^(I|II|III|IV|V|VI|VII|VIII|IX|X)\.\s+/.test(line)) {
      return { id: createBlockId(), type: "heading", kind: "muc", level: 1, text: line };
    }
    if (/^\d+\.\s+/.test(line)) {
      return { id: createBlockId(), type: "heading", kind: "khoan", level: 2, text: line };
    }
    if (/^[-•–]\s+/.test(line)) {
      return {
        id: createBlockId(),
        type: "bullet",
        text: line.replace(/^[-•–]\s+/, "").trim(),
      };
    }
    return { id: createBlockId(), type: "paragraph", text: line };
  });

  const noiDung =
    parsedBlocks.length > 0
      ? parsedBlocks
      : base.noiDung;

  return {
    ...base,
    docType: detectedDocType,
    rebuildMode: true,
    sourceFileName,
    sourceVersionId,
    sourceVersionNo,
    sourceEvidenceCode: sourceEvidenceCode || evidence?.code || "",
    coQuanChuQuan,
    coQuanBanHanh,
    so,
    kyHieu,
    diaDanh,
    ngayBanHanh,
    tenLoai,
    trichYeu,
    kinhGui,
    canCu: canCu.length > 0 ? canCu : base.canCu,
    noiDung,
    quyenHanKy,
    chucVuKy,
    hoTenKy,
    noiNhan: noiNhan.length > 0 ? noiNhan : base.noiNhan,
  };
}

/**
 * Chuyển đổi một phiên bản/văn bản đã lưu trong cây thư mục thành Nd30Draft
 * để điều chỉnh nội dung cập nhật và chuẩn hóa thể thức NĐ 30.
 * @param {{ evidence: Record<string, any>, version: Record<string, any> }} params
 * @returns {Promise<{ draft: Nd30Draft, mode: "exact" | "extracted" | "preview" | "template", warning?: string }>}
 */
export async function extractDraftFromEvidenceVersion({ evidence, version }) {
  const sourceMeta = {
    rebuildMode: true,
    sourceFileName: version?.fileName || `${evidence?.code || "MC"}_v${version?.versionNo || 1}.docx`,
    sourceVersionId: version?.id || "",
    sourceVersionNo: version?.versionNo,
    sourceEvidenceCode: evidence?.code || "",
  };

  // 1. Ưu tiên khôi phục nguyên vẹn cấu trúc nháp NĐ 30 nếu phiên bản đã từng soạn từ mẫu
  if (version?.nd30Draft && typeof version.nd30Draft === "object") {
    return {
      draft: {
        ...structuredClone(version.nd30Draft),
        ...sourceMeta,
      },
      mode: "exact",
    };
  }

  // 2. Nếu là tệp .docx/.txt tải lên từ máy -> giải nén đọc văn bản thực trong trình duyệt
  const uploadedBlob = getUploadedBlob(version?.id);
  if (uploadedBlob) {
    const extracted = await extractTextFromDocumentBlob(uploadedBlob, version?.fileName);
    if (extracted && extracted.trim().length > 0) {
      return {
        draft: parseDocumentTextToNd30Draft(extracted, {
          fallbackDocType: "QD",
          evidence,
          ...sourceMeta,
        }),
        mode: "extracted",
      };
    }
    const isPdf = String(version?.fileName || "").toLowerCase().endsWith(".pdf");
    if (isPdf) {
      const base = buildDefaultDraftForDocType("QD", evidence);
      return {
        draft: {
          ...base,
          ...sourceMeta,
        },
        mode: "template",
        warning:
          "Tệp PDF tải lên chưa có dữ liệu văn bản để tách tự động. Hệ thống đã nạp khung chuẩn NĐ 30 kèm thông tin minh chứng để bạn cập nhật nội dung.",
      };
    }
  }

  // 3. Phân tích từ contentPreview đã lưu của phiên bản
  if (version?.contentPreview && String(version.contentPreview).trim().length > 0) {
    return {
      draft: parseDocumentTextToNd30Draft(version.contentPreview, {
        fallbackDocType: "QD",
        evidence,
        ...sourceMeta,
      }),
      mode: "preview",
    };
  }

  // 4. Fallback khung chuẩn NĐ 30
  return {
    draft: {
      ...buildDefaultDraftForDocType("QD", evidence),
      ...sourceMeta,
    },
    mode: "template",
    warning: "Chưa trích xuất được nội dung chi tiết — đã tạo khung chuẩn NĐ 30 để bạn bổ sung.",
  };
}

/**
 * Gửi tệp .docx/.pdf/.txt lên máy chủ để trích xuất sang DraftData (chế độ dựng lại).
 * @param {{ file: File, evidenceId?: string, docType?: string }} params
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ draft: Nd30Draft, extractedText: string }>}
 */
export async function importDocumentForRebuild({ file, evidenceId, docType = "QD" }, options = {}) {
  if (!file) {
    throw new Error("Vui lòng chọn tệp .docx, .pdf hoặc .txt để nhập.");
  }
  const lower = String(file.name || "").toLowerCase();
  if (lower.endsWith(".docm")) {
    throw new Error("Không cho phép nhập tập tin chứa macro (.docm).");
  }
  if (!lower.endsWith(".docx") && !lower.endsWith(".pdf") && !lower.endsWith(".txt")) {
    throw new Error("Định dạng không hỗ trợ. Chỉ chấp nhận .docx, .pdf có chữ hoặc .txt.");
  }
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error("Dung lượng tập tin vượt quá giới hạn tối đa 50 MB.");
  }

  if (!isMockApiEnabled()) {
    const formData = new FormData();
    formData.append("file", file);
    if (evidenceId) formData.append("evidence_id", evidenceId);
    if (docType) formData.append("doc_type", docType);
    const { data } = await apiClient.post("/api/nd30/import/", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      signal: options.signal,
    });
    return data;
  }

  await delay(280, options.signal);
  let rawText = "";
  if (lower.endsWith(".txt") || lower.endsWith(".docx")) {
    rawText = await extractTextFromDocumentBlob(file, file.name);
  }

  if (rawText && rawText.trim().length > 0) {
    const parsedDraft = parseDocumentTextToNd30Draft(rawText, {
      fallbackDocType: docType,
      sourceFileName: file.name,
    });
    return {
      draft: parsedDraft,
      extractedText: rawText,
    };
  }

  const base = buildDefaultDraftForDocType(docType);
  return {
    draft: {
      ...base,
      rebuildMode: true,
      sourceFileName: file.name,
      trichYeu: `Văn bản dựng lại từ ${file.name}`,
      noiDung: [
        {
          id: createBlockId(),
          type: "heading",
          kind: "dieu",
          level: 1,
          text: `Điều 1. Nội dung được dựng lại từ tệp "${file.name}".`,
        },
        {
          id: createBlockId(),
          type: "paragraph",
          text: "Vui lòng rà soát lại các thành phần thể thức (cơ quan ban hành, số ký hiệu, trích yếu, người ký) ở cột bên trái trước khi soát lỗi.",
        },
      ],
    },
    extractedText: `Nội dung trích xuất từ ${file.name}`,
  };
}

/**
 * Lưu nháp văn bản NĐ 30/2020 (tự động hoặc Ctrl+S).
 * @param {{ evidenceId: string, draft: Nd30Draft }} params
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ savedAt: string, evidenceId: string }>}
 */
export async function saveNd30Draft({ evidenceId, draft }, options = {}) {
  const nowIso = new Date().toISOString();
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      "/api/nd30/drafts/save/",
      { evidence_id: evidenceId, draft },
      { signal: options.signal }
    );
    return data;
  }

  await delay(60, options.signal);
  try {
    window.localStorage.setItem(
      `${DRAFT_STORAGE_PREFIX}${evidenceId}`,
      JSON.stringify({ savedAt: nowIso, draft })
    );
  } catch {
    // ignore storage quota
  }
  return { savedAt: nowIso, evidenceId };
}

/**
 * Đọc nháp đã lưu cục bộ (nếu có).
 * @param {string} evidenceId
 * @returns {{ savedAt: string, draft: Nd30Draft } | null}
 */
export function loadSavedNd30Draft(evidenceId) {
  if (!evidenceId) return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${evidenceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.draft) return parsed;
  } catch {
    // ignore parse error
  }
  return null;
}

/**
 * Gọi API `full_report` (kiểm tra thể thức + soát lỗi văn bản NĐ 30/2020).
 * @param {{ evidenceId: string, versionId?: string, draft: Nd30Draft }} params
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<Nd30FullReport>}
 */
export async function runFullReport({ evidenceId, versionId, draft }, options = {}) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      "/api/nd30/full-report/",
      { evidence_id: evidenceId, version_id: versionId || undefined, draft },
      { signal: options.signal }
    );
    return data;
  }
  await delay(220, options.signal);
  return evaluateDraftReportLocally(draft);
}

/**
 * Gọi API tự sửa các lỗi an toàn (tạo phiên bản mới, không đổi nội dung câu chữ).
 * @param {{ evidenceId: string, versionId?: string, draft: Nd30Draft, issues: Nd30Issue[], actorName?: string }} params
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ newDraft: Nd30Draft, version: any, before_report: Nd30FullReport, after_report: Nd30FullReport, fixed_ids: string[] }>}
 */
export async function runAutoFix(
  { evidenceId, versionId, draft, issues = [], actorName = "Chuyên viên ĐBCL" },
  options = {}
) {
  if (!isMockApiEnabled()) {
    const { data } = await apiClient.post(
      "/api/nd30/auto-fix/",
      {
        evidence_id: evidenceId,
        version_id: versionId || undefined,
        draft,
        issue_ids: issues.filter((i) => i.auto_fixable).map((i) => i.id),
      },
      { signal: options.signal }
    );
    return data;
  }

  await delay(240, options.signal);
  const beforeReport = evaluateDraftReportLocally(draft);

  const fixStringSafe = (s) =>
    String(s || "")
      .normalize("NFC")
      .replace(/[ \t\u00A0]{2,}/g, " ")
      .replace(/[ \t]+([,.;:?!])/g, "$1")
      .trim();

  const fixedSo = /^\d$/.test(String(draft.so || "").trim())
    ? `0${String(draft.so).trim()}`
    : draft.so;

  const fixedDraft = {
    ...draft,
    coQuanBanHanh: String(draft.coQuanBanHanh || "").trim().toUpperCase(),
    so: fixedSo,
    noiDung: (draft.noiDung || []).map((block) => {
      if (block.type === "table" && Array.isArray(block.rows)) {
        return {
          ...block,
          rows: block.rows.map((r) => r.map((c) => fixStringSafe(c))),
        };
      }
      return { ...block, text: fixStringSafe(block.text) };
    }),
  };

  const afterReport = evaluateDraftReportLocally(fixedDraft);
  const fixedIds = Array.from(
    new Set(issues.filter((i) => i.auto_fixable).map((i) => i.rule_id))
  );

  const newVer = registerNd30VersionMock({
    evidenceId,
    source: "AUTOFIX",
    changeNote: `Tự sửa lỗi an toàn NĐ 30 (${fixedIds.join(", ") || "chuẩn hóa khoảng trắng & NFC"})`,
    contentPreview: draftToPlainText(fixedDraft),
    actorName,
    formatScore: afterReport.score,
    formatGrade: afterReport.grade,
    nd30Draft: fixedDraft,
  });

  return {
    newDraft: fixedDraft,
    version: newVer,
    before_report: beforeReport,
    after_report: afterReport,
    fixed_ids: fixedIds,
  };
}

/**
 * Dựng DOCX trên máy chủ, chuyển PDF qua LibreOffice và chạy soát lỗi toàn phần.
 * @param {{ evidenceId: string, requirementId?: string, draft: Nd30Draft, actorName?: string, onStage?: (stage: "DOCX" | "PDF" | "REPORT") => void }} params
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ version: any, fullReport: Nd30FullReport }>}
 */
export async function generateNd30Document(
  { evidenceId, requirementId, draft, actorName = "Chuyên viên ĐBCL", onStage },
  options = {}
) {
  if (!isMockApiEnabled()) {
    onStage?.("DOCX");
    const { data } = await apiClient.post(
      "/api/nd30/render/",
      {
        evidence_id: evidenceId,
        requirement_id: requirementId,
        draft,
      },
      { signal: options.signal }
    );
    onStage?.("PDF");
    onStage?.("REPORT");
    return data;
  }

  onStage?.("DOCX");
  await delay(240, options.signal);
  onStage?.("PDF");
  await delay(260, options.signal);
  onStage?.("REPORT");
  await delay(160, options.signal);

  const fullReport = evaluateDraftReportLocally(draft);
  const meta = getDocTypeMeta(draft.docType);
  const provenanceNote =
    draft.rebuildMode && draft.sourceVersionNo
      ? `Cập nhật từ v${draft.sourceVersionNo}${draft.sourceFileName ? ` (${draft.sourceFileName})` : ""} · `
      : draft.rebuildMode && draft.sourceFileName
        ? `Dựng lại từ ${draft.sourceFileName} · `
        : "";
  const version = registerNd30VersionMock({
    evidenceId,
    source: "TEMPLATE",
    changeNote: `${provenanceNote}Soạn thảo ${meta.name} theo NĐ 30/2020/NĐ-CP (Điểm ${fullReport.score}/100)`,
    contentPreview: draftToPlainText(draft),
    actorName,
    formatScore: fullReport.score,
    formatGrade: fullReport.grade,
    nd30Draft: draft,
  });

  return { version, fullReport };
}

export { fetchInstitutionProfile, fetchNextDocumentNumber, isRequestCanceled };
