import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const DOC_TYPE_TEN_LOAI = {
  QD: "QUYẾT ĐỊNH",
  CV: "",
  TB: "THÔNG BÁO",
  KH: "KẾ HOẠCH",
  BC: "BÁO CÁO",
  BB: "BIÊN BẢN",
  TTR: "TỜ TRÌNH",
  HD: "HƯỚNG DẪN",
};

const MM_TO_PT = 72 / 25.4;
const MM_TO_TWIP = 1440 / 25.4;

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MARGIN_TOP_MM = 20;
const MARGIN_BOTTOM_MM = 20;
const MARGIN_LEFT_MM = 30;
const MARGIN_RIGHT_MM = 20;

const A4_WIDTH_PT = A4_WIDTH_MM * MM_TO_PT;
const A4_HEIGHT_PT = A4_HEIGHT_MM * MM_TO_PT;
const MARGIN_TOP_PT = MARGIN_TOP_MM * MM_TO_PT;
const MARGIN_BOTTOM_PT = MARGIN_BOTTOM_MM * MM_TO_PT;
const MARGIN_LEFT_PT = MARGIN_LEFT_MM * MM_TO_PT;
const MARGIN_RIGHT_PT = MARGIN_RIGHT_MM * MM_TO_PT;
const CONTENT_WIDTH_PT = A4_WIDTH_PT - MARGIN_LEFT_PT - MARGIN_RIGHT_PT;

const DIEU_PREFIX_RE = /^(Điều\s+\d+\.)\s*(.*)$/i;
const QUYET_DINH_LINE_RE = /^QUYẾT\s+ĐỊNH\s*:?\s*$/i;

function mmToTwip(mm) {
  return Math.round(mm * MM_TO_TWIP);
}

function ptToHalfPt(pt) {
  return Math.round(pt * 2);
}

function ptToTwip(pt) {
  return Math.round(pt * 20);
}

function sanitizeText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function escapeXml(value) {
  return sanitizeText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDateVnLocal(rawDate, diaDanh = "") {
  const trimmed = String(rawDate || "").trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const vnMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  let day = 0;
  let month = 0;
  let year = 0;
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (vnMatch) {
    day = Number(vnMatch[1]);
    month = Number(vnMatch[2]);
    year = Number(vnMatch[3]);
  }
  const datePart =
    day && month && year
      ? `ngày ${String(day).padStart(2, "0")} tháng ${month <= 2 ? String(month).padStart(2, "0") : String(month)} năm ${year}`
      : trimmed || "ngày ... tháng ... năm ...";
  const place = String(diaDanh || "").trim();
  return place ? `${place}, ${datePart}` : datePart;
}

function formatSoKyHieuLocal(so, kyHieu) {
  const rawSo = String(so ?? "").trim();
  const paddedSo = /^\d$/.test(rawSo) ? `0${rawSo}` : rawSo || "...";
  const kh = String(kyHieu || "").trim();
  return kh ? `Số: ${paddedSo}/${kh}` : `Số: ${paddedSo}`;
}

function normalizeCanCuLines(canCu) {
  const list = Array.isArray(canCu)
    ? canCu
    : typeof canCu === "string"
    ? canCu.split(/\r?\n/)
    : [];
  const clean = list.map((x) => sanitizeText(x).trim()).filter(Boolean);
  return clean.map((line, idx) => {
    const stripped = line.replace(/[;,.]+$/, "");
    return `${stripped}${idx === clean.length - 1 ? "," : ";"}`;
  });
}

function shouldInsertDecisionCommand(docType, noiDung, tenLoai = "") {
  const isDecision =
    String(docType || "").toUpperCase() === "QD" ||
    /^QUYẾT\s+ĐỊNH$/i.test(String(tenLoai || "").trim());
  if (!isDecision) return false;
  const first = (noiDung || [])[0];
  if (!first || first.type === "table") return true;
  return !QUYET_DINH_LINE_RE.test(String(first.text || "").trim());
}

/**
 * Chuẩn hóa dữ liệu đầu vào (từ Draft NĐ 30 hoặc plain text của phiên bản)
 * sang cấu trúc tài liệu thống nhất để xuất cả DOCX lẫn PDF.
 */
function buildNormalizedModel({
  draft,
  contentText,
  title,
  evidenceCode,
  versionNo,
  languageCode = "vi",
  sha256,
}) {
  if (draft && typeof draft === "object") {
    const docType = String(draft.docType || draft.doc_type || "QD").toUpperCase();
    const tenLoai =
      sanitizeText(draft.tenLoai ?? draft.ten_loai ?? DOC_TYPE_TEN_LOAI[docType] ?? "").trim();
    const rawCanCu = draft.canCu ?? draft.can_cu ?? [];
    const canCu = normalizeCanCuLines(rawCanCu);
    const noiDung = (draft.noiDung ?? draft.noi_dung ?? []).map((block) => {
      if (block.type === "table") {
        return {
          type: "table",
          hasHeader: block.hasHeader !== false && block.has_header !== false,
          rows: (block.rows || []).map((r) => r.map((c) => sanitizeText(c))),
        };
      }
      return {
        type: block.type || "paragraph",
        level: block.level ?? 1,
        kind: block.kind || "",
        text: sanitizeText(block.text || ""),
      };
    });
    const noiNhan = (draft.noiNhan ?? draft.noi_nhan ?? [])
      .map((x) => sanitizeText(x).replace(/^-\s*/, "").trim())
      .filter(Boolean);

    return {
      isStructured: true,
      docType,
      coQuanChuQuan: sanitizeText(draft.coQuanChuQuan ?? draft.co_quan_chu_quan ?? "").trim(),
      coQuanBanHanh:
        sanitizeText(draft.coQuanBanHanh ?? draft.co_quan_ban_hanh ?? "").trim() ||
        "CƠ QUAN BAN HÀNH",
      soKyHieu: formatSoKyHieuLocal(draft.so, draft.kyHieu ?? draft.ky_hieu),
      diaDanhNgay: formatDateVnLocal(
        draft.ngayBanHanh ?? draft.ngay_ban_hanh,
        draft.diaDanh ?? draft.dia_danh
      ),
      showTenLoai: docType !== "CV" && Boolean(tenLoai),
      tenLoai: tenLoai.toUpperCase(),
      trichYeu: sanitizeText(draft.trichYeu ?? draft.trich_yeu ?? "").trim(),
      isCongVan: docType === "CV",
      kinhGui: sanitizeText(draft.kinhGui ?? draft.kinh_gui ?? "").trim(),
      canCu,
      hasDecisionCommand: shouldInsertDecisionCommand(docType, noiDung, tenLoai),
      noiDung,
      noiNhan,
      quyenHanKy: sanitizeText(draft.quyenHanKy ?? draft.quyen_han_ky ?? "").trim(),
      chucVuKy: sanitizeText(draft.chucVuKy ?? draft.chuc_vu_ky ?? "").trim(),
      hoTenKy: sanitizeText(draft.hoTenKy ?? draft.ho_ten_ky ?? "").trim(),
      diaChiCoQuan: sanitizeText(draft.diaChiCoQuan ?? draft.dia_chi_co_quan ?? "").trim(),
      nguoiSoanSoBan: sanitizeText(draft.nguoiSoanSoBan ?? draft.nguoi_soan_so_ban ?? "").trim(),
    };
  }

  // Fallback: phiên bản chỉ có contentPreview / title (dữ liệu seed, tải lên ngoài, biên tập)
  const rawLines = sanitizeText(contentText || title || evidenceCode || "Minh chứng")
    .split(/\r?\n/)
    .map((l) => l.trimEnd());

  const blocks = [];
  let inCanCu = false;
  let seenDecisionCmd = false;
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^Căn cứ\s/i.test(trimmed)) {
      inCanCu = true;
      blocks.push({ type: "can_cu", text: trimmed });
    } else if (QUYET_DINH_LINE_RE.test(trimmed)) {
      seenDecisionCmd = true;
      blocks.push({ type: "command", text: "QUYẾT ĐỊNH:" });
    } else if (DIEU_PREFIX_RE.test(trimmed)) {
      if (inCanCu && !seenDecisionCmd) {
        seenDecisionCmd = true;
        blocks.push({ type: "command", text: "QUYẾT ĐỊNH:" });
      }
      blocks.push({ type: "heading", kind: "dieu", level: 1, text: trimmed });
    } else if (/^[-•]\s+/.test(trimmed)) {
      blocks.push({ type: "bullet", text: trimmed.replace(/^[-•]\s+/, "") });
    } else {
      blocks.push({ type: "paragraph", text: trimmed });
    }
  }

  const metaLines = [];
  if (evidenceCode) metaLines.push(`Mã minh chứng: ${sanitizeText(evidenceCode)}`);
  if (versionNo) metaLines.push(`Phiên bản: v${versionNo} (${String(languageCode).toUpperCase()})`);
  if (sha256) metaLines.push(`SHA-256: ${sanitizeText(sha256)}`);

  return {
    isStructured: false,
    title: sanitizeText(title || evidenceCode || "Hồ sơ minh chứng"),
    evidenceCode: sanitizeText(evidenceCode || ""),
    blocks,
    metaLines,
  };
}

