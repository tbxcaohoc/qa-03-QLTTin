import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as evidenceService from "../api/evidenceService";
import ConfirmModal from "../components/common/ConfirmModal";
import FormatScoreBadge from "../components/SoanThao/FormatScoreBadge";
import VersionHistory from "../components/SoanThao/VersionHistory";
import SoanThaoDichPage from "../pages/SoanThaoDichPage";
import { useAuthStore } from "../store/useAuthStore";
import { useQemsStore } from "../store/useQemsStore";
import { useSelectionStore } from "../store/useSelectionStore";

describe("NĐ 30/2020 Lifecycle Integration UI Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setRole("admin");
    useSelectionStore.setState({ selectedEvidenceId: "ev-warn-test" });
    useQemsStore.setState({ confirmDialog: null, toasts: [], dataVersion: 1 });
  });

  it("1. Hộp xác nhận gửi duyệt chế độ warn bắt buộc nhập lý do tối thiểu 10 ký tự", async () => {
    const user = userEvent.setup();
    vi.spyOn(evidenceService, "fetchNd30RulesConfig").mockResolvedValue({
      rule_set_version: "ND30-2020.1",
      effective_from: "2020-03-05",
      layout: {
        submit_gate: { mode: "warn", min_score: 75, min_reason_length: 10 },
      },
    } as any);
    vi.spyOn(evidenceService, "fetchEvidenceById").mockResolvedValue({
      id: "ev-warn-test",
      code: "H1.01.01.01",
      title: "Quyết định ban hành mục tiêu chất lượng",
      status: "DRAFT",
      assigneeName: "Nguyễn Minh Anh",
      standardId: "std-1",
      standardCode: "TC 1",
      criterionId: "crit-1",
      criterionCode: "1.1",
      hasPrimaryLink: true,
      requirement: { code: "YC-1.1", description: "Bắt buộc", isMandatory: true },
      versions: [
        {
          id: "ver-low-score",
          versionNo: 2,
          languageCode: "vi",
          status: "DRAFT",
          source: "EDITOR",
          fileName: "H1.01.01.01_v2.docx",
          sizeBytes: 120000,
          sha256: "abc123",
          createdBy: "Nguyễn Minh Anh",
          createdAt: "2026-12-17T09:00:00+07:00",
          formatScore: 68,
          formatGrade: "C",
          ruleSetVersion: "ND30-2020.1",
          formatCheck: {
            rule_set_version: "ND30-2020.1",
            total_score: 68,
            grade: "C",
            counts: { error: 1, warning: 1, info: 0 },
            issues: [
              { rule_id: "ND30.MARGIN.03", severity: "error", message: "Lề trái chưa đạt 30 mm" },
            ],
          },
        },
      ],
    } as any);

    const submitSpy = vi
      .spyOn(evidenceService, "submitForApproval")
      .mockResolvedValue({ status: "SUBMITTED" } as any);

    render(
      <MemoryRouter>
        <SoanThaoDichPage />
        <ConfirmModal />
      </MemoryRouter>
    );

    const submitBtn = await screen.findByRole("button", { name: /Gửi duyệt/i });
    await user.click(submitBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Cảnh báo thể thức trước khi gửi duyệt/i)).toBeInTheDocument();

    const textarea = within(dialog).getByRole("textbox");
    await user.type(textarea, "Ngắn");
    await user.click(within(dialog).getByRole("button", { name: "Xác nhận gửi duyệt" }));

    expect(
      within(dialog).getByText(/Lý do phải có ít nhất 10 ký tự/i)
    ).toBeInTheDocument();
    expect(submitSpy).not.toHaveBeenCalled();

    await user.clear(textarea);
    await user.type(textarea, "Bản scan gốc từ đơn vị ngoài, cần gửi duyệt kịp tiến độ");
    await user.click(within(dialog).getByRole("button", { name: "Xác nhận gửi duyệt" }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          evidenceId: "ev-warn-test",
          versionId: "ver-low-score",
          comment: "Bản scan gốc từ đơn vị ngoài, cần gửi duyệt kịp tiến độ",
        })
      );
    });
  });

  it("2. Huy hiệu điểm thể thức hiển thị đúng điểm, loại và số lỗi/cảnh báo ở bảng lịch sử", () => {
    const versionA = {
      id: "ver-a",
      versionNo: 2,
      languageCode: "vi",
      source: "TEMPLATE",
      fileName: "QD_v2.docx",
      sizeBytes: 150000,
      status: "DRAFT",
      createdBy: "Nguyễn Minh Anh",
      createdAt: "2026-12-17T10:00:00+07:00",
      formatScore: 92,
      formatGrade: "A",
      ruleSetVersion: "ND30-2020.1",
      formatCheck: {
        rule_set_version: "ND30-2020.1",
        total_score: 92,
        grade: "A",
        counts: { error: 0, warning: 2, info: 1 },
        issues: [],
      },
    };
    const versionOldRule = {
      id: "ver-old",
      versionNo: 1,
      languageCode: "vi",
      source: "UPLOAD",
      fileName: "QD_v1.docx",
      sizeBytes: 140000,
      status: "SUPERSEDED",
      createdBy: "Nguyễn Minh Anh",
      createdAt: "2026-12-10T10:00:00+07:00",
      formatScore: 64,
      formatGrade: "C",
      ruleSetVersion: "ND30-2020.0",
      formatCheck: {
        rule_set_version: "ND30-2020.0",
        total_score: 64,
        grade: "C",
        counts: { error: 2, warning: 1, info: 0 },
        issues: [],
      },
    };

    render(
      <>
        <FormatScoreBadge version={versionA} />
        <VersionHistory
          evidence={{
            id: "ev-1",
            code: "H1.01.01.01",
            currentVersionId: "ver-a",
            versions: [versionA, versionOldRule],
          }}
          activeRuleSetVersion="ND30-2020.1"
          onPreview={() => {}}
          onDownload={() => {}}
          onRestored={() => {}}
          onSwitchToTemplate={() => {}}
        />
      </>
    );

    expect(screen.getByText("92/100 · Loại A")).toBeInTheDocument();
    expect(
      screen.getAllByLabelText(
        "Thể thức NĐ 30/2020: 92/100 (Loại A) — Lỗi: 0, Cảnh báo: 2, Gợi ý: 1"
      ).length
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("64/100 · C")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Kiểm tra lại theo quy tắc mới/i })
    ).toBeInTheDocument();
  });
});
