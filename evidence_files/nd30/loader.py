from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
import json
from pathlib import Path
import re
from types import MappingProxyType
from typing import Any, Mapping, Optional, Union

DEFAULT_RULES_PATH = Path(__file__).resolve().parent / "rules" / "nd30_2020.json"
DEFAULT_SCHEMA_PATH = Path(__file__).resolve().parent / "rules" / "schema.json"


class RuleSetError(ValueError):
    """Lỗi nạp, kiểm tra JSON Schema hoặc kiểm tra ngữ nghĩa của bộ quy tắc NĐ30."""


@dataclass(frozen=True)
class RangeRule:
    min: float
    max: float
    default: float


@dataclass(frozen=True)
class MarginRuleMeta:
    rule_id: str
    description: str
    reference: str


@dataclass(frozen=True)
class MarginsConfig:
    top: tuple[float, float]
    bottom: tuple[float, float]
    left: tuple[float, float]
    right: tuple[float, float]


@dataclass(frozen=True)
class DefaultMargins:
    top: float
    bottom: float
    left: float
    right: float


@dataclass(frozen=True)
class PageRule:
    size: str
    width_mm: float
    height_mm: float
    orientation: str
    margins_mm: MarginsConfig
    default_margins_mm: DefaultMargins
    rule_id: str
    description: str
    reference: str
    margin_rules: Mapping[str, MarginRuleMeta]


@dataclass(frozen=True)
class FontRule:
    name: str
    color: str
    rule_id: str
    description: str
    reference: str


@dataclass(frozen=True)
class ElementRule:
    key: str
    size_pt: RangeRule
    bold: bool
    italic: bool
    uppercase: bool
    align: str
    space_after_pt: float
    rule_id: str
    description: str
    reference: str
    extra: Mapping[str, Any]


@dataclass(frozen=True)
class DocTypeRule:
    key: str
    code: str
    abbreviation: str
    name: str
    ten_loai_text: str
    trich_yeu_style: str
    trich_yeu_prefix: str
    required_elements: tuple[str, ...]
    optional_elements: tuple[str, ...]
    required_sections: tuple[str, ...]
    optional_sections: tuple[str, ...]
    section_labels: Mapping[str, str]
    rule_id: str
    description: str
    reference: str


@dataclass(frozen=True)
class SeverityWeights:
    error: int
    warning: int
    info: int


@dataclass(frozen=True)
class RuleSet:
    rule_set_version: str
    effective_from: date
    page: PageRule
    font: FontRule
    elements: Mapping[str, ElementRule]
    doc_types: Mapping[str, DocTypeRule]
    severity_weights: SeverityWeights
    source_path: Path
    layout: Mapping[str, Any] = field(default_factory=lambda: MappingProxyType({}))

    def all_rule_ids(self) -> tuple[str, ...]:
        ids: list[str] = [self.page.rule_id]
        for side in ("top", "bottom", "left", "right"):
            ids.append(self.page.margin_rules[side].rule_id)
        ids.append(self.font.rule_id)
        for element in self.elements.values():
            ids.append(element.rule_id)
        for doc_type in self.doc_types.values():
            ids.append(doc_type.rule_id)
        can_cu_cfg = self.layout.get("can_cu")
        if can_cu_cfg and "rule_id" in can_cu_cfg:
            ids.append(can_cu_cfg["rule_id"])
        proofread_cfg = self.layout.get("proofread")
        if proofread_cfg and "rules" in proofread_cfg:
            for rule_cfg in proofread_cfg["rules"].values():
                if "rule_id" in rule_cfg:
                    ids.append(rule_cfg["rule_id"])
        return tuple(ids)

    def get_element(self, key: str) -> ElementRule:
        if key not in self.elements:
            raise RuleSetError(f"Không tìm thấy thành phần thể thức '{key}' trong bộ quy tắc.")
        return self.elements[key]

    def get_doc_type(self, code: str) -> DocTypeRule:
        normalized = code.strip().upper()
        if normalized not in self.doc_types:
            raise RuleSetError(f"Không tìm thấy loại văn bản '{code}' trong bộ quy tắc.")
        return self.doc_types[normalized]


