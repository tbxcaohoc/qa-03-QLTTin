import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as evidenceService from "../api/evidenceService";
import ConfirmModal from "../components/common/ConfirmModal";
import EvidenceTree from "../components/EvidenceTree/EvidenceTree";
import ApprovalLogTable from "../components/PheDuyet/ApprovalLogTable";
import EvidenceHeader from "../components/SoanThao/EvidenceHeader";
import UploadExternal from "../components/SoanThao/UploadExternal";
import VersionHistory from "../components/SoanThao/VersionHistory";
import ContextBreadcrumb from "../components/Topbar/ContextBreadcrumb";
import { useAuthStore } from "../store/useAuthStore";
import { useContextStore } from "../store/useContextStore";
import { useQemsStore } from "../store/useQemsStore";
import { useSelectionStore } from "../store/useSelectionStore";

const SAMPLE_TREE: evidenceService.StandardTreeNode[] = [
  {
    id: "std-H-1",
    code: "TC 1",
    name: "Tầm nhìn, sứ mạng và văn hóa",
    criteria: [
      {
        id: "crit-H-1-1",
        code: "1.1",
        name: "Tuyên bố tầm nhìn và sứ mạng",
        evidences: [
          {
            id: "ev-1",
            code: "H1.01.01.01",
            title: "Quyết định ban hành tầm nhìn sứ mạng",
            status: "APPROVED",
            assignee_name: "Nguyễn Minh Anh",
          },
          {
            id: "ev-2",
            code: "H1.01.01.02",
            title: "Biên bản lấy ý kiến các bên liên quan",
            status: "DRAFT",
            assignee_name: "Trần Quốc Bảo",
          },
        ],
      },
    ],
  },
  {
    id: "std-H-2",
    code: "TC 2",
    name: "Quản trị và quản lý",
    criteria: [
      {
        id: "crit-H-2-1",
        code: "2.1",
        name: "Cấu trúc tổ chức và phân công",
        evidences: [
          {
            id: "ev-4",
            code: "H2.02.01.01",
            title: "Đề án cơ cấu tổ chức Khoa CNTT",
            status: "REJECTED",
            assignee_name: "Phạm Thị Thu Hà",
          },
        ],
      },
    ],
  },
];

const noop = () => {};