/* ========================================================================== */
/*                              ZIP / DOCX BUILDER                            */
/* ========================================================================== */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatUint8(arrays) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function createZipBytes(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      entry.content instanceof Uint8Array ? entry.content : encoder.encode(entry.content);
    const crc = crc32Bytes(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0, true); // pure ASCII entry names
    lv.setUint16(8, 0, true); // STORE (no compression, universally compatible)
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5521, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    localParts.push(localHeader, nameBytes, dataBytes);

    const centralHeader = new Uint8Array(46);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0, true); // pure ASCII entry names
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5521, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + size;
  }

  const centralSize = centralParts.reduce((sum, a) => sum + a.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return concatUint8([...localParts, ...centralParts, eocd]);
}

function xmlRun(text, { sizePt = 14, bold = false, italic = false, font = "Times New Roman" } = {}) {
  const halfPt = ptToHalfPt(sizePt);
  return `<w:r><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/>${
    bold ? "<w:b/><w:bCs/>" : ""
  }${italic ? "<w:i/><w:iCs/>" : ""}<w:color w:val="000000"/><w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr><w:t xml:space="preserve">${escapeXml(
    text
  )}</w:t></w:r>`;
}

function xmlParagraph(
  runsXml,
  {
    align = "left",
    spaceBeforePt = 0,
    spaceAfterPt = 6,
    lineSpacing = 1.15,
    firstLineMm = 0,
    leftIndentMm = 0,
    hangingMm = 0,
    keepWithNext = false,
  } = {}
) {
  const jcVal = align === "justify" ? "both" : align;
  const indAttrs = [];
  if (leftIndentMm > 0) indAttrs.push(`w:left="${mmToTwip(leftIndentMm)}"`);
  if (hangingMm > 0) indAttrs.push(`w:hanging="${mmToTwip(hangingMm)}"`);
  else if (firstLineMm > 0) indAttrs.push(`w:firstLine="${mmToTwip(firstLineMm)}"`);
  const lineTwip = Math.round(lineSpacing * 240);

  // Strict ECMA-376 CT_PPr order: keepNext -> pBdr -> spacing -> ind -> jc
  return `<w:p><w:pPr>${
    keepWithNext ? "<w:keepNext/>" : ""
  }<w:spacing w:before="${ptToTwip(spaceBeforePt)}" w:after="${ptToTwip(
    spaceAfterPt
  )}" w:line="${lineTwip}" w:lineRule="auto"/>${
    indAttrs.length ? `<w:ind ${indAttrs.join(" ")}/>` : ""
  }<w:jc w:val="${jcVal}"/></w:pPr>${runsXml}</w:p>`;
}

function xmlUnderlineBar(ratio = 0.4, spaceAfterPt = 4, containerWidthMm = 160) {
  const indentTwip = Math.max(0, mmToTwip((containerWidthMm * (1 - ratio)) / 2));
  return `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr><w:spacing w:before="0" w:after="${ptToTwip(
    spaceAfterPt
  )}" w:line="40" w:lineRule="exact"/><w:ind w:left="${indentTwip}" w:right="${indentTwip}"/><w:jc w:val="center"/></w:pPr></w:p>`;
}