def _freeze_value(value: Any) -> Any:
    if isinstance(value, dict):
        return MappingProxyType({k: _freeze_value(v) for k, v in value.items()})
    if isinstance(value, list):
        return tuple(_freeze_value(item) for item in value)
    return value


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_integer(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _matches_type(value: Any, expected_type: str) -> bool:
    if expected_type == "object":
        return isinstance(value, dict)
    if expected_type == "array":
        return isinstance(value, list)
    if expected_type == "string":
        return isinstance(value, str)
    if expected_type == "boolean":
        return isinstance(value, bool)
    if expected_type == "integer":
        return _is_integer(value)
    if expected_type == "number":
        return _is_number(value)
    if expected_type == "null":
        return value is None
    return False


def _resolve_ref(ref: str, root_schema: dict[str, Any]) -> dict[str, Any]:
    if not ref.startswith("#/"):
        raise RuleSetError(f"JSON Schema không hỗ trợ $ref ngoài tài liệu: '{ref}'.")
    current: Any = root_schema
    for part in ref[2:].split("/"):
        if not isinstance(current, dict) or part not in current:
            raise RuleSetError(f"Không tìm thấy $ref '{ref}' trong schema.json.")
        current = current[part]
    if not isinstance(current, dict):
        raise RuleSetError(f"Đích của $ref '{ref}' phải là JSON object.")
    return current


def _validate_against_schema(
    data: Any,
    schema: dict[str, Any],
    root_schema: dict[str, Any],
    path: str = "$",
) -> None:
    if "$ref" in schema:
        resolved = _resolve_ref(schema["$ref"], root_schema)
        _validate_against_schema(data, resolved, root_schema, path)
        return

    expected_type = schema.get("type")
    if isinstance(expected_type, str):
        if not _matches_type(data, expected_type):
            raise RuleSetError(
                f"Lỗi schema tại '{path}': kỳ vọng kiểu '{expected_type}', nhận được '{type(data).__name__}'."
            )
    elif isinstance(expected_type, list):
        if not any(_matches_type(data, item) for item in expected_type):
            raise RuleSetError(
                f"Lỗi schema tại '{path}': kiểu '{type(data).__name__}' không nằm trong {expected_type}."
            )

    if "enum" in schema and data not in schema["enum"]:
        raise RuleSetError(
            f"Lỗi schema tại '{path}': giá trị '{data}' không thuộc danh sách hợp lệ {schema['enum']}."
        )

    if "const" in schema and data != schema["const"]:
        raise RuleSetError(
            f"Lỗi schema tại '{path}': giá trị '{data}' phải bằng '{schema['const']}'."
        )

    if isinstance(data, str):
        min_len = schema.get("minLength")
        if min_len is not None and len(data) < min_len:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': độ dài chuỗi tối thiểu là {min_len}."
            )
        pattern = schema.get("pattern")
        if pattern is not None and re.search(pattern, data) is None:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': giá trị '{data}' không khớp mẫu '{pattern}'."
            )
        if schema.get("format") == "date":
            try:
                date.fromisoformat(data)
            except ValueError as exc:
                raise RuleSetError(
                    f"Lỗi schema tại '{path}': ngày '{data}' không đúng định dạng YYYY-MM-DD."
                ) from exc

    if _is_number(data):
        minimum = schema.get("minimum")
        if minimum is not None and data < minimum:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': giá trị {data} nhỏ hơn mức tối thiểu {minimum}."
            )
        excl_min = schema.get("exclusiveMinimum")
        if excl_min is not None and data <= excl_min:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': giá trị {data} phải lớn hơn {excl_min}."
            )
        maximum = schema.get("maximum")
        if maximum is not None and data > maximum:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': giá trị {data} vượt mức tối đa {maximum}."
            )

    if isinstance(data, list):
        min_items = schema.get("minItems")
        if min_items is not None and len(data) < min_items:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': danh sách phải có ít nhất {min_items} phần tử."
            )
        max_items = schema.get("maxItems")
        if max_items is not None and len(data) > max_items:
            raise RuleSetError(
                f"Lỗi schema tại '{path}': danh sách chỉ được tối đa {max_items} phần tử."
            )
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for idx, item in enumerate(data):
                _validate_against_schema(item, item_schema, root_schema, f"{path}[{idx}]")

    if isinstance(data, dict):
        required = schema.get("required", [])
        for key in required:
            if key not in data:
                raise RuleSetError(f"Lỗi schema tại '{path}': thiếu trường bắt buộc '{key}'.")

        properties = schema.get("properties", {})
        additional = schema.get("additionalProperties", True)
        for key, value in data.items():
            child_path = f"{path}.{key}"
            if key in properties:
                _validate_against_schema(value, properties[key], root_schema, child_path)
            elif additional is False:
                raise RuleSetError(
                    f"Lỗi schema tại '{child_path}': trường '{key}' không được phép khai báo."
                )
            elif isinstance(additional, dict):
                _validate_against_schema(value, additional, root_schema, child_path)


