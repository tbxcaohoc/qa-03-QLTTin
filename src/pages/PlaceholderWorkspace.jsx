import React from "react";
import { useNavigate } from "react-router-dom";
import { Construction, FileEdit } from "lucide-react";

export default function PlaceholderWorkspace({ title }) {
  const navigate = useNavigate();

  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-6">
      <div className="w-14 h-14 rounded-2xl bg-[#EAF1FF] text-[#2563EB] flex items-center justify-center mb-4">
        <Construction className="w-7 h-7" />
      </div>
      <h2 className="text-base font-bold text-[#1F2937]">{title}</h2>
      <p className="text-sm text-[#6B7280] mt-1.5 max-w-md">
        Phân hệ <strong className="text-[#1F2937]">{title}</strong> hiện{" "}
        <span className="font-semibold text-[#2563EB]">Đang phát triển</span>. Bạn có thể
        tiếp tục sử dụng phân hệ Soạn thảo hoặc Phê duyệt &amp; Log ngay bên dưới.
      </p>
      <button
        type="button"
        onClick={() => navigate("/soan-thao")}
        className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] transition-colors"
      >
        <FileEdit className="w-3.5 h-3.5" />
        Mở Soạn thảo
      </button>
    </div>
  );
}
