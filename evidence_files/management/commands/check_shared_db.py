from django.core.management.base import BaseCommand, CommandError
from django.db import OperationalError, connection

REQUIRED_SHARED_TABLES = (
    "profiles",
    "org_unit",
    "roles",
    "user_roles",
    "training_program",
    "major",
    "standard_set_version",
    "standard",
    "criterion",
    "evidence_requirement",
    "storage_location",
    "box",
    "approval_event",
    "audit_log",
)


class Command(BaseCommand):
    help = "Kiểm tra kết nối PostgreSQL dùng chung và liệt kê trạng thái các bảng phụ thuộc của evidence_files."

    def add_arguments(self, parser):
        parser.add_argument(
            "--schema",
            default="public",
            help="Tên schema PostgreSQL cần kiểm tra (mặc định: public).",
        )
        parser.add_argument(
            "--strict",
            action="store_true",
            help="Trả về mã lỗi khác 0 nếu thiếu bất kỳ bảng phụ thuộc nào.",
        )

    def handle(self, *args, **options):
        schema_name = options["schema"]
        strict = options["strict"]

        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1, current_database(), current_schema()")
                row = cursor.fetchone()
                db_name, current_schema = row[1], row[2]
        except OperationalError as exc:
            raise CommandError(f"Không thể kết nối CSDL PostgreSQL: {exc}") from exc

        self.stdout.write(
            self.style.SUCCESS(
                f"Kết nối PostgreSQL thành công — DB: {db_name} | Schema hiện tại: {current_schema} | Đang kiểm tra schema: {schema_name}"
            )
        )

        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = %s AND table_name = ANY(%s)
                """,
                [schema_name, list(REQUIRED_SHARED_TABLES)],
            )
            existing = {r[0] for r in cursor.fetchall()}

        missing = [tbl for tbl in REQUIRED_SHARED_TABLES if tbl not in existing]

        for tbl in REQUIRED_SHARED_TABLES:
            if tbl in existing:
                self.stdout.write(self.style.SUCCESS(f"  [OK]      {tbl}"))
            else:
                self.stdout.write(self.style.WARNING(f"  [MISSING] {tbl}"))

        self.stdout.write(
            f"Tổng kết: {len(existing)}/{len(REQUIRED_SHARED_TABLES)} bảng phụ thuộc đã tồn tại."
        )

        if missing:
            warning_msg = (
                f"Cảnh báo: Thiếu {len(missing)} bảng phụ thuộc ({', '.join(missing)}). "
                "Nếu chạy test local không có schema dùng chung, dùng USE_SHARED_SCHEMA=0 pytest."
            )
            self.stdout.write(self.style.WARNING(warning_msg))
            if strict:
                raise CommandError(warning_msg)
