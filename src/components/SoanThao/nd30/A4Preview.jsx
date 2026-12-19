import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Info,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  formatNd30Date,
  formatSoKyHieuText,
  getDocTypeMeta,
} from "../../../api/nd30";

const BLOCKS_PER_PAGE = 10;

function formatCanCuLines(canCuList) {
  const clean = (canCuList || []).map((x) => String(x || "").trim()).filter(Boolean);
  return clean.map((line, idx) => {
    const stripped = line.replace(/[;,.]+$/, "");
    const suffix = idx === clean.length - 1 ? "," : ";";
    return `${stripped}${suffix}`;
  });
}

export default function A4Preview({
  draft,
  hoveredZone = null,
  highlightedLocationId = "",
  highlightNonce = 0,
}) {
  const containerRef = useRef(null);
  const [zoom, setZoom] = useState(90);
  const [pageIdx, setPageIdx] = useState(0);
  const [flashingId, setFlashingId] = useState("");

  const meta = useMemo(() => getDocTypeMeta(draft?.docType), [draft?.docType]);
  const formattedCanCu = useMemo(() => formatCanCuLines(draft?.canCu), [draft?.canCu]);
  const blocks = draft?.noiDung || [];

  const pages = useMemo(() => {
    if (blocks.length <= BLOCKS_PER_PAGE) {
      return [blocks];
    }
    const chunks = [];
    for (let i = 0; i < blocks.length; i += BLOCKS_PER_PAGE) {
      chunks.push(blocks.slice(i, i + BLOCKS_PER_PAGE));
    }
    return chunks;
  }, [blocks]);

  const totalPages = Math.max(1, pages.length);
  const safePageIdx = Math.min(pageIdx, totalPages - 1);

  useEffect(() => {
    if (pageIdx !== safePageIdx) {
      setPageIdx(safePageIdx);
    }
  }, [pageIdx, safePageIdx]);

  // Khi Step 3 bấm "Đến vị trí", chuyển đúng trang và cuộn/nháy đoạn tương ứng
  useEffect(() => {
    if (!highlightedLocationId) return undefined;

    if (highlightedLocationId.startsWith("block-")) {
      const targetId = highlightedLocationId.replace(/^block-/, "");
      const targetPage = pages.findIndex((chunk) =>
        chunk.some((b) => b.id === targetId)
      );
      if (targetPage >= 0 && targetPage !== safePageIdx) {
        setPageIdx(targetPage);
      }
    } else if (
      highlightedLocationId === "zone-nguoi-ky" ||
      highlightedLocationId === "zone-noi-nhan"
    ) {
      setPageIdx(totalPages - 1);
    } else {
      setPageIdx(0);
    }

    setFlashingId(highlightedLocationId);

    const scrollTimer = window.setTimeout(() => {
      const root = containerRef.current;
      if (!root) return;
      const el = root.querySelector(`[data-location-id="${highlightedLocationId}"]`);
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 30);

    const clearTimer = window.setTimeout(() => {
      setFlashingId("");
    }, 2200);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightedLocationId, highlightNonce, pages, safePageIdx, totalPages]);

  const handleKeyDown = (e) => {
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setZoom((z) => Math.min(130, z + 10));
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      setZoom((z) => Math.max(60, z - 10));
    }
  };

  const zoneClass = (zoneNumbers, locationId) => {
    const activeHover =
      hoveredZone !== null &&
      (Array.isArray(hoveredZone)
        ? zoneNumbers.some((n) => hoveredZone.includes(n))
        : zoneNumbers.includes(hoveredZone));
    const activeFlash = Boolean(locationId && flashingId === locationId);

    if (activeFlash) {
      return "ring-2 ring-amber-400 bg-amber-100/80 rounded-sm transition-colors";
    }
    if (activeHover) {
      return "ring-1 ring-[#2563EB]/60 bg-[#EAF1FF]/55 rounded-sm transition-colors";
    }
    return "transition-colors";
  };

  const dateDisplay = formatNd30Date(draft?.ngayBanHanh, draft?.diaDanh);
  const soKyHieuDisplay = formatSoKyHieuText(draft?.so, draft?.kyHieu);
  const currentBlocks = pages[safePageIdx] || [];
  const isFirstPage = safePageIdx === 0;
  const isLastPage = safePageIdx === totalPages - 1;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      data-testid="nd30-a4-preview"
      className="flex flex-col rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] overflow-hidden focus:outline-none focus:ring-2 focus:ring-[var(--qems-accent)]/30"
    >
      {/* Thanh công cụ xem trước */}
      <div className="px-3 py-2 bg-[var(--qems-bg-surface)] border-b border-[var(--qems-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-[var(--qems-text-primary)]">
            Xem trước A4
          </span>
          <span className="text-[11px] text-[var(--qems-text-muted)] font-mono">
            (210:297)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(60, z - 10))}
            title="Thu nhỏ (-)"
            aria-label="Thu nhỏ xem trước"
            className="p-1 rounded border border-[var(--qems-border)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] w-10 text-center tabular-nums text-[var(--qems-text-primary)]">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(130, z + 10))}
            title="Phóng to (+)"
            aria-label="Phóng to xem trước"
            className="p-1 rounded border border-[var(--qems-border)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)]"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-[var(--qems-border)]" />

          <button
            type="button"
            disabled={safePageIdx <= 0}
            onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
            aria-label="Trang trước"
            className="p-1 rounded border border-[var(--qems-border)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] tabular-nums text-[var(--qems-text-muted)] px-1">
            Trang {safePageIdx + 1}/{totalPages}
          </span>
          <button
            type="button"
            disabled={safePageIdx >= totalPages - 1}
            onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
            aria-label="Trang sau"
            className="p-1 rounded border border-[var(--qems-border)] text-[var(--qems-text-secondary)] hover:bg-[var(--qems-bg-hover)] disabled:opacity-40"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Ghi chú tham khảo */}
      <div className="px-3 py-1.5 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/60 flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
        <Info className="w-3.5 h-3.5 shrink-0" />
        <span>
          Bản xem trước chỉ mang tính tham khảo — tệp chính thức do máy chủ nội bộ dựng.
        </span>
      </div>

      {/* Khung giấy A4 */}
      <div className="p-4 overflow-auto max-h-[680px] qems-scroll flex justify-center">
        <div
          className="bg-white text-black shadow-md border border-slate-300 aspect-[210/297] w-full max-w-[540px] origin-top transition-transform"
          style={{
            transform: zoom === 100 ? undefined : `scale(${zoom / 100})`,
          }}
        >
          {/* Vùng lề chuẩn A4 (Trên 20mm, Dưới 20mm, Trái 30mm, Phải 20mm) */}
          <div className="h-full flex flex-col justify-between pt-[6.7%] pb-[6.7%] pl-[14.2%] pr-[9.5%] border border-dashed border-slate-200/80 font-['Times_New_Roman',Times,serif] text-[11.5px] leading-[1.38]">
            <div>
              {/* Số trang ở đầu trang từ trang 2 trở đi */}
              {!isFirstPage && (
                <div className="text-center text-[11px] mb-2 tabular-nums">
                  {safePageIdx + 1}
                </div>
              )}

              {/* Khối đầu trang (chỉ trang 1) */}
              {isFirstPage && (
                <>
                  <div className="grid grid-cols-12 gap-2 items-start mb-3">
                    {/* Ô trái: Cơ quan chủ quản, Cơ quan ban hành, Số ký hiệu */}
                    <div className="col-span-5 text-center space-y-0.5">
                      {draft?.coQuanChuQuan && (
                        <div
                          data-zone="1"
                          className={`uppercase text-[10px] leading-tight px-1 ${zoneClass([1])}`}
                        >
                          {draft.coQuanChuQuan}
                        </div>
                      )}
                      <div
                        data-zone="2"
                        data-location-id="zone-co-quan"
                        className={`uppercase font-bold text-[10.5px] leading-tight px-1 ${zoneClass(
                          [2],
                          "zone-co-quan"
                        )}`}
                      >
                        {draft?.coQuanBanHanh || "TÊN CƠ QUAN BAN HÀNH"}
                      </div>
                      <div className="mx-auto w-2/5 border-b border-black pt-0.5" />
                      <div
                        data-zone="3"
                        data-location-id="zone-so-ky-hieu"
                        className={`text-[10.5px] pt-1 px-1 ${zoneClass(
                          [3],
                          "zone-so-ky-hieu"
                        )}`}
                      >
                        {soKyHieuDisplay}
                      </div>
                    </div>

                    {/* Ô phải: Quốc hiệu, Tiêu ngữ, Địa danh ngày */}
                    <div className="col-span-7 text-center space-y-0.5">
                      <div
                        data-zone="4"
                        className={`uppercase font-bold text-[10.5px] leading-tight px-1 ${zoneClass([
                          4,
                        ])}`}
                      >
                        CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                      </div>
                      <div
                        data-zone="4"
                        className={`font-bold text-[11px] leading-tight px-1 ${zoneClass([4])}`}
                      >
                        Độc lập - Tự do - Hạnh phúc
                      </div>
                      <div className="mx-auto w-3/5 border-b border-black pt-0.5" />
                      <div
                        data-zone="5"
                        data-location-id="zone-dia-danh"
                        className={`italic text-[11px] pt-1 px-1 ${zoneClass(
                          [5],
                          "zone-dia-danh"
                        )}`}
                      >
                        {dateDisplay}
                      </div>
                    </div>
                  </div>

                  {/* Tên loại & Trích yếu */}
                  <div className="text-center mt-2 mb-3 space-y-1">
                    {meta.showTenLoai && (
                      <div
                        data-zone="6"
                        className={`uppercase font-bold text-[12px] tracking-wide px-1 ${zoneClass([
                          6,
                        ])}`}
                      >
                        {draft?.tenLoai || meta.tenLoaiText}
                      </div>
                    )}
                    <div
                      data-zone="7"
                      data-location-id="zone-trich-yeu"
                      className={`${
                        meta.code === "CV" ? "text-[10.5px] font-normal" : "text-[11.5px] font-bold"
                      } px-2 ${zoneClass([7], "zone-trich-yeu")}`}
                    >
                      {draft?.trichYeu || "(Trích yếu nội dung văn bản)"}
                    </div>
                    {meta.trichYeuStyle === "5a" && (
                      <div className="mx-auto w-1/3 border-b border-black pt-0.5" />
                    )}
                    {meta.showKinhGui && draft?.kinhGui && (
                      <div className="text-left pl-[12%] pt-1.5 text-[11px]">
                        Kính gửi: {draft.kinhGui}
                      </div>
                    )}
                  </div>

                  {/* Căn cứ ban hành */}
                  {formattedCanCu.length > 0 && (
                    <div
                      data-zone="8"
                      className={`italic text-justify space-y-1 mb-2.5 px-1 ${zoneClass([8])}`}
                    >
                      {formattedCanCu.map((line, idx) => (
                        <p key={idx} className="indent-6">
                          {line}
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Dòng lệnh "QUYẾT ĐỊNH:" cho văn bản Quyết định (sau căn cứ, trước Điều 1) */}
                  {(meta.code === "QD" ||
                    /^QUYẾT\s+ĐỊNH$/i.test(String(draft?.tenLoai || "").trim())) &&
                    !/^QUYẾT\s+ĐỊNH\s*:?\s*$/i.test(String(blocks[0]?.text || "").trim()) && (
                      <div
                        data-zone="8"
                        data-location-id="zone-quyet-dinh-cmd"
                        className={`text-center font-bold uppercase tracking-wide text-[12px] mt-2 mb-2 px-1 ${zoneClass(
                          [8],
                          "zone-quyet-dinh-cmd"
                        )}`}
                      >
                        QUYẾT ĐỊNH:
                      </div>
                    )}
                </>
              )}

              {/* Nội dung văn bản */}
              <div data-zone="9" className={`space-y-1.5 px-1 ${zoneClass([9])}`}>
                {currentBlocks.map((block) => {
                  const locId = `block-${block.id}`;
                  const blockFlash = flashingId === locId;
                  const blockHighlightCls = blockFlash
                    ? "ring-2 ring-amber-400 bg-amber-100/80 rounded-sm px-1"
                    : "";

                  if (block.type === "table") {
                    const rows = block.rows || [];
                    return (
                      <div
                        key={block.id}
                        data-location-id={locId}
                        className={`my-1.5 overflow-x-auto ${blockHighlightCls}`}
                      >
                        <table className="w-full border-collapse border border-black text-[10.5px]">
                          <tbody>
                            {rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`border border-black px-1.5 py-0.5 ${
                                      rIdx === 0 && block.hasHeader !== false
                                        ? "font-bold text-center"
                                        : ""
                                    }`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }

                  if (block.type === "bullet") {
                    return (
                      <p
                        key={block.id}
                        data-location-id={locId}
                        className={`pl-6 text-justify ${blockHighlightCls}`}
                      >
                        - {block.text}
                      </p>
                    );
                  }

                  if (block.type === "heading") {
                    const isLevel1 = block.level === 1 || block.kind === "dieu";
                    const dieuMatch = String(block.text || "").match(/^(Điều\s+\d+\.)\s*(.*)$/i);
                    if (dieuMatch && dieuMatch[2]) {
                      return (
                        <p
                          key={block.id}
                          data-location-id={locId}
                          className={`indent-6 text-justify ${blockHighlightCls}`}
                        >
                          <strong className="font-bold">{dieuMatch[1]}</strong> {dieuMatch[2]}
                        </p>
                      );
                    }
                    return (
                      <p
                        key={block.id}
                        data-location-id={locId}
                        className={`indent-6 ${
                          isLevel1 ? "font-bold" : "text-justify"
                        } ${blockHighlightCls}`}
                      >
                        {block.text}
                      </p>
                    );
                  }

                  return (
                    <p
                      key={block.id}
                      data-location-id={locId}
                      className={`indent-6 text-justify ${blockHighlightCls}`}
                    >
                      {block.text}
                    </p>
                  );
                })}
              </div>

              {/* Khối Nơi nhận & Người ký (trang cuối) */}
              {isLastPage && (
                <div className="grid grid-cols-12 gap-2 mt-5 items-start">
                  <div
                    data-zone="13"
                    data-location-id="zone-noi-nhan"
                    className={`col-span-6 text-left px-1 ${zoneClass([13], "zone-noi-nhan")}`}
                  >
                    {(draft?.noiNhan || []).length > 0 && (
                      <>
                        <p className="font-bold italic text-[10.5px]">Nơi nhận:</p>
                        <ul className="text-[9.5px] leading-snug space-y-0.5">
                          {(draft.noiNhan || []).map((item, idx) => (
                            <li key={idx}>- {String(item).replace(/^-\s*/, "")}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>

                  <div
                    data-zone="10"
                    data-location-id="zone-nguoi-ky"
                    className={`col-span-6 text-center px-1 ${zoneClass(
                      [10, 11, 12],
                      "zone-nguoi-ky"
                    )}`}
                  >
                    {draft?.quyenHanKy && (
                      <p className="font-bold uppercase text-[11px]">{draft.quyenHanKy}</p>
                    )}
                    <p className="font-bold uppercase text-[11px]">
                      {draft?.chucVuKy || "CHỨC VỤ NGƯỜI KÝ"}
                    </p>
                    <div className="h-11" />
                    <p className="font-bold text-[11.5px]">
                      {draft?.hoTenKy || "(Họ tên người ký)"}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Chân trang thông tin cơ quan */}
            {(draft?.diaChiCoQuan || draft?.nguoiSoanSoBan) && isLastPage && (
              <div
                data-zone="14"
                className={`pt-2 border-t border-slate-200 text-[9px] italic text-slate-600 flex justify-between gap-2 px-1 ${zoneClass(
                  [14]
                )}`}
              >
                <span>{draft?.diaChiCoQuan}</span>
                <span>{draft?.nguoiSoanSoBan}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
