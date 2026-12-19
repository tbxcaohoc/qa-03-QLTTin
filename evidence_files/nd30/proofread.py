from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
import io
import json
from pathlib import Path
import re
from types import MappingProxyType
from typing import Any, Iterable, Mapping, Optional, Sequence, Union
import unicodedata

from docx import Document

from evidence_files.nd30.checker import (
    CheckIssue,
    CheckReport,
    _calculate_score,
    _compute_grade,
    _paragraph_is_bold,
    check_docx,
)
from evidence_files.nd30.loader import RuleSet, RuleSetError, load_rules

_MODULE_DIR = Path(__file__).resolve().parent
DEFAULT_VIET_HOA_PATH = _MODULE_DIR / "rules" / "viet_hoa.json"
DEFAULT_SYLLABLES_PATH = _MODULE_DIR / "resources" / "vi_syllables.txt"
_ROOT_SYLLABLES_PATH = _MODULE_DIR.parents[1] / "resources" / "vi_syllables.txt"

_NON_VI_PUNCT_SPACE_RE = re.compile(r"(?<!\.)[ \t\u00A0]+([,.;:?!])")
_MULTI_SPACE_RE = re.compile(r"[ \t\u00A0]{2,}")
_MISSING_AFTER_COMMA_COLON_RE = re.compile(r"([,;?!:])([^\s\"'”’)\]}\d.,;?!:/])")
_MISSING_AFTER_COLON_DIGIT_RE = re.compile(r"(?<!\d):(?=\d)")
_MISSING_AFTER_PERIOD_RE = re.compile(r"\.([A-Za-zÀ-ỹĐđ])")
_REPEATED_PUNCT_RE = re.compile(r"(?<!\.)\.\.(?!\.)|,{2,}|;{2,}|:{2,}|\?{2,}|!{2,}|[,.;:][,;:]")

_URL_OR_EMAIL_RE = re.compile(
    r"https?://\S+|www\.\S+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}"
    r"|\b[A-Za-z0-9_-]+\.(?:docx|pdf|xlsx|pptx|txt|json|csv|xml|html|py|ts|tsx|vn|com|edu|gov|org|net)\b",
    flags=re.IGNORECASE,
)
_ACRONYM_DOT_RE = re.compile(r"(?<![A-Za-zÀ-ỹĐđ])(?:[A-ZĐ]{1,4}\.){2,}[A-ZĐ]{0,4}")
_COMBINING_MARKS_RE = re.compile(r"[\u0300-\u036f]")
_NFD_WORD_RE = re.compile(r"\S*[\u0300-\u036f]\S*")

_VNI_WORD_RE = re.compile(
    r"(?<![A-Za-z0-9])"
    r"(?:[A-Za-zÀ-ỹĐđ]*[øñöïîëäåæûØÑÖÏÎËÄÅÆÛ][A-Za-zÀ-ỹĐđ]*"
    r"|[A-Za-z]*(?:[aeou][ùúûõ]|[aeo][âê]|eá|aá)[A-Za-z]*"
    r"|ñ[a-zàáảãạăâeêoôơuưiíìỉĩị]+)"
    r"(?![A-Za-z0-9])"
)
_TCVN3_WORD_RE = re.compile(
    r"(?<![A-Za-z0-9])"
    r"(?:[^\s,.;:?!()\"']*[§®«»µ¶·¸¹º¼½¾ß÷][^\s,.;:?!()\"']*"
    r"|[A-Za-z]*[a-z][ÉÒÓÔÕÖÈÊËÌÍÎÏ][A-Za-z]*)"
    r"(?![A-Za-z0-9])"
)

_ABBR_TOKEN_RE = re.compile(
    r"(?<![A-Za-zÀ-ỹĐđ0-9])[A-ZĐÂĂÊÔƠƯ]{2,}(?:[-&/][A-ZĐÂĂÊÔƠƯ0-9]{1,})*(?![A-Za-zÀ-ỹĐđ0-9])"
)
_ROMAN_NUMERAL_RE = re.compile(
    r"^M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$"
)
_EXPLAINED_IN_PARENS_RE = re.compile(
    r"(?:[A-Za-zÀ-ỹĐđ]{2,}\s+){2,}\((?:(?:viết|gọi|sau đây gọi)\s+tắt\s+(?:là\s+)?)?"
    r"([A-ZĐÂĂÊÔƠƯ]{2,}(?:[-&/][A-ZĐÂĂÊÔƠƯ0-9]{1,})*)\)"
)
_EXPLAINED_BEFORE_PARENS_RE = re.compile(
    r"\b([A-ZĐÂĂÊÔƠƯ]{2,}(?:[-&/][A-ZĐÂĂÊÔƠƯ0-9]{1,})*)\s*\((?:(?:viết|gọi)\s+tắt\s+(?:của\s+)?)?[^)]{4,}\)"
)

_INLINE_NUMERIC_DATE_RE = re.compile(r"(?<![/\d.-])(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?![/\d.-])")
_COMMA_THOUSANDS_RE = re.compile(r"\b\d{1,3}(?:,\d{3})+\b")
_UNSEPARATED_LARGE_INT_RE = re.compile(r"(?<![\d.,/\-A-Za-zÀ-ỹĐđ])([1-9]\d{4,})(?![\d.,/\-A-Za-zÀ-ỹĐđ])")

