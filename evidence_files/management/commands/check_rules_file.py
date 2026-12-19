from django.core.management.base import BaseCommand, CommandError

from evidence_files.nd30.loader import RuleSetError, load_rules


class Command(BaseCommand):
    help = "Kiểm tra tính hợp lệ của tệp quy tắc thể thức Nghị định 30/2020/NĐ-CP theo schema.json."

    def add_arguments(self, parser):
        parser.add_argument(
            "--path",
            default=None,
            help="Đường dẫn tới tệp quy tắc JSON (mặc định: evidence_files/nd30/rules/nd30_2020.json).",
        )
        parser.add_argument(
            "--schema",
            default=None,
            help="Đường dẫn tới tệp JSON Schema (mặc định: evidence_files/nd30/rules/schema.json).",
        )

    def handle(self, *args, **options):
        try:
            ruleset = load_rules(path=options["path"], schema_path=options["schema"])
        except RuleSetError as exc:
            raise CommandError(f"Tệp quy tắc NĐ30 không hợp lệ: {exc}") from exc

        margins = ruleset.page.default_margins_mm
        self.stdout.write(
            self.style.SUCCESS(
                f"Kiểm tra thành công — Phiên bản: {ruleset.rule_set_version} | "
                f"Hiệu lực từ: {ruleset.effective_from.isoformat()} | "
                f"Khổ giấy: {ruleset.page.size} ({ruleset.page.orientation}) | "
                f"Lề mặc định (T/D/Tr/P mm): {margins.top}/{margins.bottom}/{margins.left}/{margins.right} | "
                f"Font: {ruleset.font.name} | "
                f"Thành phần: {len(ruleset.elements)} | "
                f"Loại văn bản: {len(ruleset.doc_types)} | "
                f"Tổng rule_id duy nhất: {len(ruleset.all_rule_ids())}"
            )
        )