describe("QEMS v7 — Bộ kiểm thử module quản lý minh chứng", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setRole("admin");
    useContextStore.setState({
      educationLevelId: "edu-dh",
      majorId: "maj-cntt",
      programId: "prg-cntt-ud",
      standardSetId: "ssv-moet-2025",
    });
    useSelectionStore.setState({
      selectedEvidenceId: "ev-1",
      selectedVersionId: null,
      pendingPreviewVersionId: null,
      expandedStandards: { "std-H-1": true, "std-H-2": true },
      expandedCriteria: { "crit-H-1-1": true, "crit-H-2-1": true },
      expandedEvidences: {},
      statusFilter: "ALL",
      searchInput: "",
    });
    useQemsStore.setState({
      confirmDialog: null,
      toasts: [],
    });
  });

  it("1. Cây minh chứng lọc theo trạng thái và tìm kiếm từ khóa", async () => {
    const user = userEvent.setup();
    vi.spyOn(evidenceService, "fetchEvidenceTree").mockResolvedValue(SAMPLE_TREE);

    render(
      <MemoryRouter>
        <EvidenceTree searchInputRef={null} onToggle={noop} onCloseDrawer={noop} />
      </MemoryRouter>
    );

    expect(await screen.findByText("H1.01.01.01")).toBeInTheDocument();
    expect(screen.getByText("H2.02.01.01")).toBeInTheDocument();

    // Lọc theo chip "Đã duyệt" (APPROVED)
    await user.click(screen.getByRole("button", { name: "Đã duyệt" }));
    expect(screen.getByText("H1.01.01.01")).toBeInTheDocument();
    expect(screen.queryByText("H1.01.01.02")).not.toBeInTheDocument();
    expect(screen.queryByText("H2.02.01.01")).not.toBeInTheDocument();

    // Trở về "Tất cả" và tìm kiếm từ khóa "H2.02" (debounce 250ms)
    await user.click(screen.getByRole("button", { name: "Tất cả" }));
    const searchInput = screen.getByLabelText("Tìm nhanh mã hoặc tên minh chứng");
    await user.type(searchInput, "H2.02");

    await waitFor(
      () => {
        expect(screen.getByText("Đề án cơ cấu tổ chức Khoa CNTT")).toBeInTheDocument();
        expect(
          screen.queryByText("Quyết định ban hành tầm nhìn sứ mạng")
        ).not.toBeInTheDocument();
      },
      { timeout: 1500 }
    );
  });

  it("2. Nút Gửi duyệt bị vô hiệu khi thiếu liên kết chính (is_primary)", () => {
    const baseEvidence = {
      id: "ev-8",
      code: "H8.08.01.01",
      title: "Báo cáo tổng kết bảo đảm chất lượng",
      status: "DRAFT" as const,
      assigneeName: "Nguyễn Minh Anh",
      standardId: "std-H-8",
      standardCode: "TC 8",
      criterionId: "crit-H-8-1",
      criterionCode: "8.1",
      requirement: {
        code: "YC-8.1",
        description: "Yêu cầu bắt buộc",
        isMandatory: true,
      },
      hasPrimaryLink: false,
      versions: [
        {
          id: "ver-8-1",
          versionNo: 1,
          languageCode: "vi",
          status: "DRAFT" as const,
        },
      ],
    };

    const { rerender } = render(
      <MemoryRouter>
        <EvidenceHeader
          evidence={baseEvidence}
          metaDrawerOpen={false}
          onToggleMetaDrawer={noop}
          onSubmitForApproval={noop}
          onReplaceEvidence={noop}
          onDownload={noop}
          onPreviewLatest={noop}
        />
      </MemoryRouter>
    );

    const submitBtn = screen.getByRole("button", { name: /Gửi duyệt/i });
    expect(submitBtn).toBeDisabled();
    expect(
      screen.getByText(/Yêu cầu minh chứng bắt buộc chưa có liên kết chính/i)
    ).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <EvidenceHeader
          evidence={{ ...baseEvidence, hasPrimaryLink: true }}
          metaDrawerOpen={false}
          onToggleMetaDrawer={noop}
          onSubmitForApproval={noop}
          onReplaceEvidence={noop}
          onDownload={noop}
          onPreviewLatest={noop}
        />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: /Gửi duyệt/i })).toBeEnabled();
  });

  it("3. Upload ngoài báo lỗi khi chọn sai định dạng tập tin (.docm / .txt)", () => {
    const { container } = render(
      <UploadExternal
        evidence={{
          id: "ev-1",
          code: "H1.01.01.01",
          versions: [],
        }}
        onUploaded={noop}
      />
    );

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).not.toBeNull();

    const macroFile = new File(["macro content"], "ho_so_macro.docm", {
      type: "application/vnd.ms-word.document.macroEnabled.12",
    });
    fireEvent.change(fileInput as HTMLInputElement, {
      target: { files: [macroFile] },
    });
    expect(
      screen.getByText(/không cho phép tập tin chứa macro \(\.docm\)/i)
    ).toBeInTheDocument();

    const textFile = new File(["plain text"], "ghi_chu.txt", {
      type: "text/plain",
    });
    fireEvent.change(fileInput as HTMLInputElement, {
      target: { files: [textFile] },
    });
    expect(
      screen.getByText(
        /Định dạng "ghi_chu\.txt" không hợp lệ\. Chỉ chấp nhận tệp \.docx hoặc \.pdf\./i
      )
    ).toBeInTheDocument();
  });

  it("4. Bảng lịch sử phiên bản sắp xếp giảm dần mặc định và đảo chiều khi bấm cột Phiên bản", async () => {
    const user = userEvent.setup();
    const unsortedVersions = [
      {
        id: "v-1",
        versionNo: 1,
        languageCode: "vi",
        source: "TEMPLATE",
        fileName: "H1_v1.docx",
        sizeBytes: 102400,
        status: "SUPERSEDED" as const,
        createdBy: "Nguyễn Minh Anh",
        createdAt: "2026-12-10T08:00:00+07:00",
      },
      {
        id: "v-3",
        versionNo: 3,
        languageCode: "vi",
        source: "EDITOR",
        fileName: "H1_v3.docx",
        sizeBytes: 142400,
        status: "APPROVED" as const,
        createdBy: "Nguyễn Minh Anh",
        createdAt: "2026-12-16T09:00:00+07:00",
      },
      {
        id: "v-2",
        versionNo: 2,
        languageCode: "vi",
        source: "UPLOAD",
        fileName: "H1_v2.docx",
        sizeBytes: 122400,
        status: "DRAFT" as const,
        createdBy: "Trần Quốc Bảo",
        createdAt: "2026-12-12T10:00:00+07:00",
      },
    ];

    render(
      <VersionHistory
        evidence={{
          id: "ev-1",
          code: "H1.01.01.01",
          currentVersionId: "v-3",
          versions: unsortedVersions,
        }}
        onPreview={noop}
        onDownload={noop}
        onRestored={noop}
        onSwitchToTemplate={noop}
      />
    );

    const getRenderedVersionOrder = () => {
      const tbody = screen.getAllByRole("rowgroup")[1];
      return within(tbody)
        .getAllByRole("row")
        .map((row) => row.textContent?.match(/v\d+/)?.[0]);
    };

    expect(getRenderedVersionOrder()).toEqual(["v3", "v2", "v1"]);

    await user.click(screen.getByRole("button", { name: "Sắp xếp theo số phiên bản" }));
    expect(getRenderedVersionOrder()).toEqual(["v1", "v2", "v3"]);
  });

  it("5. Modal Trả lại bắt buộc nhập lý do trước khi gửi", async () => {
    const user = userEvent.setup();
    vi.spyOn(evidenceService, "fetchEvidences").mockResolvedValue([
      {
        id: "ev-sub",
        code: "H1.01.01.02",
        title: "Biên bản lấy ý kiến các bên liên quan",
        criterionCode: "1.1",
        assigneeName: "Trần Quốc Bảo",
        status: "SUBMITTED",
        submittedAt: "2026-12-16T16:45:00+07:00",
        updatedAt: "2026-12-16T16:45:00+07:00",
        approvalEventId: "ae-sub-1",
        versions: [
          {
            id: "ver-sub-1",
            versionNo: 1,
            languageCode: "vi",
            status: "SUBMITTED",
            source: "TEMPLATE",
            fileName: "H1.01.01.02_v1.docx",
            sizeBytes: 120000,
            sha256: "abc123",
            createdBy: "Trần Quốc Bảo",
            createdAt: "2026-12-16T16:45:00+07:00",
          },
        ],
      },
    ]);
    const rejectSpy = vi
      .spyOn(evidenceService, "rejectEvidence")
      .mockResolvedValue({ ok: true });

    render(
      <>
        <ApprovalLogTable />
        <ConfirmModal />
      </>
    );

    expect(await screen.findByText("H1.01.01.02")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Trả lại/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Trả lại hồ sơ H1.01.01.02?")).toBeInTheDocument();

    // Bấm xác nhận khi để trống lý do -> hiện lỗi, không gọi API
    await user.click(within(dialog).getByRole("button", { name: "Xác nhận trả lại" }));
    expect(
      within(dialog).getByText("Bắt buộc nhập lý do trước khi trả lại hồ sơ.")
    ).toBeInTheDocument();
    expect(rejectSpy).not.toHaveBeenCalled();

    // Nhập lý do hợp lệ và xác nhận -> gọi rejectEvidence với lý do
    const textarea = within(dialog).getByRole("textbox");
    await user.type(textarea, "Thiếu chữ ký xác nhận ở trang cuối");
    await user.click(within(dialog).getByRole("button", { name: "Xác nhận trả lại" }));

    await waitFor(() => {
      expect(rejectSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          evidenceId: "ev-sub",
          approvalEventId: "ae-sub-1",
          versionId: "ver-sub-1",
          reason: "Thiếu chữ ký xác nhận ở trang cuối",
        })
      );
    });
  });

  it("6. Đổi bộ lọc ngữ cảnh tự động nạp lại dữ liệu cây minh chứng", async () => {
    const user = userEvent.setup();
    const fetchTreeSpy = vi
      .spyOn(evidenceService, "fetchEvidenceTree")
      .mockImplementation(async (params) => {
        if (params?.standardSetId === "ssv-aun-v4") {
          return [
            {
              id: "std-A-1",
              code: "AUN 1",
              name: "Expected Learning Outcomes",
              criteria: [
                {
                  id: "crit-A-1-1",
                  code: "1.1",
                  name: "Formulation of ELOs",
                  evidences: [
                    {
                      id: "ev-aun-1",
                      code: "A1.01.01.01",
                      title: "Chuẩn đầu ra chương trình đào tạo AUN-QA",
                      status: "APPROVED",
                      assignee_name: "Nguyễn Minh Anh",
                    },
                  ],
                },
              ],
            },
          ];
        }
        return SAMPLE_TREE;
      });

    render(
      <MemoryRouter>
        <ContextBreadcrumb />
        <EvidenceTree searchInputRef={null} onToggle={noop} onCloseDrawer={noop} />
      </MemoryRouter>
    );

    expect(await screen.findByText("H1.01.01.01")).toBeInTheDocument();
    expect(fetchTreeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        standardSetId: "ssv-moet-2025",
        programId: "prg-cntt-ud",
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    const standardSelect = screen.getByLabelText("Bộ tiêu chuẩn");
    await user.selectOptions(standardSelect, "ssv-aun-v4");

    await waitFor(() => {
      expect(fetchTreeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          standardSetId: "ssv-aun-v4",
          programId: "prg-cntt-ud",
        }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
    expect(await screen.findByText("A1.01.01.01")).toBeInTheDocument();
  });

  it("7. Cây minh chứng hiển thị tệp tải lên cấp 4, tìm kiếm theo tên tệp và mở xem trước khi nhấn", async () => {
    const user = userEvent.setup();
    const treeWithUploadedFile = [
      {
        id: "std-H-1",
        code: "TC 1",
        name: "Tầm nhìn, sứ mạng và văn hóa",
        criteria: [
          {
            id: "crit-H-1-1",
            code: "1.1",
            name: "Tuyên bố tầm nhìn và sứ mạng",
            evidences: [
              {
                id: "ev-1",
                code: "H1.01.01.01",
                title: "Quyết định ban hành tầm nhìn sứ mạng",
                status: "DRAFT",
                assignee_name: "Nguyễn Minh Anh",
                fileCount: 1,
                uploadedCount: 1,
                hasUploaded: true,
                versions: [
                  {
                    id: "ver-up-1",
                    versionNo: 2,
                    fileName: "Minh_chung_scan_dau_do.pdf",
                    mimeType: "application/pdf",
                    sizeBytes: 512000,
                    source: "UPLOAD",
                    status: "DRAFT",
                    languageCode: "vi",
                    createdBy: "Nguyễn Minh Anh",
                    isUploadedBinary: true,
                  },
                ],
              },
            ],
          },
        ],
      },
    ];
    vi.spyOn(evidenceService, "fetchEvidenceTree").mockResolvedValue(
      treeWithUploadedFile as evidenceService.StandardTreeNode[]
    );

    render(
      <MemoryRouter>
        <EvidenceTree searchInputRef={null} onToggle={noop} onCloseDrawer={noop} />
      </MemoryRouter>
    );

    expect(await screen.findByText("H1.01.01.01")).toBeInTheDocument();
    // Mặc định nhánh tệp đang đóng -> chưa hiển thị tên tệp
    expect(screen.queryByText("Minh_chung_scan_dau_do.pdf")).not.toBeInTheDocument();

    // Bấm nút mở rộng tệp của H1.01.01.01
    await user.click(screen.getByRole("button", { name: /Mở rộng tệp của H1\.01\.01\.01/i }));
    const fileItem = await screen.findByText("Minh_chung_scan_dau_do.pdf");
    expect(fileItem).toBeInTheDocument();

    // Bấm trực tiếp vào tệp -> đặt selectedVersionId và pendingPreviewVersionId
    await user.click(fileItem);
    expect(useSelectionStore.getState().selectedVersionId).toBe("ver-up-1");
    expect(useSelectionStore.getState().pendingPreviewVersionId).toBe("ver-up-1");

    // Đóng nhánh rồi tìm kiếm theo tên tệp -> tự động mở nhánh cha và tô sáng tệp
    useSelectionStore.setState({ expandedEvidences: {} });
    const searchInput = screen.getByLabelText("Tìm nhanh mã hoặc tên minh chứng");
    await user.type(searchInput, "dau_do");
    await waitFor(
      () => {
        expect(screen.getByText("dau_do")).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
  });

  it("8. UploadExternal tải tệp hợp lệ và tự động mở nhánh trên cây thư mục", async () => {
    const user = userEvent.setup();
    const onUploaded = vi.fn();
    vi.spyOn(evidenceService, "uploadExternalFile").mockResolvedValue({
      evidence: undefined,
      version: {
        id: "ver-new-up-9",
        versionNo: 3,
        fileName: "Quyet_dinh_2026.pdf",
        mimeType: "application/pdf",
        sizeBytes: 20480,
        source: "UPLOAD",
        status: "DRAFT",
        languageCode: "vi",
        sha256: "deadbeef",
        createdBy: "Quản trị viên",
        createdAt: "2026-12-18T08:00:00Z",
      },
      duplicateOfVersionNo: null,
      standardId: "std-H-1",
      criterionId: "crit-H-1-1",
    } as never);

    const { container } = render(
      <UploadExternal
        evidence={{
          id: "ev-1",
          code: "H1.01.01.01",
          standardId: "std-H-1",
          criterionId: "crit-H-1-1",
          versions: [],
        }}
        onUploaded={onUploaded}
      />
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const validPdf = new File(["%PDF-1.4 demo"], "Quyet_dinh_2026.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [validPdf] } });

    await user.click(screen.getByRole("button", { name: /^Tải lên$/i }));

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledTimes(1);
    });
    expect(useSelectionStore.getState().expandedEvidences["ev-1"]).toBe(true);
    expect(useSelectionStore.getState().selectedVersionId).toBe("ver-new-up-9");
    expect(screen.getAllByText(/Quyet_dinh_2026\.pdf/i).length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole("button", { name: /Hiện trên cây thư mục/i })
    ).toBeInTheDocument();
  });
});