_SENTENCE_LOWER_AFTER_PUNCT_RE = re.compile(r"(?<!\d)([.!?])\s+([a-zà-ỹđ])")
_PROSE_ALPHA_WORD_RE = re.compile(r"[A-Za-zÀ-ỹĐđ\u0300-\u036f]+")
_LEADING_LIST_MARKER_RE = re.compile(r"^\s*[A-Za-zĐđ0-9]{1,2}\)\s+")
_SHORT_ABBR_PREFIXES = ("ths", "pgs", "gs", "ts", "tp", "stt", "tt", "đ/c", "v/v", "ks", "cn", "bs")
_SKIP_PROSE_END_PREFIXES = (
    "cộng hòa",
    "độc lập",
    "số:",
    "kính gửi:",
    "v/v",
    "nơi nhận:",
    "- lưu:",
    "căn cứ",
    "điều ",
    "chương ",
    "mục ",
    "phần ",
    "phụ lục",
)
_BULLET_PREFIX_RE = re.compile(r"^\s*(?:[-+*•]|\d+(?:\.\d+)*[.)]|[IVXLCDM]+\.|[a-zđ]\))\s+")
_END_PUNCT_CHARS = frozenset({".", "!", "?", ":", ";", "…", ")", "”", '"', "'"})


@dataclass(frozen=True)
class VietHoaDictionary:
    version: str
    phrases: tuple[str, ...]
    ignore_words: tuple[str, ...]
    canonical_map: Mapping[str, str]
    combined_regex: Optional[re.Pattern[str]]


@dataclass(frozen=True)
class ProofreadReport:
    rule_set_version: str
    score: int
    grade: str
    counts: Mapping[str, int]
    issues: tuple[CheckIssue, ...] = field(default_factory=tuple)

    def to_dict(self) -> dict[str, Any]:
        return {
            "rule_set_version": self.rule_set_version,
            "score": self.score,
            "grade": self.grade,
            "counts": dict(self.counts),
            "issues": [issue.to_dict() for issue in self.issues],
        }


@dataclass(frozen=True)
class FullReport:
    rule_set_version: str
    detected_doc_type: Optional[str]
    format_score: int
    text_score: int
    total_score: int
    grade: str
    score_weights: Mapping[str, float]
    counts: Mapping[str, int]
    format_report: CheckReport
    text_report: ProofreadReport
    issues: tuple[CheckIssue, ...] = field(default_factory=tuple)

    def to_dict(self) -> dict[str, Any]:
        return {
            "rule_set_version": self.rule_set_version,
            "detected_doc_type": self.detected_doc_type,
            "format_score": self.format_score,
            "text_score": self.text_score,
            "total_score": self.total_score,
            "score": self.total_score,
            "grade": self.grade,
            "score_weights": dict(self.score_weights),
            "counts": dict(self.counts),
            "format_report": self.format_report.to_dict(),
            "text_report": self.text_report.to_dict(),
            "issues": [issue.to_dict() for issue in self.issues],
        }


@dataclass(frozen=True)
class _ParagraphEntry:
    label: str
    text: str
    is_body_paragraph: bool
    is_bold: bool
    runs: tuple[Any, ...] = ()


def _resolve_viet_hoa_path(rules: RuleSet, path: Optional[Union[str, Path]] = None) -> Path:
    if path is not None:
        return Path(path).resolve()
    proofread_cfg = rules.layout.get("proofread") or {}
    rel_name = proofread_cfg.get("viet_hoa_file")
    if rel_name:
        candidate = rules.source_path.parent / str(rel_name)
        if candidate.is_file():
            return candidate
    return DEFAULT_VIET_HOA_PATH


def _resolve_syllables_path(rules: RuleSet, path: Optional[Union[str, Path]] = None) -> Path:
    if path is not None:
        return Path(path).resolve()
    proofread_cfg = rules.layout.get("proofread") or {}
    rel_name = proofread_cfg.get("syllables_file")
    if rel_name:
        cand1 = _MODULE_DIR / "resources" / str(rel_name)
        if cand1.is_file():
            return cand1
        cand2 = _MODULE_DIR.parents[1] / "resources" / str(rel_name)
        if cand2.is_file():
            return cand2
    if DEFAULT_SYLLABLES_PATH.is_file():
        return DEFAULT_SYLLABLES_PATH
    return _ROOT_SYLLABLES_PATH


