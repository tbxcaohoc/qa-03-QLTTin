"""Physical evidence folder mirror service with safe path confinement."""

from app.config import settings


def get_physical_storage_summary() -> dict:
    root = settings.resolve_path(settings.physical_storage_root)
    if not root.exists():
        return {
            "rootDir": str(root),
            "rootFolderName": root.name,
            "totalDirs": 0,
            "totalFiles": 0,
            "totalBytes": 0,
        }
    total_dirs = 0
    total_files = 0
    total_bytes = 0
    for item in root.rglob("*"):
        if item.is_symlink():
            continue
        if item.is_dir():
            total_dirs += 1
        elif item.is_file() and not item.name.startswith("."):
            total_files += 1
            total_bytes += item.stat().st_size
    return {
        "rootDir": str(root),
        "rootFolderName": root.name,
        "totalDirs": total_dirs,
        "totalFiles": total_files,
        "totalBytes": total_bytes,
    }
