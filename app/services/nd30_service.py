"""ND 30/2020/ND-CP rule loader service reusing evidence_files/nd30/rules/nd30_2020.json."""

import json
from app.config import BASE_DIR


def load_nd30_rules_summary() -> dict:
    rules_path = BASE_DIR / "evidence_files" / "nd30" / "rules" / "nd30_2020.json"
    if not rules_path.is_file():
        return {"rule_set_version": "ND30-2020.1", "available": False}
    data = json.loads(rules_path.read_text(encoding="utf-8"))
    return {
        "available": True,
        "rule_set_version": data.get("rule_set_version", "ND30-2020.1"),
        "source": "evidence_files/nd30/rules/nd30_2020.json",
        "keys": sorted(list(data.keys())),
    }
