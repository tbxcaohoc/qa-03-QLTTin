from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
from typing import BinaryIO, Optional
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError


@dataclass(frozen=True)
class StorageSaveResult:
    storage_key: str
    sha256_hash: str
    size_bytes: int


class StorageBackend(ABC):
    """Giao diện lưu trữ tập tin minh chứng (tầng C)."""

    @abstractmethod
    def save(
        self,
        content: bytes,
        ext: str,
        *,
        sha256_hash: Optional[str] = None,
    ) -> StorageSaveResult:
        raise NotImplementedError

    @abstractmethod
    def open(self, storage_key: str) -> BinaryIO:
        raise NotImplementedError

    @abstractmethod
    def delete(self, storage_key: str) -> bool:
        raise NotImplementedError


class LocalStorage(StorageBackend):
    """
    Lưu tập tin vào STORAGE_ROOT (ngoài static/public).
    Đường dẫn chuẩn: yyyy/mm/<sha256[:2]>/<sha256>_<uuid>.<ext>.
    Tuyệt đối không dùng tên file do người dùng gửi làm đường dẫn.
    """

    def __init__(self, root_dir: Optional[str] = None) -> None:
        configured = (
            root_dir
            or getattr(settings, "STORAGE_ROOT", None)
            or getattr(settings, "EVIDENCE_STORAGE_ROOT", None)
            or os.environ.get("STORAGE_ROOT", "")
        )
        if not configured:
            raise ValidationError("STORAGE_ROOT chưa được cấu hình trong biến môi trường.")
        self.root = Path(os.path.realpath(configured))
        self.root.mkdir(parents=True, exist_ok=True)

    def _allowed_extensions(self) -> set[str]:
        allowed = {"docx", "pdf"}
        allow_docm = getattr(settings, "ALLOW_DOCM", os.environ.get("ALLOW_DOCM", "0") == "1")
        if allow_docm:
            allowed.add("docm")
        return allowed

    def _max_upload_bytes(self) -> int:
        mb = int(getattr(settings, "MAX_UPLOAD_MB", os.environ.get("MAX_UPLOAD_MB", "50")))
        return mb * 1024 * 1024

    def resolve_safe_path(self, storage_key: str) -> Path:
        if not storage_key or storage_key.startswith("/") or "\\" in storage_key:
            raise ValidationError("storage_key không hợp lệ.")
        normalized = Path(os.path.realpath(self.root / storage_key))
        root_str = str(self.root)
        if not str(normalized).startswith(root_str + os.sep):
            raise ValidationError("Phát hiện đường dẫn vượt phạm vi STORAGE_ROOT.")
        return normalized

    def save(
        self,
        content: bytes,
        ext: str,
        *,
        sha256_hash: Optional[str] = None,
    ) -> StorageSaveResult:
        clean_ext = ext.lower().lstrip(".")
        if clean_ext not in self._allowed_extensions():
            raise ValidationError(f"Phần mở rộng '.{clean_ext}' không được phép tải lên.")
        size_bytes = len(content)
        if size_bytes <= 0 or size_bytes > self._max_upload_bytes():
            raise ValidationError("Kích thước tập tin không hợp lệ.")

        digest = sha256_hash or hashlib.sha256(content).hexdigest()
        now = datetime.now(timezone.utc)
        storage_key = f"{now:%Y}/{now:%m}/{digest[:2]}/{digest}_{uuid.uuid4().hex}.{clean_ext}"

        target_path = self.resolve_safe_path(storage_key)
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(content)

        return StorageSaveResult(
            storage_key=storage_key,
            sha256_hash=digest,
            size_bytes=size_bytes,
        )

    def open(self, storage_key: str) -> BinaryIO:
        target_path = self.resolve_safe_path(storage_key)
        if not target_path.is_file():
            raise FileNotFoundError(f"Không tìm thấy tập tin tại khóa lưu trữ: {storage_key}")
        return target_path.open("rb")

    def delete(self, storage_key: str) -> bool:
        target_path = self.resolve_safe_path(storage_key)
        if target_path.is_file():
            target_path.unlink()
            return True
        return False
