"""Structure, migration, OpenAPI, and secret-hygiene verification tests."""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestProjectHandoverStructure(unittest.TestCase):
    def test_required_layout_exists(self):
        required = [
            "app/__init__.py",
            "app/main.py",
            "app/config.py",
            "app/db.py",
            "app/routers",
            "app/services",
            "db/migrations/001_init.sql",
            "db/migrations/002_soan_thao_patch.sql",
            "db/seed.sql",
            "docs/openapi.json",
            "tests",
            "requirements.in",
            "requirements.txt",
            ".env.example",
            ".gitignore",
            "README.md",
            "install.cmd",
            "run.cmd",
        ]
        for rel in required:
            self.assertTrue((ROOT / rel).exists(), f"Missing required path: {rel}")

    def test_openapi_json_is_valid(self):
        data = json.loads((ROOT / "docs" / "openapi.json").read_text(encoding="utf-8"))
        self.assertTrue(str(data.get("openapi", "")).startswith("3."))
        self.assertIn("/health", data.get("paths", {}))
        self.assertIn("/api/physical-storage/status", data.get("paths", {}))

    def test_migrations_have_no_seed_inserts(self):
        m1 = (ROOT / "db" / "migrations" / "001_init.sql").read_text(encoding="utf-8")
        m2 = (ROOT / "db" / "migrations" / "002_soan_thao_patch.sql").read_text(encoding="utf-8")
        seed = (ROOT / "db" / "seed.sql").read_text(encoding="utf-8")
        self.assertNotIn("\nINSERT INTO ", m1)
        self.assertNotIn("\nINSERT INTO ", m2)
        self.assertIn("INSERT INTO ", seed)
        self.assertIn("CREATE TABLE ", m1)
        self.assertIn("evidence_draft", m2)

    def test_cmd_scripts_have_no_hardcoded_password(self):
        for name in ("install.cmd", "run.cmd"):
            content = (ROOT / name).read_text(encoding="utf-8").lower()
            self.assertNotIn("pgpassword=", content, f"Hardcoded PGPASSWORD found in {name}")
            self.assertNotIn("password=", content, f"Hardcoded password found in {name}")

    def test_app_modules_importable(self):
        import sys

        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import app.config  # noqa: F401
        import app.db  # noqa: F401
        import app.main  # noqa: F401
        from app.services.nd30_service import load_nd30_rules_summary

        summary = load_nd30_rules_summary()
        self.assertTrue(summary.get("available"))


class TestDataConventions81(unittest.TestCase):
    def test_conventions_doc_and_versioning_files_exist(self):
        for rel in (
            "docs/QUY_UOC_DU_LIEU.md",
            "db/migrations/003_schema_migrations_and_utc.sql",
            "db/verify_data_conventions.sql",
        ):
            self.assertTrue((ROOT / rel).exists(), f"Missing convention file: {rel}")

    def test_sql_has_no_destructive_or_cross_schema_grants(self):
        import re

        sql_paths = [
            *sorted((ROOT / "db").rglob("*.sql")),
            *sorted((ROOT / "docs" / "db").rglob("*.sql")),
        ]
        banned = re.compile(
            r"\b(DROP\s+DATABASE|DROP\s+SCHEMA|DROP\s+TABLE|TRUNCATE\b|GRANT\s+|ALTER\s+DEFAULT\s+PRIVILEGES)",
            re.IGNORECASE,
        )
        for path in sql_paths:
            for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if line.strip().startswith("--"):
                    continue
                self.assertIsNone(
                    banned.search(line),
                    f"Disallowed SQL statement in {path.relative_to(ROOT)}:{lineno}: {line.strip()}",
                )

    def test_sql_enforces_utc_and_timestamptz(self):
        import re

        managed_sql = [
            ROOT / "db" / "migrations" / "001_init.sql",
            ROOT / "db" / "migrations" / "002_soan_thao_patch.sql",
            ROOT / "db" / "migrations" / "003_schema_migrations_and_utc.sql",
            ROOT / "db" / "seed.sql",
            ROOT / "docs" / "db" / "QEMS_SOAN_THAO_FULL_POSTGRES.sql",
            ROOT / "docs" / "db" / "THUCTAPNGANH_soan_thao_patch.sql",
        ]
        for path in managed_sql:
            text = path.read_text(encoding="utf-8")
            self.assertIn("SET TIME ZONE 'UTC';", text, f"Missing UTC timezone in {path.relative_to(ROOT)}")
            self.assertIsNone(
                re.search(r"timestamp\s+without\s+time\s+zone", text, re.IGNORECASE),
                f"Found timestamp without time zone in {path.relative_to(ROOT)}",
            )

    def test_sql_identifiers_are_lowercase_snake_case(self):
        import re

        snake_re = re.compile(r"^[a-z][a-z0-9_]*$")
        for path in sorted((ROOT / "db" / "migrations").glob("*.sql")):
            text = path.read_text(encoding="utf-8")
            for m in re.finditer(
                r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?(\"?[a-zA-Z0-9_]+\"?)\s*\((.*?)\n\);",
                text,
                re.IGNORECASE | re.DOTALL,
            ):
                table = m.group(1).strip('"')
                self.assertRegex(table, snake_re, f"Non-snake_case table: {table}")
                for raw in m.group(2).splitlines():
                    line = raw.strip().rstrip(",")
                    if not line or line.startswith("--"):
                        continue
                    if line.upper().startswith(("CONSTRAINT ", "PRIMARY KEY", "FOREIGN KEY", "UNIQUE", "CHECK", "EXCLUDE")):
                        continue
                    col = line.split()[0].strip('"')
                    self.assertRegex(col, snake_re, f"Non-snake_case column: {table}.{col}")

    def test_verify_sql_is_read_only(self):
        import re

        text = (ROOT / "db" / "verify_data_conventions.sql").read_text(encoding="utf-8")
        write_re = re.compile(r"\b(INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|ALTER\s+TABLE|CREATE\s+TABLE|DROP\s+)", re.IGNORECASE)
        for lineno, line in enumerate(text.splitlines(), 1):
            if line.strip().startswith("--"):
                continue
            self.assertIsNone(write_re.search(line), f"Non-read-only SQL at line {lineno}: {line.strip()}")

    def test_ui_date_formatters_use_vietnam_timezone(self):
        import re

        pattern = re.compile(r"Intl\.DateTimeFormat|toLocale(?:Date|Time)?String")
        for path in sorted((ROOT / "src").rglob("*")):
            if path.suffix not in {".js", ".jsx", ".ts", ".tsx"}:
                continue
            text = path.read_text(encoding="utf-8")
            if pattern.search(text):
                self.assertIn(
                    "Asia/Ho_Chi_Minh",
                    text,
                    f"Date/time formatting without Asia/Ho_Chi_Minh in {path.relative_to(ROOT)}",
                )


if __name__ == "__main__":
    unittest.main()
