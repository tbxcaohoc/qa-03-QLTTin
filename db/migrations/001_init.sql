-- =============================================================================
-- QEMS v7 — Migration 001: Khởi tạo schema CSDL cơ sở (PostgreSQL)
-- Chỉ chứa DDL (CREATE TABLE, CONSTRAINT, INDEX, TRIGGER) — KHÔNG chứa dữ liệu thật.
-- Thứ tự chạy: 001_init.sql -> 002_soan_thao_patch.sql -> ../seed.sql
-- =============================================================================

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




-- Constraints, Foreign Keys & Indexes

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