function xmlBorderlessTwoColTable(leftXml, rightXml, leftWidthMm, rightWidthMm, { cantSplit = false } = {}) {
  const leftW = mmToTwip(leftWidthMm);
  const rightW = mmToTwip(rightWidthMm);
  // Strict ECMA-376 CT_TblPrBase order: tblW -> tblBorders -> tblLayout
  return `<w:tbl><w:tblPr><w:tblW w:w="${leftW + rightW}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${leftW}"/><w:gridCol w:w="${rightW}"/></w:tblGrid><w:tr>${
    cantSplit ? "<w:trPr><w:cantSplit/></w:trPr>" : ""
  }<w:tc><w:tcPr><w:tcW w:w="${leftW}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>${leftXml}</w:tc><w:tc><w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/><w:vAlign w:val="top"/></w:tcPr>${rightXml}</w:tc></w:tr></w:tbl>`;
}

function xmlDataTable(rows, hasHeader = true, totalWidthMm = 160) {
  if (!rows.length) return "";
  const colCount = Math.max(...rows.map((r) => r.length), 1);
  const colW = mmToTwip(totalWidthMm / colCount);
  const grid = Array.from({ length: colCount }, () => `<w:gridCol w:w="${colW}"/>`).join("");
  const trs = rows
    .map((row, rIdx) => {
      const isHdr = rIdx === 0 && hasHeader;
      const tcs = Array.from({ length: colCount }, (_, cIdx) => {
        const cellText = sanitizeText(row[cIdx] ?? "");
        const p = xmlParagraph(xmlRun(cellText, { sizePt: 13, bold: isHdr }), {
          align: isHdr ? "center" : "left",
          spaceBeforePt: 2,
          spaceAfterPt: 2,
          lineSpacing: 1.1,
        });
        return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/><w:tcMar><w:top w:w="60" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tcMar></w:tcPr>${p}</w:tc>`;
      }).join("");
      return `<w:tr>${tcs}</w:tr>`;
    })
    .join("");

  // Strict ECMA-376 CT_TblPrBase order: tblW -> tblBorders -> tblLayout
  return `<w:tbl><w:tblPr><w:tblW w:w="${colW * colCount}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${trs}</w:tbl>${xmlParagraph(
    "",
    { spaceBeforePt: 0, spaceAfterPt: 4, lineSpacing: 0.5 }
  )}`;
}

function xmlDieuParagraph(text) {
  const m = sanitizeText(text).trim().match(DIEU_PREFIX_RE);
  if (m && m[2]) {
    const runs =
      xmlRun(`${m[1]} `, { sizePt: 14, bold: true }) + xmlRun(m[2], { sizePt: 14, bold: false });
    return xmlParagraph(runs, {
      align: "justify",
      firstLineMm: 10,
      spaceBeforePt: 4,
      spaceAfterPt: 4,
      lineSpacing: 1.15,
    });
  }
  return xmlParagraph(xmlRun(text, { sizePt: 14, bold: true }), {
    align: "justify",
    firstLineMm: 10,
    spaceBeforePt: 4,
    spaceAfterPt: 4,
    lineSpacing: 1.15,
    keepWithNext: true,
  });
}

function buildDocxBodyXmlFromModel(model) {
  const parts = [];
  const printableWidthMm = A4_WIDTH_MM - MARGIN_LEFT_MM - MARGIN_RIGHT_MM;

  if (model.isStructured) {
    // 1. Header 2-col table (Cơ quan + Số ký hiệu | Quốc hiệu + Tiêu ngữ + Ngày)
    const leftParas = [];
    const leftColWidthMm = printableWidthMm * 0.42;
    const rightColWidthMm = printableWidthMm * 0.58;
    if (model.coQuanChuQuan) {
      leftParas.push(
        xmlParagraph(xmlRun(model.coQuanChuQuan.toUpperCase(), { sizePt: 12, bold: false }), {
          align: "center",
          spaceAfterPt: 0,
          lineSpacing: 1.05,
        })
      );
    }
    leftParas.push(
      xmlParagraph(xmlRun(model.coQuanBanHanh.toUpperCase(), { sizePt: 12, bold: true }), {
        align: "center",
        spaceAfterPt: 2,
        lineSpacing: 1.05,
      })
    );
    leftParas.push(xmlUnderlineBar(0.4, 4, leftColWidthMm));
    leftParas.push(
      xmlParagraph(xmlRun(model.soKyHieu, { sizePt: 13 }), {
        align: "center",
        spaceAfterPt: 6,
        lineSpacing: 1.05,
      })
    );

    const rightParas = [
      xmlParagraph(
        xmlRun("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", { sizePt: 12, bold: true }),
        { align: "center", spaceAfterPt: 0, lineSpacing: 1.05 }
      ),
      xmlParagraph(xmlRun("Độc lập - Tự do - Hạnh phúc", { sizePt: 13, bold: true }), {
        align: "center",
        spaceAfterPt: 2,
        lineSpacing: 1.05,
      }),
      xmlUnderlineBar(0.68, 4, rightColWidthMm),
      xmlParagraph(xmlRun(model.diaDanhNgay, { sizePt: 13, italic: true }), {
        align: "center",
        spaceAfterPt: 6,
        lineSpacing: 1.05,
      }),
    ];

    parts.push(
      xmlBorderlessTwoColTable(
        leftParas.join(""),
        rightParas.join(""),
        leftColWidthMm,
        rightColWidthMm
      )
    );
    parts.push(xmlParagraph("", { spaceAfterPt: 6, lineSpacing: 0.5 }));

    // 2. Tên loại & Trích yếu
    if (model.showTenLoai && model.tenLoai) {
      parts.push(
        xmlParagraph(xmlRun(model.tenLoai, { sizePt: 14, bold: true }), {
          align: "center",
          spaceAfterPt: 2,
          keepWithNext: true,
        })
      );
    }
    if (model.trichYeu) {
      parts.push(
        xmlParagraph(
          xmlRun(model.trichYeu, {
            sizePt: model.isCongVan ? 12 : 14,
            bold: !model.isCongVan,
          }),
          {
            align: "center",
            spaceAfterPt: model.isCongVan ? 6 : 2,
            keepWithNext: true,
          }
        )
      );
      if (!model.isCongVan) {
        parts.push(xmlUnderlineBar(0.38, 6, printableWidthMm));
      }
    }
    if (model.kinhGui) {
      parts.push(
        xmlParagraph(xmlRun(`Kính gửi: ${model.kinhGui}`, { sizePt: 14 }), {
          align: "left",
          firstLineMm: 20,
          spaceAfterPt: 6,
        })
      );
    }

    // 3. Căn cứ ban hành
    model.canCu.forEach((cc, idx) => {
      parts.push(
        xmlParagraph(xmlRun(cc, { sizePt: 14, italic: true }), {
          align: "justify",
          firstLineMm: 10,
          spaceAfterPt: idx === model.canCu.length - 1 ? 6 : 4,
          lineSpacing: 1.15,
        })
      );
    });

    // 4. Dòng QUYẾT ĐỊNH: (sau căn cứ, trước Điều 1)
    if (model.hasDecisionCommand) {
      parts.push(
        xmlParagraph(xmlRun("QUYẾT ĐỊNH:", { sizePt: 14, bold: true }), {
          align: "center",
          spaceBeforePt: 6,
          spaceAfterPt: 6,
          lineSpacing: 1.15,
          keepWithNext: true,
        })
      );
    }

    // 5. Nội dung văn bản
    for (const block of model.noiDung) {
      if (block.type === "table") {
        parts.push(xmlDataTable(block.rows, block.hasHeader, printableWidthMm));
      } else if (block.type === "bullet") {
        const clean = block.text.trim();
        const text = clean.startsWith("-") ? clean : `- ${clean}`;
        parts.push(
          xmlParagraph(xmlRun(text, { sizePt: 14 }), {
            align: "justify",
            leftIndentMm: 15,
            hangingMm: 5,
            spaceAfterPt: 4,
            lineSpacing: 1.15,
          })
        );
      } else if (block.type === "heading") {
        if (block.kind === "dieu" || DIEU_PREFIX_RE.test(block.text.trim())) {
          parts.push(xmlDieuParagraph(block.text));
        } else {
          const isLvl1 = (block.level ?? 1) === 1;
          parts.push(
            xmlParagraph(xmlRun(block.text, { sizePt: 14, bold: isLvl1 }), {
              align: isLvl1 ? "left" : "justify",
              firstLineMm: 10,
              spaceBeforePt: isLvl1 ? 4 : 0,
              spaceAfterPt: 4,
              lineSpacing: 1.15,
              keepWithNext: isLvl1,
            })
          );
        }
      } else {
        parts.push(
          xmlParagraph(xmlRun(block.text, { sizePt: 14 }), {
            align: "justify",
            firstLineMm: 10,
            spaceAfterPt: 6,
            lineSpacing: 1.15,
          })
        );
      }
    }

    // 6. Nơi nhận & Người ký
    parts.push(xmlParagraph("", { spaceAfterPt: 8, lineSpacing: 0.5 }));
    const leftSig = [];
    if (model.noiNhan.length > 0) {
      leftSig.push(
        xmlParagraph(xmlRun("Nơi nhận:", { sizePt: 12, bold: true, italic: true }), {
          align: "left",
          spaceAfterPt: 2,
          lineSpacing: 1.05,
          keepWithNext: true,
        })
      );
      model.noiNhan.forEach((item, idx) => {
        leftSig.push(
          xmlParagraph(xmlRun(`- ${item}`, { sizePt: 11 }), {
            align: "left",
            spaceAfterPt: 1,
            lineSpacing: 1.05,
            keepWithNext: idx < model.noiNhan.length - 1,
          })
        );
      });
    } else {
      leftSig.push(xmlParagraph("", { spaceAfterPt: 0 }));
    }

    const rightSig = [];
    if (model.quyenHanKy) {
      rightSig.push(
        xmlParagraph(xmlRun(model.quyenHanKy.toUpperCase(), { sizePt: 14, bold: true }), {
          align: "center",
          spaceAfterPt: 0,
          lineSpacing: 1.05,
          keepWithNext: true,
        })
      );
    }
    rightSig.push(
      xmlParagraph(
        xmlRun((model.chucVuKy || "CHỨC VỤ NGƯỜI KÝ").toUpperCase(), {
          sizePt: 14,
          bold: true,
        }),
        { align: "center", spaceAfterPt: 48, lineSpacing: 1.05, keepWithNext: true }
      )
    );
    rightSig.push(
      xmlParagraph(xmlRun(model.hoTenKy || "", { sizePt: 14, bold: true }), {
        align: "center",
        spaceAfterPt: 0,
        lineSpacing: 1.05,
      })
    );

    parts.push(
      xmlBorderlessTwoColTable(
        leftSig.join(""),
        rightSig.join(""),
        printableWidthMm * 0.48,
        printableWidthMm * 0.52,
        { cantSplit: true }
      )
    );

    if (model.diaChiCoQuan || model.nguoiSoanSoBan) {
      parts.push(xmlParagraph("", { spaceAfterPt: 8, lineSpacing: 0.5 }));
      const foot = [model.diaChiCoQuan, model.nguoiSoanSoBan].filter(Boolean).join(" — ");
      parts.push(
        xmlParagraph(xmlRun(foot, { sizePt: 10, italic: true }), {
          align: "left",
          spaceAfterPt: 0,
        })
      );
    }
  } else {
    // Plain-text fallback with clean NĐ 30 styling
    parts.push(
      xmlParagraph(xmlRun(model.title, { sizePt: 14, bold: true }), {
        align: "center",
        spaceAfterPt: 8,
        keepWithNext: true,
      })
    );
    for (const block of model.blocks) {
      if (block.type === "can_cu") {
        parts.push(
          xmlParagraph(xmlRun(block.text, { sizePt: 14, italic: true }), {
            align: "justify",
            firstLineMm: 10,
            spaceAfterPt: 4,
            lineSpacing: 1.15,
          })
        );
      } else if (block.type === "command") {
        parts.push(
          xmlParagraph(xmlRun(block.text, { sizePt: 14, bold: true }), {
            align: "center",
            spaceBeforePt: 6,
            spaceAfterPt: 6,
            lineSpacing: 1.15,
            keepWithNext: true,
          })
        );
      } else if (block.type === "heading") {
        parts.push(xmlDieuParagraph(block.text));
      } else if (block.type === "bullet") {
        parts.push(
          xmlParagraph(xmlRun(`- ${block.text}`, { sizePt: 14 }), {
            align: "justify",
            leftIndentMm: 15,
            hangingMm: 5,
            spaceAfterPt: 4,
            lineSpacing: 1.15,
          })
        );
      } else {
        parts.push(
          xmlParagraph(xmlRun(block.text, { sizePt: 14 }), {
            align: "justify",
            firstLineMm: 10,
            spaceAfterPt: 6,
            lineSpacing: 1.15,
          })
        );
      }
    }
    if (model.metaLines.length > 0) {
      parts.push(xmlParagraph("", { spaceAfterPt: 6 }));
      for (const m of model.metaLines) {
        parts.push(
          xmlParagraph(xmlRun(m, { sizePt: 11, italic: true }), {
            align: "left",
            spaceAfterPt: 2,
          })
        );
      }
    }
  }

  return parts.join("");
}

/**
 * Tạo tập tin DOCX chuẩn OOXML (mở được bằng Microsoft Word, LibreOffice, Google Docs).
 * @returns {Uint8Array}
 */
export function buildDocxBytes(input) {
  const model = buildNormalizedModel(input);
  const bodyXml = buildDocxBodyXmlFromModel(model);

  const docTitle = escapeXml(
    model.isStructured ? model.trichYeu || model.tenLoai || "Văn bản" : model.title
  );
  const nowIso = new Date().toISOString();

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>
</Relationships>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${docTitle}</dc:title>
  <dc:creator>QEMS</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:defaultTabStop w:val="720"/>
  <w:compat>
    <w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>
  </w:compat>
</w:settings>`;

  const fontTableXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:font w:name="Times New Roman">
    <w:panose1 w:val="02020603050405020304"/>
    <w:charset w:val="00"/>
    <w:family w:val="roman"/>
    <w:pitch w:val="variable"/>
  </w:font>
</w:fonts>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/>
        <w:color w:val="000000"/>
        <w:sz w:val="28"/>
        <w:szCs w:val="28"/>
        <w:lang w:val="vi-VN"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="120" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`;

  // Header1: trang đầu tiên — không hiển thị số trang
  const headerFirstXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr></w:p>
</w:hdr>`;

  // Header2: từ trang 2 trở đi — số trang căn giữa ở đầu trang
  const headerOtherXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr><w:t>2</w:t></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:hdr>`;

  // Strict ECMA-376 CT_SectPr order: headerReference -> pgSz -> pgMar -> titlePg
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:headerReference w:type="first" r:id="rId2"/>
      <w:headerReference w:type="default" r:id="rId3"/>
      <w:pgSz w:w="${mmToTwip(A4_WIDTH_MM)}" w:h="${mmToTwip(A4_HEIGHT_MM)}"/>
      <w:pgMar w:top="${mmToTwip(MARGIN_TOP_MM)}" w:right="${mmToTwip(MARGIN_RIGHT_MM)}" w:bottom="${mmToTwip(
    MARGIN_BOTTOM_MM
  )}" w:left="${mmToTwip(MARGIN_LEFT_MM)}" w:header="${mmToTwip(10)}" w:footer="${mmToTwip(
    10
  )}" w:gutter="0"/>
      <w:titlePg/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return createZipBytes([
    { name: "[Content_Types].xml", content: contentTypes },
    { name: "_rels/.rels", content: rootRels },
    { name: "docProps/core.xml", content: coreXml },
    { name: "word/_rels/document.xml.rels", content: docRels },
    { name: "word/styles.xml", content: stylesXml },
    { name: "word/settings.xml", content: settingsXml },
    { name: "word/fontTable.xml", content: fontTableXml },
    { name: "word/header1.xml", content: headerFirstXml },
    { name: "word/header2.xml", content: headerOtherXml },
    { name: "word/document.xml", content: documentXml },
  ]);
}

export function buildDocxBlob(input) {
  const bytes = buildDocxBytes(input);
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

/* ========================================================================== */
/*                           PDF BUILDER (UNICODE VI)                         */
/* ========================================================================== */

let cachedFontBytesPromise = null;

async function loadNotoSerifFontBytes(fontBytesOverride) {
  if (fontBytesOverride) return fontBytesOverride;
  if (!cachedFontBytesPromise) {
    const base = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
    cachedFontBytesPromise = Promise.all([
      fetch(`${base}fonts/NotoSerif-Regular.ttf`).then((r) => {
        if (!r.ok) throw new Error(`Không tải được phông chữ PDF (Regular): ${r.status}`);
        return r.arrayBuffer();
      }),
      fetch(`${base}fonts/NotoSerif-Bold.ttf`).then((r) => {
        if (!r.ok) throw new Error(`Không tải được phông chữ PDF (Bold): ${r.status}`);
        return r.arrayBuffer();
      }),
      fetch(`${base}fonts/NotoSerif-Italic.ttf`).then((r) => {
        if (!r.ok) throw new Error(`Không tải được phông chữ PDF (Italic): ${r.status}`);
        return r.arrayBuffer();
      }),
      fetch(`${base}fonts/NotoSerif-BoldItalic.ttf`).then((r) => {
        if (!r.ok) throw new Error(`Không tải được phông chữ PDF (BoldItalic): ${r.status}`);
        return r.arrayBuffer();
      }),
    ])
      .then(([regular, bold, italic, boldItalic]) => ({
        regular: new Uint8Array(regular),
        bold: new Uint8Array(bold),
        italic: new Uint8Array(italic),
        boldItalic: new Uint8Array(boldItalic),
      }))
      .catch((err) => {
        cachedFontBytesPromise = null;
        throw err;
      });
  }
  return cachedFontBytesPromise;
}

function wrapStyledWords(segments, maxWidth, firstLineIndentPt = 0) {
  // segments: Array<{ text: string, font: any, size: number }>
  const tokens = [];
  for (const seg of segments) {
    const parts = sanitizeText(seg.text).split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({ text: part, font: seg.font, size: seg.size, isSpace: /^\s+$/.test(part) });
    }
  }

  const lines = [];
  let currentLine = [];
  let currentWidth = firstLineIndentPt;

  const pushCurrent = () => {
    while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
      currentLine.pop();
    }
    if (currentLine.length > 0) {
      lines.push(currentLine);
    }
    currentLine = [];
    currentWidth = 0;
  };

  for (const tok of tokens) {
    const w = tok.font.widthOfTextAtSize(tok.text, tok.size);
    if (tok.isSpace) {
      if (currentLine.length === 0) continue;
      if (currentWidth + w > maxWidth) {
        pushCurrent();
        continue;
      }
      currentLine.push({ ...tok, width: w });
      currentWidth += w;
    } else if (currentWidth + w <= maxWidth || currentLine.length === 0) {
      currentLine.push({ ...tok, width: w });
      currentWidth += w;
    } else {
      pushCurrent();
      currentLine.push({ ...tok, width: w });
      currentWidth = w;
    }
  }
  pushCurrent();
  return lines;
}

function drawStyledLine(page, lineTokens, x, y, maxWidth, { align = "left", isLastLine = true } = {}) {
  const lineWidth = lineTokens.reduce((sum, t) => sum + t.width, 0);
  let cursorX = x;
  if (align === "center") {
    cursorX = x + Math.max(0, (maxWidth - lineWidth) / 2);
  } else if (align === "right") {
    cursorX = x + Math.max(0, maxWidth - lineWidth);
  }

  let extraSpace = 0;
  if (align === "justify" && !isLastLine) {
    const spaceCount = lineTokens.filter((t) => t.isSpace).length;
    if (spaceCount > 0 && maxWidth > lineWidth) {
      extraSpace = Math.min(8, (maxWidth - lineWidth) / spaceCount);
    }
  }

  for (const tok of lineTokens) {
    if (!tok.isSpace) {
      page.drawText(tok.text, {
        x: cursorX,
        y,
        size: tok.size,
        font: tok.font,
        color: rgb(0, 0, 0),
      });
    }
    cursorX += tok.width + (tok.isSpace ? extraSpace : 0);
  }
}

/**
 * Tạo tập tin PDF chuẩn (mở tốt trên Chrome, Edge, Adobe Acrobat, Preview, hỗ trợ đầy đủ tiếng Việt).
 * @returns {Promise<Uint8Array>}
 */
export async function buildPdfBytes(input, options = {}) {
  const model = buildNormalizedModel(input);
  const fontBytes = await loadNotoSerifFontBytes(options.fontBytes);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle(model.isStructured ? model.trichYeu || model.tenLoai || "Văn bản" : model.title);
  pdfDoc.setProducer("QEMS v7");

  const fonts = {
    regular: await pdfDoc.embedFont(fontBytes.regular, { subset: true }),
    bold: await pdfDoc.embedFont(fontBytes.bold, { subset: true }),
    italic: await pdfDoc.embedFont(fontBytes.italic, { subset: true }),
    boldItalic: await pdfDoc.embedFont(fontBytes.boldItalic, { subset: true }),
  };

  let page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
  let pageCount = 1;
  let cursorY = A4_HEIGHT_PT - MARGIN_TOP_PT;

  const ensureSpace = (neededPt) => {
    if (cursorY - neededPt < MARGIN_BOTTOM_PT) {
      page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
      pageCount += 1;
      // Số trang căn giữa ở đầu trang từ trang 2 trở đi
      const pgLabel = String(pageCount);
      const pgW = fonts.regular.widthOfTextAtSize(pgLabel, 11);
      page.drawText(pgLabel, {
        x: (A4_WIDTH_PT - pgW) / 2,
        y: A4_HEIGHT_PT - MARGIN_TOP_PT / 2 - 4,
        size: 11,
        font: fonts.regular,
        color: rgb(0, 0, 0),
      });
      cursorY = A4_HEIGHT_PT - MARGIN_TOP_PT;
    }
  };

  const drawParagraph = (
    segments,
    {
      x = MARGIN_LEFT_PT,
      width = CONTENT_WIDTH_PT,
      align = "left",
      firstLineIndentPt = 0,
      lineHeight = 1.28,
      spaceBeforePt = 0,
      spaceAfterPt = 6,
      size = 12,
    } = {}
  ) => {
    const lines = wrapStyledWords(segments, width, firstLineIndentPt);
    if (!lines.length) return;
    cursorY -= spaceBeforePt;
    const step = size * lineHeight;
    lines.forEach((line, idx) => {
      ensureSpace(step);
      const isFirst = idx === 0;
      const isLast = idx === lines.length - 1;
      const lineX = isFirst ? x + firstLineIndentPt : x;
      const lineMaxW = isFirst ? width - firstLineIndentPt : width;
      drawStyledLine(page, line, lineX, cursorY - size * 0.85, lineMaxW, {
        align,
        isLastLine: isLast,
      });
      cursorY -= step;
    });
    cursorY -= spaceAfterPt;
  };

  const drawCenteredRule = (centerX, ruleWidthPt) => {
    const y = cursorY - 2;
    page.drawLine({
      start: { x: centerX - ruleWidthPt / 2, y },
      end: { x: centerX + ruleWidthPt / 2, y },
      thickness: 0.75,
      color: rgb(0, 0, 0),
    });
    cursorY -= 7;
  };

  if (model.isStructured) {
    // 1. Header 2 cột
    const leftX = MARGIN_LEFT_PT;
    const leftW = CONTENT_WIDTH_PT * 0.42;
    const rightX = MARGIN_LEFT_PT + leftW + 8;
    const rightW = CONTENT_WIDTH_PT - leftW - 8;
    const startY = cursorY;

    let leftY = startY;
    const drawInCol = (colX, colW, currentY, text, font, size, extraAfter = 2) => {
      const lines = wrapStyledWords([{ text, font, size }], colW, 0);
      let y = currentY;
      for (const line of lines) {
        drawStyledLine(page, line, colX, y - size * 0.85, colW, { align: "center" });
        y -= size * 1.2;
      }
      return y - extraAfter;
    };

    if (model.coQuanChuQuan) {
      leftY = drawInCol(leftX, leftW, leftY, model.coQuanChuQuan.toUpperCase(), fonts.regular, 10.5, 1);
    }
    leftY = drawInCol(leftX, leftW, leftY, model.coQuanBanHanh.toUpperCase(), fonts.bold, 10.5, 3);
    page.drawLine({
      start: { x: leftX + leftW * 0.3, y: leftY },
      end: { x: leftX + leftW * 0.7, y: leftY },
      thickness: 0.7,
      color: rgb(0, 0, 0),
    });
    leftY -= 6;
    leftY = drawInCol(leftX, leftW, leftY, model.soKyHieu, fonts.regular, 11.5, 4);

    let rightY = startY;
    rightY = drawInCol(
      rightX,
      rightW,
      rightY,
      "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
      fonts.bold,
      10.5,
      1
    );
    rightY = drawInCol(rightX, rightW, rightY, "Độc lập - Tự do - Hạnh phúc", fonts.bold, 11.5, 3);
    page.drawLine({
      start: { x: rightX + rightW * 0.16, y: rightY },
      end: { x: rightX + rightW * 0.84, y: rightY },
      thickness: 0.7,
      color: rgb(0, 0, 0),
    });
    rightY -= 6;
    rightY = drawInCol(rightX, rightW, rightY, model.diaDanhNgay, fonts.italic, 11.5, 4);

    cursorY = Math.min(leftY, rightY) - 10;

    // 2. Tên loại & Trích yếu
    if (model.showTenLoai && model.tenLoai) {
      drawParagraph([{ text: model.tenLoai, font: fonts.bold, size: 13 }], {
        align: "center",
        spaceAfterPt: 2,
        size: 13,
      });
    }
    if (model.trichYeu) {
      drawParagraph(
        [
          {
            text: model.trichYeu,
            font: model.isCongVan ? fonts.regular : fonts.bold,
            size: model.isCongVan ? 11 : 12.5,
          },
        ],
        {
          align: "center",
          spaceAfterPt: model.isCongVan ? 8 : 3,
          size: model.isCongVan ? 11 : 12.5,
        }
      );
      if (!model.isCongVan) {
        drawCenteredRule(MARGIN_LEFT_PT + CONTENT_WIDTH_PT / 2, CONTENT_WIDTH_PT * 0.36);
        cursorY -= 6;
      }
    }
    if (model.kinhGui) {
      drawParagraph([{ text: `Kính gửi: ${model.kinhGui}`, font: fonts.regular, size: 12 }], {
        firstLineIndentPt: 20 * MM_TO_PT,
        spaceAfterPt: 6,
      });
    }

    // 3. Căn cứ ban hành
    model.canCu.forEach((cc, idx) => {
      drawParagraph([{ text: cc, font: fonts.italic, size: 12 }], {
        align: "justify",
        firstLineIndentPt: 10 * MM_TO_PT,
        spaceAfterPt: idx === model.canCu.length - 1 ? 6 : 3,
      });
    });

    // 4. Dòng QUYẾT ĐỊNH: (sau căn cứ, trước Điều 1)
    if (model.hasDecisionCommand) {
      drawParagraph([{ text: "QUYẾT ĐỊNH:", font: fonts.bold, size: 12.5 }], {
        align: "center",
        spaceBeforePt: 6,
        spaceAfterPt: 6,
        size: 12.5,
      });
    }

    // 5. Nội dung văn bản
    for (const block of model.noiDung) {
      if (block.type === "table" && block.rows.length > 0) {
        const colCount = Math.max(...block.rows.map((r) => r.length), 1);
        const colW = CONTENT_WIDTH_PT / colCount;
        for (let rIdx = 0; rIdx < block.rows.length; rIdx++) {
          const row = block.rows[rIdx];
          const isHdr = rIdx === 0 && block.hasHeader;
          const cellFont = isHdr ? fonts.bold : fonts.regular;
          const cellLines = Array.from({ length: colCount }, (_, cIdx) =>
            wrapStyledWords([{ text: row[cIdx] ?? "", font: cellFont, size: 10.5 }], colW - 8, 0)
          );
          const maxLines = Math.max(...cellLines.map((l) => l.length), 1);
          const rowH = maxLines * 14 + 8;
          ensureSpace(rowH + 2);
          for (let cIdx = 0; cIdx < colCount; cIdx++) {
            const cx = MARGIN_LEFT_PT + cIdx * colW;
            page.drawRectangle({
              x: cx,
              y: cursorY - rowH,
              width: colW,
              height: rowH,
              borderColor: rgb(0, 0, 0),
              borderWidth: 0.6,
            });
            let ty = cursorY - 4;
            for (const line of cellLines[cIdx]) {
              drawStyledLine(page, line, cx + 4, ty - 9, colW - 8, {
                align: isHdr ? "center" : "left",
              });
              ty -= 14;
            }
          }
          cursorY -= rowH;
        }
        cursorY -= 8;
      } else if (block.type === "bullet") {
        const clean = block.text.trim();
        const text = clean.startsWith("-") ? clean : `- ${clean}`;
        drawParagraph([{ text, font: fonts.regular, size: 12 }], {
          x: MARGIN_LEFT_PT + 10 * MM_TO_PT,
          width: CONTENT_WIDTH_PT - 10 * MM_TO_PT,
          align: "justify",
          spaceAfterPt: 4,
        });
      } else if (block.type === "heading") {
        const m = block.text.trim().match(DIEU_PREFIX_RE);
        if ((block.kind === "dieu" || m) && m && m[2]) {
          drawParagraph(
            [
              { text: `${m[1]} `, font: fonts.bold, size: 12 },
              { text: m[2], font: fonts.regular, size: 12 },
            ],
            {
              align: "justify",
              firstLineIndentPt: 10 * MM_TO_PT,
              spaceBeforePt: 3,
              spaceAfterPt: 4,
            }
          );
        } else {
          const isLvl1 = (block.level ?? 1) === 1;
          drawParagraph([{ text: block.text, font: isLvl1 ? fonts.bold : fonts.regular, size: 12 }], {
            align: isLvl1 ? "left" : "justify",
            firstLineIndentPt: 10 * MM_TO_PT,
            spaceBeforePt: isLvl1 ? 3 : 0,
            spaceAfterPt: 4,
          });
        }
      } else {
        drawParagraph([{ text: block.text, font: fonts.regular, size: 12 }], {
          align: "justify",
          firstLineIndentPt: 10 * MM_TO_PT,
          spaceAfterPt: 5,
        });
      }
    }

    // 6. Khối Nơi nhận & Người ký
    ensureSpace(110);
    cursorY -= 12;
    const sigTopY = cursorY;
    const sigLeftW = CONTENT_WIDTH_PT * 0.48;
    const sigRightX = MARGIN_LEFT_PT + sigLeftW + 8;
    const sigRightW = CONTENT_WIDTH_PT - sigLeftW - 8;

    if (model.noiNhan.length > 0) {
      let ly = sigTopY;
      page.drawText("Nơi nhận:", {
        x: MARGIN_LEFT_PT,
        y: ly - 10,
        size: 10.5,
        font: fonts.boldItalic,
        color: rgb(0, 0, 0),
      });
      ly -= 14;
      for (const item of model.noiNhan) {
        const lines = wrapStyledWords([{ text: `- ${item}`, font: fonts.regular, size: 9.5 }], sigLeftW, 0);
        for (const line of lines) {
          drawStyledLine(page, line, MARGIN_LEFT_PT, ly - 9, sigLeftW, { align: "left" });
          ly -= 12;
        }
      }
    }

    let ry = sigTopY;
    const drawSigCenter = (txt, font, size, after) => {
      const lines = wrapStyledWords([{ text: txt, font, size }], sigRightW, 0);
      for (const line of lines) {
        drawStyledLine(page, line, sigRightX, ry - size * 0.85, sigRightW, { align: "center" });
        ry -= size * 1.2;
      }
      ry -= after;
    };
    if (model.quyenHanKy) {
      drawSigCenter(model.quyenHanKy.toUpperCase(), fonts.bold, 12, 1);
    }
    drawSigCenter((model.chucVuKy || "CHỨC VỤ NGƯỜI KÝ").toUpperCase(), fonts.bold, 12, 46);
    if (model.hoTenKy) {
      drawSigCenter(model.hoTenKy, fonts.bold, 12, 0);
    }
  } else {
    // Plain-text fallback with clean A4 typography
    drawParagraph([{ text: model.title, font: fonts.bold, size: 13 }], {
      align: "center",
      spaceAfterPt: 10,
      size: 13,
    });
    for (const block of model.blocks) {
      if (block.type === "can_cu") {
        drawParagraph([{ text: block.text, font: fonts.italic, size: 12 }], {
          align: "justify",
          firstLineIndentPt: 10 * MM_TO_PT,
          spaceAfterPt: 4,
        });
      } else if (block.type === "command") {
        drawParagraph([{ text: block.text, font: fonts.bold, size: 12.5 }], {
          align: "center",
          spaceBeforePt: 6,
          spaceAfterPt: 6,
          size: 12.5,
        });
      } else if (block.type === "heading") {
        const m = block.text.trim().match(DIEU_PREFIX_RE);
        if (m && m[2]) {
          drawParagraph(
            [
              { text: `${m[1]} `, font: fonts.bold, size: 12 },
              { text: m[2], font: fonts.regular, size: 12 },
            ],
            {
              align: "justify",
              firstLineIndentPt: 10 * MM_TO_PT,
              spaceBeforePt: 3,
              spaceAfterPt: 4,
            }
          );
        } else {
          drawParagraph([{ text: block.text, font: fonts.bold, size: 12 }], {
            align: "justify",
            firstLineIndentPt: 10 * MM_TO_PT,
            spaceAfterPt: 4,
          });
        }
      } else if (block.type === "bullet") {
        drawParagraph([{ text: `- ${block.text}`, font: fonts.regular, size: 12 }], {
          x: MARGIN_LEFT_PT + 10 * MM_TO_PT,
          width: CONTENT_WIDTH_PT - 10 * MM_TO_PT,
          align: "justify",
          spaceAfterPt: 4,
        });
      } else {
        drawParagraph([{ text: block.text, font: fonts.regular, size: 12 }], {
          align: "justify",
          firstLineIndentPt: 10 * MM_TO_PT,
          spaceAfterPt: 5,
        });
      }
    }
    if (model.metaLines.length > 0) {
      cursorY -= 8;
      page.drawLine({
        start: { x: MARGIN_LEFT_PT, y: cursorY },
        end: { x: MARGIN_LEFT_PT + CONTENT_WIDTH_PT, y: cursorY },
        thickness: 0.5,
        color: rgb(0.65, 0.65, 0.65),
      });
      cursorY -= 10;
      for (const m of model.metaLines) {
        drawParagraph([{ text: m, font: fonts.italic, size: 10 }], {
          align: "left",
          spaceAfterPt: 2,
          size: 10,
        });
      }
    }
  }

  return pdfDoc.save();
}

export async function buildPdfBlob(input, options = {}) {
  const bytes = await buildPdfBytes(input, options);
  return new Blob([bytes], { type: "application/pdf" });
}

/**
 * Dựng Blob DOCX hoặc PDF hợp lệ dựa vào định dạng yêu cầu.
 * @param {Object} params
 * @param {"docx" | "pdf"} params.format
 * @param {any} [params.draft]
 * @param {string} [params.contentText]
 * @param {string} [params.title]
 * @param {string} [params.evidenceCode]
 * @param {number} [params.versionNo]
 * @param {string} [params.languageCode]
 * @param {string} [params.sha256]
 * @returns {Promise<Blob>}
 */
export async function buildExportBlob(params) {
  if (params.format === "pdf") {
    return buildPdfBlob(params);
  }
  return buildDocxBlob(params);
}
