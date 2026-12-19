import React, { useEffect, useState } from "react";
import { Download, FileCheck2, Lock, ShieldCheck } from "lucide-react";
import { fetchNd30RulesConfig, isRequestCanceled } from "../api/evidenceService";
import { ErrorState, SkeletonRows } from "../components/common/ListStates";

function formatSizeRange(sizePt) {
  if (!sizePt) return "—";
  if (typeof sizePt === "number") return `${sizePt} pt`;
  const min = sizePt.min ?? "—";
  const max = sizePt.max ?? "—";
  const def = sizePt.default ?? "—";
  return min === max ? `${def} pt` : `${min}–${max} pt (mặc định ${def})`;
}

export default function Nd30RulesPage() {
  const [rules, setRules] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadRules = async (externalSignal) => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchNd30RulesConfig({ signal: externalSignal });
      if (!externalSignal?.aborted) {
        setRules(data);
      }
    } catch (err) {
      if (isRequestCanceled(err)) return;
      setError(err?.message || "Không thể tải cấu hình bộ quy tắc NĐ 30/2020.");
    } finally {
      if (!externalSignal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadRules(controller.signal);
    return () => controller.abort();
  }, []);

  const handleDownloadJson = () => {
    if (!rules) return;
    const blob = new Blob([JSON.stringify(rules, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nd30_rules_${rules.rule_set_version || "ND30-2020.1"}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading && !rules) {
    return <SkeletonRows rows={6} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => loadRules()} />;
  }

  if (!rules) return null;

  const elementEntries = Object.entries(rules.elements || {});
  const docTypeEntries = Object.entries(rules.doc_types || {});
  const proofreadEntries = Object.entries(rules.layout?.proofread?.rules || {});
  const submitGate = rules.layout?.submit_gate || {
    mode: "warn",
    min_score: 75,
    min_reason_length: 10,
  };
  const margins = rules.page?.margins_mm || {};

  return (
    <div className="space-y-5">
      {/* Đầu trang Admin - Chỉ đọc */}
      <section className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-8 h-8 rounded-lg bg-[var(--qems-accent-soft)] text-[var(--qems-accent)] flex items-center justify-center">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <h1 className="text-base font-bold text-[var(--qems-text-primary)]">
              Quy tắc thể thức văn bản (Nghị định 30/2020/NĐ-CP)
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] text-[var(--qems-text-secondary)]">
              <Lock className="w-3 h-3" />
              Chỉ Admin · Chỉ đọc
            </span>
          </div>
          <p className="text-xs text-[var(--qems-text-muted)]">
            Hiển thị bộ tham số chuẩn hóa và kiểm tra thể thức văn bản hành chính đang áp dụng trong hệ thống.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadJson}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[var(--qems-accent)] rounded-lg hover:bg-[var(--qems-accent-hover)] transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Tải JSON
        </button>
      </section>

      {/* Thẻ thông số phiên bản & hiệu lực */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-4">
          <p className="text-xs text-[var(--qems-text-muted)]">Phiên bản bộ quy tắc</p>
          <p className="text-base font-bold font-mono text-[var(--qems-accent)] mt-1">
            {rules.rule_set_version || "—"}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-4">
          <p className="text-xs text-[var(--qems-text-muted)]">Ngày hiệu lực</p>
          <p className="text-base font-bold font-mono text-[var(--qems-text-primary)] mt-1">
            {rules.effective_from || "—"}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-4">
          <p className="text-xs text-[var(--qems-text-muted)]">Cổng kiểm tra khi gửi duyệt</p>
          <p className="text-sm font-bold text-[var(--qems-text-primary)] mt-1">
            Chế độ: <span className="font-mono uppercase text-[var(--qems-accent)]">{submitGate.mode}</span>
          </p>
          <p className="text-[11px] text-[var(--qems-text-muted)] mt-0.5">
            Ngưỡng: {submitGate.min_score ?? 75} điểm · Lý do ≥ {submitGate.min_reason_length ?? 10} ký tự
          </p>
        </div>
        <div className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] p-4">
          <p className="text-xs text-[var(--qems-text-muted)]">Trang &amp; Phông chữ chuẩn</p>
          <p className="text-sm font-bold text-[var(--qems-text-primary)] mt-1">
            {rules.page?.size || "A4"} ({rules.page?.width_mm || 210}×{rules.page?.height_mm || 297} mm)
          </p>
          <p className="text-[11px] text-[var(--qems-text-muted)] mt-0.5">
            {rules.font?.name || "Times New Roman"} · Lề Trái {margins.left?.join("–") || "30–35"} mm
          </p>
        </div>
      </section>

      {/* Bảng quy tắc thành phần thể thức */}
      <section className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--qems-border)] bg-[var(--qems-bg-subtle)] flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--qems-text-primary)]">
            Bảng quy tắc thành phần thể thức ({elementEntries.length})
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--qems-text-muted)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--qems-accent)]" />
            Phụ lục I NĐ 30/2020/NĐ-CP
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--qems-bg-subtle)]/60 border-b border-[var(--qems-border)] text-[var(--qems-text-muted)]">
                <th className="py-2.5 px-3 font-semibold">Mã quy tắc</th>
                <th className="py-2.5 px-3 font-semibold">Thành phần</th>
                <th className="py-2.5 px-3 font-semibold">Cỡ chữ</th>
                <th className="py-2.5 px-3 font-semibold">Kiểu chữ</th>
                <th className="py-2.5 px-3 font-semibold">Căn lề</th>
                <th className="py-2.5 px-3 font-semibold">Mô tả quy chuẩn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--qems-border)]">
              {elementEntries.map(([key, spec]) => (
                <tr key={key} className="hover:bg-[var(--qems-bg-hover)]/50">
                  <td className="py-2.5 px-3 font-mono font-semibold text-[var(--qems-accent)] whitespace-nowrap">
                    {spec.rule_id || key}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[var(--qems-text-primary)] whitespace-nowrap">
                    {key}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[var(--qems-text-secondary)]">
                    {formatSizeRange(spec.size_pt)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-[var(--qems-text-secondary)]">
                    {[
                      spec.uppercase ? "IN HOA" : "Thường",
                      spec.bold ? "Đậm" : null,
                      spec.italic ? "Nghiêng" : "Đứng",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[var(--qems-text-secondary)] whitespace-nowrap">
                    {spec.align || "—"}
                  </td>
                  <td className="py-2.5 px-3 text-[var(--qems-text-secondary)] leading-relaxed">
                    {spec.description || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bảng loại văn bản & quy tắc soát lỗi chính tả */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--qems-border)] bg-[var(--qems-bg-subtle)]">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--qems-text-primary)]">
              Loại văn bản hỗ trợ ({docTypeEntries.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--qems-bg-subtle)]/60 border-b border-[var(--qems-border)] text-[var(--qems-text-muted)]">
                  <th className="py-2 px-3 font-semibold">Mã</th>
                  <th className="py-2 px-3 font-semibold">Ký hiệu</th>
                  <th className="py-2 px-3 font-semibold">Tên loại</th>
                  <th className="py-2 px-3 font-semibold">Trích yếu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qems-border)]">
                {docTypeEntries.map(([code, dt]) => (
                  <tr key={code} className="hover:bg-[var(--qems-bg-hover)]/50">
                    <td className="py-2 px-3 font-mono font-bold text-[var(--qems-accent)]">{dt.code || code}</td>
                    <td className="py-2 px-3 font-mono text-[var(--qems-text-secondary)]">{dt.abbreviation}</td>
                    <td className="py-2 px-3 font-medium text-[var(--qems-text-primary)]">{dt.name}</td>
                    <td className="py-2 px-3 font-mono text-[var(--qems-text-secondary)]">
                      Mục {dt.trich_yeu_style || "5a"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-[var(--qems-border)] bg-[var(--qems-bg-surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--qems-border)] bg-[var(--qems-bg-subtle)]">
            <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--qems-text-primary)]">
              Quy tắc soát lỗi văn bản ({proofreadEntries.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--qems-bg-subtle)]/60 border-b border-[var(--qems-border)] text-[var(--qems-text-muted)]">
                  <th className="py-2 px-3 font-semibold">Mã</th>
                  <th className="py-2 px-3 font-semibold">Mức độ</th>
                  <th className="py-2 px-3 font-semibold">Mô tả</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qems-border)]">
                {proofreadEntries.map(([key, pr]) => (
                  <tr key={key} className="hover:bg-[var(--qems-bg-hover)]/50">
                    <td className="py-2 px-3 font-mono font-semibold text-[var(--qems-accent)] whitespace-nowrap">
                      {pr.rule_id || key}
                    </td>
                    <td className="py-2 px-3 font-mono uppercase text-[var(--qems-text-secondary)] whitespace-nowrap">
                      {pr.severity || "warning"}
                    </td>
                    <td className="py-2 px-3 text-[var(--qems-text-secondary)]">
                      {pr.description || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
