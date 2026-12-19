import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as nd30Api from "../api/nd30";
import SoanThaoWizard from "../components/SoanThao/nd30/SoanThaoWizard";
import StepReview from "../components/SoanThao/nd30/StepReview";
import { useAuthStore } from "../store/useAuthStore";
import { useQemsStore } from "../store/useQemsStore";
import { useSelectionStore } from "../store/useSelectionStore";

const SAMPLE_EVIDENCE = {
  id: "ev-nd30-1",
  code: "H1.01.01.01",
  title: "Quyết định ban hành tầm nhìn sứ mạng",
  criterionCode: "1.1",
  assigneeName: "Nguyễn Minh Anh",
  hasPrimaryLink: true,
  requirement: { code: "YC-1.1", description: "Yêu cầu bắt buộc", isMandatory: true },
  versions: [],
};

describe("Wizard Soạn thảo văn bản NĐ 30/2020/NĐ-CP", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    useAuthStore.getState().setRole("admin");
    useQemsStore.setState({ toasts: [], confirmDialog: null });
  });

  it("1. Chọn loại văn bản → form hiển thị đúng nhóm trường", async () => {
    const user = userEvent.setup();
    render(<SoanThaoWizard evidence={SAMPLE_EVIDENCE} />);

    // Chọn "Công văn" (CV) → có Kính gửi, không có Tên loại và không có Căn cứ
    await user.click(screen.getByTestId("doc-type-card-CV"));
    expect(screen.getByLabelText("Kính gửi")).toBeInTheDocument();
    expect(screen.queryByLabelText("Tên loại văn bản")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Thêm căn cứ/i })).not.toBeInTheDocument();

    // Quay lại Bước 1 và chọn "Quyết định" (QD) → có Tên loại và Căn cứ, không có Kính gửi
    await user.click(screen.getByRole("button", { name: /Chọn văn bản/i }));
    await user.click(screen.getByTestId("doc-type-card-QD"));
    expect(screen.getByLabelText("Tên loại văn bản")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Thêm căn cứ/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Kính gửi")).not.toBeInTheDocument();
  });

  it('2. Đổi ngày 5/3/2026 → xem trước hiển thị "ngày 05 tháng 3 năm 2026"', async () => {
    const user = userEvent.setup();
    render(<SoanThaoWizard evidence={SAMPLE_EVIDENCE} />);

    await user.click(screen.getByTestId("doc-type-card-QD"));
    const dateInput = screen.getByLabelText("Ngày ban hành");
    await user.clear(dateInput);
    await user.type(dateInput, "5/3/2026");

    const preview = screen.getByTestId("nd30-a4-preview");
    expect(within(preview).getByText(/ngày 05 tháng 3 năm 2026/i)).toBeInTheDocument();
  });

  it("3. Thêm/xóa Điều → đánh số lại đúng", async () => {
    const user = userEvent.setup();
    render(<SoanThaoWizard evidence={SAMPLE_EVIDENCE} />);

    await user.click(screen.getByTestId("doc-type-card-QD"));

    // Mặc định QD có Điều 1, Khoản 1, Điều 2, Điều 3 → xóa Điều 2 (khối index 2)
    await user.click(screen.getByRole("button", { name: "Xóa khối 3" }));

    const preview = screen.getByTestId("nd30-a4-preview");
    expect(within(preview).getByText("QUYẾT ĐỊNH:")).toBeInTheDocument();
    expect(within(preview).getByText(/^Điều 1\./)).toBeInTheDocument();
    expect(
      within(preview).getByText(
        (_, el) =>
          el?.tagName === "P" &&
          /^Điều 2\. Trưởng các đơn vị liên quan/.test(el.textContent || "")
      )
    ).toBeInTheDocument();
    expect(within(preview).queryByText(/^Điều 3\./)).not.toBeInTheDocument();

    // Thêm một Điều mới → trở thành Điều 3
    await user.click(screen.getByRole("button", { name: "Điều" }));
    expect(
      within(preview).getByText(
        (_, el) =>
          el?.tagName === "P" &&
          /^Điều 3\. Nội dung điều mới\./.test(el.textContent || "")
      )
    ).toBeInTheDocument();
  });

  it("4. Soát lỗi trả điểm 82 → gauge hiển thị loại B và danh sách lỗi", async () => {
    const user = userEvent.setup();
    const draft = nd30Api.buildDefaultDraftForDocType("QD", SAMPLE_EVIDENCE);

    const mockReport: nd30Api.Nd30FullReport = {
      rule_set_version: "ND30-2020.1",
      detected_doc_type: "QD",
      format_score: 80,
      text_score: 86,
      total_score: 82,
      score: 82,
      grade: "B",
      counts: { error: 1, warning: 2, info: 0 },
      issues: [
        {
          id: "iss-1",
          rule_id: "ND30.ELEM.04",
          category: "format",
          severity: "error",
          title: "Thiếu số văn bản hợp lệ",
          message_vi: "Số văn bản nhỏ hơn 10 phải có số 0 đứng trước.",
          location: "Đầu trang · Số, ký hiệu",
          targetLocationId: "zone-so-ky-hieu",
          found: "Số: 1/QĐ-ĐHM",
          expected: "Số: 01/QĐ-ĐHM",
          auto_fixable: true,
        },
        {
          id: "iss-2",
          rule_id: "ND30.TEXT.01",
          category: "text",
          severity: "warning",
          title: "Hai khoảng trắng liên tiếp",
          message_vi: "Không đặt hai khoảng trắng liên tiếp trong đoạn văn.",
          location: "Nội dung · Khối 1",
          targetLocationId: `block-${draft.noiDung[0].id}`,
          found: "Quy định  chung",
          expected: "Quy định chung",
          auto_fixable: true,
        },
      ],
    };

    const fullReportSpy = vi
      .spyOn(nd30Api, "runFullReport")
      .mockResolvedValue(mockReport);

    function Harness() {
      const [rep, setRep] = useState<nd30Api.Nd30FullReport | null>(null);
      return (
        <StepReview
          evidence={SAMPLE_EVIDENCE}
          draft={draft}
          report={rep}
          onReportChange={setRep}
          onDraftChange={() => {}}
          onBackCompose={() => {}}
          onNextResult={() => {}}
        />
      );
    }

    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Soát lỗi" }));

    await waitFor(() => {
      expect(fullReportSpy).toHaveBeenCalledTimes(1);
    });

    const gauge = screen.getByTestId("nd30-score-gauge");
    expect(within(gauge).getByText("82")).toBeInTheDocument();
    expect(within(gauge).getByText("Loại B")).toBeInTheDocument();
    expect(screen.getByText("ND30.ELEM.04")).toBeInTheDocument();
    expect(screen.getByText("Thiếu số văn bản hợp lệ")).toBeInTheDocument();
  });

  it('5. Bấm "Đến vị trí" → đoạn tương ứng được cuộn tới', async () => {
    const user = userEvent.setup();
    const draft = nd30Api.buildDefaultDraftForDocType("QD", SAMPLE_EVIDENCE);
    const targetBlockId = draft.noiDung[0].id;
    const scrollIntoViewMock = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

    const mockReport: nd30Api.Nd30FullReport = {
      rule_set_version: "ND30-2020.1",
      detected_doc_type: "QD",
      format_score: 90,
      text_score: 85,
      total_score: 88,
      score: 88,
      grade: "B",
      counts: { error: 0, warning: 1, info: 0 },
      issues: [
        {
          id: "iss-loc-1",
          rule_id: "ND30.ELEM.08",
          category: "format",
          severity: "warning",
          title: "Kiểm tra căn lề đoạn Điều 1",
          message_vi: "Đoạn Điều 1 cần kiểm tra thụt đầu dòng.",
          location: "Nội dung · Khối 1",
          targetLocationId: `block-${targetBlockId}`,
          found: "0 mm",
          expected: "10 mm",
          auto_fixable: false,
        },
      ],
    };

    render(
      <StepReview
        evidence={SAMPLE_EVIDENCE}
        draft={draft}
        report={mockReport}
        onReportChange={() => {}}
        onDraftChange={() => {}}
        onBackCompose={() => {}}
        onNextResult={() => {}}
      />
    );

    await user.click(screen.getByRole("button", { name: /Đến vị trí/i }));

    await waitFor(() => {
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    });
    const preview = screen.getByTestId("nd30-a4-preview");
    const targetEl = preview.querySelector(`[data-location-id="block-${targetBlockId}"]`);
    expect(targetEl).not.toBeNull();
    expect(targetEl?.className).toContain("ring-amber-400");
  });

  it('6. "Tự sửa" yêu cầu xác nhận và gọi API một lần', async () => {
    const user = userEvent.setup();
    const draft = nd30Api.buildDefaultDraftForDocType("QD", SAMPLE_EVIDENCE);

    const reportWithFixable: nd30Api.Nd30FullReport = {
      rule_set_version: "ND30-2020.1",
      detected_doc_type: "QD",
      format_score: 82,
      text_score: 80,
      total_score: 81,
      score: 81,
      grade: "B",
      counts: { error: 0, warning: 2, info: 0 },
      issues: [
        {
          id: "iss-fix-1",
          rule_id: "ND30.TEXT.01",
          category: "text",
          severity: "warning",
          title: "Khoảng trắng thừa",
          message_vi: "Loại bỏ hai khoảng trắng liên tiếp.",
          location: "Nội dung · Khối 1",
          targetLocationId: `block-${draft.noiDung[0].id}`,
          found: "Điều 1.  Ban hành",
          expected: "Điều 1. Ban hành",
          auto_fixable: true,
        },
      ],
    };

    const autoFixSpy = vi.spyOn(nd30Api, "runAutoFix").mockResolvedValue({
      newDraft: draft,
      version: { id: "ver-fix-2", versionNo: 2, fileName: "H1.01.01.01_v2.docx" },
      before_report: reportWithFixable,
      after_report: {
        ...reportWithFixable,
        score: 96,
        total_score: 96,
        grade: "A",
        counts: { error: 0, warning: 0, info: 0 },
        issues: [],
      },
      fixed_ids: ["ND30.TEXT.01"],
    });

    function Harness() {
      const [rep, setRep] = useState<nd30Api.Nd30FullReport | null>(reportWithFixable);
      return (
        <StepReview
          evidence={SAMPLE_EVIDENCE}
          draft={draft}
          report={rep}
          onReportChange={setRep}
          onDraftChange={() => {}}
          onBackCompose={() => {}}
          onNextResult={() => {}}
        />
      );
    }

    render(<Harness />);

    // Bấm nút Tự sửa -> mở hộp thoại xác nhận, chưa gọi API
    await user.click(screen.getByRole("button", { name: /Tự sửa các lỗi an toàn \(1\)/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/tạo phiên bản mới/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/không đổi nội dung chữ/i)).toBeInTheDocument();
    expect(autoFixSpy).not.toHaveBeenCalled();

    // Xác nhận -> gọi runAutoFix đúng 1 lần và hiển thị so sánh điểm trước/sau
    fireEvent.click(within(dialog).getByRole("button", { name: "Xác nhận tự sửa" }));

    await waitFor(() => {
      expect(autoFixSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId("autofix-comparison")).toHaveTextContent(/81.*96/);
  });

  it("7. parseDocumentTextToNd30Draft tách đúng thể thức Quyết định (không lặp QUYẾT ĐỊNH:)", () => {
    const rawDoc = [
      "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU",
      "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
      "Độc lập - Tự do - Hạnh phúc",
      "Số: 12/QĐ-ĐHCN",
      "TP. Hồ Chí Minh, ngày 05 tháng 3 năm 2026",
      "QUYẾT ĐỊNH",
      "Về việc thành lập Hội đồng tự đánh giá",
      "Căn cứ Luật Giáo dục đại học số 08/2012/QH13;",
      "Căn cứ Thông tư số 04/2025/TT-BGDĐT;",
      "QUYẾT ĐỊNH:",
      "Điều 1. Thành lập Hội đồng tự đánh giá chương trình đào tạo.",
      "Điều 2. Quyết định này có hiệu lực kể từ ngày ký.",
      "HIỆU TRƯỞNG",
      "PGS.TS Lê Minh Hoàng",
      "Nơi nhận:",
      "- Như Điều 2;",
      "- Lưu: VT.",
    ].join("\n");

    const parsed = nd30Api.parseDocumentTextToNd30Draft(rawDoc, {
      sourceFileName: "QD_12.docx",
      sourceVersionNo: 1,
      sourceEvidenceCode: "H1.01.01.01",
    });

    expect(parsed.docType).toBe("QD");
    expect(parsed.rebuildMode).toBe(true);
    expect(parsed.so).toBe("12");
    expect(parsed.kyHieu).toBe("QĐ-ĐHCN");
    expect(parsed.diaDanh).toBe("TP. Hồ Chí Minh");
    expect(parsed.ngayBanHanh).toBe("2026-03-05");
    expect(parsed.trichYeu).toBe("Về việc thành lập Hội đồng tự đánh giá");
    expect(parsed.canCu).toHaveLength(2);
    expect(parsed.noiDung.map((b) => b.text)).toEqual([
      "Điều 1. Thành lập Hội đồng tự đánh giá chương trình đào tạo.",
      "Điều 2. Quyết định này có hiệu lực kể từ ngày ký.",
    ]);
    expect(parsed.chucVuKy).toBe("HIỆU TRƯỞNG");
    expect(parsed.hoTenKy).toBe("PGS.TS Lê Minh Hoàng");
    expect(parsed.noiNhan).toEqual(["Như Điều 2;", "Lưu: VT."]);
  });

  it("8. Chọn văn bản từ cây thư mục mở thẳng Bước ② để điều chỉnh nội dung theo NĐ 30", async () => {
    const user = userEvent.setup();
    const evidenceWithVersion = {
      ...SAMPLE_EVIDENCE,
      versions: [
        {
          id: "ver-src-1",
          versionNo: 1,
          fileName: "QD_cap_nhat_su_mang_v1.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: 128000,
          source: "TEMPLATE",
          status: "DRAFT",
          languageCode: "vi",
          formatScore: 88,
          contentPreview:
            "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU\nSố: 09/QĐ-ĐHCN\nTP. Hồ Chí Minh, ngày 05 tháng 3 năm 2026\nQUYẾT ĐỊNH\nVề việc ban hành chuẩn đầu ra mới\nCăn cứ yêu cầu kiểm định chất lượng;\nQUYẾT ĐỊNH:\nĐiều 1. Ban hành chuẩn đầu ra cập nhật năm 2026.",
        },
      ],
    };

    const handlePickTreeVersion = ({ evidenceId, versionId }: { evidenceId: string; versionId: string }) => {
      useSelectionStore.getState().requestEditVersion(evidenceId, versionId);
    };

    useSelectionStore.setState({ pendingEditVersion: null });

    render(
      <SoanThaoWizard
        evidence={evidenceWithVersion}
        onPickTreeVersion={handlePickTreeVersion}
      />
    );

    expect(
      screen.getByText(/Chọn văn bản từ cây thư mục để điều chỉnh/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Điều chỉnh nội dung/i }));

    await waitFor(() => {
      expect(screen.getByText(/Đang điều chỉnh cập nhật:/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/QD_cap_nhat_su_mang_v1\.docx/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Trích yếu nội dung/i)).toHaveValue(
      "Về việc ban hành chuẩn đầu ra mới"
    );
    expect(screen.getByRole("button", { name: /NĐ 30:/i })).toBeInTheDocument();
  });
});
