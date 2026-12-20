-- =============================================================================
-- QEMS v7 — CSDL PostgreSQL ĐẦY ĐỦ CHO PHÂN HỆ SOẠN THẢO (Standalone Import)
-- Bao gồm: Schema gốc THUCTAPNGANH (đã làm sạch cho psql/pgAdmin/DBeaver)
--          + Bản vá tương thích phân hệ Soạn thảo NĐ 30/2020/NĐ-CP
--          + Dữ liệu mẫu đầy đủ (RBAC, CTĐT, Tiêu chuẩn, Tiêu chí, Hộp hồ sơ,
--            Minh chứng, Phiên bản, Bản nháp NĐ 30, Lịch sử duyệt & Audit Log).
-- Tương thích: PostgreSQL 14 / 15 / 16 / 17 (chạy với ON_ERROR_STOP=1).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.11
-- Dumped by pg_dump version 16.11

-- Started on 2026-12-19 17:56:49

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET TIME ZONE 'UTC';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- TOC entry 216 (class 1259 OID 16467)
-- Name: accreditation_session; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.accreditation_session (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    program_id bigint NOT NULL,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    allow_download boolean DEFAULT false NOT NULL,
    watermark_template text DEFAULT 'CONFIDENTIAL - {FULL_NAME} - {EMAIL} - {TIMESTAMP}'::text NOT NULL,
    created_by uuid
);



