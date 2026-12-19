import importlib
import pytest


@pytest.mark.smoke
def test_import_all_mvc_layers():
    """Smoke test xác nhận toàn bộ các tầng M / V / C và management command đều import hợp lệ."""
    mvc_modules = [
        "evidence_files",
        "evidence_files.constants",
        "evidence_files.models",
        "evidence_files.repositories",
        "evidence_files.migrations",
        "evidence_files.serializers",
        "evidence_files.controllers",
        "evidence_files.services",
        "evidence_files.management.commands.check_shared_db",
    ]
    imported = [importlib.import_module(mod_path) for mod_path in mvc_modules]
    assert len(imported) == len(mvc_modules)
    assert all(mod is not None for mod in imported)
