from dataclasses import FrozenInstanceError
import json
from pathlib import Path
import re

import pytest

from evidence_files.nd30.loader import DEFAULT_RULES_PATH, RuleSet, RuleSetError, load_rules

RULE_ID_PATTERN = re.compile(r"^ND30\.[A-Z0-9_]+\.[0-9]{2,}$")


def test_default_rules_load_and_validate():
    ruleset = load_rules()
    assert isinstance(ruleset, RuleSet)
    assert ruleset.rule_set_version == "ND30-2020.1"
    assert ruleset.effective_from.isoformat() == "2020-03-05"
    assert ruleset.page.size == "A4"
    assert ruleset.page.orientation == "portrait"
    assert ruleset.page.default_margins_mm.left == 30.0
    assert ruleset.font.name == "Times New Roman"
    assert ruleset.font.color == "000000"
    assert ruleset.severity_weights.error == 10
    assert set(ruleset.doc_types.keys()) == {"QD", "CV", "TB", "KH", "BC", "BB", "TTR", "HD"}
    assert ruleset.doc_types["TTR"].abbreviation == "TTr"
    assert ruleset.doc_types["CV"].trich_yeu_style == "5b"
    assert ruleset.doc_types["CV"].trich_yeu_prefix == "V/v "

    with pytest.raises(FrozenInstanceError):
        ruleset.rule_set_version = "MUTATED"  # type: ignore[misc]


def test_invalid_schema_raises_ruleset_error(tmp_path: Path):
    raw = json.loads(DEFAULT_RULES_PATH.read_text(encoding="utf-8"))
    raw["elements"]["noi_dung"]["size_pt"] = {"min": 15, "max": 14, "default": 14}
    bad_range_file = tmp_path / "bad_range.json"
    bad_range_file.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")

    with pytest.raises(RuleSetError, match="min"):
        load_rules(bad_range_file)

    raw_missing = json.loads(DEFAULT_RULES_PATH.read_text(encoding="utf-8"))
    del raw_missing["font"]
    missing_file = tmp_path / "missing_font.json"
    missing_file.write_text(json.dumps(raw_missing, ensure_ascii=False), encoding="utf-8")

    with pytest.raises(RuleSetError, match="font"):
        load_rules(missing_file)


def test_all_rule_ids_unique(tmp_path: Path):
    ruleset = load_rules()
    all_ids = ruleset.all_rule_ids()
    assert len(all_ids) >= 20
    assert len(all_ids) == len(set(all_ids))
    assert all(RULE_ID_PATTERN.match(rid) for rid in all_ids)

    raw_dup = json.loads(DEFAULT_RULES_PATH.read_text(encoding="utf-8"))
    raw_dup["elements"]["tieu_ngu"]["rule_id"] = raw_dup["elements"]["quoc_hieu"]["rule_id"]
    dup_file = tmp_path / "dup_rule_id.json"
    dup_file.write_text(json.dumps(raw_dup, ensure_ascii=False), encoding="utf-8")

    with pytest.raises(RuleSetError, match="trùng lặp"):
        load_rules(dup_file)


def test_every_doc_type_has_required_elements():
    ruleset = load_rules()
    expected_abbreviations = {
        "QD": "QĐ",
        "CV": "CV",
        "TB": "TB",
        "KH": "KH",
        "BC": "BC",
        "BB": "BB",
        "TTR": "TTr",
        "HD": "HD",
    }

    for code, abbr in expected_abbreviations.items():
        doc_type = ruleset.get_doc_type(code)
        assert doc_type.abbreviation == abbr
        assert len(doc_type.required_elements) > 0
        assert len(doc_type.required_sections) > 0
        for elem_key in (*doc_type.required_elements, *doc_type.optional_elements):
            assert elem_key in ruleset.elements

    assert {"can_cu", "cac_dieu", "noi_nhan"}.issubset(ruleset.get_doc_type("QD").required_sections)
    assert {"trich_yeu_vv", "kinh_gui", "noi_nhan"}.issubset(ruleset.get_doc_type("CV").required_sections)
    assert {"thanh_phan", "noi_dung", "ket_thuc"}.issubset(ruleset.get_doc_type("BB").required_sections)