def _read_json_file(file_path: Path, label: str) -> dict[str, Any]:
    if not file_path.is_file():
        raise RuleSetError(f"Không tìm thấy tệp {label}: '{file_path}'.")
    try:
        raw_text = file_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise RuleSetError(f"Không thể đọc tệp {label} '{file_path}': {exc}") from exc

    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise RuleSetError(
            f"Tệp {label} '{file_path}' không phải JSON hợp lệ (dòng {exc.lineno}, cột {exc.colno}): {exc.msg}."
        ) from exc

    if not isinstance(parsed, dict):
        raise RuleSetError(f"Nội dung gốc của tệp {label} '{file_path}' phải là JSON object.")
    return parsed


def _parse_range_rule(raw: dict[str, Any], path: str) -> RangeRule:
    min_val = float(raw["min"])
    max_val = float(raw["max"])
    default_val = float(raw["default"])
    if min_val > max_val:
        raise RuleSetError(f"Khoảng giá trị không hợp lệ tại '{path}': min ({min_val}) > max ({max_val}).")
    if not (min_val <= default_val <= max_val):
        raise RuleSetError(
            f"Giá trị mặc định tại '{path}' ({default_val}) phải nằm trong [{min_val}, {max_val}]."
        )
    return RangeRule(min=min_val, max=max_val, default=default_val)