--
-- TOC entry 217 (class 1259 OID 16475)
-- Name: approval_event; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.approval_event (
    id bigint NOT NULL,
    evidence_id uuid NOT NULL,
    version_id uuid,
    action text NOT NULL,
    actor_id uuid,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 218 (class 1259 OID 16481)
-- Name: assessor_note; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.assessor_note (
    id bigint NOT NULL,
    session_id bigint NOT NULL,
    user_id uuid NOT NULL,
    criterion_id bigint,
    evidence_id uuid,
    quick_rating smallint,
    note_content text NOT NULL,
    is_private boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 219 (class 1259 OID 16489)
-- Name: audit_log; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    object_type text NOT NULL,
    object_id text NOT NULL,
    evidence_id uuid,
    old_values jsonb,
    new_values jsonb,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 220 (class 1259 OID 16495)
-- Name: box; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.box (
    id bigint NOT NULL,
    box_code text NOT NULL,
    short_code text NOT NULL,
    name text NOT NULL,
    version_id bigint NOT NULL,
    location_id bigint NOT NULL,
    capacity smallint DEFAULT 30 NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL
);



--
-- TOC entry 221 (class 1259 OID 16502)
-- Name: box_inventory; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.box_inventory (
    id bigint NOT NULL,
    box_id bigint NOT NULL,
    performed_by uuid,
    inventory_date date DEFAULT CURRENT_DATE NOT NULL,
    summary_note text
);



--
-- TOC entry 222 (class 1259 OID 16508)
-- Name: box_inventory_item; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.box_inventory_item (
    id bigint NOT NULL,
    inventory_id bigint NOT NULL,
    evidence_id uuid NOT NULL,
    check_status text NOT NULL
);



--
-- TOC entry 223 (class 1259 OID 16513)
-- Name: box_relocation; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.box_relocation (
    id bigint NOT NULL,
    box_id bigint NOT NULL,
    from_location_id bigint NOT NULL,
    to_location_id bigint NOT NULL,
    moved_by uuid,
    confirmed_by uuid,
    moved_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 224 (class 1259 OID 16517)
-- Name: criterion; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.criterion (
    id bigint NOT NULL,
    standard_id bigint NOT NULL,
    version_id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    is_mandatory boolean DEFAULT false NOT NULL,
    suggested_box_code text
);



--
-- TOC entry 225 (class 1259 OID 16523)
-- Name: criterion_compliance; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.criterion_compliance (
    id bigint NOT NULL,
    criterion_id bigint NOT NULL,
    program_id bigint NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    self_score smallint,
    assessed_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 226 (class 1259 OID 16530)
-- Name: criterion_crosswalk; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.criterion_crosswalk (
    id bigint NOT NULL,
    source_criterion_id bigint NOT NULL,
    target_criterion_id bigint NOT NULL,
    mapping_strength text NOT NULL,
    note text
);



--
-- TOC entry 227 (class 1259 OID 16535)
-- Name: doc_edit_session; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.doc_edit_session (
    id bigint NOT NULL,
    version_id uuid NOT NULL,
    user_id uuid NOT NULL,
    editor_engine text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 228 (class 1259 OID 16542)
-- Name: document_template; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.document_template (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    requirement_id bigint,
    file_id uuid NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    created_by uuid,
    approved_by uuid
);



--
-- TOC entry 229 (class 1259 OID 16548)
-- Name: evidence; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    evidence_code text NOT NULL,
    title text NOT NULL,
    title_en text,
    document_number text,
    issued_on date,
    issuing_authority text,
    confidentiality text DEFAULT 'INTERNAL'::text NOT NULL,
    period_label text,
    keywords text[] DEFAULT '{}'::text[] NOT NULL,
    description text,
    owner_unit_id bigint,
    owner_unit_text text NOT NULL,
    program_id bigint NOT NULL,
    origin_version_id bigint NOT NULL,
    requirement_id bigint,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    assignee_id uuid,
    assignee_label text,
    due_date date,
    is_deleted boolean DEFAULT false NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 230 (class 1259 OID 16560)
-- Name: evidence_current_version; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_current_version (
    evidence_id uuid NOT NULL,
    language_code character(2) NOT NULL,
    version_id uuid NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 231 (class 1259 OID 16564)
-- Name: evidence_duplicate_candidate; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_duplicate_candidate (
    id bigint NOT NULL,
    evidence_a_id uuid NOT NULL,
    evidence_b_id uuid NOT NULL,
    similarity_score numeric NOT NULL,
    match_reason text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    resolved_by uuid
);



--
-- TOC entry 232 (class 1259 OID 16570)
-- Name: evidence_link; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_link (
    id bigint NOT NULL,
    evidence_id uuid NOT NULL,
    criterion_id bigint NOT NULL,
    requirement_id bigint,
    relevance text DEFAULT 'CORE'::text NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    usage_note text,
    linked_by uuid,
    linked_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 233 (class 1259 OID 16578)
-- Name: evidence_placement; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_placement (
    id bigint NOT NULL,
    evidence_id uuid NOT NULL,
    box_id bigint NOT NULL,
    placement text DEFAULT 'ORIGINAL'::text NOT NULL,
    slot_no smallint,
    is_current boolean DEFAULT true NOT NULL,
    placed_by uuid,
    placed_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 234 (class 1259 OID 16586)
-- Name: evidence_requirement; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_requirement (
    id bigint NOT NULL,
    version_id bigint NOT NULL,
    criterion_id bigint NOT NULL,
    source_key text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    owner_unit_text text,
    suggested_box_code text,
    expected_format text,
    sort_no integer DEFAULT 0 NOT NULL
);



--
-- TOC entry 235 (class 1259 OID 16592)
-- Name: evidence_transfer; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_transfer (
    id bigint NOT NULL,
    evidence_id uuid NOT NULL,
    from_box_id bigint,
    to_box_id bigint NOT NULL,
    reason text NOT NULL,
    receiver text,
    status text DEFAULT 'REQUESTED'::text NOT NULL,
    requested_by uuid,
    confirmed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    confirmed_at timestamp with time zone
);



--
-- TOC entry 236 (class 1259 OID 16599)
-- Name: evidence_version; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.evidence_version (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    evidence_id uuid NOT NULL,
    language_code character(2) DEFAULT 'vi'::bpchar NOT NULL,
    version_no integer NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    template_id bigint,
    docx_file_id uuid,
    pdf_file_id uuid,
    note text,
    translated_from_version_id uuid,
    created_by uuid,
    approved_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone
);



--
-- TOC entry 237 (class 1259 OID 16608)
-- Name: glossary_term; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.glossary_term (
    id bigint NOT NULL,
    term_vi text NOT NULL,
    term_en text NOT NULL,
    domain text DEFAULT 'accreditation'::text NOT NULL
);



--
-- TOC entry 238 (class 1259 OID 16614)
-- Name: import_batch; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.import_batch (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    program_id bigint NOT NULL,
    version_id bigint NOT NULL,
    file_name text,
    status text DEFAULT 'UPLOADED'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 239 (class 1259 OID 16622)
-- Name: import_batch_item; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.import_batch_item (
    id bigint NOT NULL,
    batch_id uuid NOT NULL,
    row_no integer NOT NULL,
    raw jsonb NOT NULL,
    result text,
    message text,
    evidence_id uuid
);



--
-- TOC entry 240 (class 1259 OID 16627)
-- Name: major; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.major (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    level_code text NOT NULL
);



--
-- TOC entry 241 (class 1259 OID 16632)
-- Name: org_unit; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.org_unit (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    unit_type text NOT NULL,
    parent_id bigint,
    is_active boolean DEFAULT true NOT NULL
);



--
-- TOC entry 242 (class 1259 OID 16638)
-- Name: permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.permissions (
    code text NOT NULL,
    module text NOT NULL,
    name text NOT NULL
);



--
-- TOC entry 215 (class 1259 OID 16466)
-- Name: physical_loan_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.physical_loan_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;



--
-- TOC entry 243 (class 1259 OID 16643)
-- Name: physical_loan; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.physical_loan (
    id bigint NOT NULL,
    loan_code text DEFAULT ('PM-'::text || lpad((nextval('public.physical_loan_seq'::regclass))::text, 4, '0'::text)) NOT NULL,
    borrower_id uuid,
    borrower_label text NOT NULL,
    box_id bigint NOT NULL,
    evidence_id uuid,
    borrowed_on date DEFAULT CURRENT_DATE NOT NULL,
    due_on date NOT NULL,
    returned_on date,
    status text DEFAULT 'BORROWED'::text NOT NULL
);



--
-- TOC entry 244 (class 1259 OID 16651)
-- Name: portal_access_log; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.portal_access_log (
    id bigint NOT NULL,
    session_id bigint NOT NULL,
    user_id uuid NOT NULL,
    evidence_id uuid,
    version_id uuid,
    action_type text NOT NULL,
    ip_address text,
    user_agent text,
    watermark_rendered text,
    accessed_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 245 (class 1259 OID 16657)
-- Name: profiles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    username text NOT NULL,
    email text NOT NULL,
    full_name text NOT NULL,
    org_unit_id bigint,
    account_type text DEFAULT 'INTERNAL'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    valid_from timestamp with time zone,
    valid_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 246 (class 1259 OID 16665)
-- Name: program_standard_version; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.program_standard_version (
    program_id bigint NOT NULL,
    version_id bigint NOT NULL
);



--
-- TOC entry 247 (class 1259 OID 16668)
-- Name: report_run; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.report_run (
    id bigint NOT NULL,
    template_id bigint,
    program_id bigint NOT NULL,
    version_id bigint NOT NULL,
    output_format text NOT NULL,
    output_file_id uuid,
    snapshot jsonb,
    generated_by uuid,
    generated_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 248 (class 1259 OID 16674)
-- Name: report_template; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.report_template (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    template_file_id uuid
);



--
-- TOC entry 249 (class 1259 OID 16679)
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.role_permissions (
    role_code text NOT NULL,
    permission_code text NOT NULL
);



--
-- TOC entry 250 (class 1259 OID 16684)
-- Name: roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.roles (
    code text NOT NULL,
    name text NOT NULL,
    description text,
    can_download boolean DEFAULT true NOT NULL,
    require_watermark boolean DEFAULT false NOT NULL,
    sees_internal_log boolean DEFAULT true NOT NULL
);



--
-- TOC entry 251 (class 1259 OID 16692)
-- Name: session_evidence; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.session_evidence (
    session_id bigint NOT NULL,
    evidence_id uuid NOT NULL,
    published_by uuid,
    published_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 252 (class 1259 OID 16696)
-- Name: session_member; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.session_member (
    id bigint NOT NULL,
    session_id bigint NOT NULL,
    user_id uuid NOT NULL,
    assessor_role text DEFAULT 'MEMBER'::text NOT NULL,
    access_start_at timestamp with time zone NOT NULL,
    access_end_at timestamp with time zone NOT NULL,
    is_locked boolean DEFAULT false NOT NULL,
    invited_by uuid,
    revoked_by uuid
);



--
-- TOC entry 253 (class 1259 OID 16703)
-- Name: session_standard_version; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.session_standard_version (
    session_id bigint NOT NULL,
    version_id bigint NOT NULL
);



--
-- TOC entry 254 (class 1259 OID 16706)
-- Name: standard; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.standard (
    id bigint NOT NULL,
    version_id bigint NOT NULL,
    code text NOT NULL,
    order_no smallint NOT NULL,
    name text NOT NULL,
    name_en text
);



--
-- TOC entry 255 (class 1259 OID 16711)
-- Name: standard_set; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.standard_set (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    issuing_agency text
);



--
-- TOC entry 256 (class 1259 OID 16716)
-- Name: standard_set_version; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.standard_set_version (
    id bigint NOT NULL,
    set_id bigint NOT NULL,
    version_code text NOT NULL,
    name text NOT NULL,
    effective_date date,
    status text DEFAULT 'ACTIVE'::text NOT NULL
);



--
-- TOC entry 257 (class 1259 OID 16722)
-- Name: storage_location; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.storage_location (
    id bigint NOT NULL,
    parent_id bigint,
    code text NOT NULL,
    name text NOT NULL,
    level_type text NOT NULL,
    max_boxes smallint DEFAULT 10 NOT NULL
);



--
-- TOC entry 258 (class 1259 OID 16728)
-- Name: stored_file; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.stored_file (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bucket text DEFAULT 'evidence-files'::text NOT NULL,
    storage_path text NOT NULL,
    original_name text NOT NULL,
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 character(64) NOT NULL,
    uploaded_by uuid,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 259 (class 1259 OID 16736)
-- Name: system_setting; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.system_setting (
    key text NOT NULL,
    value text NOT NULL,
    description text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);



--
-- TOC entry 260 (class 1259 OID 16742)
-- Name: training_program; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.training_program (
    id bigint NOT NULL,
    code text NOT NULL,
    ministry_code text,
    name text NOT NULL,
    name_en text,
    major_id bigint NOT NULL,
    org_unit_id bigint,
    is_active boolean DEFAULT true NOT NULL
);



--
-- TOC entry 261 (class 1259 OID 16748)
-- Name: translation_job; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.translation_job (
    id bigint NOT NULL,
    source_version_id uuid NOT NULL,
    result_version_id uuid,
    ai_engine text NOT NULL,
    status text DEFAULT 'QUEUED'::text NOT NULL,
    requested_by uuid,
    reviewed_by uuid,
    completed_at timestamp with time zone
);



--
-- TOC entry 262 (class 1259 OID 16754)
-- Name: user_roles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_roles (
    user_id uuid NOT NULL,
    role_code text NOT NULL,
    scope_program_id bigint,
    valid_until timestamp with time zone,
    granted_by uuid
);



--
-- TOC entry 263 (class 1259 OID 16759)
-- Name: v_box_summary; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_box_summary (
    box_id bigint,
    box_code text,
    short_code text,
    status text,
    capacity smallint,
    version_code text,
    location_name text,
    original_count bigint,
    guide_sheet_count bigint,
    has_loan boolean
);



--
-- TOC entry 264 (class 1259 OID 16764)
-- Name: v_criterion_coverage; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_criterion_coverage (
    criterion_id bigint,
    version_id bigint,
    criterion_code text,
    criterion_name text,
    is_mandatory boolean,
    program_id bigint,
    linked_evidences bigint,
    approved_evidences bigint,
    compliance_status text,
    self_score smallint
);



--
-- TOC entry 265 (class 1259 OID 16769)
-- Name: v_crosswalk; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_crosswalk (
    source_set text,
    source_code text,
    source_name text,
    target_set text,
    target_code text,
    target_name text,
    mapping_strength text,
    note text
);



--
-- TOC entry 266 (class 1259 OID 16774)
-- Name: v_duplicate_requirement_codes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_duplicate_requirement_codes (
    version_code text,
    code text,
    n bigint,
    source_keys text[],
    names text[]
);



--
-- TOC entry 267 (class 1259 OID 16779)
-- Name: v_evidence_catalog; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_evidence_catalog (
    id uuid,
    evidence_code text,
    title text,
    title_en text,
    document_number text,
    issued_on date,
    confidentiality text,
    period_label text,
    keywords text[],
    status text,
    assignee_id uuid,
    assignee_label text,
    owner_unit_text text,
    program_id bigint,
    origin_version_id bigint,
    version_code text,
    standard_id bigint,
    standard_code text,
    standard_name text,
    criterion_id bigint,
    criterion_code text,
    box_code text,
    box_full_code text,
    latest_version_no integer,
    format text,
    file_name text,
    size_bytes bigint,
    sha256 character(64),
    link_count integer,
    is_shared boolean
);



--
-- TOC entry 268 (class 1259 OID 16784)
-- Name: v_evidence_matrix; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_evidence_matrix (
    version_code text,
    standard_code text,
    standard_name text,
    criterion_id bigint,
    criterion_code text,
    criterion_name text,
    is_mandatory boolean,
    evidence_id uuid,
    evidence_code text,
    title text,
    status text,
    relevance text,
    is_primary boolean,
    box_code text,
    storage_location text,
    current_version_no integer
);



--
-- TOC entry 269 (class 1259 OID 16789)
-- Name: v_portal_evidence; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_portal_evidence (
    session_id bigint,
    session_code text,
    allow_download boolean,
    watermark_template text,
    evidence_id uuid,
    evidence_code text,
    title text,
    title_en text,
    document_number text,
    issued_on date,
    owner_unit_text text,
    confidentiality text,
    version_code text,
    standard_code text,
    criterion_code text,
    version_id uuid,
    version_no integer,
    sha256 character(64),
    box_code text,
    physical_location text
);



--
-- TOC entry 270 (class 1259 OID 16794)
-- Name: v_requirement_fulfillment; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_requirement_fulfillment (
    requirement_id bigint,
    version_code text,
    code text,
    name text,
    criterion_code text,
    evidence_id uuid,
    status text
);



--
-- TOC entry 271 (class 1259 OID 16799)
-- Name: v_standard_progress; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.v_standard_progress (
    program_id bigint,
    version_code text,
    standard_id bigint,
    standard_code text,
    standard_name text,
    total bigint,
    approved bigint,
    pending bigint,
    drafting bigint,
    empty bigint,
    approved_pct numeric
);



--
-- TOC entry 272 (class 1259 OID 16804)
-- Name: work_group_members; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.work_group_members (
    group_id bigint NOT NULL,
    user_id uuid NOT NULL,
    is_leader boolean DEFAULT false NOT NULL
);



--
-- TOC entry 273 (class 1259 OID 16808)
-- Name: work_groups; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.work_groups (
    id bigint NOT NULL,
    code text NOT NULL,
    name text NOT NULL
);



--
-- TOC entry 5338 (class 0 OID 16467)
-- Dependencies: 216
-- Data for Name: accreditation_session; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5339 (class 0 OID 16475)
-- Dependencies: 217
-- Data for Name: approval_event; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5340 (class 0 OID 16481)
-- Dependencies: 218
-- Data for Name: assessor_note; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5341 (class 0 OID 16489)
-- Dependencies: 219
-- Data for Name: audit_log; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5342 (class 0 OID 16495)
-- Dependencies: 220
-- Data for Name: box; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5343 (class 0 OID 16502)
-- Dependencies: 221
-- Data for Name: box_inventory; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5344 (class 0 OID 16508)
-- Dependencies: 222
-- Data for Name: box_inventory_item; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5345 (class 0 OID 16513)
-- Dependencies: 223
-- Data for Name: box_relocation; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5346 (class 0 OID 16517)
-- Dependencies: 224
-- Data for Name: criterion; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5347 (class 0 OID 16523)
-- Dependencies: 225
-- Data for Name: criterion_compliance; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5348 (class 0 OID 16530)
-- Dependencies: 226
-- Data for Name: criterion_crosswalk; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5349 (class 0 OID 16535)
-- Dependencies: 227
-- Data for Name: doc_edit_session; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5350 (class 0 OID 16542)
-- Dependencies: 228
-- Data for Name: document_template; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5351 (class 0 OID 16548)
-- Dependencies: 229
-- Data for Name: evidence; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5352 (class 0 OID 16560)
-- Dependencies: 230
-- Data for Name: evidence_current_version; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5353 (class 0 OID 16564)
-- Dependencies: 231
-- Data for Name: evidence_duplicate_candidate; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5354 (class 0 OID 16570)
-- Dependencies: 232
-- Data for Name: evidence_link; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5355 (class 0 OID 16578)
-- Dependencies: 233
-- Data for Name: evidence_placement; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5356 (class 0 OID 16586)
-- Dependencies: 234
-- Data for Name: evidence_requirement; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5357 (class 0 OID 16592)
-- Dependencies: 235
-- Data for Name: evidence_transfer; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5358 (class 0 OID 16599)
-- Dependencies: 236
-- Data for Name: evidence_version; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5359 (class 0 OID 16608)
-- Dependencies: 237
-- Data for Name: glossary_term; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5360 (class 0 OID 16614)
-- Dependencies: 238
-- Data for Name: import_batch; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5361 (class 0 OID 16622)
-- Dependencies: 239
-- Data for Name: import_batch_item; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5362 (class 0 OID 16627)
-- Dependencies: 240
-- Data for Name: major; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5363 (class 0 OID 16632)
-- Dependencies: 241
-- Data for Name: org_unit; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5364 (class 0 OID 16638)
-- Dependencies: 242
-- Data for Name: permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5365 (class 0 OID 16643)
-- Dependencies: 243
-- Data for Name: physical_loan; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5366 (class 0 OID 16651)
-- Dependencies: 244
-- Data for Name: portal_access_log; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5367 (class 0 OID 16657)
-- Dependencies: 245
-- Data for Name: profiles; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5368 (class 0 OID 16665)
-- Dependencies: 246
-- Data for Name: program_standard_version; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5369 (class 0 OID 16668)
-- Dependencies: 247
-- Data for Name: report_run; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5370 (class 0 OID 16674)
-- Dependencies: 248
-- Data for Name: report_template; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5371 (class 0 OID 16679)
-- Dependencies: 249
-- Data for Name: role_permissions; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5372 (class 0 OID 16684)
-- Dependencies: 250
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5373 (class 0 OID 16692)
-- Dependencies: 251
-- Data for Name: session_evidence; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5374 (class 0 OID 16696)
-- Dependencies: 252
-- Data for Name: session_member; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5375 (class 0 OID 16703)
-- Dependencies: 253
-- Data for Name: session_standard_version; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5376 (class 0 OID 16706)
-- Dependencies: 254
-- Data for Name: standard; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5377 (class 0 OID 16711)
-- Dependencies: 255
-- Data for Name: standard_set; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5378 (class 0 OID 16716)
-- Dependencies: 256
-- Data for Name: standard_set_version; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5379 (class 0 OID 16722)
-- Dependencies: 257
-- Data for Name: storage_location; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5380 (class 0 OID 16728)
-- Dependencies: 258
-- Data for Name: stored_file; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5381 (class 0 OID 16736)
-- Dependencies: 259
-- Data for Name: system_setting; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5382 (class 0 OID 16742)
-- Dependencies: 260
-- Data for Name: training_program; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5383 (class 0 OID 16748)
-- Dependencies: 261
-- Data for Name: translation_job; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5384 (class 0 OID 16754)
-- Dependencies: 262
-- Data for Name: user_roles; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5385 (class 0 OID 16759)
-- Dependencies: 263
-- Data for Name: v_box_summary; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5386 (class 0 OID 16764)
-- Dependencies: 264
-- Data for Name: v_criterion_coverage; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5387 (class 0 OID 16769)
-- Dependencies: 265
-- Data for Name: v_crosswalk; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5388 (class 0 OID 16774)
-- Dependencies: 266
-- Data for Name: v_duplicate_requirement_codes; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5389 (class 0 OID 16779)
-- Dependencies: 267
-- Data for Name: v_evidence_catalog; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5390 (class 0 OID 16784)
-- Dependencies: 268
-- Data for Name: v_evidence_matrix; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5391 (class 0 OID 16789)
-- Dependencies: 269
-- Data for Name: v_portal_evidence; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5392 (class 0 OID 16794)
-- Dependencies: 270
-- Data for Name: v_requirement_fulfillment; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5393 (class 0 OID 16799)
-- Dependencies: 271
-- Data for Name: v_standard_progress; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5394 (class 0 OID 16804)
-- Dependencies: 272
-- Data for Name: work_group_members; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5395 (class 0 OID 16808)
-- Dependencies: 273
-- Data for Name: work_groups; Type: TABLE DATA; Schema: public; Owner: postgres
--



--
-- TOC entry 5401 (class 0 OID 0)
-- Dependencies: 215
-- Name: physical_loan_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.physical_loan_seq', 1, false);


--
-- TOC entry 4931 (class 2606 OID 16913)
-- Name: accreditation_session accreditation_session_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.accreditation_session
    ADD CONSTRAINT accreditation_session_code_key UNIQUE (code);


--
-- TOC entry 4933 (class 2606 OID 16815)
-- Name: accreditation_session accreditation_session_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.accreditation_session
    ADD CONSTRAINT accreditation_session_pkey PRIMARY KEY (id);


--
-- TOC entry 4935 (class 2606 OID 16817)
-- Name: approval_event approval_event_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_event
    ADD CONSTRAINT approval_event_pkey PRIMARY KEY (id);


--
-- TOC entry 4937 (class 2606 OID 16819)
-- Name: assessor_note assessor_note_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.assessor_note
    ADD CONSTRAINT assessor_note_pkey PRIMARY KEY (id);


--
-- TOC entry 4939 (class 2606 OID 16821)
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- TOC entry 4941 (class 2606 OID 16915)
-- Name: box box_box_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box
    ADD CONSTRAINT box_box_code_key UNIQUE (box_code);


--
-- TOC entry 4949 (class 2606 OID 16827)
-- Name: box_inventory_item box_inventory_item_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_inventory_item
    ADD CONSTRAINT box_inventory_item_pkey PRIMARY KEY (id);


--
-- TOC entry 4947 (class 2606 OID 16825)
-- Name: box_inventory box_inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_inventory
    ADD CONSTRAINT box_inventory_pkey PRIMARY KEY (id);


--
-- TOC entry 4943 (class 2606 OID 16823)
-- Name: box box_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box
    ADD CONSTRAINT box_pkey PRIMARY KEY (id);


--
-- TOC entry 4951 (class 2606 OID 16829)
-- Name: box_relocation box_relocation_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_relocation
    ADD CONSTRAINT box_relocation_pkey PRIMARY KEY (id);


--
-- TOC entry 4945 (class 2606 OID 16917)
-- Name: box box_version_id_short_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box
    ADD CONSTRAINT box_version_id_short_code_key UNIQUE (version_id, short_code);


--
-- TOC entry 4957 (class 2606 OID 16921)
-- Name: criterion_compliance criterion_compliance_criterion_id_program_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_compliance
    ADD CONSTRAINT criterion_compliance_criterion_id_program_id_key UNIQUE (criterion_id, program_id);


--
-- TOC entry 4959 (class 2606 OID 16833)
-- Name: criterion_compliance criterion_compliance_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_compliance
    ADD CONSTRAINT criterion_compliance_pkey PRIMARY KEY (id);


--
-- TOC entry 4961 (class 2606 OID 16835)
-- Name: criterion_crosswalk criterion_crosswalk_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_crosswalk
    ADD CONSTRAINT criterion_crosswalk_pkey PRIMARY KEY (id);


--
-- TOC entry 4963 (class 2606 OID 16923)
-- Name: criterion_crosswalk criterion_crosswalk_source_criterion_id_target_criterion_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_crosswalk
    ADD CONSTRAINT criterion_crosswalk_source_criterion_id_target_criterion_id_key UNIQUE (source_criterion_id, target_criterion_id);


--
-- TOC entry 4953 (class 2606 OID 16831)
-- Name: criterion criterion_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion
    ADD CONSTRAINT criterion_pkey PRIMARY KEY (id);


--
-- TOC entry 4955 (class 2606 OID 16919)
-- Name: criterion criterion_version_id_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion
    ADD CONSTRAINT criterion_version_id_code_key UNIQUE (version_id, code);


--
-- TOC entry 4965 (class 2606 OID 16837)
-- Name: doc_edit_session doc_edit_session_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_edit_session
    ADD CONSTRAINT doc_edit_session_pkey PRIMARY KEY (id);


--
-- TOC entry 4967 (class 2606 OID 16925)
-- Name: document_template document_template_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.document_template
    ADD CONSTRAINT document_template_code_key UNIQUE (code);


--
-- TOC entry 4969 (class 2606 OID 16839)
-- Name: document_template document_template_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.document_template
    ADD CONSTRAINT document_template_pkey PRIMARY KEY (id);


--
-- TOC entry 4973 (class 2606 OID 16843)
-- Name: evidence_current_version evidence_current_version_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_current_version
    ADD CONSTRAINT evidence_current_version_pkey PRIMARY KEY (evidence_id, language_code);


--
-- TOC entry 4975 (class 2606 OID 16845)
-- Name: evidence_duplicate_candidate evidence_duplicate_candidate_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_duplicate_candidate
    ADD CONSTRAINT evidence_duplicate_candidate_pkey PRIMARY KEY (id);


--
-- TOC entry 4977 (class 2606 OID 16927)
-- Name: evidence_link evidence_link_evidence_id_criterion_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_link
    ADD CONSTRAINT evidence_link_evidence_id_criterion_id_key UNIQUE (evidence_id, criterion_id);


--
-- TOC entry 4979 (class 2606 OID 16847)
-- Name: evidence_link evidence_link_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_link
    ADD CONSTRAINT evidence_link_pkey PRIMARY KEY (id);


--
-- TOC entry 4971 (class 2606 OID 16841)
-- Name: evidence evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_pkey PRIMARY KEY (id);


--
-- TOC entry 4981 (class 2606 OID 16849)
-- Name: evidence_placement evidence_placement_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_placement
    ADD CONSTRAINT evidence_placement_pkey PRIMARY KEY (id);


--
-- TOC entry 4983 (class 2606 OID 16851)
-- Name: evidence_requirement evidence_requirement_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_requirement
    ADD CONSTRAINT evidence_requirement_pkey PRIMARY KEY (id);


--
-- TOC entry 4985 (class 2606 OID 16929)
-- Name: evidence_requirement evidence_requirement_version_id_source_key_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_requirement
    ADD CONSTRAINT evidence_requirement_version_id_source_key_key UNIQUE (version_id, source_key);


--
-- TOC entry 4987 (class 2606 OID 16853)
-- Name: evidence_transfer evidence_transfer_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_transfer
    ADD CONSTRAINT evidence_transfer_pkey PRIMARY KEY (id);


--
-- TOC entry 4989 (class 2606 OID 16931)
-- Name: evidence_version evidence_version_evidence_id_language_code_version_no_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_evidence_id_language_code_version_no_key UNIQUE (evidence_id, language_code, version_no);


--
-- TOC entry 4991 (class 2606 OID 16855)
-- Name: evidence_version evidence_version_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_pkey PRIMARY KEY (id);


--
-- TOC entry 4993 (class 2606 OID 16857)
-- Name: glossary_term glossary_term_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.glossary_term
    ADD CONSTRAINT glossary_term_pkey PRIMARY KEY (id);


--
-- TOC entry 4995 (class 2606 OID 16933)
-- Name: glossary_term glossary_term_term_vi_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.glossary_term
    ADD CONSTRAINT glossary_term_term_vi_key UNIQUE (term_vi);


--
-- TOC entry 4999 (class 2606 OID 16861)
-- Name: import_batch_item import_batch_item_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch_item
    ADD CONSTRAINT import_batch_item_pkey PRIMARY KEY (id);


--
-- TOC entry 4997 (class 2606 OID 16859)
-- Name: import_batch import_batch_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch
    ADD CONSTRAINT import_batch_pkey PRIMARY KEY (id);


--
-- TOC entry 5001 (class 2606 OID 16935)
-- Name: major major_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.major
    ADD CONSTRAINT major_code_key UNIQUE (code);


--
-- TOC entry 5003 (class 2606 OID 16863)
-- Name: major major_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.major
    ADD CONSTRAINT major_pkey PRIMARY KEY (id);


--
-- TOC entry 5005 (class 2606 OID 16937)
-- Name: org_unit org_unit_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.org_unit
    ADD CONSTRAINT org_unit_code_key UNIQUE (code);


--
-- TOC entry 5007 (class 2606 OID 16865)
-- Name: org_unit org_unit_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.org_unit
    ADD CONSTRAINT org_unit_pkey PRIMARY KEY (id);


--
-- TOC entry 5009 (class 2606 OID 16867)
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (code);


--
-- TOC entry 5011 (class 2606 OID 16939)
-- Name: physical_loan physical_loan_loan_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.physical_loan
    ADD CONSTRAINT physical_loan_loan_code_key UNIQUE (loan_code);


--
-- TOC entry 5013 (class 2606 OID 16869)
-- Name: physical_loan physical_loan_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.physical_loan
    ADD CONSTRAINT physical_loan_pkey PRIMARY KEY (id);


--
-- TOC entry 5015 (class 2606 OID 16871)
-- Name: portal_access_log portal_access_log_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.portal_access_log
    ADD CONSTRAINT portal_access_log_pkey PRIMARY KEY (id);


--
-- TOC entry 5017 (class 2606 OID 16941)
-- Name: profiles profiles_email_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_email_key UNIQUE (email);


--
-- TOC entry 5019 (class 2606 OID 16873)
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- TOC entry 5021 (class 2606 OID 16943)
-- Name: profiles profiles_username_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_username_key UNIQUE (username);


--
-- TOC entry 5023 (class 2606 OID 16875)
-- Name: program_standard_version program_standard_version_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.program_standard_version
    ADD CONSTRAINT program_standard_version_pkey PRIMARY KEY (program_id, version_id);


--
-- TOC entry 5025 (class 2606 OID 16877)
-- Name: report_run report_run_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_run
    ADD CONSTRAINT report_run_pkey PRIMARY KEY (id);


--
-- TOC entry 5027 (class 2606 OID 16945)
-- Name: report_template report_template_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_template
    ADD CONSTRAINT report_template_code_key UNIQUE (code);


--
-- TOC entry 5029 (class 2606 OID 16879)
-- Name: report_template report_template_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_template
    ADD CONSTRAINT report_template_pkey PRIMARY KEY (id);


--
-- TOC entry 5031 (class 2606 OID 16881)
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_code, permission_code);


--
-- TOC entry 5033 (class 2606 OID 16883)
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (code);


--
-- TOC entry 5035 (class 2606 OID 16885)
-- Name: session_evidence session_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_evidence
    ADD CONSTRAINT session_evidence_pkey PRIMARY KEY (session_id, evidence_id);


--
-- TOC entry 5037 (class 2606 OID 16887)
-- Name: session_member session_member_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_member
    ADD CONSTRAINT session_member_pkey PRIMARY KEY (id);


--
-- TOC entry 5039 (class 2606 OID 16947)
-- Name: session_member session_member_session_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_member
    ADD CONSTRAINT session_member_session_id_user_id_key UNIQUE (session_id, user_id);


--
-- TOC entry 5041 (class 2606 OID 16889)
-- Name: session_standard_version session_standard_version_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_standard_version
    ADD CONSTRAINT session_standard_version_pkey PRIMARY KEY (session_id, version_id);


--
-- TOC entry 5043 (class 2606 OID 16891)
-- Name: standard standard_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard
    ADD CONSTRAINT standard_pkey PRIMARY KEY (id);


--
-- TOC entry 5047 (class 2606 OID 16951)
-- Name: standard_set standard_set_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard_set
    ADD CONSTRAINT standard_set_code_key UNIQUE (code);


--
-- TOC entry 5049 (class 2606 OID 16893)
-- Name: standard_set standard_set_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard_set
    ADD CONSTRAINT standard_set_pkey PRIMARY KEY (id);


--
-- TOC entry 5051 (class 2606 OID 16895)
-- Name: standard_set_version standard_set_version_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard_set_version
    ADD CONSTRAINT standard_set_version_pkey PRIMARY KEY (id);


--
-- TOC entry 5053 (class 2606 OID 16953)
-- Name: standard_set_version standard_set_version_version_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard_set_version
    ADD CONSTRAINT standard_set_version_version_code_key UNIQUE (version_code);


--
-- TOC entry 5045 (class 2606 OID 16949)
-- Name: standard standard_version_id_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard
    ADD CONSTRAINT standard_version_id_code_key UNIQUE (version_id, code);


--
-- TOC entry 5055 (class 2606 OID 16955)
-- Name: storage_location storage_location_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.storage_location
    ADD CONSTRAINT storage_location_code_key UNIQUE (code);


--
-- TOC entry 5057 (class 2606 OID 16897)
-- Name: storage_location storage_location_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.storage_location
    ADD CONSTRAINT storage_location_pkey PRIMARY KEY (id);


--
-- TOC entry 5059 (class 2606 OID 16899)
-- Name: stored_file stored_file_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stored_file
    ADD CONSTRAINT stored_file_pkey PRIMARY KEY (id);


--
-- TOC entry 5061 (class 2606 OID 16957)
-- Name: stored_file stored_file_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stored_file
    ADD CONSTRAINT stored_file_storage_path_key UNIQUE (storage_path);


--
-- TOC entry 5063 (class 2606 OID 16901)
-- Name: system_setting system_setting_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.system_setting
    ADD CONSTRAINT system_setting_pkey PRIMARY KEY (key);


--
-- TOC entry 5065 (class 2606 OID 16959)
-- Name: training_program training_program_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.training_program
    ADD CONSTRAINT training_program_code_key UNIQUE (code);


--
-- TOC entry 5067 (class 2606 OID 16903)
-- Name: training_program training_program_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.training_program
    ADD CONSTRAINT training_program_pkey PRIMARY KEY (id);


--
-- TOC entry 5069 (class 2606 OID 16905)
-- Name: translation_job translation_job_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.translation_job
    ADD CONSTRAINT translation_job_pkey PRIMARY KEY (id);


--
-- TOC entry 5071 (class 2606 OID 16907)
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (user_id, role_code);


--
-- TOC entry 5073 (class 2606 OID 16909)
-- Name: work_group_members work_group_members_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_group_members
    ADD CONSTRAINT work_group_members_pkey PRIMARY KEY (group_id, user_id);


--
-- TOC entry 5075 (class 2606 OID 16961)
-- Name: work_groups work_groups_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_groups
    ADD CONSTRAINT work_groups_code_key UNIQUE (code);


--
-- TOC entry 5077 (class 2606 OID 16911)
-- Name: work_groups work_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_groups
    ADD CONSTRAINT work_groups_pkey PRIMARY KEY (id);


--
-- TOC entry 5078 (class 2606 OID 16962)
-- Name: accreditation_session accreditation_session_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.accreditation_session
    ADD CONSTRAINT accreditation_session_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5079 (class 2606 OID 16967)
-- Name: accreditation_session accreditation_session_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.accreditation_session
    ADD CONSTRAINT accreditation_session_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.training_program(id) ON DELETE RESTRICT;


--
-- TOC entry 5080 (class 2606 OID 16977)
-- Name: approval_event approval_event_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_event
    ADD CONSTRAINT approval_event_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5081 (class 2606 OID 16972)
-- Name: approval_event approval_event_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_event
    ADD CONSTRAINT approval_event_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5082 (class 2606 OID 16982)
-- Name: approval_event approval_event_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.approval_event
    ADD CONSTRAINT approval_event_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.evidence_version(id) ON DELETE SET NULL;


--
-- TOC entry 5083 (class 2606 OID 16992)
-- Name: assessor_note assessor_note_criterion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.assessor_note
    ADD CONSTRAINT assessor_note_criterion_id_fkey FOREIGN KEY (criterion_id) REFERENCES public.criterion(id) ON DELETE SET NULL;


--
-- TOC entry 5084 (class 2606 OID 16987)
-- Name: assessor_note assessor_note_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.assessor_note
    ADD CONSTRAINT assessor_note_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE SET NULL;


--
-- TOC entry 5085 (class 2606 OID 17002)
-- Name: assessor_note assessor_note_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.assessor_note
    ADD CONSTRAINT assessor_note_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.accreditation_session(id) ON DELETE CASCADE;


--
-- TOC entry 5086 (class 2606 OID 16997)
-- Name: assessor_note assessor_note_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.assessor_note
    ADD CONSTRAINT assessor_note_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- TOC entry 5087 (class 2606 OID 17007)
-- Name: audit_log audit_log_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5090 (class 2606 OID 17027)
-- Name: box_inventory box_inventory_box_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_inventory
    ADD CONSTRAINT box_inventory_box_id_fkey FOREIGN KEY (box_id) REFERENCES public.box(id) ON DELETE CASCADE;


--
-- TOC entry 5092 (class 2606 OID 17037)
-- Name: box_inventory_item box_inventory_item_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_inventory_item
    ADD CONSTRAINT box_inventory_item_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5093 (class 2606 OID 17032)
-- Name: box_inventory_item box_inventory_item_inventory_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_inventory_item
    ADD CONSTRAINT box_inventory_item_inventory_id_fkey FOREIGN KEY (inventory_id) REFERENCES public.box_inventory(id) ON DELETE CASCADE;


--
-- TOC entry 5091 (class 2606 OID 17022)
-- Name: box_inventory box_inventory_performed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_inventory
    ADD CONSTRAINT box_inventory_performed_by_fkey FOREIGN KEY (performed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5088 (class 2606 OID 17017)
-- Name: box box_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box
    ADD CONSTRAINT box_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.storage_location(id) ON DELETE RESTRICT;


--
-- TOC entry 5094 (class 2606 OID 17057)
-- Name: box_relocation box_relocation_box_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_relocation
    ADD CONSTRAINT box_relocation_box_id_fkey FOREIGN KEY (box_id) REFERENCES public.box(id) ON DELETE CASCADE;


--
-- TOC entry 5095 (class 2606 OID 17042)
-- Name: box_relocation box_relocation_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_relocation
    ADD CONSTRAINT box_relocation_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5096 (class 2606 OID 17047)
-- Name: box_relocation box_relocation_from_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_relocation
    ADD CONSTRAINT box_relocation_from_location_id_fkey FOREIGN KEY (from_location_id) REFERENCES public.storage_location(id) ON DELETE RESTRICT;


--
-- TOC entry 5097 (class 2606 OID 17062)
-- Name: box_relocation box_relocation_moved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_relocation
    ADD CONSTRAINT box_relocation_moved_by_fkey FOREIGN KEY (moved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5098 (class 2606 OID 17052)
-- Name: box_relocation box_relocation_to_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box_relocation
    ADD CONSTRAINT box_relocation_to_location_id_fkey FOREIGN KEY (to_location_id) REFERENCES public.storage_location(id) ON DELETE RESTRICT;


--
-- TOC entry 5089 (class 2606 OID 17012)
-- Name: box box_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.box
    ADD CONSTRAINT box_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE RESTRICT;


--
-- TOC entry 5101 (class 2606 OID 17077)
-- Name: criterion_compliance criterion_compliance_assessed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_compliance
    ADD CONSTRAINT criterion_compliance_assessed_by_fkey FOREIGN KEY (assessed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5102 (class 2606 OID 17087)
-- Name: criterion_compliance criterion_compliance_criterion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_compliance
    ADD CONSTRAINT criterion_compliance_criterion_id_fkey FOREIGN KEY (criterion_id) REFERENCES public.criterion(id) ON DELETE CASCADE;


--
-- TOC entry 5103 (class 2606 OID 17082)
-- Name: criterion_compliance criterion_compliance_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_compliance
    ADD CONSTRAINT criterion_compliance_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.training_program(id) ON DELETE CASCADE;


--
-- TOC entry 5104 (class 2606 OID 17092)
-- Name: criterion_crosswalk criterion_crosswalk_source_criterion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_crosswalk
    ADD CONSTRAINT criterion_crosswalk_source_criterion_id_fkey FOREIGN KEY (source_criterion_id) REFERENCES public.criterion(id) ON DELETE CASCADE;


--
-- TOC entry 5105 (class 2606 OID 17097)
-- Name: criterion_crosswalk criterion_crosswalk_target_criterion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion_crosswalk
    ADD CONSTRAINT criterion_crosswalk_target_criterion_id_fkey FOREIGN KEY (target_criterion_id) REFERENCES public.criterion(id) ON DELETE CASCADE;


--
-- TOC entry 5099 (class 2606 OID 17067)
-- Name: criterion criterion_standard_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion
    ADD CONSTRAINT criterion_standard_id_fkey FOREIGN KEY (standard_id) REFERENCES public.standard(id) ON DELETE CASCADE;


--
-- TOC entry 5100 (class 2606 OID 17072)
-- Name: criterion criterion_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.criterion
    ADD CONSTRAINT criterion_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5106 (class 2606 OID 17107)
-- Name: doc_edit_session doc_edit_session_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_edit_session
    ADD CONSTRAINT doc_edit_session_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- TOC entry 5107 (class 2606 OID 17102)
-- Name: doc_edit_session doc_edit_session_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.doc_edit_session
    ADD CONSTRAINT doc_edit_session_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.evidence_version(id) ON DELETE CASCADE;


--
-- TOC entry 5108 (class 2606 OID 17127)
-- Name: document_template document_template_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.document_template
    ADD CONSTRAINT document_template_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5109 (class 2606 OID 17117)
-- Name: document_template document_template_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.document_template
    ADD CONSTRAINT document_template_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5110 (class 2606 OID 17112)
-- Name: document_template document_template_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.document_template
    ADD CONSTRAINT document_template_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.stored_file(id) ON DELETE RESTRICT;


--
-- TOC entry 5111 (class 2606 OID 17122)
-- Name: document_template document_template_requirement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.document_template
    ADD CONSTRAINT document_template_requirement_id_fkey FOREIGN KEY (requirement_id) REFERENCES public.evidence_requirement(id) ON DELETE SET NULL;


--
-- TOC entry 5112 (class 2606 OID 17157)
-- Name: evidence evidence_assignee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5113 (class 2606 OID 17132)
-- Name: evidence evidence_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5118 (class 2606 OID 17167)
-- Name: evidence_current_version evidence_current_version_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_current_version
    ADD CONSTRAINT evidence_current_version_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5119 (class 2606 OID 17162)
-- Name: evidence_current_version evidence_current_version_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_current_version
    ADD CONSTRAINT evidence_current_version_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.evidence_version(id) ON DELETE RESTRICT;


--
-- TOC entry 5120 (class 2606 OID 17177)
-- Name: evidence_duplicate_candidate evidence_duplicate_candidate_evidence_a_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_duplicate_candidate
    ADD CONSTRAINT evidence_duplicate_candidate_evidence_a_id_fkey FOREIGN KEY (evidence_a_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5121 (class 2606 OID 17182)
-- Name: evidence_duplicate_candidate evidence_duplicate_candidate_evidence_b_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_duplicate_candidate
    ADD CONSTRAINT evidence_duplicate_candidate_evidence_b_id_fkey FOREIGN KEY (evidence_b_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5122 (class 2606 OID 17172)
-- Name: evidence_duplicate_candidate evidence_duplicate_candidate_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_duplicate_candidate
    ADD CONSTRAINT evidence_duplicate_candidate_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5123 (class 2606 OID 17187)
-- Name: evidence_link evidence_link_criterion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_link
    ADD CONSTRAINT evidence_link_criterion_id_fkey FOREIGN KEY (criterion_id) REFERENCES public.criterion(id) ON DELETE CASCADE;


--
-- TOC entry 5124 (class 2606 OID 17202)
-- Name: evidence_link evidence_link_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_link
    ADD CONSTRAINT evidence_link_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5125 (class 2606 OID 17197)
-- Name: evidence_link evidence_link_linked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_link
    ADD CONSTRAINT evidence_link_linked_by_fkey FOREIGN KEY (linked_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5126 (class 2606 OID 17192)
-- Name: evidence_link evidence_link_requirement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_link
    ADD CONSTRAINT evidence_link_requirement_id_fkey FOREIGN KEY (requirement_id) REFERENCES public.evidence_requirement(id) ON DELETE SET NULL;


--
-- TOC entry 5114 (class 2606 OID 17142)
-- Name: evidence evidence_origin_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_origin_version_id_fkey FOREIGN KEY (origin_version_id) REFERENCES public.standard_set_version(id) ON DELETE RESTRICT;


--
-- TOC entry 5115 (class 2606 OID 17152)
-- Name: evidence evidence_owner_unit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_owner_unit_id_fkey FOREIGN KEY (owner_unit_id) REFERENCES public.org_unit(id) ON DELETE SET NULL;


--
-- TOC entry 5127 (class 2606 OID 17212)
-- Name: evidence_placement evidence_placement_box_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_placement
    ADD CONSTRAINT evidence_placement_box_id_fkey FOREIGN KEY (box_id) REFERENCES public.box(id) ON DELETE RESTRICT;


--
-- TOC entry 5128 (class 2606 OID 17217)
-- Name: evidence_placement evidence_placement_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_placement
    ADD CONSTRAINT evidence_placement_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5129 (class 2606 OID 17207)
-- Name: evidence_placement evidence_placement_placed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_placement
    ADD CONSTRAINT evidence_placement_placed_by_fkey FOREIGN KEY (placed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5116 (class 2606 OID 17147)
-- Name: evidence evidence_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.training_program(id) ON DELETE RESTRICT;


--
-- TOC entry 5130 (class 2606 OID 17227)
-- Name: evidence_requirement evidence_requirement_criterion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_requirement
    ADD CONSTRAINT evidence_requirement_criterion_id_fkey FOREIGN KEY (criterion_id) REFERENCES public.criterion(id) ON DELETE CASCADE;


--
-- TOC entry 5117 (class 2606 OID 17137)
-- Name: evidence evidence_requirement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence
    ADD CONSTRAINT evidence_requirement_id_fkey FOREIGN KEY (requirement_id) REFERENCES public.evidence_requirement(id) ON DELETE SET NULL;


--
-- TOC entry 5131 (class 2606 OID 17222)
-- Name: evidence_requirement evidence_requirement_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_requirement
    ADD CONSTRAINT evidence_requirement_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5132 (class 2606 OID 17232)
-- Name: evidence_transfer evidence_transfer_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_transfer
    ADD CONSTRAINT evidence_transfer_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5133 (class 2606 OID 17252)
-- Name: evidence_transfer evidence_transfer_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_transfer
    ADD CONSTRAINT evidence_transfer_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5134 (class 2606 OID 17237)
-- Name: evidence_transfer evidence_transfer_from_box_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_transfer
    ADD CONSTRAINT evidence_transfer_from_box_id_fkey FOREIGN KEY (from_box_id) REFERENCES public.box(id) ON DELETE RESTRICT;


--
-- TOC entry 5135 (class 2606 OID 17247)
-- Name: evidence_transfer evidence_transfer_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_transfer
    ADD CONSTRAINT evidence_transfer_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5136 (class 2606 OID 17242)
-- Name: evidence_transfer evidence_transfer_to_box_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_transfer
    ADD CONSTRAINT evidence_transfer_to_box_id_fkey FOREIGN KEY (to_box_id) REFERENCES public.box(id) ON DELETE RESTRICT;


--
-- TOC entry 5137 (class 2606 OID 17262)
-- Name: evidence_version evidence_version_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5138 (class 2606 OID 17267)
-- Name: evidence_version evidence_version_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5139 (class 2606 OID 17277)
-- Name: evidence_version evidence_version_docx_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_docx_file_id_fkey FOREIGN KEY (docx_file_id) REFERENCES public.stored_file(id) ON DELETE SET NULL;


--
-- TOC entry 5140 (class 2606 OID 17287)
-- Name: evidence_version evidence_version_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5141 (class 2606 OID 17272)
-- Name: evidence_version evidence_version_pdf_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_pdf_file_id_fkey FOREIGN KEY (pdf_file_id) REFERENCES public.stored_file(id) ON DELETE SET NULL;


--
-- TOC entry 5142 (class 2606 OID 17282)
-- Name: evidence_version evidence_version_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.document_template(id) ON DELETE SET NULL;


--
-- TOC entry 5143 (class 2606 OID 17257)
-- Name: evidence_version evidence_version_translated_from_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.evidence_version
    ADD CONSTRAINT evidence_version_translated_from_version_id_fkey FOREIGN KEY (translated_from_version_id) REFERENCES public.evidence_version(id) ON DELETE SET NULL;


--
-- TOC entry 5144 (class 2606 OID 17292)
-- Name: import_batch import_batch_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch
    ADD CONSTRAINT import_batch_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5147 (class 2606 OID 17307)
-- Name: import_batch_item import_batch_item_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch_item
    ADD CONSTRAINT import_batch_item_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.import_batch(id) ON DELETE CASCADE;


--
-- TOC entry 5148 (class 2606 OID 17312)
-- Name: import_batch_item import_batch_item_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch_item
    ADD CONSTRAINT import_batch_item_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE SET NULL;


--
-- TOC entry 5145 (class 2606 OID 17302)
-- Name: import_batch import_batch_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch
    ADD CONSTRAINT import_batch_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.training_program(id) ON DELETE CASCADE;


--
-- TOC entry 5146 (class 2606 OID 17297)
-- Name: import_batch import_batch_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.import_batch
    ADD CONSTRAINT import_batch_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5149 (class 2606 OID 17317)
-- Name: org_unit org_unit_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.org_unit
    ADD CONSTRAINT org_unit_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.org_unit(id) ON DELETE SET NULL;


--
-- TOC entry 5150 (class 2606 OID 17327)
-- Name: physical_loan physical_loan_borrower_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.physical_loan
    ADD CONSTRAINT physical_loan_borrower_id_fkey FOREIGN KEY (borrower_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5151 (class 2606 OID 17332)
-- Name: physical_loan physical_loan_box_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.physical_loan
    ADD CONSTRAINT physical_loan_box_id_fkey FOREIGN KEY (box_id) REFERENCES public.box(id) ON DELETE RESTRICT;


--
-- TOC entry 5152 (class 2606 OID 17322)
-- Name: physical_loan physical_loan_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.physical_loan
    ADD CONSTRAINT physical_loan_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE SET NULL;


--
-- TOC entry 5153 (class 2606 OID 17347)
-- Name: portal_access_log portal_access_log_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.portal_access_log
    ADD CONSTRAINT portal_access_log_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE SET NULL;


--
-- TOC entry 5154 (class 2606 OID 17342)
-- Name: portal_access_log portal_access_log_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.portal_access_log
    ADD CONSTRAINT portal_access_log_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.accreditation_session(id) ON DELETE CASCADE;


--
-- TOC entry 5155 (class 2606 OID 17337)
-- Name: portal_access_log portal_access_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.portal_access_log
    ADD CONSTRAINT portal_access_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- TOC entry 5156 (class 2606 OID 17352)
-- Name: portal_access_log portal_access_log_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.portal_access_log
    ADD CONSTRAINT portal_access_log_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.evidence_version(id) ON DELETE SET NULL;


--
-- TOC entry 5157 (class 2606 OID 17357)
-- Name: profiles profiles_org_unit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_org_unit_id_fkey FOREIGN KEY (org_unit_id) REFERENCES public.org_unit(id) ON DELETE SET NULL;


--
-- TOC entry 5158 (class 2606 OID 17367)
-- Name: program_standard_version program_standard_version_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.program_standard_version
    ADD CONSTRAINT program_standard_version_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.training_program(id) ON DELETE CASCADE;


--
-- TOC entry 5159 (class 2606 OID 17362)
-- Name: program_standard_version program_standard_version_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.program_standard_version
    ADD CONSTRAINT program_standard_version_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5160 (class 2606 OID 17382)
-- Name: report_run report_run_generated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_run
    ADD CONSTRAINT report_run_generated_by_fkey FOREIGN KEY (generated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5161 (class 2606 OID 17377)
-- Name: report_run report_run_output_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_run
    ADD CONSTRAINT report_run_output_file_id_fkey FOREIGN KEY (output_file_id) REFERENCES public.stored_file(id) ON DELETE SET NULL;


--
-- TOC entry 5162 (class 2606 OID 17392)
-- Name: report_run report_run_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_run
    ADD CONSTRAINT report_run_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.training_program(id) ON DELETE CASCADE;


--
-- TOC entry 5163 (class 2606 OID 17387)
-- Name: report_run report_run_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_run
    ADD CONSTRAINT report_run_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.report_template(id) ON DELETE SET NULL;


--
-- TOC entry 5164 (class 2606 OID 17372)
-- Name: report_run report_run_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_run
    ADD CONSTRAINT report_run_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5165 (class 2606 OID 17397)
-- Name: report_template report_template_template_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.report_template
    ADD CONSTRAINT report_template_template_file_id_fkey FOREIGN KEY (template_file_id) REFERENCES public.stored_file(id) ON DELETE SET NULL;


--
-- TOC entry 5166 (class 2606 OID 17407)
-- Name: role_permissions role_permissions_permission_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_code_fkey FOREIGN KEY (permission_code) REFERENCES public.permissions(code) ON DELETE CASCADE;


--
-- TOC entry 5167 (class 2606 OID 17402)
-- Name: role_permissions role_permissions_role_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_code_fkey FOREIGN KEY (role_code) REFERENCES public.roles(code) ON DELETE CASCADE;


--
-- TOC entry 5168 (class 2606 OID 17412)
-- Name: session_evidence session_evidence_evidence_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_evidence
    ADD CONSTRAINT session_evidence_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES public.evidence(id) ON DELETE CASCADE;


--
-- TOC entry 5169 (class 2606 OID 17422)
-- Name: session_evidence session_evidence_published_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_evidence
    ADD CONSTRAINT session_evidence_published_by_fkey FOREIGN KEY (published_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5170 (class 2606 OID 17417)
-- Name: session_evidence session_evidence_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_evidence
    ADD CONSTRAINT session_evidence_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.accreditation_session(id) ON DELETE CASCADE;


--
-- TOC entry 5171 (class 2606 OID 17437)
-- Name: session_member session_member_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_member
    ADD CONSTRAINT session_member_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5172 (class 2606 OID 17442)
-- Name: session_member session_member_revoked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_member
    ADD CONSTRAINT session_member_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5173 (class 2606 OID 17432)
-- Name: session_member session_member_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_member
    ADD CONSTRAINT session_member_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.accreditation_session(id) ON DELETE CASCADE;


--
-- TOC entry 5174 (class 2606 OID 17427)
-- Name: session_member session_member_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_member
    ADD CONSTRAINT session_member_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- TOC entry 5175 (class 2606 OID 17447)
-- Name: session_standard_version session_standard_version_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_standard_version
    ADD CONSTRAINT session_standard_version_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.accreditation_session(id) ON DELETE CASCADE;


--
-- TOC entry 5176 (class 2606 OID 17452)
-- Name: session_standard_version session_standard_version_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_standard_version
    ADD CONSTRAINT session_standard_version_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5178 (class 2606 OID 17462)
-- Name: standard_set_version standard_set_version_set_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard_set_version
    ADD CONSTRAINT standard_set_version_set_id_fkey FOREIGN KEY (set_id) REFERENCES public.standard_set(id) ON DELETE CASCADE;


--
-- TOC entry 5177 (class 2606 OID 17457)
-- Name: standard standard_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.standard
    ADD CONSTRAINT standard_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.standard_set_version(id) ON DELETE CASCADE;


--
-- TOC entry 5179 (class 2606 OID 17467)
-- Name: storage_location storage_location_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.storage_location
    ADD CONSTRAINT storage_location_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.storage_location(id) ON DELETE RESTRICT;


--
-- TOC entry 5180 (class 2606 OID 17472)
-- Name: stored_file stored_file_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stored_file
    ADD CONSTRAINT stored_file_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5181 (class 2606 OID 17477)
-- Name: system_setting system_setting_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.system_setting
    ADD CONSTRAINT system_setting_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5182 (class 2606 OID 17482)
-- Name: training_program training_program_major_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.training_program
    ADD CONSTRAINT training_program_major_id_fkey FOREIGN KEY (major_id) REFERENCES public.major(id) ON DELETE RESTRICT;


--
-- TOC entry 5183 (class 2606 OID 17487)
-- Name: training_program training_program_org_unit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.training_program
    ADD CONSTRAINT training_program_org_unit_id_fkey FOREIGN KEY (org_unit_id) REFERENCES public.org_unit(id) ON DELETE SET NULL;


--
-- TOC entry 5184 (class 2606 OID 17507)
-- Name: translation_job translation_job_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.translation_job
    ADD CONSTRAINT translation_job_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5185 (class 2606 OID 17497)
-- Name: translation_job translation_job_result_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.translation_job
    ADD CONSTRAINT translation_job_result_version_id_fkey FOREIGN KEY (result_version_id) REFERENCES public.evidence_version(id) ON DELETE SET NULL;


--
-- TOC entry 5186 (class 2606 OID 17492)
-- Name: translation_job translation_job_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.translation_job
    ADD CONSTRAINT translation_job_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5187 (class 2606 OID 17502)
-- Name: translation_job translation_job_source_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.translation_job
    ADD CONSTRAINT translation_job_source_version_id_fkey FOREIGN KEY (source_version_id) REFERENCES public.evidence_version(id) ON DELETE CASCADE;


--
-- TOC entry 5188 (class 2606 OID 17512)
-- Name: user_roles user_roles_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- TOC entry 5189 (class 2606 OID 17522)
-- Name: user_roles user_roles_role_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_code_fkey FOREIGN KEY (role_code) REFERENCES public.roles(code) ON DELETE RESTRICT;


--
-- TOC entry 5190 (class 2606 OID 17517)
-- Name: user_roles user_roles_scope_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_scope_program_id_fkey FOREIGN KEY (scope_program_id) REFERENCES public.training_program(id) ON DELETE SET NULL;


--
-- TOC entry 5191 (class 2606 OID 17527)
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- TOC entry 5192 (class 2606 OID 17537)
-- Name: work_group_members work_group_members_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_group_members
    ADD CONSTRAINT work_group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.work_groups(id) ON DELETE CASCADE;


--
-- TOC entry 5193 (class 2606 OID 17532)
-- Name: work_group_members work_group_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_group_members
    ADD CONSTRAINT work_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


-- Completed on 2026-12-19 17:56:49

--
-- PostgreSQL database dump complete
--

SET search_path TO public;

-- =============================================================================
-- QEMS v7 — Bản vá tương thích CSDL THUCTAPNGANH_6214fd94.sql cho phân hệ SOẠN THẢO
-- Tương thích: PostgreSQL 16 (chạy idempotent sau khi restore THUCTAPNGANH_6214fd94.sql)
-- Nguyên tắc: Chỉ bổ sung (ADD TABLE / ADD COLUMN / ADD CONSTRAINT / CREATE INDEX / VIEW),
--             KHÔNG DROP bảng hay xóa dữ liệu hiện có.
-- =============================================================================

BEGIN;

-- Đảm bảo extension sinh UUID (gen_random_uuid) sẵn sàng
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Bổ sung IDENTITY cho các khóa chính bigint đang thiếu auto-increment
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    tbl text;
    tables_with_bigint_id text[] := ARRAY[
        'org_unit', 'major', 'training_program', 'standard_set', 'standard_set_version',
        'standard', 'criterion', 'evidence_requirement', 'storage_location', 'box',
        'document_template', 'evidence_link', 'evidence_placement', 'doc_edit_session',
        'evidence_duplicate_candidate', 'approval_event', 'audit_log', 'translation_job',
        'glossary_term', 'physical_loan', 'box_inventory', 'box_inventory_item',
        'box_relocation', 'evidence_transfer', 'accreditation_session', 'session_member',
        'assessor_note', 'portal_access_log', 'criterion_compliance', 'criterion_crosswalk',
        'import_batch_item', 'report_template', 'report_run', 'work_groups'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables_with_bigint_id LOOP
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = tbl
              AND column_name = 'id'
              AND data_type = 'bigint'
              AND is_identity = 'NO'
              AND column_default IS NULL
        ) THEN
            EXECUTE format(
                'ALTER TABLE public.%I ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY',
                tbl
            );
        END IF;
    END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Bảng public.evidence — Bổ sung ràng buộc & index cho phân hệ Soạn thảo
-- -----------------------------------------------------------------------------
ALTER TABLE public.evidence
    ADD COLUMN IF NOT EXISTS due_date date,
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS ix_evidence_code
    ON public.evidence (evidence_code);

CREATE INDEX IF NOT EXISTS ix_evidence_program_req
    ON public.evidence (program_id, requirement_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_evidence_program_code
    ON public.evidence (program_id, evidence_code);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_evidence_status'
    ) THEN
        ALTER TABLE public.evidence
            ADD CONSTRAINT ck_evidence_status
            CHECK (status IN ('EMPTY', 'DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'SUPERSEDED'));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_evidence_confidentiality'
    ) THEN
        ALTER TABLE public.evidence
            ADD CONSTRAINT ck_evidence_confidentiality
            CHECK (confidentiality IN ('PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Bảng public.document_template — Bổ sung metadata tạo văn bản từ mẫu (nhóm D)
-- -----------------------------------------------------------------------------
ALTER TABLE public.document_template
    ALTER COLUMN file_id DROP NOT NULL;

ALTER TABLE public.document_template
    ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS standard_set_version_id bigint,
    ADD COLUMN IF NOT EXISTS schema_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'document_template_standard_set_version_id_fkey'
    ) THEN
        ALTER TABLE public.document_template
            ADD CONSTRAINT document_template_standard_set_version_id_fkey
            FOREIGN KEY (standard_set_version_id)
            REFERENCES public.standard_set_version(id)
            ON DELETE SET NULL;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_document_template_status'
    ) THEN
        ALTER TABLE public.document_template
            ADD CONSTRAINT ck_document_template_status
            CHECK (status IN ('DRAFT', 'APPROVED', 'ARCHIVED'));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Bảng public.evidence_version — Bổ sung cột nguồn gốc, SHA-256 & NĐ 30/2020
--    (Tương ứng migration 0006_evidence_version_nd30_compliance.py)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'evidence_version'
          AND column_name = 'language_code'
          AND (data_type <> 'character varying' OR COALESCE(character_maximum_length, 0) < 16)
    ) THEN
        DROP VIEW IF EXISTS public.v_soan_thao_version_detail;
        DROP VIEW IF EXISTS public.v_soan_thao_evidence_catalog;
        ALTER TABLE public.evidence_version
            ALTER COLUMN language_code TYPE varchar(16) USING btrim(language_code);
    END IF;
END $$;

ALTER TABLE public.evidence_version
    ADD COLUMN IF NOT EXISTS source varchar(16) NOT NULL DEFAULT 'UPLOAD',
    ADD COLUMN IF NOT EXISTS file_sha256 char(64) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS change_note text,
    ADD COLUMN IF NOT EXISTS content_preview text,
    ADD COLUMN IF NOT EXISTS format_check_json jsonb,
    ADD COLUMN IF NOT EXISTS format_score smallint,
    ADD COLUMN IF NOT EXISTS format_grade char(1),
    ADD COLUMN IF NOT EXISTS rule_set_version varchar(32),
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS ix_evidence_version_file_sha256
    ON public.evidence_version (file_sha256);

CREATE INDEX IF NOT EXISTS ix_evidence_version_status
    ON public.evidence_version (status);

CREATE INDEX IF NOT EXISTS ix_evidence_version_lang
    ON public.evidence_version (language_code);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_evidence_version_status'
    ) THEN
        ALTER TABLE public.evidence_version
            ADD CONSTRAINT ck_evidence_version_status
            CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'SUPERSEDED', 'REJECTED'));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_evidence_version_source'
    ) THEN
        ALTER TABLE public.evidence_version
            ADD CONSTRAINT ck_evidence_version_source
            CHECK (source IN ('TEMPLATE', 'EDITOR', 'ONLYOFFICE_EDIT', 'UPLOAD', 'EXTERNAL_UPLOAD', 'RESTORE', 'AUTOFIX'));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_evidence_version_format_score'
    ) THEN
        ALTER TABLE public.evidence_version
            ADD CONSTRAINT ck_evidence_version_format_score
            CHECK (format_score IS NULL OR (format_score >= 0 AND format_score <= 100));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_evidence_version_format_grade'
    ) THEN
        ALTER TABLE public.evidence_version
            ADD CONSTRAINT ck_evidence_version_format_grade
            CHECK (format_grade IS NULL OR format_grade IN ('A', 'B', 'C', 'D'));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Bảng public.evidence_current_version — Hỗ trợ language_code varchar(16) & updated_by
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'evidence_current_version'
          AND column_name = 'language_code'
          AND (data_type <> 'character varying' OR COALESCE(character_maximum_length, 0) < 16)
    ) THEN
        DROP VIEW IF EXISTS public.v_soan_thao_version_detail;
        DROP VIEW IF EXISTS public.v_soan_thao_evidence_catalog;
        ALTER TABLE public.evidence_current_version
            ALTER COLUMN language_code TYPE varchar(16) USING btrim(language_code);
    END IF;
END $$;

ALTER TABLE public.evidence_current_version
    ADD COLUMN IF NOT EXISTS updated_by uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'evidence_current_version_updated_by_fkey'
    ) THEN
        ALTER TABLE public.evidence_current_version
            ADD CONSTRAINT evidence_current_version_updated_by_fkey
            FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 6. Bảng public.doc_edit_session — Khóa phiên biên tập OnlyOffice & heartbeat
--    (Tương ứng migration 0004_doc_edit_session_last_seen_at.py)
-- -----------------------------------------------------------------------------
ALTER TABLE public.doc_edit_session
    ALTER COLUMN editor_engine SET DEFAULT 'ONLYOFFICE';

ALTER TABLE public.doc_edit_session
    ADD COLUMN IF NOT EXISTS document_key varchar(128),
    ADD COLUMN IF NOT EXISTS callback_url varchar(512),
    ADD COLUMN IF NOT EXISTS last_seen_at timestamptz,
    ADD COLUMN IF NOT EXISTS ended_at timestamptz;

CREATE INDEX IF NOT EXISTS ix_doc_edit_session_ver_start
    ON public.doc_edit_session (version_id, started_at);

CREATE INDEX IF NOT EXISTS ix_doc_edit_session_last_seen
    ON public.doc_edit_session (last_seen_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_doc_edit_session_active_key
    ON public.doc_edit_session (document_key)
    WHERE document_key IS NOT NULL AND status IN ('OPENED', 'OPEN', 'ACTIVE', 'SAVED');

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_doc_edit_session_status'
    ) THEN
        ALTER TABLE public.doc_edit_session
            ADD CONSTRAINT ck_doc_edit_session_status
            CHECK (status IN ('OPENED', 'OPEN', 'ACTIVE', 'SAVED', 'ABORTED', 'CLOSED'));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 7. Bảng public.evidence_duplicate_candidate — Đối chiếu trùng lặp theo phiên bản
--    (Tương ứng migration 0005_duplicate_candidate_reason.py)
-- -----------------------------------------------------------------------------
ALTER TABLE public.evidence_duplicate_candidate
    ADD COLUMN IF NOT EXISTS evidence_version_id uuid,
    ADD COLUMN IF NOT EXISTS matched_version_id uuid,
    ADD COLUMN IF NOT EXISTS sha256_hash char(64),
    ADD COLUMN IF NOT EXISTS detected_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE INDEX IF NOT EXISTS ix_dup_candidate_sha256
    ON public.evidence_duplicate_candidate (sha256_hash);

CREATE UNIQUE INDEX IF NOT EXISTS uq_duplicate_candidate_pair
    ON public.evidence_duplicate_candidate (evidence_version_id, matched_version_id)
    WHERE evidence_version_id IS NOT NULL AND matched_version_id IS NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'evidence_duplicate_candidate_ev_ver_fkey'
    ) THEN
        ALTER TABLE public.evidence_duplicate_candidate
            ADD CONSTRAINT evidence_duplicate_candidate_ev_ver_fkey
            FOREIGN KEY (evidence_version_id) REFERENCES public.evidence_version(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'evidence_duplicate_candidate_matched_ver_fkey'
    ) THEN
        ALTER TABLE public.evidence_duplicate_candidate
            ADD CONSTRAINT evidence_duplicate_candidate_matched_ver_fkey
            FOREIGN KEY (matched_version_id) REFERENCES public.evidence_version(id) ON DELETE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_dup_candidate_status'
    ) THEN
        ALTER TABLE public.evidence_duplicate_candidate
            ADD CONSTRAINT ck_dup_candidate_status
            CHECK (status IN ('PENDING', 'CONFIRMED', 'DISMISSED'));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 8. Bảng public.approval_event & public.audit_log — Đồng bộ trường lịch sử duyệt
-- -----------------------------------------------------------------------------
ALTER TABLE public.approval_event
    ADD COLUMN IF NOT EXISTS from_status varchar(32),
    ADD COLUMN IF NOT EXISTS to_status varchar(32),
    ADD COLUMN IF NOT EXISTS new_values jsonb;

ALTER TABLE public.audit_log
    ADD COLUMN IF NOT EXISTS ip_address inet;

-- -----------------------------------------------------------------------------
-- 9. Bảng MỚI: public.evidence_draft — Lưu nháp DraftData JSON NĐ 30/2020
--    (Tương ứng migration 0007_evidence_draft.py)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evidence_draft (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    evidence_id uuid NOT NULL REFERENCES public.evidence(id) ON DELETE CASCADE,
    doc_type varchar(16) NOT NULL DEFAULT 'CV',
    draft_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_evidence_draft_doc_type
        CHECK (doc_type IN ('QD', 'CV', 'TB', 'KH', 'BC', 'BB', 'TTR', 'HD'))
);

CREATE INDEX IF NOT EXISTS ix_evidence_draft_ev_upd
    ON public.evidence_draft (evidence_id, updated_at DESC);

-- -----------------------------------------------------------------------------
-- 10. Bảng MỚI: public.institution_profile — Sổ tay cơ quan ban hành NĐ 30/2020
--     (Thay thế/bổ sung cấu hình cục bộ institution_profile.json)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.institution_profile (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    program_id bigint REFERENCES public.training_program(id) ON DELETE SET NULL,
    org_unit_id bigint REFERENCES public.org_unit(id) ON DELETE SET NULL,
    ten_co_quan_chu_quan text NOT NULL DEFAULT '',
    ten_co_quan text NOT NULL,
    ky_hieu_co_quan varchar(32) NOT NULL,
    dia_danh text NOT NULL,
    dia_chi text NOT NULL DEFAULT '',
    email text NOT NULL DEFAULT '',
    website text NOT NULL DEFAULT '',
    dien_thoai text NOT NULL DEFAULT '',
    fax text NOT NULL DEFAULT '',
    danh_sach_nguoi_ky jsonb NOT NULL DEFAULT '[]'::jsonb,
    danh_sach_don_vi_soan jsonb NOT NULL DEFAULT '[]'::jsonb,
    noi_nhan_mac_dinh jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_default boolean NOT NULL DEFAULT false,
    updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_institution_profile_default
    ON public.institution_profile (is_default)
    WHERE is_default = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_institution_profile_program
    ON public.institution_profile (program_id)
    WHERE program_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 11. View tương thích cho phân hệ SOẠN THẢO (không động chạm 9 bảng v_* gốc)
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.v_soan_thao_version_detail;
DROP VIEW IF EXISTS public.v_soan_thao_evidence_catalog;

CREATE VIEW public.v_soan_thao_evidence_catalog AS
SELECT
    e.id,
    e.evidence_code AS code,
    e.title,
    e.title_en,
    e.document_number,
    e.issued_on,
    e.issuing_authority,
    e.confidentiality,
    e.period_label,
    e.keywords,
    e.description,
    e.owner_unit_id,
    e.owner_unit_text AS org_unit_name,
    e.program_id,
    e.origin_version_id AS standard_set_version_id,
    e.requirement_id,
    e.status,
    e.assignee_id,
    e.assignee_label AS assignee_name,
    e.due_date,
    e.is_deleted,
    e.updated_at,
    cv.version_id AS current_version_id,
    ev.version_no AS current_version_no,
    ev.language_code AS current_language_code,
    ev.format_score,
    ev.format_grade,
    ev.rule_set_version,
    (SELECT count(*) FROM public.evidence_version v WHERE v.evidence_id = e.id) AS version_count,
    (SELECT count(*) FROM public.evidence_draft d WHERE d.evidence_id = e.id) AS draft_count
FROM public.evidence e
LEFT JOIN public.evidence_current_version cv
    ON cv.evidence_id = e.id AND cv.language_code = 'vi'
LEFT JOIN public.evidence_version ev
    ON ev.id = cv.version_id
WHERE e.is_deleted = false;

CREATE VIEW public.v_soan_thao_version_detail AS
SELECT
    v.id,
    v.evidence_id,
    e.evidence_code,
    e.title AS evidence_title,
    v.version_no,
    v.language_code,
    v.status,
    v.source,
    v.template_id,
    dt.code AS template_code,
    v.docx_file_id,
    df.original_name AS docx_filename,
    df.size_bytes AS docx_size_bytes,
    df.sha256 AS docx_sha256,
    v.pdf_file_id,
    pf.original_name AS pdf_filename,
    pf.size_bytes AS pdf_size_bytes,
    pf.sha256 AS pdf_sha256,
    COALESCE(NULLIF(v.file_sha256, ''), df.sha256, pf.sha256) AS file_sha256,
    COALESCE(v.change_note, v.note, '') AS change_note,
    v.content_preview,
    v.format_score,
    v.format_grade,
    v.rule_set_version,
    v.format_check_json,
    v.translated_from_version_id,
    v.created_by,
    p.full_name AS created_by_name,
    v.approved_by,
    ap.full_name AS approved_by_name,
    v.created_at,
    v.updated_at,
    v.approved_at,
    (cv.version_id IS NOT NULL) AS is_current
FROM public.evidence_version v
JOIN public.evidence e ON e.id = v.evidence_id
LEFT JOIN public.document_template dt ON dt.id = v.template_id
LEFT JOIN public.stored_file df ON df.id = v.docx_file_id
LEFT JOIN public.stored_file pf ON pf.id = v.pdf_file_id
LEFT JOIN public.profiles p ON p.id = v.created_by
LEFT JOIN public.profiles ap ON ap.id = v.approved_by
LEFT JOIN public.evidence_current_version cv
    ON cv.evidence_id = v.evidence_id
   AND cv.language_code = v.language_code
   AND cv.version_id = v.id;

-- -----------------------------------------------------------------------------
-- 12. Dữ liệu khởi tạo mẫu (idempotent) cho phân hệ SOẠN THẢO
-- -----------------------------------------------------------------------------
INSERT INTO public.org_unit (code, name, unit_type, is_active)
VALUES
    ('DHM',   'Trường Đại học Công nghệ Mẫu QEMS', 'UNIVERSITY', true),
    ('DBCL',  'Phòng Đảm bảo chất lượng',          'DEPARTMENT', true),
    ('DT',    'Phòng Đào tạo',                     'DEPARTMENT', true),
    ('CNTT',  'Khoa Công nghệ Thông tin',          'FACULTY',    true),
    ('SDH',   'Khoa Sau đại học',                  'FACULTY',    true),
    ('VP',    'Văn phòng Trường',                  'OFFICE',     true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (code, name, description, can_download, require_watermark, sees_internal_log)
VALUES
    ('ADMIN',          'Quản trị hệ thống',         'Toàn quyền cấu hình và quản trị QEMS',         true,  false, true),
    ('QA_MANAGER',     'Quản lý ĐBCL',              'Điều phối, kiểm tra và phê duyệt minh chứng',  true,  false, true),
    ('APPROVER',       'Người phê duyệt ĐBCL',      'Phê duyệt hoặc trả lại phiên bản minh chứng',  true,  false, true),
    ('EVIDENCE_OWNER', 'Phụ trách minh chứng',      'Soạn thảo, tải lên và gửi duyệt minh chứng',   true,  false, true),
    ('VIEWER',         'Chuyên viên tra cứu',       'Chỉ xem minh chứng đã ban hành',               false, true,  false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, name)
VALUES
    ('evidence.view',              'SOAN_THAO', 'Xem danh sách và cây minh chứng'),
    ('evidence.generate',          'SOAN_THAO', 'Sinh minh chứng từ mẫu DOCX'),
    ('evidence.upload',            'SOAN_THAO', 'Tải lên tập tin minh chứng ngoài'),
    ('evidence.edit',              'SOAN_THAO', 'Biên tập và khôi phục phiên bản minh chứng'),
    ('evidence.download',          'SOAN_THAO', 'Tải xuống và xem trước tập tin minh chứng'),
    ('evidence.submit',            'SOAN_THAO', 'Gửi phê duyệt phiên bản minh chứng'),
    ('evidence.approve',           'SOAN_THAO', 'Phê duyệt phiên bản minh chứng'),
    ('evidence.reject',            'SOAN_THAO', 'Từ chối phiên bản minh chứng'),
    ('evidence.replace',           'SOAN_THAO', 'Thay thế phiên bản minh chứng'),
    ('evidence.audit.view',        'SOAN_THAO', 'Xem nhật ký thao tác minh chứng'),
    ('evidence.session.abort_any', 'SOAN_THAO', 'Hủy phiên biên tập của người khác'),
    ('template.view',              'SOAN_THAO', 'Xem danh sách mẫu văn bản')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.profiles (id, username, email, full_name, org_unit_id, account_type, is_active)
VALUES
    ('11111111-1111-4111-8111-111111111101', 'minhanh', 'minhanh@qems.edu.vn',  'Nguyễn Minh Anh',      (SELECT id FROM public.org_unit WHERE code = 'CNTT'), 'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111102', 'quocbao', 'quocbao@qems.edu.vn',  'TS. Trần Quốc Bảo',    (SELECT id FROM public.org_unit WHERE code = 'DBCL'), 'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111103', 'thuha',   'thuha@qems.edu.vn',    'TS. Phạm Thu Hà',      (SELECT id FROM public.org_unit WHERE code = 'SDH'),  'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111104', 'hoang',   'hoang@qems.edu.vn',    'PGS.TS Lê Minh Hoàng', (SELECT id FROM public.org_unit WHERE code = 'DBCL'), 'INTERNAL', true),
    ('11111111-1111-4111-8111-111111111105', 'admin',   'admin@qems.edu.vn',    'Nguyễn Quản Trị',      (SELECT id FROM public.org_unit WHERE code = 'DHM'),  'INTERNAL', true)
ON CONFLICT DO NOTHING;

INSERT INTO public.major (code, name, level_code)
VALUES
    ('7480201', 'Công nghệ thông tin',  'DAI_HOC'),
    ('7480103', 'Kỹ thuật phần mềm',    'DAI_HOC'),
    ('7480109', 'Khoa học dữ liệu',     'DAI_HOC'),
    ('8480101', 'Khoa học máy tính',    'THAC_SI'),
    ('8480104', 'Hệ thống thông tin',   'THAC_SI')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.training_program (code, ministry_code, name, name_en, major_id, org_unit_id, is_active)
VALUES
    ('CNTT-UD',   '7480201', 'CNTT Ứng dụng',                 'Applied Information Technology', (SELECT id FROM public.major WHERE code = '7480201'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('CNTT-CLC',  '7480201', 'CNTT Chất lượng cao',           'Information Technology (High-Quality)', (SELECT id FROM public.major WHERE code = '7480201'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('KTPM-2025', '7480103', 'KTPM chuẩn AUN',                'Software Engineering (AUN-QA)',  (SELECT id FROM public.major WHERE code = '7480103'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('KHDL-2024', '7480109', 'Khoa học dữ liệu K2024',        'Data Science K2024',             (SELECT id FROM public.major WHERE code = '7480109'), (SELECT id FROM public.org_unit WHERE code = 'CNTT'), true),
    ('KHMT-THS',  '8480101', 'Thạc sĩ KHMT Ứng dụng',         'MSc Applied Computer Science',   (SELECT id FROM public.major WHERE code = '8480101'), (SELECT id FROM public.org_unit WHERE code = 'SDH'),  true),
    ('HTTT-2025', '8480104', 'Thạc sĩ Hệ thống thông tin',    'MSc Information Systems',        (SELECT id FROM public.major WHERE code = '8480104'), (SELECT id FROM public.org_unit WHERE code = 'SDH'),  true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.standard_set (code, name, issuing_agency)
VALUES
    ('MOET-CTDT', 'Bộ tiêu chuẩn kiểm định CTĐT (Bộ GD&ĐT)', 'Bộ Giáo dục và Đào tạo'),
    ('AUN-QA',    'ASEAN University Network - Quality Assurance', 'AUN')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.standard_set_version (set_id, version_code, name, effective_date, status)
VALUES
    ((SELECT id FROM public.standard_set WHERE code = 'MOET-CTDT'), 'MOET-04-2025', 'Bộ GD&ĐT (TT 04/2025) tích hợp AUN-QA v4.0', '2025-04-01', 'ACTIVE'),
    ((SELECT id FROM public.standard_set WHERE code = 'AUN-QA'),    'AUN-QA-V4',    'Bộ tiêu chuẩn AUN-QA v4.0 (2020)',           '2020-01-01', 'ACTIVE'),
    ((SELECT id FROM public.standard_set WHERE code = 'MOET-CTDT'), 'MOET-THS-2024','Bộ tiêu chuẩn kiểm định trình độ Thạc sĩ',   '2024-01-01', 'ACTIVE')
ON CONFLICT (version_code) DO NOTHING;

INSERT INTO public.system_setting (key, value, description)
VALUES
    ('nd30.rule_set_version', 'ND30-2020.1', 'Phiên bản bộ quy tắc thể thức Nghị định 30/2020/NĐ-CP đang áp dụng'),
    ('nd30.submit_gate_mode', 'warn',        'Chế độ cổng gửi duyệt NĐ 30: off | warn | block'),
    ('nd30.submit_min_score', '75',          'Điểm thể thức tối thiểu trước khi gửi duyệt không cần giải trình'),
    ('nd30.min_reason_len',   '10',          'Độ dài tối thiểu lý do giải trình khi điểm dưới ngưỡng')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.institution_profile (
    org_unit_id,
    ten_co_quan_chu_quan,
    ten_co_quan,
    ky_hieu_co_quan,
    dia_danh,
    dia_chi,
    email,
    website,
    dien_thoai,
    fax,
    danh_sach_nguoi_ky,
    danh_sach_don_vi_soan,
    noi_nhan_mac_dinh,
    is_default
)
SELECT
    (SELECT id FROM public.org_unit WHERE code = 'DHM'),
    'BỘ GIÁO DỤC VÀ ĐÀO TẠO',
    'TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS',
    'ĐHM',
    'TP. Hồ Chí Minh',
    'Số 01 Đường Mẫu, Phường Trung Tâm, TP. Mẫu',
    'vanthu@qems-example.edu.vn',
    'https://qems-example.edu.vn',
    '028-0000-0000',
    '028-0000-0001',
    '[
        {"ho_ten": "Nguyễn Văn An", "chuc_vu": "HIỆU TRƯỞNG", "quyen_han_mac_dinh": null},
        {"ho_ten": "Trần Thị Bình", "chuc_vu": "PHÓ HIỆU TRƯỞNG", "quyen_han_mac_dinh": "KT."},
        {"ho_ten": "Lê Minh Châu", "chuc_vu": "TRƯỞNG PHÒNG ĐBCL", "quyen_han_mac_dinh": "TL."}
    ]'::jsonb,
    '[
        {"ma_vt": "ĐBCL", "ten": "Phòng Đảm bảo chất lượng"},
        {"ma_vt": "ĐT",   "ten": "Phòng Đào tạo"},
        {"ma_vt": "CNTT", "ten": "Khoa Công nghệ Thông tin"},
        {"ma_vt": "VP",   "ten": "Văn phòng Trường"}
    ]'::jsonb,
    '{
        "QD":  ["Như Điều 3", "Ban Giám hiệu", "Phòng ĐBCL", "Lưu: VT, ĐBCL."],
        "CV":  ["Như trên", "Ban Giám hiệu (để b/c)", "Lưu: VT, VP."],
        "TB":  ["Các đơn vị thuộc Trường", "Ban Giám hiệu", "Lưu: VT, ĐT."],
        "KH":  ["Ban Giám hiệu", "Các Khoa, Phòng liên quan", "Lưu: VT, ĐBCL."],
        "BC":  ["Hội đồng Tự đánh giá", "Ban Giám hiệu", "Lưu: VT, ĐBCL."],
        "BB":  ["Thành viên dự họp", "Phòng ĐBCL", "Lưu: VT."],
        "TTR": ["Ban Giám hiệu", "Phòng Kế hoạch - Tài chính", "Lưu: VT, VP."],
        "HD":  ["Các Khoa, Bộ môn", "Phòng ĐBCL", "Lưu: VT, ĐBCL."]
    }'::jsonb,
    true
WHERE NOT EXISTS (
    SELECT 1 FROM public.institution_profile WHERE is_default = true
);

INSERT INTO public.document_template (code, name, description, standard_set_version_id, schema_fields, status, is_active)
VALUES
    (
        'BM-MC-01',
        'Biên bản rà soát & xác nhận minh chứng',
        'Mẫu DOCX chuẩn dùng cho các minh chứng họp Hội đồng Khoa học và Đào tạo.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '[
            {"key": "document_number", "label": "Số văn bản / Biên bản", "placeholder": "Ví dụ: 14/BB-HĐKHCNTT"},
            {"key": "issued_date", "label": "Ngày ban hành", "placeholder": "Ví dụ: 15/11/2026"},
            {"key": "signer_name", "label": "Người ký xác nhận", "placeholder": "Ví dụ: PGS.TS. Lê Hoàng Nam"},
            {"key": "summary_content", "label": "Nội dung tóm tắt minh chứng", "placeholder": "Tóm tắt kết luận cuộc họp...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    ),
    (
        'BM-MC-02',
        'Phiếu tổng hợp minh chứng phục vụ tự đánh giá',
        'Mẫu bảng tổng hợp nguồn minh chứng, nơi lưu trữ hộp hồ sơ và bản dịch tiếng Anh.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '[
            {"key": "document_number", "label": "Mã phiếu tổng hợp", "placeholder": "Ví dụ: PT-01.01/2026"},
            {"key": "issued_date", "label": "Ngày lập phiếu", "placeholder": "Ví dụ: 18/12/2026"},
            {"key": "signer_name", "label": "Trưởng nhóm chuyên trách", "placeholder": "Ví dụ: Nguyễn Minh Anh"},
            {"key": "summary_content", "label": "Phạm vi tổng hợp & ghi chú dịch thuật", "placeholder": "Liệt kê tài liệu gốc...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    ),
    (
        'BM-AUN-01',
        'Evidence Summary Sheet (AUN-QA Bilingual)',
        'Song ngữ Việt - Anh phục vụ đánh giá ngoài AUN-QA v4.0.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),
        '[
            {"key": "document_number", "label": "Document Reference No.", "placeholder": "e.g. AUN-ELO-2026-01"},
            {"key": "issued_date", "label": "Issue Date", "placeholder": "e.g. 2026-12-10"},
            {"key": "signer_name", "label": "Prepared / Verified By", "placeholder": "e.g. Dr. Tran Quoc Bao"},
            {"key": "summary_content", "label": "Bilingual Executive Summary", "placeholder": "Summary of alignment...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    )
ON CONFLICT (code) DO NOTHING;

COMMIT;
-- =============================================================================
-- PHẦN BỔ SUNG DỮ LIỆU MẪU ĐẦY ĐỦ CHO CÂY MINH CHỨNG & PHÂN HỆ SOẠN THẢO
-- (Idempotent: chạy lại nhiều lần không trùng lặp dữ liệu)
-- =============================================================================
SET search_path TO public;

BEGIN;

-- 1. Phân quyền RBAC (role_permissions & user_roles)
INSERT INTO public.role_permissions (role_code, permission_code)
SELECT 'ADMIN', code FROM public.permissions
ON CONFLICT (role_code, permission_code) DO NOTHING;

INSERT INTO public.role_permissions (role_code, permission_code)
SELECT 'QA_MANAGER', code FROM public.permissions
ON CONFLICT (role_code, permission_code) DO NOTHING;

INSERT INTO public.role_permissions (role_code, permission_code)
VALUES
    ('APPROVER',       'evidence.view'),
    ('APPROVER',       'evidence.download'),
    ('APPROVER',       'evidence.approve'),
    ('APPROVER',       'evidence.reject'),
    ('APPROVER',       'evidence.audit.view'),
    ('APPROVER',       'template.view'),
    ('EVIDENCE_OWNER', 'evidence.view'),
    ('EVIDENCE_OWNER', 'evidence.generate'),
    ('EVIDENCE_OWNER', 'evidence.upload'),
    ('EVIDENCE_OWNER', 'evidence.edit'),
    ('EVIDENCE_OWNER', 'evidence.download'),
    ('EVIDENCE_OWNER', 'evidence.submit'),
    ('EVIDENCE_OWNER', 'evidence.replace'),
    ('EVIDENCE_OWNER', 'template.view'),
    ('VIEWER',         'evidence.view'),
    ('VIEWER',         'template.view')
ON CONFLICT (role_code, permission_code) DO NOTHING;

INSERT INTO public.user_roles (user_id, role_code)
VALUES
    ('11111111-1111-4111-8111-111111111101', 'EVIDENCE_OWNER'),
    ('11111111-1111-4111-8111-111111111102', 'APPROVER'),
    ('11111111-1111-4111-8111-111111111103', 'VIEWER'),
    ('11111111-1111-4111-8111-111111111104', 'QA_MANAGER'),
    ('11111111-1111-4111-8111-111111111105', 'ADMIN')
ON CONFLICT (user_id, role_code) DO NOTHING;

-- 2. Tiêu chuẩn (standard)
INSERT INTO public.standard (version_id, code, order_no, name, name_en)
VALUES
    ((SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'), 'TC 01', 1, 'Mục tiêu và chuẩn đầu ra của chương trình đào tạo', 'Objectives and Expected Learning Outcomes'),
    ((SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'), 'TC 02', 2, 'Bản mô tả chương trình đào tạo', 'Programme Specification'),
    ((SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'), 'TC 03', 3, 'Cấu trúc và nội dung chương trình dạy học', 'Programme Structure and Content'),
    ((SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),    'Criterion 1', 1, 'Expected Learning Outcomes (ELO)', 'Expected Learning Outcomes'),
    ((SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-THS-2024'), 'TC 01 (ThS)', 1, 'Mục tiêu và năng lực nghiên cứu sau đại học', 'Postgraduate Objectives and Research Competencies')
ON CONFLICT (version_id, code) DO NOTHING;

-- 3. Tiêu chí (criterion)
INSERT INTO public.criterion (standard_id, version_id, code, name, is_mandatory, suggested_box_code)
VALUES
    (
        (SELECT s.id FROM public.standard s JOIN public.standard_set_version v ON v.id = s.version_id WHERE v.version_code = 'MOET-04-2025' AND s.code = 'TC 01'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '1.1', 'Mục tiêu CTĐT được xác định rõ ràng, phù hợp sứ mạng', true, 'HOP-TC01-01'
    ),
    (
        (SELECT s.id FROM public.standard s JOIN public.standard_set_version v ON v.id = s.version_id WHERE v.version_code = 'MOET-04-2025' AND s.code = 'TC 01'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '1.2', 'Chuẩn đầu ra được rà soát, cập nhật và công bố công khai', true, 'HOP-TC01-02'
    ),
    (
        (SELECT s.id FROM public.standard s JOIN public.standard_set_version v ON v.id = s.version_id WHERE v.version_code = 'MOET-04-2025' AND s.code = 'TC 02'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '2.1', 'Bản mô tả CTĐT đầy đủ thông tin, cập nhật định kỳ', true, 'HOP-TC02-01'
    ),
    (
        (SELECT s.id FROM public.standard s JOIN public.standard_set_version v ON v.id = s.version_id WHERE v.version_code = 'MOET-04-2025' AND s.code = 'TC 03'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '3.1', 'Cấu trúc CTĐT logic, cân đối lý thuyết và thực hành', true, 'HOP-TC03-01'
    ),
    (
        (SELECT s.id FROM public.standard s JOIN public.standard_set_version v ON v.id = s.version_id WHERE v.version_code = 'AUN-QA-V4' AND s.code = 'Criterion 1'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),
        '1.1', 'Programme aims and ELOs are clearly formulated and aligned', true, 'BOX-AUN-01'
    ),
    (
        (SELECT s.id FROM public.standard s JOIN public.standard_set_version v ON v.id = s.version_id WHERE v.version_code = 'MOET-THS-2024' AND s.code = 'TC 01 (ThS)'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-THS-2024'),
        '1.1', 'Chuẩn đầu ra Thạc sĩ đáp ứng Khung trình độ Quốc gia bậc 7', true, 'HOP-THS-01'
    )
ON CONFLICT (version_id, code) DO NOTHING;

-- 4. Yêu cầu minh chứng (evidence_requirement)
INSERT INTO public.evidence_requirement (version_id, criterion_id, source_key, code, name, owner_unit_text, suggested_box_code, expected_format, sort_no)
VALUES
    (
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT c.id FROM public.criterion c JOIN public.standard_set_version v ON v.id = c.version_id WHERE v.version_code = 'MOET-04-2025' AND c.code = '1.1'),
        'YC-1.1.1', 'YC-1.1.1', 'Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT', 'Khoa Công nghệ Thông tin', 'HOP-TC01-01', 'DOCX/PDF', 1
    ),
    (
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT c.id FROM public.criterion c JOIN public.standard_set_version v ON v.id = c.version_id WHERE v.version_code = 'MOET-04-2025' AND c.code = '1.1'),
        'YC-1.1.2', 'YC-1.1.2', 'Biên bản họp Hội đồng Khoa học & Đào tạo góp ý chuẩn đầu ra', 'Khoa Công nghệ Thông tin', 'HOP-TC01-01', 'DOCX/PDF', 2
    ),
    (
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT c.id FROM public.criterion c JOIN public.standard_set_version v ON v.id = c.version_id WHERE v.version_code = 'MOET-04-2025' AND c.code = '1.2'),
        'YC-1.2.1', 'YC-1.2.1', 'Báo cáo khảo sát ý kiến nhà tuyển dụng về chuẩn đầu ra', 'Phòng Đảm bảo chất lượng', 'HOP-TC01-02', 'PDF', 1
    ),
    (
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT c.id FROM public.criterion c JOIN public.standard_set_version v ON v.id = c.version_id WHERE v.version_code = 'MOET-04-2025' AND c.code = '2.1'),
        'YC-2.1.1', 'YC-2.1.1', 'Bản mô tả chương trình đào tạo và đề cương chi tiết học phần', 'Khoa Công nghệ Thông tin', 'HOP-TC02-01', 'DOCX/PDF', 1
    ),
    (
        (SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),
        (SELECT c.id FROM public.criterion c JOIN public.standard_set_version v ON v.id = c.version_id WHERE v.version_code = 'AUN-QA-V4' AND c.code = '1.1'),
        'AUN-1.1.1', 'AUN-1.1.1', 'Programme Specification & ELO Alignment Matrix (Bilingual)', 'Khoa Công nghệ Thông tin', 'BOX-AUN-01', 'DOCX/PDF', 1
    ),
    (
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-THS-2024'),
        (SELECT c.id FROM public.criterion c JOIN public.standard_set_version v ON v.id = c.version_id WHERE v.version_code = 'MOET-THS-2024' AND c.code = '1.1'),
        'YC-THS-1.1', 'YC-THS-1.1', 'Quyết định ban hành chuẩn đầu ra trình độ Thạc sĩ', 'Khoa Sau đại học', 'HOP-THS-01', 'DOCX/PDF', 1
    )
ON CONFLICT (version_id, source_key) DO NOTHING;

-- 5. Vị trí lưu trữ & Hộp hồ sơ minh chứng vật lý (storage_location & box)
INSERT INTO public.storage_location (code, name, level_type, max_boxes)
VALUES
    ('KHO-DBCL', 'Kho lưu trữ minh chứng Phòng ĐBCL', 'ROOM', 50)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.storage_location (parent_id, code, name, level_type, max_boxes)
VALUES
    ((SELECT id FROM public.storage_location WHERE code = 'KHO-DBCL'), 'TU-A1', 'Tủ hồ sơ A1 (Đại học - Thông tư 04)', 'CABINET', 20),
    ((SELECT id FROM public.storage_location WHERE code = 'KHO-DBCL'), 'TU-B1', 'Tủ hồ sơ B1 (AUN-QA & Sau đại học)', 'CABINET', 20)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.box (box_code, short_code, name, version_id, location_id, capacity, status)
VALUES
    ('HOP-TC01-01', 'TC01-01', 'Hộp minh chứng Tiêu chí 1.1', (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'), (SELECT id FROM public.storage_location WHERE code = 'TU-A1'), 30, 'OPEN'),
    ('HOP-TC01-02', 'TC01-02', 'Hộp minh chứng Tiêu chí 1.2', (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'), (SELECT id FROM public.storage_location WHERE code = 'TU-A1'), 30, 'OPEN'),
    ('HOP-TC02-01', 'TC02-01', 'Hộp minh chứng Tiêu chí 2.1', (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'), (SELECT id FROM public.storage_location WHERE code = 'TU-A1'), 30, 'OPEN'),
    ('BOX-AUN-01',  'AUN-01',  'AUN-QA Criterion 1 Box',      (SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),    (SELECT id FROM public.storage_location WHERE code = 'TU-B1'), 30, 'OPEN'),
    ('HOP-THS-01',  'THS-01',  'Hộp minh chứng Thạc sĩ TC 1', (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-THS-2024'), (SELECT id FROM public.storage_location WHERE code = 'TU-B1'), 30, 'OPEN')
ON CONFLICT (box_code) DO NOTHING;

-- 6. Bổ sung mẫu văn bản BM-MC-03 để đồng bộ với UI
INSERT INTO public.document_template (code, name, description, standard_set_version_id, schema_fields, status, is_active)
VALUES
    (
        'BM-MC-03',
        'Báo cáo khảo sát ý kiến các bên liên quan',
        'Mẫu báo cáo khảo sát doanh nghiệp, cựu sinh viên và người học phục vụ tự đánh giá.',
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        '[
            {"key": "document_number", "label": "Số báo cáo", "placeholder": "Ví dụ: 09/BC-ĐBCL"},
            {"key": "issued_date", "label": "Ngày ban hành", "placeholder": "Ví dụ: 01/12/2026"},
            {"key": "signer_name", "label": "Người ký xác nhận", "placeholder": "Ví dụ: TS. Trần Quốc Bảo"},
            {"key": "summary_content", "label": "Tóm tắt kết quả khảo sát", "placeholder": "Tổng số phiếu, tỷ lệ phản hồi và đánh giá...", "multiline": true}
        ]'::jsonb,
        'APPROVED',
        true
    )
ON CONFLICT (code) DO NOTHING;

-- 7. Tập tin lưu trữ mẫu (stored_file)
INSERT INTO public.stored_file (id, bucket, storage_path, original_name, mime_type, size_bytes, sha256, uploaded_by)
VALUES
    ('22222222-2222-4222-8222-222222222101', 'evidence-files', 'seed/H1.01.01.01_v1.docx', 'H1.01.01.01_v1.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 152400, '7b21e84f10c39a551298fd2014c8e7a1b3d4e5f60718293a4b5c6d7e8f9a0b1c', '11111111-1111-4111-8111-111111111101'),
    ('22222222-2222-4222-8222-222222222102', 'evidence-files', 'seed/H1.01.01.02_v1.docx', 'H1.01.01.02_v1.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 184320, '91c4e2a70f8b65123d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0', '11111111-1111-4111-8111-111111111101'),
    ('22222222-2222-4222-8222-222222222103', 'evidence-files', 'seed/H1.01.02.01_v1.pdf',  'H1.01.02.01_KhaoSat_NTD_2026.pdf', 'application/pdf', 412890, '3d8e91f20a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d', '11111111-1111-4111-8111-111111111101'),
    ('22222222-2222-4222-8222-222222222104', 'evidence-files', 'seed/H1.02.01.01_v1.docx', 'H1.02.01.01_v1.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 540200, '4e9f02a31b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e', '11111111-1111-4111-8111-111111111101'),
    ('22222222-2222-4222-8222-222222222105', 'evidence-files', 'seed/A1.01.01.01_v1.docx', 'A1.01.01.01_v1.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 215040, '5f0a13b42c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f', '11111111-1111-4111-8111-111111111101'),
    ('22222222-2222-4222-8222-222222222106', 'evidence-files', 'seed/M1.01.01.01_v1.docx', 'M1.01.01.01_v1.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 168900, '0e5f68a97b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e', '11111111-1111-4111-8111-111111111103')
ON CONFLICT (storage_path) DO NOTHING;

-- 8. Hồ sơ minh chứng mẫu (evidence)
INSERT INTO public.evidence (
    id, evidence_code, title, title_en, document_number, issued_on, issuing_authority,
    confidentiality, period_label, keywords, description,
    owner_unit_id, owner_unit_text, program_id, origin_version_id, requirement_id,
    status, assignee_id, assignee_label, due_date, is_deleted, created_by
)
VALUES
    (
        '33333333-3333-4333-8333-333333333101', 'H1.01.01.01',
        'Quyết định ban hành mục tiêu và chuẩn đầu ra CTĐT CNTT Ứng dụng',
        'Decision on Objectives and ELOs for Applied IT Programme',
        '412/QĐ-ĐHCNTT', '2026-09-10', 'Trường Đại học Công nghệ',
        'INTERNAL', '2025-2026', ARRAY['chuẩn đầu ra','ELO','CNTT'],
        'Hồ sơ gốc minh chứng mục tiêu và chuẩn đầu ra theo Thông tư 04/2025.',
        (SELECT id FROM public.org_unit WHERE code = 'CNTT'), 'Khoa Công nghệ Thông tin',
        (SELECT id FROM public.training_program WHERE code = 'CNTT-UD'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT r.id FROM public.evidence_requirement r JOIN public.standard_set_version v ON v.id = r.version_id WHERE v.version_code = 'MOET-04-2025' AND r.source_key = 'YC-1.1.1'),
        'DRAFT', '11111111-1111-4111-8111-111111111101', 'Nguyễn Minh Anh', '2026-12-30', false,
        '11111111-1111-4111-8111-111111111101'
    ),
    (
        '33333333-3333-4333-8333-333333333102', 'H1.01.01.02',
        'Biên bản họp Hội đồng Khoa học và Đào tạo góp ý chuẩn đầu ra',
        'Minutes of Science & Training Council Review on ELOs',
        '18/BB-HĐKH', '2026-10-22', 'Hội đồng Khoa học và Đào tạo',
        'INTERNAL', '2025-2026', ARRAY['biên bản','hội đồng','chuẩn đầu ra'],
        'Biên bản lấy ý kiến Hội đồng Khoa học và Đào tạo cùng doanh nghiệp đối tác.',
        (SELECT id FROM public.org_unit WHERE code = 'CNTT'), 'Khoa Công nghệ Thông tin',
        (SELECT id FROM public.training_program WHERE code = 'CNTT-UD'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT r.id FROM public.evidence_requirement r JOIN public.standard_set_version v ON v.id = r.version_id WHERE v.version_code = 'MOET-04-2025' AND r.source_key = 'YC-1.1.2'),
        'SUBMITTED', '11111111-1111-4111-8111-111111111101', 'Nguyễn Minh Anh', '2026-12-28', false,
        '11111111-1111-4111-8111-111111111101'
    ),
    (
        '33333333-3333-4333-8333-333333333103', 'H1.01.02.01',
        'Báo cáo khảo sát ý kiến nhà tuyển dụng về mức độ phù hợp chuẩn đầu ra',
        'Employer Survey Report on ELO Alignment',
        '09/BC-ĐBCL', '2026-12-01', 'Phòng Đảm bảo chất lượng',
        'PUBLIC', '2025-2026', ARRAY['khảo sát','nhà tuyển dụng','CĐR'],
        'Tổng hợp khảo sát 48 doanh nghiệp đối tác (tỷ lệ phản hồi 86%).',
        (SELECT id FROM public.org_unit WHERE code = 'DBCL'), 'Phòng Đảm bảo chất lượng',
        (SELECT id FROM public.training_program WHERE code = 'CNTT-UD'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT r.id FROM public.evidence_requirement r JOIN public.standard_set_version v ON v.id = r.version_id WHERE v.version_code = 'MOET-04-2025' AND r.source_key = 'YC-1.2.1'),
        'APPROVED', '11111111-1111-4111-8111-111111111102', 'TS. Trần Quốc Bảo', '2026-12-20', false,
        '11111111-1111-4111-8111-111111111102'
    ),
    (
        '33333333-3333-4333-8333-333333333104', 'H1.02.01.01',
        'Bản mô tả chương trình đào tạo và đề cương chi tiết học phần K2024',
        'Programme Specification and Course Syllabi (2024)',
        '125/BMĐT-CNTT', '2026-08-25', 'Khoa Công nghệ Thông tin',
        'PUBLIC', '2025-2026', ARRAY['mô tả CTĐT','đề cương học phần'],
        'Đang hoàn thiện bổ sung bảng quy đổi tín chỉ thực tập theo yêu cầu Phòng ĐBCL.',
        (SELECT id FROM public.org_unit WHERE code = 'CNTT'), 'Khoa Công nghệ Thông tin',
        (SELECT id FROM public.training_program WHERE code = 'CNTT-UD'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-04-2025'),
        (SELECT r.id FROM public.evidence_requirement r JOIN public.standard_set_version v ON v.id = r.version_id WHERE v.version_code = 'MOET-04-2025' AND r.source_key = 'YC-2.1.1'),
        'REJECTED', '11111111-1111-4111-8111-111111111101', 'Nguyễn Minh Anh', '2026-12-25', false,
        '11111111-1111-4111-8111-111111111101'
    ),
    (
        '33333333-3333-4333-8333-333333333105', 'A1.01.01.01',
        'Programme Specification & ELO Alignment Matrix (Bilingual)',
        'Programme Specification & ELO Alignment Matrix (Bilingual)',
        'AUN-ELO-2026-01', '2026-11-12', 'Faculty of Information Technology',
        'INTERNAL', '2026', ARRAY['AUN-QA','ELO','bilingual'],
        'Bản dịch song ngữ phục vụ đánh giá ngoài AUN-QA v4.0.',
        (SELECT id FROM public.org_unit WHERE code = 'CNTT'), 'Khoa Công nghệ Thông tin',
        (SELECT id FROM public.training_program WHERE code = 'KHDL-2024'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'AUN-QA-V4'),
        (SELECT r.id FROM public.evidence_requirement r JOIN public.standard_set_version v ON v.id = r.version_id WHERE v.version_code = 'AUN-QA-V4' AND r.source_key = 'AUN-1.1.1'),
        'DRAFT', '11111111-1111-4111-8111-111111111101', 'Nguyễn Minh Anh', '2027-01-15', false,
        '11111111-1111-4111-8111-111111111101'
    ),
    (
        '33333333-3333-4333-8333-333333333106', 'M1.01.01.01',
        'Quyết định ban hành chuẩn đầu ra trình độ Thạc sĩ Hệ thống thông tin',
        'Decision on MSc Information Systems ELOs',
        '520/QĐ-ĐHCNTT', '2026-10-02', 'Khoa Sau đại học',
        'INTERNAL', '2025-2026', ARRAY['thạc sĩ','bậc 7','chuẩn đầu ra'],
        'Đã phê duyệt lưu kho minh chứng sau đại học.',
        (SELECT id FROM public.org_unit WHERE code = 'SDH'), 'Khoa Sau đại học',
        (SELECT id FROM public.training_program WHERE code = 'HTTT-2025'),
        (SELECT id FROM public.standard_set_version WHERE version_code = 'MOET-THS-2024'),
        (SELECT r.id FROM public.evidence_requirement r JOIN public.standard_set_version v ON v.id = r.version_id WHERE v.version_code = 'MOET-THS-2024' AND r.source_key = 'YC-THS-1.1'),
        'APPROVED', '11111111-1111-4111-8111-111111111103', 'TS. Phạm Thu Hà', '2026-12-18', false,
        '11111111-1111-4111-8111-111111111103'
    )
ON CONFLICT (program_id, evidence_code) DO NOTHING;

-- 9. Phiên bản minh chứng (evidence_version) kèm điểm thể thức NĐ 30/2020
INSERT INTO public.evidence_version (
    id, evidence_id, language_code, version_no, status, source, template_id,
    docx_file_id, pdf_file_id, file_sha256, note, change_note, content_preview,
    format_check_json, format_score, format_grade, rule_set_version,
    created_by, approved_by, approved_at
)
VALUES
    (
        '44444444-4444-4444-8444-444444444101',
        '33333333-3333-4333-8333-333333333101', 'vi', 1, 'DRAFT', 'TEMPLATE',
        (SELECT id FROM public.document_template WHERE code = 'BM-MC-01'),
        '22222222-2222-4222-8222-222222222101', NULL,
        '7b21e84f10c39a551298fd2014c8e7a1b3d4e5f60718293a4b5c6d7e8f9a0b1c',
        'Khởi tạo từ mẫu BM-MC-01', 'Khởi tạo từ mẫu BM-MC-01, đang bổ sung phụ lục ánh xạ ELO',
        'QUYẾT ĐỊNH BAN HÀNH MỤC TIÊU VÀ CHUẨN ĐẦU RA CTĐT CNTT ỨNG DỤNG
Số văn bản: 412/QĐ-ĐHCNTT — Ngày ban hành: ngày 10 tháng 9 năm 2026',
        '{"rule_set_version":"ND30-2020.1","detected_doc_type":"QD","total_score":88,"format_score":90,"text_score":84,"grade":"B","counts":{"error":0,"warning":1,"info":1},"issues":[]}'::jsonb,
        88, 'B', 'ND30-2020.1',
        '11111111-1111-4111-8111-111111111101', NULL, NULL
    ),
    (
        '44444444-4444-4444-8444-444444444102',
        '33333333-3333-4333-8333-333333333102', 'vi', 1, 'SUBMITTED', 'ONLYOFFICE_EDIT',
        NULL, '22222222-2222-4222-8222-222222222102', NULL,
        '91c4e2a70f8b65123d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0',
        'Gửi duyệt từ OnlyOffice', 'Đã biên tập hoàn thiện trên OnlyOffice, gửi Phòng ĐBCL duyệt',
        'BIÊN BẢN HỌP HỘI ĐỒNG KHOA HỌC VÀ ĐÀO TẠO
Số: 18/BB-HĐKH — Ngày: 22/10/2026',
        '{"rule_set_version":"ND30-2020.1","detected_doc_type":"BB","total_score":72,"format_score":70,"text_score":77,"grade":"C","counts":{"error":1,"warning":1,"info":0},"issues":[]}'::jsonb,
        72, 'C', 'ND30-2020.1',
        '11111111-1111-4111-8111-111111111101', NULL, NULL
    ),
    (
        '44444444-4444-4444-8444-444444444103',
        '33333333-3333-4333-8333-333333333103', 'vi', 1, 'APPROVED', 'EXTERNAL_UPLOAD',
        NULL, NULL, '22222222-2222-4222-8222-222222222103',
        '3d8e91f20a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d',
        'Bản scan có dấu đỏ', 'Bản scan PDF có dấu xác nhận của Ban Giám hiệu',
        'BÁO CÁO TỔNG HỢP KHẢO SÁT NHÀ TUYỂN DỤNG NĂM 2026
Mẫu khảo sát: 48 doanh nghiệp đối tác (tỷ lệ phản hồi 86%).',
        '{"rule_set_version":"ND30-2020.1","detected_doc_type":"BC","total_score":94,"format_score":96,"text_score":90,"grade":"A","counts":{"error":0,"warning":1,"info":0},"issues":[]}'::jsonb,
        94, 'A', 'ND30-2020.1',
        '11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-111111111104', '2026-12-14 11:20:00+07'
    ),
    (
        '44444444-4444-4444-8444-444444444104',
        '33333333-3333-4333-8333-333333333104', 'vi', 1, 'REJECTED', 'TEMPLATE',
        (SELECT id FROM public.document_template WHERE code = 'BM-MC-02'),
        '22222222-2222-4222-8222-222222222104', NULL,
        '4e9f02a31b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e',
        'Bị trả lại bổ sung tín chỉ', 'Bản thảo v1 bị trả lại để bổ sung bảng quy đổi tín chỉ thực tập',
        'BẢN MÔ TẢ CHƯƠNG TRÌNH ĐÀO TẠO CNTT K2024
Tổng số tín chỉ: 132 tín chỉ.',
        '{"rule_set_version":"ND30-2020.1","detected_doc_type":"BC","total_score":68,"format_score":65,"text_score":75,"grade":"C","counts":{"error":1,"warning":2,"info":0},"issues":[]}'::jsonb,
        68, 'C', 'ND30-2020.1',
        '11111111-1111-4111-8111-111111111101', NULL, NULL
    ),
    (
        '44444444-4444-4444-8444-444444444105',
        '33333333-3333-4333-8333-333333333105', 'en', 1, 'DRAFT', 'TEMPLATE',
        (SELECT id FROM public.document_template WHERE code = 'BM-AUN-01'),
        '22222222-2222-4222-8222-222222222105', NULL,
        '5f0a13b42c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f',
        'Bilingual summary draft', 'Bản dịch song ngữ đang hoàn thiện thuật ngữ AUN-QA',
        'AUN-QA v4.0 EVIDENCE SUMMARY — A1.01.01.01',
        '{"rule_set_version":"ND30-2020.1","detected_doc_type":"BC","total_score":92,"format_score":94,"text_score":88,"grade":"A","counts":{"error":0,"warning":1,"info":0},"issues":[]}'::jsonb,
        92, 'A', 'ND30-2020.1',
        '11111111-1111-4111-8111-111111111101', NULL, NULL
    ),
    (
        '44444444-4444-4444-8444-444444444106',
        '33333333-3333-4333-8333-333333333106', 'vi', 1, 'APPROVED', 'TEMPLATE',
        (SELECT id FROM public.document_template WHERE code = 'BM-MC-01'),
        '22222222-2222-4222-8222-222222222106', NULL,
        '0e5f68a97b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e',
        'Đã phê duyệt lưu kho', 'Đã phê duyệt lưu kho minh chứng sau đại học',
        'QUYẾT ĐỊNH BAN HÀNH CHUẨN ĐẦU RA THẠC SĨ HỆ THỐNG THÔNG TIN',
        '{"rule_set_version":"ND30-2020.1","detected_doc_type":"QD","total_score":96,"format_score":96,"text_score":96,"grade":"A","counts":{"error":0,"warning":0,"info":1},"issues":[]}'::jsonb,
        96, 'A', 'ND30-2020.1',
        '11111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-111111111104', '2026-12-11 11:10:00+07'
    )
ON CONFLICT (evidence_id, language_code, version_no) DO NOTHING;

-- 10. Trỏ phiên bản hiện hành (evidence_current_version)
INSERT INTO public.evidence_current_version (evidence_id, language_code, version_id, updated_by)
VALUES
    ('33333333-3333-4333-8333-333333333101', 'vi', '44444444-4444-4444-8444-444444444101', '11111111-1111-4111-8111-111111111101'),
    ('33333333-3333-4333-8333-333333333102', 'vi', '44444444-4444-4444-8444-444444444102', '11111111-1111-4111-8111-111111111101'),
    ('33333333-3333-4333-8333-333333333103', 'vi', '44444444-4444-4444-8444-444444444103', '11111111-1111-4111-8111-111111111104'),
    ('33333333-3333-4333-8333-333333333104', 'vi', '44444444-4444-4444-8444-444444444104', '11111111-1111-4111-8111-111111111101'),
    ('33333333-3333-4333-8333-333333333105', 'en', '44444444-4444-4444-8444-444444444105', '11111111-1111-4111-8111-111111111101'),
    ('33333333-3333-4333-8333-333333333106', 'vi', '44444444-4444-4444-8444-444444444106', '11111111-1111-4111-8111-111111111104')
ON CONFLICT (evidence_id, language_code) DO NOTHING;

-- 11. Bản nháp soạn thảo NĐ 30/2020 mẫu (evidence_draft)
INSERT INTO public.evidence_draft (id, evidence_id, doc_type, draft_json, created_by)
VALUES
    (
        '55555555-5555-4555-8555-555555555101',
        '33333333-3333-4333-8333-333333333101',
        'QD',
        '{
            "docType": "QD",
            "coQuanChuQuan": "BỘ GIÁO DỤC VÀ ĐÀO TẠO",
            "coQuanBanHanh": "TRƯỜNG ĐẠI HỌC CÔNG NGHỆ MẪU QEMS",
            "so": "412",
            "kyHieu": "QĐ-ĐHM",
            "diaDanh": "TP. Hồ Chí Minh",
            "ngayBanHanh": "2026-09-10",
            "tenLoai": "QUYẾT ĐỊNH",
            "trichYeu": "Về việc ban hành mục tiêu và chuẩn đầu ra CTĐT Công nghệ thông tin Ứng dụng",
            "canCu": ["Căn cứ Thông tư số 04/2025/TT-BGDĐT ban hành Quy định kiểm định chất lượng chương trình đào tạo"],
            "chucVuKy": "HIỆU TRƯỞNG",
            "hoTenKy": "Nguyễn Văn An",
            "noiNhan": ["Như Điều 3", "Ban Giám hiệu", "Phòng ĐBCL", "Lưu: VT, ĐBCL."]
        }'::jsonb,
        '11111111-1111-4111-8111-111111111101'
    )
ON CONFLICT (id) DO NOTHING;

-- 12. Sự kiện phê duyệt & Nhật ký kiểm toán mẫu
INSERT INTO public.approval_event (evidence_id, version_id, action, actor_id, from_status, to_status, note, new_values)
SELECT
    '33333333-3333-4333-8333-333333333103',
    '44444444-4444-4444-8444-444444444103',
    'APPROVE',
    '11111111-1111-4111-8111-111111111104',
    'SUBMITTED',
    'APPROVED',
    'Hồ sơ đầy đủ chữ ký, thống nhất đặt làm phiên bản hiện hành.',
    '{"status":"APPROVED","version_no":1}'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.approval_event
    WHERE version_id = '44444444-4444-4444-8444-444444444103' AND action = 'APPROVE'
);

INSERT INTO public.approval_event (evidence_id, version_id, action, actor_id, from_status, to_status, note, new_values)
SELECT
    '33333333-3333-4333-8333-333333333104',
    '44444444-4444-4444-8444-444444444104',
    'REJECT',
    '11111111-1111-4111-8111-111111111104',
    'SUBMITTED',
    'REJECTED',
    'Thiếu bảng quy đổi tín chỉ thực tập ở trang 14.',
    '{"status":"REJECTED","reason":"Thiếu bảng quy đổi tín chỉ thực tập"}'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.approval_event
    WHERE version_id = '44444444-4444-4444-8444-444444444104' AND action = 'REJECT'
);

INSERT INTO public.audit_log (actor_id, action, object_type, object_id, evidence_id, old_values, new_values)
SELECT
    '11111111-1111-4111-8111-111111111104',
    'APPROVAL_APPROVE',
    'evidence_version',
    '44444444-4444-4444-8444-444444444103',
    '33333333-3333-4333-8333-333333333103',
    '{"status":"SUBMITTED"}'::jsonb,
    '{"status":"APPROVED","version_no":1}'::jsonb
WHERE NOT EXISTS (
    SELECT 1 FROM public.audit_log
    WHERE action = 'APPROVAL_APPROVE' AND object_id = '44444444-4444-4444-8444-444444444103'
);

COMMIT;
