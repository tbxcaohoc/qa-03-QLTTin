from __future__ import annotations

from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Optional

from evidence_files.nd30.builder import DraftData, build_docx
from evidence_files.nd30.loader import RuleSet, load_rules
from evidence_files.services.storage import StorageBackend


class PdfConversionError(RuntimeError):
    """Phát sinh khi chuyển đổi DOCX sang PDF qua LibreOffice thất bại hoặc quá thời gian."""


def render_docx(
    draft: DraftData,
    *,
    rules: Optional[RuleSet] = None,
    storage: Optional[StorageBackend] = None,
) -> bytes:
    """Sinh tập tin DOCX (bytes) từ DraftData theo quy tắc NĐ 30/2020/NĐ-CP."""
    return build_docx(draft, rules=rules, storage=storage)


def render_pdf(
    docx_bytes: bytes,
    *,
    timeout_seconds: Optional[int] = None,
    rules: Optional[RuleSet] = None,
    libreoffice_bin: Optional[str] = None,
) -> bytes:
    """
    Chuyển đổi DOCX bytes sang PDF bytes bằng LibreOffice headless trong thư mục tạm riêng.
    Mọi lỗi (thiếu binary, quá timeout, exit code != 0, đầu ra rỗng) đều ném PdfConversionError
    và dọn sạch thư mục tạm.
    """
    if not docx_bytes:
        raise PdfConversionError("Nội dung DOCX đầu vào bị rỗng, không thể chuyển sang PDF.")

    active_rules = rules or load_rules()
    effective_timeout = (
        int(timeout_seconds)
        if timeout_seconds is not None
        else int(active_rules.layout["pdf_conversion"]["timeout_seconds"])
    )

    binary = libreoffice_bin or shutil.which("libreoffice") or shutil.which("soffice")
    if not binary:
        raise PdfConversionError(
            "Không tìm thấy LibreOffice ('libreoffice'/'soffice') trên máy chủ để chuyển PDF."
        )

    with tempfile.TemporaryDirectory(prefix="qems_nd30_pdf_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        user_profile_dir = tmp_dir / "lo_profile"
        user_profile_dir.mkdir(parents=True, exist_ok=True)

        input_docx = tmp_dir / "document.docx"
        input_docx.write_bytes(docx_bytes)

        try:
            subprocess.run(
                [
                    binary,
                    "--headless",
                    "--nologo",
                    "--nofirststartwizard",
                    f"-env:UserInstallation=file://{user_profile_dir}",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    str(tmp_dir),
                    str(input_docx),
                ],
                check=True,
                capture_output=True,
                text=True,
                timeout=effective_timeout,
            )
        except subprocess.TimeoutExpired as exc:
            raise PdfConversionError(
                f"Chuyển đổi PDF qua LibreOffice vượt quá thời gian giới hạn {effective_timeout}s."
            ) from exc
        except subprocess.CalledProcessError as exc:
            stderr_msg = (exc.stderr or exc.stdout or "").strip()
            raise PdfConversionError(
                f"LibreOffice trả về mã lỗi {exc.returncode} khi chuyển PDF: {stderr_msg}"
            ) from exc
        except OSError as exc:
            raise PdfConversionError(
                f"Không thể thực thi tiến trình LibreOffice '{binary}': {exc}"
            ) from exc

        output_pdf = tmp_dir / "document.pdf"
        if not output_pdf.is_file() or output_pdf.stat().st_size == 0:
            raise PdfConversionError("LibreOffice không tạo được tập tin PDF đầu ra hợp lệ.")
        return output_pdf.read_bytes()