def _validate_and_build_ruleset(raw: dict[str, Any], source_path: Path) -> RuleSet:
    effective_from = date.fromisoformat(raw["effective_from"])

    page_raw = raw["page"]
    margins_raw = page_raw["margins_mm"]
    defaults_raw = page_raw["default_margins_mm"]
    margin_rules_raw = page_raw["margin_rules"]

    for side in ("top", "bottom", "left", "right"):
        low, high = float(margins_raw[side][0]), float(margins_raw[side][1])
        default_side = float(defaults_raw[side])
        if low > high:
            raise RuleSetError(
                f"Khoảng lề '{side}' không hợp lệ: [{low}, {high}]."
            )
        if not (low <= default_side <= high):
            raise RuleSetError(
                f"Lề mặc định '{side}' ({default_side} mm) phải nằm trong khoảng [{low}, {high}] mm."
            )

    margin_rules = MappingProxyType(
        {
            side: MarginRuleMeta(
                rule_id=margin_rules_raw[side]["rule_id"],
                description=margin_rules_raw[side]["description"],
                reference=margin_rules_raw[side]["reference"],
            )
            for side in ("top", "bottom", "left", "right")
        }
    )

    page = PageRule(
        size=page_raw["size"],
        width_mm=float(page_raw["width_mm"]),
        height_mm=float(page_raw["height_mm"]),
        orientation=page_raw["orientation"],
        margins_mm=MarginsConfig(
            top=(float(margins_raw["top"][0]), float(margins_raw["top"][1])),
            bottom=(float(margins_raw["bottom"][0]), float(margins_raw["bottom"][1])),
            left=(float(margins_raw["left"][0]), float(margins_raw["left"][1])),
            right=(float(margins_raw["right"][0]), float(margins_raw["right"][1])),
        ),
        default_margins_mm=DefaultMargins(
            top=float(defaults_raw["top"]),
            bottom=float(defaults_raw["bottom"]),
            left=float(defaults_raw["left"]),
            right=float(defaults_raw["right"]),
        ),
        rule_id=page_raw["rule_id"],
        description=page_raw["description"],
        reference=page_raw["reference"],
        margin_rules=margin_rules,
    )

    font_raw = raw["font"]
    font = FontRule(
        name=font_raw["name"],
        color=font_raw["color"],
        rule_id=font_raw["rule_id"],
        description=font_raw["description"],
        reference=font_raw["reference"],
    )

    known_extra_keys = (
        "default_text",
        "prefix",
        "underline_rule",
        "parent_org_bold",
        "line_spacing",
        "first_line_indent_mm",
        "position",
        "show_on_first_page",
        "variants",
        "header",
    )
    elements_dict: dict[str, ElementRule] = {}
    for elem_key, elem_raw in raw["elements"].items():
        size_rule = _parse_range_rule(elem_raw["size_pt"], f"$.elements.{elem_key}.size_pt")

        for range_field in ("line_spacing", "first_line_indent_mm"):
            if range_field in elem_raw:
                _parse_range_rule(
                    elem_raw[range_field], f"$.elements.{elem_key}.{range_field}"
                )

        if "header" in elem_raw:
            _parse_range_rule(
                elem_raw["header"]["size_pt"], f"$.elements.{elem_key}.header.size_pt"
            )

        if "variants" in elem_raw:
            for variant_key, variant_raw in elem_raw["variants"].items():
                _parse_range_rule(
                    variant_raw["size_pt"],
                    f"$.elements.{elem_key}.variants.{variant_key}.size_pt",
                )

        extra_raw = {k: elem_raw[k] for k in known_extra_keys if k in elem_raw}
        elements_dict[elem_key] = ElementRule(
            key=elem_key,
            size_pt=size_rule,
            bold=bool(elem_raw["bold"]),
            italic=bool(elem_raw["italic"]),
            uppercase=bool(elem_raw["uppercase"]),
            align=elem_raw["align"],
            space_after_pt=float(elem_raw["space_after_pt"]),
            rule_id=elem_raw["rule_id"],
            description=elem_raw["description"],
            reference=elem_raw["reference"],
            extra=_freeze_value(extra_raw),
        )

    elements = MappingProxyType(elements_dict)

    doc_types_dict: dict[str, DocTypeRule] = {}
    for doc_key, doc_raw in raw["doc_types"].items():
        if doc_raw["code"] != doc_key:
            raise RuleSetError(
                f"Loại văn bản '{doc_key}' có trường code='{doc_raw['code']}' không khớp khóa."
            )

        req_elems = tuple(doc_raw["required_elements"])
        opt_elems = tuple(doc_raw["optional_elements"])
        for elem_ref in (*req_elems, *opt_elems):
            if elem_ref not in elements:
                raise RuleSetError(
                    f"Loại văn bản '{doc_key}' tham chiếu element không tồn tại: '{elem_ref}'."
                )

        overlap_elems = set(req_elems) & set(opt_elems)
        if overlap_elems:
            raise RuleSetError(
                f"Loại văn bản '{doc_key}' có phần tử vừa bắt buộc vừa tùy chọn: {sorted(overlap_elems)}."
            )

        req_sections = tuple(doc_raw["required_sections"])
        opt_sections = tuple(doc_raw["optional_sections"])
        overlap_sections = set(req_sections) & set(opt_sections)
        if overlap_sections:
            raise RuleSetError(
                f"Loại văn bản '{doc_key}' có mục nội dung vừa bắt buộc vừa tùy chọn: {sorted(overlap_sections)}."
            )

        section_labels = doc_raw["section_labels"]
        for sec_code in (*req_sections, *opt_sections):
            if sec_code not in section_labels:
                raise RuleSetError(
                    f"Loại văn bản '{doc_key}' thiếu nhãn mô tả trong section_labels cho mục '{sec_code}'."
                )

        if doc_raw["trich_yeu_style"] == "5a":
            if "ten_loai" not in req_elems:
                raise RuleSetError(
                    f"Loại văn bản '{doc_key}' dùng trích yếu kiểu 5a nên phải bắt buộc thành phần 'ten_loai'."
                )
            if not doc_raw["ten_loai_text"].strip():
                raise RuleSetError(
                    f"Loại văn bản '{doc_key}' (kiểu 5a) phải khai báo tên loại văn bản 'ten_loai_text'."
                )
        elif doc_raw["trich_yeu_style"] == "5b":
            if "ten_loai" in req_elems:
                raise RuleSetError(
                    f"Loại văn bản '{doc_key}' dùng trích yếu kiểu 5b (Công văn) không được bắt buộc 'ten_loai'."
                )
            if not doc_raw["trich_yeu_prefix"].strip():
                raise RuleSetError(
                    f"Loại văn bản '{doc_key}' dùng trích yếu kiểu 5b phải khai báo 'trich_yeu_prefix' (ví dụ 'V/v ')."
                )

        doc_types_dict[doc_key] = DocTypeRule(
            key=doc_key,
            code=doc_raw["code"],
            abbreviation=doc_raw["abbreviation"],
            name=doc_raw["name"],
            ten_loai_text=doc_raw["ten_loai_text"],
            trich_yeu_style=doc_raw["trich_yeu_style"],
            trich_yeu_prefix=doc_raw["trich_yeu_prefix"],
            required_elements=req_elems,
            optional_elements=opt_elems,
            required_sections=req_sections,
            optional_sections=opt_sections,
            section_labels=MappingProxyType(dict(section_labels)),
            rule_id=doc_raw["rule_id"],
            description=doc_raw["description"],
            reference=doc_raw["reference"],
        )

    doc_types = MappingProxyType(doc_types_dict)

    weights_raw = raw["severity_weights"]
    severity_weights = SeverityWeights(
        error=int(weights_raw["error"]),
        warning=int(weights_raw["warning"]),
        info=int(weights_raw["info"]),
    )

    layout_raw = raw.get("layout", {})
    if layout_raw:
        if "can_cu" in layout_raw and "size_pt" in layout_raw["can_cu"]:
            _parse_range_rule(layout_raw["can_cu"]["size_pt"], "$.layout.can_cu.size_pt")
        if "kinh_gui" in layout_raw and "size_pt" in layout_raw["kinh_gui"]:
            _parse_range_rule(layout_raw["kinh_gui"]["size_pt"], "$.layout.kinh_gui.size_pt")
        if "quyen_han_ky" in layout_raw and "size_pt" in layout_raw["quyen_han_ky"]:
            _parse_range_rule(layout_raw["quyen_han_ky"]["size_pt"], "$.layout.quyen_han_ky.size_pt")
        for lvl, lvl_cfg in layout_raw.get("heading_levels", {}).items():
            _parse_range_rule(lvl_cfg["size_pt"], f"$.layout.heading_levels.{lvl}.size_pt")
        if "proofread" in layout_raw and "score_weights" in layout_raw["proofread"]:
            sw = layout_raw["proofread"]["score_weights"]
            w_sum = float(sw["format"]) + float(sw["text"])
            if abs(w_sum - 1.0) > 1e-6:
                raise RuleSetError(
                    f"Tổng trọng số điểm thể thức và văn bản trong $.layout.proofread.score_weights phải bằng 1.0 (hiện tại: {w_sum})."
                )
        if "submit_gate" in layout_raw:
            gate = layout_raw["submit_gate"]
            if gate.get("mode") not in {"warn", "block", "off"}:
                raise RuleSetError("$.layout.submit_gate.mode phải thuộc ['warn', 'block', 'off'].")
            min_score = int(gate.get("min_score", 75))
            if not (0 <= min_score <= 100):
                raise RuleSetError("$.layout.submit_gate.min_score phải nằm trong [0, 100].")
            if int(gate.get("min_reason_length", 10)) < 0:
                raise RuleSetError("$.layout.submit_gate.min_reason_length phải >= 0.")

    ruleset = RuleSet(
        rule_set_version=raw["rule_set_version"],
        effective_from=effective_from,
        page=page,
        font=font,
        elements=elements,
        doc_types=doc_types,
        severity_weights=severity_weights,
        source_path=source_path,
        layout=_freeze_value(layout_raw),
    )

    seen_ids: set[str] = set()
    duplicates: list[str] = []
    for rid in ruleset.all_rule_ids():
        if rid in seen_ids:
            duplicates.append(rid)
        seen_ids.add(rid)
    if duplicates:
        raise RuleSetError(
            f"Phát hiện rule_id bị trùng lặp trong bộ quy tắc: {sorted(set(duplicates))}."
        )

    return ruleset


def load_rules(
    path: Optional[Union[str, Path]] = None,
    *,
    schema_path: Optional[Union[str, Path]] = None,
) -> RuleSet:
    """Nạp và kiểm định tệp quy tắc thể thức Nghị định 30/2020/NĐ-CP."""
    rules_file = Path(path).resolve() if path is not None else DEFAULT_RULES_PATH
    schema_file = Path(schema_path).resolve() if schema_path is not None else DEFAULT_SCHEMA_PATH

    schema = _read_json_file(schema_file, "schema")
    raw_rules = _read_json_file(rules_file, "quy tắc NĐ30")
    _validate_against_schema(raw_rules, schema, schema, "$")
    return _validate_and_build_ruleset(raw_rules, rules_file)
