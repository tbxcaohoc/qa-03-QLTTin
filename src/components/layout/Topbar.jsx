import React from "react";
import { ChevronDown, LogOut, ShieldCheck } from "lucide-react";
import { CONTEXT_HIERARCHY, ROLES } from "../../mock/contextData";
import { useQemsStore } from "../../store/useQemsStore";

function BreadcrumbSelect({ label, value, options, onChange, widthClass = "max-w-[175px]" }) {
  return (
    <div className="relative inline-flex items-center shrink-0">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`appearance-none bg-transparent hover:bg-[#F5F7FA] focus:bg-[#EAF1FF]/60 text-xs font-medium text-[#1F2937] pl-2 pr-6 py-1.5 rounded-lg cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 truncate ${widthClass}`}
      >
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] pointer-events-none -ml-5" />
    </div>
  );
}

export default function Topbar() {
  const {
    educationLevelId,
    majorId,
    programId,
    standardSetId,
    setEducationLevel,
    setMajor,
    setProgram,
    setStandardSet,
    currentRole,
    setCurrentRoleById,
    openConfirm,
    addToast,
  } = useQemsStore();

  const majors = CONTEXT_HIERARCHY.majors.filter(
    (m) => m.educationLevelId === educationLevelId
  );
  const programs = CONTEXT_HIERARCHY.programs.filter((p) => p.majorId === majorId);
  const standardSets = CONTEXT_HIERARCHY.standardSets.filter((s) =>
    s.programIds.includes(programId)
  );

  const handleLogout = () => {
    openConfirm({
      title: "Đăng xuất khỏi QEMS?",
      description: `Phiên làm việc hiện tại của tài khoản ${currentRole.fullName} (${currentRole.label}) sẽ được kết thúc.`,
      confirmLabel: "Đăng xuất",
      tone: "danger",
      onConfirm: () => {
        addToast({
          type: "info",
          title: "Đã đăng xuất mô phỏng",
          message: "Bạn có thể đổi vai trò ở góc trên phải để tiếp tục kiểm thử giao diện.",
        });
      },
    });
  };

  return (
    <header className="h-14 bg-white border-b border-[#E5E9F0] px-4 flex items-center justify-between gap-4 shrink-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        {/* Brand QEMS */}
        <div className="flex items-center gap-2 shrink-0 pr-2 border-r border-[#E5E9F0]">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white font-bold text-base flex items-center justify-center select-none">
            Q
          </div>
          <span className="font-bold text-base tracking-tight text-[#1F2937] whitespace-nowrap">
            QEMS
          </span>
        </div>

        {/* Breadcrumb bộ lọc ngữ cảnh 4 cấp phụ thuộc */}
        <nav
          aria-label="Bộ lọc ngữ cảnh đào tạo"
          className="flex items-center gap-0.5 min-w-0 overflow-x-auto qems-scroll"
        >
          <BreadcrumbSelect
            label="Cấp đào tạo"
            value={educationLevelId}
            options={CONTEXT_HIERARCHY.educationLevels.map((l) => ({
              id: l.id,
              label: l.name,
            }))}
            onChange={(val) => {
              setEducationLevel(val);
              addToast({
                type: "info",
                title: "Đã đổi ngữ cảnh đào tạo",
                message: "Cây minh chứng và dữ liệu đã được cập nhật theo cấp đào tạo mới.",
              });
            }}
            widthClass="max-w-[110px]"
          />
          <span className="text-[#CBD5E1] text-xs select-none px-0.5">/</span>

          <BreadcrumbSelect
            label="Ngành đào tạo"
            value={majorId}
            options={majors.map((m) => ({ id: m.id, label: m.name }))}
            onChange={setMajor}
            widthClass="max-w-[175px]"
          />
          <span className="text-[#CBD5E1] text-xs select-none px-0.5">/</span>

          <BreadcrumbSelect
            label="Chương trình đào tạo"
            value={programId}
            options={programs.map((p) => ({ id: p.id, label: p.name }))}
            onChange={setProgram}
            widthClass="max-w-[165px]"
          />
          <span className="text-[#CBD5E1] text-xs select-none px-0.5">/</span>

          <BreadcrumbSelect
            label="Bộ tiêu chuẩn"
            value={standardSetId}
            options={standardSets.map((s) => ({ id: s.id, label: s.shortName }))}
            onChange={setStandardSet}
            widthClass="max-w-[205px]"
          />
        </nav>
      </div>

      {/* Phải: vai trò + Đăng xuất */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative inline-flex items-center">
          <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB] absolute left-2.5 pointer-events-none" />
          <select
            aria-label="Chọn vai trò người dùng"
            value={currentRole.id}
            onChange={(e) => {
              setCurrentRoleById(e.target.value);
              const next = ROLES.find((r) => r.id === e.target.value);
              addToast({
                type: "info",
                title: `Đã chuyển vai trò: ${next?.label}`,
                message: `Đang thao tác dưới tài khoản ${next?.fullName}.`,
              });
            }}
            className="appearance-none bg-[#EAF1FF] text-[#2563EB] hover:bg-[#DBEAFE] text-xs font-semibold pl-7 pr-7 py-1.5 rounded-lg cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 whitespace-nowrap"
          >
            {ROLES.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#2563EB] pointer-events-none -ml-5" />
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1F2937] bg-white border border-[#E5E9F0] rounded-lg hover:bg-[#F5F7FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5 text-[#6B7280]" />
          Đăng xuất
        </button>
      </div>
    </header>
  );
}
