from django.core.management.base import BaseCommand
from evidence_files.services.edit_session_service import (
    SESSION_TTL_MINUTES,
    expire_stale_sessions,
)


class Command(BaseCommand):
    help = "Chuyển các doc_edit_session OPENED quá hạn heartbeat sang ABORTED (chỉ UPDATE, không xóa)."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--ttl-minutes",
            type=int,
            default=SESSION_TTL_MINUTES,
            help=f"Ngưỡng hết hạn heartbeat theo phút (mặc định {SESSION_TTL_MINUTES}).",
        )

    def handle(self, *args, **options) -> None:
        ttl_minutes = options["ttl_minutes"]
        count = expire_stale_sessions(ttl_minutes=ttl_minutes)
        self.stdout.write(
            self.style.SUCCESS(
                f"Đã chuyển {count} phiên doc_edit_session quá hạn (> {ttl_minutes} phút) sang ABORTED."
            )
        )