@lru_cache(maxsize=8)
def _load_viet_hoa_cached(resolved_path: str) -> VietHoaDictionary:
    file_path = Path(resolved_path)
    if not file_path.is_file():
        raise RuleSetError(f"Không tìm thấy từ điển viết hoa NĐ30: '{file_path}'.")
    try:
        raw = json.loads(file_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuleSetError(f"Không thể đọc từ điển viết hoa '{file_path}': {exc}") from exc

    phrases_list: list[str] = []
    for section in ("agencies", "titles"):
        entries = raw.get(section, [])
        if isinstance(entries, list):
            for entry in entries:
                cleaned = unicodedata.normalize("NFC", str(entry).strip())
                if cleaned:
                    phrases_list.append(cleaned)

    # Sắp xếp cụm dài trước để khớp chính xác nhất (ví dụ "Phó Hiệu trưởng" trước "Hiệu trưởng")
    dedup_phrases = sorted(set(phrases_list), key=lambda s: (-len(s), s))
    canonical_map = {p.lower(): p for p in dedup_phrases}
    combined_regex = (
        re.compile(
            r"(?<![A-Za-zÀ-ỹĐđ0-9])(" + "|".join(re.escape(p) for p in dedup_phrases) + r")(?![A-Za-zÀ-ỹĐđ0-9])",
            flags=re.IGNORECASE,
        )
        if dedup_phrases
        else None
    )

    ignore_list = tuple(
        unicodedata.normalize("NFC", str(w).strip())
        for w in raw.get("ignore_words", [])
        if str(w).strip()
    )
    return VietHoaDictionary(
        version=str(raw.get("version", "ND30-PL6")),
        phrases=tuple(dedup_phrases),
        ignore_words=ignore_list,
        canonical_map=MappingProxyType(canonical_map),
        combined_regex=combined_regex,
    )


def load_viet_hoa(
    path: Optional[Union[str, Path]] = None,
    *,
    rules: Optional[RuleSet] = None,
) -> VietHoaDictionary:
    active_rules = rules or load_rules()
    target = _resolve_viet_hoa_path(active_rules, path)
    return _load_viet_hoa_cached(str(target))


@lru_cache(maxsize=8)
def _load_vi_syllables_cached(resolved_path: str) -> frozenset[str]:
    file_path = Path(resolved_path)
    if not file_path.is_file():
        raise RuleSetError(f"Không tìm thấy từ điển âm tiết tiếng Việt: '{file_path}'.")
    try:
        content = file_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise RuleSetError(f"Không thể đọc từ điển âm tiết '{file_path}': {exc}") from exc

    syllables: set[str] = set()
    for line in content.splitlines():
        item = line.strip()
        if not item or item.startswith("#"):
            continue
        syllables.add(unicodedata.normalize("NFC", item).lower())
    return frozenset(syllables)


def load_vi_syllables(
    path: Optional[Union[str, Path]] = None,
    *,
    rules: Optional[RuleSet] = None,
) -> frozenset[str]:
    active_rules = rules or load_rules()
    target = _resolve_syllables_path(active_rules, path)
    return _load_vi_syllables_cached(str(target))


def _format_location(label: str, start: int, end: Optional[int] = None) -> str:
    if end is None or end <= start:
        return f"{label} (ký tự {start})"
    return f"{label} (ký tự {start}–{end})"


def _masked_spans(text: str) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    for m in _URL_OR_EMAIL_RE.finditer(text):
        spans.append((m.start(), m.end()))
    for m in _ACRONYM_DOT_RE.finditer(text):
        spans.append((m.start(), m.end()))
    return spans


def _in_spans(pos: int, spans: Sequence[tuple[int, int]]) -> bool:
    for s, e in spans:
        if s <= pos < e:
            return True
    return False


def _proofread_paragraphs(
    entries: Sequence[_ParagraphEntry],
    *,
    rules: RuleSet,
    viet_hoa: VietHoaDictionary,
    syllables: frozenset[str],
    ignore_words: Optional[Iterable[str]] = None,
) -> ProofreadReport:
    proofread_cfg = rules.layout["proofread"]
    rule_defs = proofread_cfg["rules"]

    r_ws = rule_defs["whitespace"]
    r_punct = rule_defs["punctuation"]
    r_cap = rule_defs["capitalization"]
    r_abbr = rule_defs["abbreviations"]
    r_num = rule_defs["numbers_dates"]
    r_spell = rule_defs["spelling"]
    r_uni = rule_defs["unicode"]

    allowed_abbr_exact = {str(x).strip() for x in proofread_cfg["allowed_abbreviations"]}
    allowed_abbr_upper = {x.upper() for x in allowed_abbr_exact}

    merged_ignore: set[str] = {
        *(str(w).strip().lower() for w in proofread_cfg.get("default_ignore_words", ())),
        *(w.strip().lower() for w in viet_hoa.ignore_words),
        *(w.upper().lower() for w in allowed_abbr_exact),
    }
    if ignore_words:
        for w in ignore_words:
            cleaned = unicodedata.normalize("NFC", str(w).strip()).lower()
            if cleaned:
                merged_ignore.add(cleaned)

    checker_cfg = rules.layout["checker"]
    padded_months = {int(m) for m in checker_cfg["padded_months"]}
    min_two_digits = int(checker_cfg["min_two_digit_value"])
    date_extract_re = re.compile(str(checker_cfg["date_extract_pattern"]), flags=re.IGNORECASE)

    issues: list[CheckIssue] = []
    explained_abbrs: set[str] = set()
    warned_abbrs: set[str] = set()

    for entry in entries:
        raw_text = entry.text
        if not raw_text or not raw_text.strip():
            continue

        label = entry.label
        # 7. Kiểm tra Unicode (NFD & VNI/TCVN3) trước khi chuẩn hóa NFC để so khớp chính tả/ngữ pháp
        nfc_text = unicodedata.normalize("NFC", raw_text)
        has_nfd = nfc_text != raw_text
        if has_nfd:
            for m in _NFD_WORD_RE.finditer(raw_text):
                token = m.group(0)
                if _COMBINING_MARKS_RE.search(token):
                    issues.append(
                        CheckIssue(
                            rule_id=r_uni["rule_id"],
                            severity=r_uni["severity"],
                            title="Phát hiện ký tự Unicode tổ hợp rời (NFD)",
                            message_vi=(
                                f"Tại {_format_location(label, m.start(), m.end())}: "
                                f"từ '{token}' đang dùng dấu tổ hợp rời (NFD); yêu cầu chuẩn hóa Unicode dựng sẵn (NFC)."
                            ),
                            location=_format_location(label, m.start(), m.end()),
                            found=token,
                            expected=unicodedata.normalize("NFC", token),
                            auto_fixable=bool(r_uni["auto_fixable"]),
                            location_type="unicode_nfd",
                        )
                    )

        legacy_spans: list[tuple[int, int]] = []
        for pattern, enc_name in ((_VNI_WORD_RE, "VNI"), (_TCVN3_WORD_RE, "TCVN3")):
            for m in pattern.finditer(nfc_text):
                legacy_spans.append((m.start(), m.end()))
                issues.append(
                    CheckIssue(
                        rule_id=r_uni["rule_id"],
                        severity=r_uni.get("legacy_severity", "error"),
                        title=f"Phát hiện lẫn bảng mã cũ ({enc_name})",
                        message_vi=(
                            f"Tại {_format_location(label, m.start(), m.end())}: "
                            f"từ '{m.group(0)}' mang dấu hiệu bảng mã {enc_name}; cần chuyển về Unicode dựng sẵn (TCVN 6909:2001)."
                        ),
                        location=_format_location(label, m.start(), m.end()),
                        found=m.group(0),
                        expected="Unicode dựng sẵn (NFC)",
                        auto_fixable=False,
                        location_type=f"unicode_legacy_{enc_name.lower()}",
                    )
                )

        # Dùng bản NFC cho các kiểm tra còn lại (khoảng trắng, dấu câu, viết hoa, viết tắt, ngày/số, chính tả)
        text = nfc_text
        stripped = text.strip(" \t\u00A0")
        lower_stripped = stripped.lower()
        masked = _masked_spans(text)

        # 1. Khoảng trắng
        if text != stripped:
            issues.append(
                CheckIssue(
                    rule_id=r_ws["rule_id"],
                    severity=r_ws["severity"],
                    title="Khoảng trắng thừa ở đầu hoặc cuối đoạn",
                    message_vi=f"Tại {_format_location(label, 0, len(text))}: có khoảng trắng thừa ở đầu hoặc cuối đoạn.",
                    location=_format_location(label, 0, len(text)),
                    found=repr(text),
                    expected=repr(stripped),
                    auto_fixable=bool(r_ws["auto_fixable"]),
                    location_type="ws_edge",
                )
            )

        for m in _MULTI_SPACE_RE.finditer(text):
            issues.append(
                CheckIssue(
                    rule_id=r_ws["rule_id"],
                    severity=r_ws["severity"],
                    title="Hai khoảng trắng liên tiếp trở lên",
                    message_vi=f"Tại {_format_location(label, m.start(), m.end())}: tìm thấy {len(m.group(0))} khoảng trắng liên tiếp; chỉ dùng 1 khoảng trắng.",
                    location=_format_location(label, m.start(), m.end()),
                    found=m.group(0),
                    expected=" ",
                    auto_fixable=bool(r_ws["auto_fixable"]),
                    location_type="ws_double",
                )
            )

        for m in _NON_VI_PUNCT_SPACE_RE.finditer(text):
            if _in_spans(m.start(), masked):
                continue
            punct = m.group(1)
            issues.append(
                CheckIssue(
                    rule_id=r_ws["rule_id"],
                    severity=r_ws["severity"],
                    title="Có khoảng trắng thừa trước dấu câu",
                    message_vi=f"Tại {_format_location(label, m.start(), m.end())}: có khoảng trắng trước dấu '{punct}'; yêu cầu viết sát ký tự đứng trước.",
                    location=_format_location(label, m.start(), m.end()),
                    found=m.group(0),
                    expected=punct,
                    auto_fixable=bool(r_ws["auto_fixable"]),
                    location_type="ws_before_punct",
                )
            )

        for m in _MISSING_AFTER_COMMA_COLON_RE.finditer(text):
            if _in_spans(m.start(), masked):
                continue
            if m.group(1) == ":" and _MISSING_AFTER_COLON_DIGIT_RE.match(text, m.start()):
                continue
            issues.append(
                CheckIssue(
                    rule_id=r_ws["rule_id"],
                    severity=r_ws["severity"],
                    title="Thiếu khoảng trắng sau dấu câu",
                    message_vi=f"Tại {_format_location(label, m.start(), m.end())}: thiếu khoảng trắng sau dấu '{m.group(1)}'.",
                    location=_format_location(label, m.start(), m.end()),
                    found=m.group(0),
                    expected=f"{m.group(1)} {m.group(2)}",
                    auto_fixable=bool(r_ws["auto_fixable"]),
                    location_type="ws_after_punct",
                )
            )

        for m in _MISSING_AFTER_PERIOD_RE.finditer(text):
            if _in_spans(m.start(), masked):
                continue
            if m.start() > 0 and text[m.start() - 1] == ".":
                continue
            issues.append(
                CheckIssue(
                    rule_id=r_ws["rule_id"],
                    severity=r_ws["severity"],
                    title="Thiếu khoảng trắng sau dấu chấm",
                    message_vi=f"Tại {_format_location(label, m.start(), m.end())}: thiếu khoảng trắng sau dấu chấm '.'.",
                    location=_format_location(label, m.start(), m.end()),
                    found=m.group(0),
                    expected=f". {m.group(1)}",
                    auto_fixable=bool(r_ws["auto_fixable"]),
                    location_type="ws_after_period",
                )
            )

        # 2. Dấu câu
        for m in _REPEATED_PUNCT_RE.finditer(text):
            if _in_spans(m.start(), masked):
                continue
            issues.append(
                CheckIssue(
                    rule_id=r_punct["rule_id"],
                    severity=r_punct["severity"],
                    title="Dấu câu bị lặp",
                    message_vi=f"Tại {_format_location(label, m.start(), m.end())}: phát hiện dấu câu lặp '{m.group(0)}'.",
                    location=_format_location(label, m.start(), m.end()),
                    found=m.group(0),
                    expected=m.group(0)[0],
                    auto_fixable=False,
                    location_type="punct_repeated",
                )
            )

        # Dấu ngoặc cân đối (bỏ qua ký hiệu đầu mục dạng a), 1) ở đầu đoạn)
        scan_start = 0
        lm = _LEADING_LIST_MARKER_RE.match(text)
        if lm:
            scan_start = lm.end()
        pair_map = {"(": ")", "[": "]", "{": "}", "“": "”"}
        close_to_open = {v: k for k, v in pair_map.items()}
        stack: list[tuple[str, int]] = []
        for idx in range(scan_start, len(text)):
            ch = text[idx]
            if ch in pair_map:
                stack.append((ch, idx))
            elif ch in close_to_open:
                expected_open = close_to_open[ch]
                if not stack or stack[-1][0] != expected_open:
                    issues.append(
                        CheckIssue(
                            rule_id=r_punct["rule_id"],
                            severity=r_punct["severity"],
                            title="Dấu ngoặc đóng không có ngoặc mở tương ứng",
                            message_vi=f"Tại {_format_location(label, idx, idx + 1)}: dấu '{ch}' không cân đối.",
                            location=_format_location(label, idx, idx + 1),
                            found=ch,
                            expected=f"Cân đối cặp {expected_open}...{ch}",
                            auto_fixable=False,
                            location_type="punct_unbalanced_bracket",
                        )
                    )
                    if stack:
                        stack.pop()
                else:
                    stack.pop()
        for open_ch, open_idx in stack:
            issues.append(
                CheckIssue(
                    rule_id=r_punct["rule_id"],
                    severity=r_punct["severity"],
                    title="Dấu ngoặc mở chưa được đóng",
                    message_vi=f"Tại {_format_location(label, open_idx, open_idx + 1)}: dấu '{open_ch}' thiếu dấu đóng '{pair_map[open_ch]}'.",
                    location=_format_location(label, open_idx, open_idx + 1),
                    found=open_ch,
                    expected=f"Đóng ngoặc '{pair_map[open_ch]}'",
                    auto_fixable=False,
                    location_type="punct_unbalanced_bracket",
                )
            )

        # Thiếu dấu chấm cuối đoạn văn nội dung
        is_bullet_or_list = bool(_BULLET_PREFIX_RE.match(stripped))
        is_structural_line = (
            entry.is_bold
            or stripped == stripped.upper()
            or lower_stripped.startswith(_SKIP_PROSE_END_PREFIXES)
            or is_bullet_or_list
            or len(stripped.split()) < 5
            or len(stripped) < 25
        )
        if entry.is_body_paragraph and not is_structural_line and stripped[-1] not in _END_PUNCT_CHARS:
            end_pos = len(text.rstrip()) - 1
            issues.append(
                CheckIssue(
                    rule_id=r_punct["rule_id"],
                    severity=r_punct["severity"],
                    title="Đoạn nội dung thiếu dấu câu kết thúc",
                    message_vi=f"Tại {_format_location(label, end_pos)}: đoạn văn nội dung chưa kết thúc bằng dấu chấm '.'.",
                    location=_format_location(label, end_pos),
                    found=stripped[-12:],
                    expected=f"{stripped[-12:]}.",
                    auto_fixable=False,
                    location_type="punct_missing_end",
                )
            )

        # 3. Viết hoa theo NĐ 30 Phụ lục VI (mức warning)
        if (
            entry.is_body_paragraph
            and not is_bullet_or_list
            and not entry.is_bold
            and not lower_stripped.startswith(_SKIP_PROSE_END_PREFIXES)
        ):
            first_match = re.match(r"^\s*([a-zà-ỹđ])", text)
            if first_match:
                ch = first_match.group(1)
                pos = first_match.start(1)
                issues.append(
                    CheckIssue(
                        rule_id=r_cap["rule_id"],
                        severity=r_cap["severity"],
                        title="Chữ đầu đoạn văn chưa viết hoa",
                        message_vi=f"Tại {_format_location(label, pos, pos + 1)}: ký tự đầu đoạn '{ch}' phải viết hoa.",
                        location=_format_location(label, pos, pos + 1),
                        found=ch,
                        expected=ch.upper(),
                        auto_fixable=False,
                        location_type="cap_sentence_start",
                    )
                )

        for m in _SENTENCE_LOWER_AFTER_PUNCT_RE.finditer(text):
            if _in_spans(m.start(), masked):
                continue
            prefix_slice = text[max(0, m.start() - 10) : m.start()].lower()
            prev_word_match = re.search(r"([a-zà-ỹđ/]+)$", prefix_slice)
            if prev_word_match and prev_word_match.group(1) in _SHORT_ABBR_PREFIXES:
                continue
            ch = m.group(2)
            pos = m.start(2)
            issues.append(
                CheckIssue(
                    rule_id=r_cap["rule_id"],
                    severity=r_cap["severity"],
                    title="Chữ cái đầu câu sau dấu ngắt câu chưa viết hoa",
                    message_vi=f"Tại {_format_location(label, pos, pos + 1)}: sau dấu '{m.group(1)}' cần viết hoa '{ch.upper()}'.",
                    location=_format_location(label, pos, pos + 1),
                    found=m.group(0),
                    expected=f"{m.group(1)} {ch.upper()}",
                    auto_fixable=False,
                    location_type="cap_after_period",
                )
            )

        if viet_hoa.combined_regex is not None:
            for m in viet_hoa.combined_regex.finditer(text):
                found_phrase = m.group(0)
                canonical = viet_hoa.canonical_map[found_phrase.lower()]
                if found_phrase != canonical and found_phrase != canonical.upper():
                    issues.append(
                        CheckIssue(
                            rule_id=r_cap["rule_id"],
                            severity=r_cap["severity"],
                            title="Viết hoa tên cơ quan, tổ chức hoặc chức danh chưa đúng NĐ 30",
                            message_vi=(
                                f"Tại {_format_location(label, m.start(), m.end())}: "
                                f"'{found_phrase}' chưa đúng quy tắc viết hoa tại Phụ lục VI; đề xuất '{canonical}'."
                            ),
                            location=_format_location(label, m.start(), m.end()),
                            found=found_phrase,
                            expected=canonical,
                            auto_fixable=False,
                            location_type="cap_proper_dictionary",
                        )
                    )

        # 4. Chữ viết tắt (cảnh báo 1 lần ở lần xuất hiện đầu nếu chưa giải thích và không nằm trong danh sách cho phép)
        is_all_caps_line = stripped == stripped.upper()
        is_code_line = lower_stripped.startswith(("số:", "- lưu:", "lưu:"))
        if not is_all_caps_line and not is_code_line:
            for exp_m in _EXPLAINED_IN_PARENS_RE.finditer(text):
                explained_abbrs.add(exp_m.group(1))
            for exp_m in _EXPLAINED_BEFORE_PARENS_RE.finditer(text):
                explained_abbrs.add(exp_m.group(1))

            for m in _ABBR_TOKEN_RE.finditer(text):
                if _in_spans(m.start(), masked) or _in_spans(m.start(), legacy_spans):
                    continue
                token = m.group(0)
                if token in allowed_abbr_exact or token.upper() in allowed_abbr_upper:
                    continue
                if len(token) >= 2 and _ROMAN_NUMERAL_RE.match(token):
                    continue
                if token in explained_abbrs or token in warned_abbrs:
                    continue
                warned_abbrs.add(token)
                issues.append(
                    CheckIssue(
                        rule_id=r_abbr["rule_id"],
                        severity=r_abbr["severity"],
                        title="Chữ viết tắt chưa được giải thích ở lần xuất hiện đầu",
                        message_vi=(
                            f"Tại {_format_location(label, m.start(), m.end())}: "
                            f"chữ viết tắt '{token}' không thuộc danh sách mặc định và chưa được chú thích khi xuất hiện lần đầu."
                        ),
                        location=_format_location(label, m.start(), m.end()),
                        found=token,
                        expected=f"Tên đầy đủ ({token})",
                        auto_fixable=False,
                        location_type=f"abbr_first_{token}",
                    )
                )

        # 5. Số và ngày
        if not is_code_line:
            for m in _INLINE_NUMERIC_DATE_RE.finditer(text):
                if _in_spans(m.start(), masked):
                    continue
                day_i, month_i, year_s = int(m.group(1)), int(m.group(2)), m.group(3)
                if not (1 <= day_i <= 31 and 1 <= month_i <= 12):
                    continue
                d_fmt = f"{day_i:02d}" if day_i < min_two_digits else str(day_i)
                m_fmt = f"{month_i:02d}" if month_i in padded_months else str(month_i)
                expected_date = f"ngày {d_fmt} tháng {m_fmt} năm {year_s}"
                issues.append(
                    CheckIssue(
                        rule_id=r_num["rule_id"],
                        severity=r_num["severity"],
                        title="Định dạng ngày dạng số trong câu văn",
                        message_vi=(
                            f"Tại {_format_location(label, m.start(), m.end())}: "
                            f"không trộn ngày dạng '{m.group(0)}' trong câu văn hành chính; đề xuất '{expected_date}'."
                        ),
                        location=_format_location(label, m.start(), m.end()),
                        found=m.group(0),
                        expected=expected_date,
                        auto_fixable=False,
                        location_type="date_inline_numeric",
                    )
                )

            for m in date_extract_re.finditer(text):
                raw_d, raw_m, raw_y = m.group(1), m.group(2), m.group(3)
                d_i, m_i = int(raw_d), int(raw_m)
                if (d_i < min_two_digits and len(raw_d) < 2) or (m_i in padded_months and len(raw_m) < 2):
                    d_fmt = f"{d_i:02d}" if d_i < min_two_digits else str(d_i)
                    m_fmt = f"{m_i:02d}" if m_i in padded_months else str(m_i)
                    expected_date = f"ngày {d_fmt} tháng {m_fmt} năm {raw_y}"
                    issues.append(
                        CheckIssue(
                            rule_id=r_num["rule_id"],
                            severity=r_num["severity"],
                            title="Ngày hoặc tháng chưa thêm số 0 phía trước",
                            message_vi=(
                                f"Tại {_format_location(label, m.start(), m.end())}: "
                                f"'{m.group(0)}' cần ghi theo mẫu '{expected_date}'."
                            ),
                            location=_format_location(label, m.start(), m.end()),
                            found=m.group(0),
                            expected=expected_date,
                            auto_fixable=False,
                            location_type="date_padding",
                        )
                    )

            for m in _COMMA_THOUSANDS_RE.finditer(text):
                if _in_spans(m.start(), masked):
                    continue
                issues.append(
                    CheckIssue(
                        rule_id=r_num["rule_id"],
                        severity=r_num["severity"],
                        title="Số liệu hàng nghìn dùng dấu phẩy thay vì dấu chấm",
                        message_vi=(
                            f"Tại {_format_location(label, m.start(), m.end())}: "
                            f"số liệu '{m.group(0)}' cần dùng dấu chấm ngăn cách hàng nghìn theo chuẩn Việt Nam."
                        ),
                        location=_format_location(label, m.start(), m.end()),
                        found=m.group(0),
                        expected=m.group(0).replace(",", "."),
                        auto_fixable=False,
                        location_type="number_thousand_comma",
                    )
                )

            for m in _UNSEPARATED_LARGE_INT_RE.finditer(text):
                if _in_spans(m.start(), masked):
                    continue
                num_str = m.group(1)
                formatted_dots = f"{int(num_str):,}".replace(",", ".")
                issues.append(
                    CheckIssue(
                        rule_id=r_num["rule_id"],
                        severity=r_num["severity"],
                        title="Số liệu hàng nghìn chưa có dấu chấm phân cách",
                        message_vi=(
                            f"Tại {_format_location(label, m.start(), m.end())}: "
                            f"số '{num_str}' nên phân cách hàng nghìn bằng dấu chấm ({formatted_dots})."
                        ),
                        location=_format_location(label, m.start(), m.end()),
                        found=num_str,
                        expected=formatted_dots,
                        auto_fixable=False,
                        location_type="number_thousand_missing",
                    )
                )

        # 6. Chính tả đối chiếu từ điển âm tiết cục bộ (mức info, không tự sửa)
        for m in _PROSE_ALPHA_WORD_RE.finditer(raw_text):
            if _in_spans(m.start(), masked) or _in_spans(m.start(), legacy_spans):
                continue
            token_nfc = unicodedata.normalize("NFC", m.group(0))
            if token_nfc in allowed_abbr_exact or token_nfc.upper() in allowed_abbr_upper:
                continue
            if len(token_nfc) >= 2 and token_nfc.isupper():
                continue
            if len(token_nfc) >= 2 and _ROMAN_NUMERAL_RE.match(token_nfc.upper()):
                continue
            lowered = token_nfc.lower()
            if lowered in merged_ignore:
                continue
            if lowered not in syllables:
                issues.append(
                    CheckIssue(
                        rule_id=r_spell["rule_id"],
                        severity=r_spell["severity"],
                        title="Nghi ngờ lỗi chính tả hoặc gõ dấu tiếng Việt",
                        message_vi=(
                            f"Tại {_format_location(label, m.start(), m.end())}: "
                            f"từ '{token_nfc}' không có trong từ điển âm tiết tiếng Việt; vui lòng kiểm tra lại."
                        ),
                        location=_format_location(label, m.start(), m.end()),
                        found=token_nfc,
                        expected="Kiểm tra chính tả hoặc thêm vào từ bỏ qua",
                        auto_fixable=False,
                        location_type=f"spell_{lowered}",
                    )
                )

    score, counts = _calculate_score(issues, rules)
    grade = _compute_grade(score, rules)
    return ProofreadReport(
        rule_set_version=rules.rule_set_version,
        score=score,
        grade=grade,
        counts=counts,
        issues=tuple(issues),
    )


def _extract_docx_entries(doc: Any) -> list[_ParagraphEntry]:
    entries: list[_ParagraphEntry] = []
    for idx, p in enumerate(doc.paragraphs, start=1):
        entries.append(
            _ParagraphEntry(
                label=f"Đoạn {idx}",
                text=p.text,
                is_body_paragraph=True,
                is_bold=_paragraph_is_bold(p),
                runs=tuple(p.runs),
            )
        )
    for t_idx, tbl in enumerate(doc.tables, start=1):
        for r_idx, row in enumerate(tbl.rows, start=1):
            for c_idx, cell in enumerate(row.cells, start=1):
                for p_idx, p in enumerate(cell.paragraphs, start=1):
                    entries.append(
                        _ParagraphEntry(
                            label=f"Bảng {t_idx} (hàng {r_idx}, cột {c_idx}, dòng {p_idx})",
                            text=p.text,
                            is_body_paragraph=False,
                            is_bold=_paragraph_is_bold(p),
                            runs=tuple(p.runs),
                        )
                    )
    return entries


def proofread_text(
    text: str,
    *,
    rules: Optional[RuleSet] = None,
    viet_hoa: Optional[VietHoaDictionary] = None,
    syllables: Optional[frozenset[str]] = None,
    ignore_words: Optional[Iterable[str]] = None,
) -> ProofreadReport:
    """Soát lỗi văn bản thuần chuỗi theo 7 nhóm quy tắc ND30.TEXT.*."""
    active_rules = rules or load_rules()
    vh = viet_hoa or load_viet_hoa(rules=active_rules)
    syl = syllables or load_vi_syllables(rules=active_rules)

    lines = text.splitlines() if text else []
    entries = [
        _ParagraphEntry(
            label=f"Đoạn {idx}",
            text=line,
            is_body_paragraph=True,
            is_bold=False,
        )
        for idx, line in enumerate(lines, start=1)
        if line.strip()
    ]
    return _proofread_paragraphs(
        entries,
        rules=active_rules,
        viet_hoa=vh,
        syllables=syl,
        ignore_words=ignore_words,
    )


def proofread_docx(
    docx_bytes: bytes,
    *,
    doc_type: Optional[str] = None,
    rules: Optional[RuleSet] = None,
    viet_hoa: Optional[VietHoaDictionary] = None,
    syllables: Optional[frozenset[str]] = None,
    ignore_words: Optional[Iterable[str]] = None,
) -> ProofreadReport:
    """Soát lỗi văn bản trên tệp .docx (bytes) theo 7 nhóm quy tắc ND30.TEXT.*."""
    _ = doc_type
    active_rules = rules or load_rules()
    vh = viet_hoa or load_viet_hoa(rules=active_rules)
    syl = syllables or load_vi_syllables(rules=active_rules)
    doc = Document(io.BytesIO(docx_bytes))
    entries = _extract_docx_entries(doc)
    return _proofread_paragraphs(
        entries,
        rules=active_rules,
        viet_hoa=vh,
        syllables=syl,
        ignore_words=ignore_words,
    )


def _fix_missing_spaces_preserving_masked(text: str) -> str:
    masked = _masked_spans(text)

    def _replace_comma_colon(m: re.Match[str]) -> str:
        if _in_spans(m.start(), masked):
            return m.group(0)
        if m.group(1) == ":" and _MISSING_AFTER_COLON_DIGIT_RE.match(text, m.start()):
            return m.group(0)
        return f"{m.group(1)} {m.group(2)}"

    updated = _MISSING_AFTER_COMMA_COLON_RE.sub(_replace_comma_colon, text)
    masked2 = _masked_spans(updated)

    def _replace_period(m: re.Match[str]) -> str:
        if _in_spans(m.start(), masked2):
            return m.group(0)
        if m.start() > 0 and updated[m.start() - 1] == ".":
            return m.group(0)
        return f". {m.group(1)}"

    return _MISSING_AFTER_PERIOD_RE.sub(_replace_period, updated)


def _normalize_paragraph_runs(
    paragraph: Any,
    *,
    fix_nfc: bool,
    fix_whitespace: bool,
) -> bool:
    runs = list(paragraph.runs)
    if not runs:
        return False
    changed = False

    if fix_nfc:
        for run in runs:
            norm = unicodedata.normalize("NFC", run.text)
            if norm != run.text:
                run.text = norm
                changed = True

    if fix_whitespace:
        non_empty_runs = [r for r in runs if r.text]
        for idx, run in enumerate(non_empty_runs):
            orig = run.text
            t = _MULTI_SPACE_RE.sub(" ", orig)
            t = _NON_VI_PUNCT_SPACE_RE.sub(r"\1", t)
            t = _fix_missing_spaces_preserving_masked(t)
            if idx == 0:
                t = t.lstrip(" \t\u00A0")
            if idx == len(non_empty_runs) - 1:
                t = t.rstrip(" \t\u00A0")
            if t != orig:
                run.text = t
                changed = True

        # Xử lý khoảng trắng tại ranh giới giữa hai run kế tiếp
        for idx in range(len(non_empty_runs) - 1):
            curr_run = non_empty_runs[idx]
            next_run = non_empty_runs[idx + 1]
            if not curr_run.text or not next_run.text:
                continue
            if curr_run.text.endswith((" ", "\t", "\u00A0")) and next_run.text.startswith(
                (" ", "\t", "\u00A0", ",", ".", ";", ":", "?", "!")
            ):
                curr_run.text = curr_run.text.rstrip(" \t\u00A0")
                changed = True

    return changed


def autofix_text(
    docx_bytes: bytes,
    issues: Optional[Union[Sequence[CheckIssue], ProofreadReport, FullReport]] = None,
    *,
    rules: Optional[RuleSet] = None,
) -> tuple[bytes, list[str], list[str]]:
    """
    Chỉ tự động sửa hai nhóm an toàn tuyệt đối với câu chữ:
    1) Chuẩn hóa Unicode NFD -> NFC (ND30.TEXT.07 đối với issue NFD).
    2) Chuẩn hóa khoảng trắng (ND30.TEXT.01).
    Không tự ý sửa chính tả, dấu câu, viết hoa, ngày/số, viết tắt hoặc VNI/TCVN3.
    """
    active_rules = rules or load_rules()
    rule_defs = active_rules.layout["proofread"]["rules"]
    ws_rule_id = rule_defs["whitespace"]["rule_id"]
    uni_rule_id = rule_defs["unicode"]["rule_id"]

    fix_nfc = True
    fix_whitespace = True
    skipped_ids: list[str] = []

    if issues is not None:
        if isinstance(issues, (ProofreadReport, FullReport)):
            issue_seq = issues.issues
        else:
            issue_seq = issues

        fixable_set = {
            item.rule_id
            for item in issue_seq
            if item.auto_fixable and item.rule_id in {ws_rule_id, uni_rule_id}
        }
        for item in issue_seq:
            if not item.auto_fixable and item.rule_id not in skipped_ids:
                skipped_ids.append(item.rule_id)
        fix_nfc = uni_rule_id in fixable_set
        fix_whitespace = ws_rule_id in fixable_set

    if not fix_nfc and not fix_whitespace:
        return docx_bytes, [], skipped_ids

    doc = Document(io.BytesIO(docx_bytes))
    nfc_changed = False
    ws_changed = False

    def _iter_all_paragraphs(document: Any):
        for p in document.paragraphs:
            yield p
        for tbl in document.tables:
            for row in tbl.rows:
                for cell in row.cells:
                    for p in cell.paragraphs:
                        yield p
        for sec in document.sections:
            for container in (sec.header, sec.first_page_header, sec.footer, sec.first_page_footer):
                for p in container.paragraphs:
                    yield p

    for p in _iter_all_paragraphs(doc):
        before_nfc = [r.text for r in p.runs]
        if fix_nfc:
            if _normalize_paragraph_runs(p, fix_nfc=True, fix_whitespace=False):
                nfc_changed = True
        if fix_whitespace:
            if _normalize_paragraph_runs(p, fix_nfc=False, fix_whitespace=True):
                ws_changed = True
        _ = before_nfc

    fixed_ids: list[str] = []
    if ws_changed:
        fixed_ids.append(ws_rule_id)
    if nfc_changed:
        fixed_ids.append(uni_rule_id)

    if not fixed_ids:
        return docx_bytes, fixed_ids, skipped_ids

    out_buf = io.BytesIO()
    doc.save(out_buf)
    return out_buf.getvalue(), fixed_ids, skipped_ids


def full_report(
    docx_bytes: bytes,
    doc_type: Optional[str] = None,
    *,
    rules: Optional[RuleSet] = None,
    viet_hoa: Optional[VietHoaDictionary] = None,
    syllables: Optional[frozenset[str]] = None,
    ignore_words: Optional[Iterable[str]] = None,
) -> FullReport:
    """
    Hợp nhất báo cáo thể thức (check_docx) và báo cáo soát lỗi văn bản (proofread_docx).
    Điểm tổng = round(format_score * weight_format + text_score * weight_text) với trọng số đọc từ JSON.
    """
    active_rules = rules or load_rules()
    fmt_report = check_docx(docx_bytes, doc_type=doc_type, rules=active_rules)
    txt_report = proofread_docx(
        docx_bytes,
        doc_type=doc_type or fmt_report.detected_doc_type,
        rules=active_rules,
        viet_hoa=viet_hoa,
        syllables=syllables,
        ignore_words=ignore_words,
    )

    proofread_cfg = active_rules.layout["proofread"]
    sw = proofread_cfg["score_weights"]
    w_format = float(sw["format"])
    w_text = float(sw["text"])

    checker_cfg = active_rules.layout["checker"]
    min_score = int(checker_cfg["min_score"])
    max_score = int(checker_cfg["max_score"])

    weighted = int(round(fmt_report.score * w_format + txt_report.score * w_text))
    total_score = max(min_score, min(max_score, weighted))
    grade = _compute_grade(total_score, active_rules)

    combined_counts = {
        "error": fmt_report.counts["error"] + txt_report.counts["error"],
        "warning": fmt_report.counts["warning"] + txt_report.counts["warning"],
        "info": fmt_report.counts["info"] + txt_report.counts["info"],
    }
    combined_issues = (*fmt_report.issues, *txt_report.issues)

    return FullReport(
        rule_set_version=active_rules.rule_set_version,
        detected_doc_type=fmt_report.detected_doc_type,
        format_score=fmt_report.score,
        text_score=txt_report.score,
        total_score=total_score,
        grade=grade,
        score_weights=MappingProxyType({"format": w_format, "text": w_text}),
        counts=MappingProxyType(combined_counts),
        format_report=fmt_report,
        text_report=txt_report,
        issues=combined_issues,
    )
