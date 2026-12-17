import json
from datetime import datetime, timezone
from hashlib import sha256

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

import models
from services import ai_trace, demo_account, permissions, workspace_settings_service
from services.ai_analysis_models import EmployeeAIAnalysis, EmployeeAnalysisContext
from services.ai_analysis_service import build_employee_analysis_context
from services.ai_generation_service import (
    AnalysisGenerationError,
    _released_statistics,
    _verify_analysis,
    generate_employee_ai_analysis_from_context,
)

GENERATE = "ai_analysis.generate"
APPROVE = "ai_analysis.approve"


def preferred_language(db: Session, actor: models.User) -> str:
    preferences = db.get(models.UserPreferences, actor.id)
    return preferences.language if preferences is not None else "en"


def _audit_employee(db: Session, actor: models.User, record: models.EmployeeAIAnalysis, action: str) -> None:
    employee = db.get(models.Employee, record.evaluatee_employee_id)
    campaign = db.get(models.Campaign, record.campaign_id)
    workspace_settings_service.record_audit(
        db,
        "ai",
        actor,
        f"AI analysis v{record.version} {action}: {employee.full_name} ({campaign.name})",
        {
            "scope": "employee",
            "campaign_id": record.campaign_id,
            "employee_id": record.evaluatee_employee_id,
            "version": record.version,
            "model": record.model_identifier,
            "prompt_version": record.prompt_version,
            "token_usage": record.token_usage if action == "generated" else None,
        },
    )


def can_see_drafts(actor: models.User, db: Session) -> bool:
    return permissions.has_permission(actor, db, GENERATE) or permissions.has_permission(actor, db, APPROVE)


def visible_versions(records: list, actor: models.User, db: Session) -> list:
    return records if can_see_drafts(actor, db) else [record for record in records if record.status == "approved"]


def capabilities(actor: models.User, db: Session, *, archived: bool) -> dict:
    enabled = workspace_settings_service.ai_enabled(db)
    can_generate = permissions.has_permission(actor, db, GENERATE) and not archived
    # A demo account may edit drafts but never start a paid generation.
    return {
        "can_manage": can_generate,
        "can_generate": can_generate and enabled and not demo_account.is_demo(actor),
        "can_approve": permissions.has_permission(actor, db, APPROVE) and not archived,
        "ai_enabled": enabled,
    }


def _writable(context, db: Session, actor: models.User, permission: str = GENERATE) -> None:
    if not permissions.has_permission(actor, db, permission):
        raise HTTPException(status_code=403, detail="Analysis management permission required")
    if db.get(models.Campaign, context.campaign_id).is_archived:
        raise HTTPException(status_code=409, detail="Archived campaigns allow historical viewing only")


def _fingerprint(db: Session, campaign_id: int, employee_id: int) -> str:
    """Hash of every submitted answer about the subject; if it changes, older summaries are stale."""
    digest = sha256(b"employee-ai-source-v1\n")
    rows = (
        db.query(models.FilledForm)
        .filter(
            models.FilledForm.campaign_id == campaign_id,
            models.FilledForm.evaluatee_id == employee_id,
            models.FilledForm.finish_date.isnot(None),
        )
        .order_by(models.FilledForm.id)
        .all()
    )
    for form in rows:
        # "completed" stays in the hash so existing fingerprints keep matching.
        source = [
            form.id,
            form.evaluator_id,
            form.evaluatee_id,
            form.company_group_id,
            form.form_id,
            form.finish_date.isoformat(),
            "completed",
            form.form_snapshot,
            form.answers,
        ]
        digest.update(json.dumps(source, sort_keys=True, ensure_ascii=True, separators=(",", ":")).encode("utf-8"))
        digest.update(b"\n")
    return digest.hexdigest()


def _version(db: Session, campaign_id: int, employee_id: int) -> int:
    return (
        db.query(func.max(models.EmployeeAIAnalysis.version))
        .filter(
            models.EmployeeAIAnalysis.campaign_id == campaign_id,
            models.EmployeeAIAnalysis.evaluatee_employee_id == employee_id,
        )
        .scalar()
        or 0
    ) + 1


def _record(db: Session, campaign_id: int, employee_id: int, analysis_id: int) -> models.EmployeeAIAnalysis:
    item = (
        db.query(models.EmployeeAIAnalysis)
        .filter(
            models.EmployeeAIAnalysis.id == analysis_id,
            models.EmployeeAIAnalysis.campaign_id == campaign_id,
            models.EmployeeAIAnalysis.evaluatee_employee_id == employee_id,
        )
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Analysis version not found")
    return item


def citations(analysis: EmployeeAIAnalysis) -> set[str]:
    return {
        evidence_id
        for finding in [analysis.overall_assessment, *analysis.strengths, *analysis.development_areas]
        for evidence_id in finding.supporting_evidence_ids
    }


def _evidence_summary(context: EmployeeAnalysisContext, analysis: EmployeeAIAnalysis) -> dict:
    written = {
        item.reference.evidence_id: item.response_text
        for item in context.qualitative_evidence
        if item.reference.category == "self"
    }
    peer_comments = {
        item.reference.evidence_id for item in context.qualitative_evidence if item.reference.category == "peer"
    }
    cited = citations(analysis)
    result = {}
    for ref in context.evidence_references:
        if ref.evidence_id not in cited:
            continue
        detail = {
            "question_text": ref.question_text,
            "section_name": ref.section_name,
            "category": ref.category,
            "question_statistics": [],
            "section_statistics": [],
        }
        if ref.evidence_id in peer_comments:
            detail["comment"] = True  # A colleague's comment: its text is never shown with the analysis.
        if ref.category == "self":
            detail.update({"original_value": ref.original_value, "normalized_value": ref.normalized_value})
            if ref.evidence_id in written:
                detail["response_text"] = written[ref.evidence_id]
        for question in context.questions:
            score = question.peer if ref.category == "peer" else question.self_evaluation
            if score.availability == "available" and ref.evidence_id in score.evidence_ids:
                detail["question_statistics"].append(
                    {
                        "question_text": question.question_text,
                        "average_normalized": score.average_normalized,
                        "answer_count": score.answer_count,
                        "original_distribution": [bin_.model_dump() for bin_ in score.original_distribution],
                        "scale_min": question.scale_min,
                        "scale_max": question.scale_max,
                        "min_label": question.min_label,
                        "max_label": question.max_label,
                    }
                )
        for section in context.sections:
            score = section.peer if ref.category == "peer" else section.self_evaluation
            if score.availability == "available" and ref.evidence_id in score.evidence_ids:
                detail["section_statistics"].append(
                    {
                        "section_name": section.section_name,
                        "average_normalized": score.average_normalized,
                        "contributor_count": score.answer_count,
                    }
                )
        result[ref.evidence_id] = detail
    if result.keys() != cited:
        raise AnalysisGenerationError("invalid_analysis_evidence")
    return result


_SERIALIZED = (
    "id",
    "campaign_id",
    "version",
    "parent_analysis_id",
    "status",
    "is_current_approved",
    "model_identifier",
    "prompt_version",
    "token_usage",
    "generated_at",
    "generated_by_user_id",
    "edited_at",
    "edited_by_user_id",
    "approved_at",
    "approved_by_user_id",
    "schema_version",
)


def serialize_version(item, fingerprint: str, *subject_fields: str) -> dict:
    return {
        **{field: getattr(item, field) for field in (*_SERIALIZED, *subject_fields)},
        "outdated": item.source_fingerprint != fingerprint,
        "analysis": item.analysis,
        "evidence": item.evidence_summary,
    }


def _serialize(item: models.EmployeeAIAnalysis, fingerprint: str) -> dict:
    return serialize_version(item, fingerprint, "evaluatee_employee_id")


def edited_copy(
    record, content: EmployeeAIAnalysis, evidence: dict, fingerprint: str, version: int, actor: models.User, **subject
):
    return type(record)(
        **subject,
        campaign_id=record.campaign_id,
        version=version,
        parent_analysis_id=record.id,
        status="draft",
        is_current_approved=False,
        analysis=content.model_dump(mode="json"),
        evidence_summary=evidence,
        model_identifier=record.model_identifier,
        generated_at=record.generated_at,
        prompt_version=record.prompt_version,
        generation_parameters=record.generation_parameters,
        generated_by_user_id=record.generated_by_user_id,
        edited_at=datetime.now(timezone.utc),
        edited_by_user_id=actor.id,
        source_fingerprint=fingerprint,
        schema_version=1,
    )


def mark_approved(db: Session, record, prior, actor: models.User) -> None:
    if prior is not None:
        prior.is_current_approved = False
        db.flush()
    record.status = "approved"
    record.is_current_approved = True
    record.approved_at = datetime.now(timezone.utc)
    record.approved_by_user_id = actor.id


def list_analyses(db: Session, campaign_id: int, employee_id: int, *, actor: models.User) -> dict:
    context = build_employee_analysis_context(db, campaign_id, employee_id, actor=actor)
    fingerprint = _fingerprint(db, campaign_id, employee_id)
    records = (
        db.query(models.EmployeeAIAnalysis)
        .filter(
            models.EmployeeAIAnalysis.campaign_id == campaign_id,
            models.EmployeeAIAnalysis.evaluatee_employee_id == employee_id,
        )
        .order_by(models.EmployeeAIAnalysis.version.desc())
        .all()
    )
    campaign = db.get(models.Campaign, campaign_id)
    return {
        "versions": [_serialize(item, fingerprint) for item in visible_versions(records, actor, db)],
        **capabilities(actor, db, archived=campaign.is_archived),
        "has_eligible_evidence": bool(context.evidence_references),
    }


def _lock_campaign(db: Session, campaign_id: int) -> None:
    db.query(models.Campaign).filter(models.Campaign.id == campaign_id).populate_existing().with_for_update().one()


def _commit_generation_result(db: Session, record, job_id: int | None) -> None:
    if job_id is not None:
        job = (
            db.query(models.AIAnalysisGenerationJob)
            .filter(
                models.AIAnalysisGenerationJob.id == job_id,
            )
            .with_for_update()
            .first()
        )
        record_scope = "employee" if isinstance(record, models.EmployeeAIAnalysis) else record.scope_type
        record_id = record.evaluatee_employee_id if record_scope == "employee" else record.scope_id
        if (
            job is None
            or job.status != "running"
            or job.campaign_id != record.campaign_id
            or job.scope_type != record_scope
            or job.scope_id != record_id
            or job.requested_by_user_id != record.generated_by_user_id
        ):
            raise HTTPException(status_code=409, detail="Generation job is no longer active")
        record.generation_job_id = job_id
        db.add(record)
        db.flush()
        job.status = "succeeded"
        job.analysis_id = record.id
        job.finished_at = datetime.now(timezone.utc)
    else:
        db.add(record)
    db.commit()


def generate(db: Session, campaign_id: int, employee_id: int, *, actor: models.User, job_id: int | None = None) -> dict:
    context = build_employee_analysis_context(db, campaign_id, employee_id, actor=actor)
    _writable(context, db, actor)
    fingerprint = _fingerprint(db, campaign_id, employee_id)
    language = preferred_language(db, actor)
    db.rollback()  # Hold no database lock while waiting on the provider.
    analysis, trace = generate_employee_ai_analysis_from_context(context, job_id=job_id, language=language)
    # Saved with the fingerprint it was built from: if evaluations changed meanwhile, it shows as outdated.
    # On an error the job runner rolls back.
    _lock_campaign(db, campaign_id)
    record = models.EmployeeAIAnalysis(
        campaign_id=campaign_id,
        evaluatee_employee_id=employee_id,
        version=_version(db, campaign_id, employee_id),
        status="draft",
        is_current_approved=False,
        analysis=analysis.model_dump(mode="json"),
        evidence_summary=_evidence_summary(context, analysis),
        **ai_trace.trace_fields(db, trace),
        generated_at=datetime.now(timezone.utc),
        generated_by_user_id=actor.id,
        source_fingerprint=fingerprint,
        schema_version=1,
    )
    _audit_employee(db, actor, record, "generated")
    _commit_generation_result(db, record, job_id)
    db.refresh(record)
    return _serialize(record, _fingerprint(db, campaign_id, employee_id))


def _locked_context(
    db: Session, campaign_id: int, employee_id: int, actor: models.User, permission: str
) -> EmployeeAnalysisContext:
    _lock_campaign(db, campaign_id)
    context = build_employee_analysis_context(db, campaign_id, employee_id, actor=actor)
    _writable(context, db, actor, permission)
    return context


def edit(
    db: Session,
    campaign_id: int,
    employee_id: int,
    analysis_id: int,
    content: EmployeeAIAnalysis,
    *,
    actor: models.User,
) -> dict:
    context = _locked_context(db, campaign_id, employee_id, actor, GENERATE)
    record = _record(db, campaign_id, employee_id, analysis_id)
    if record.status != "draft":
        raise HTTPException(status_code=409, detail="Approved versions are read-only")
    if record.version != _version(db, campaign_id, employee_id) - 1:
        raise HTTPException(status_code=409, detail="Only the latest Draft version can be edited")
    fingerprint = _fingerprint(db, campaign_id, employee_id)
    if record.source_fingerprint != fingerprint:
        raise HTTPException(status_code=409, detail="Outdated analysis; regenerate before editing")
    categories, statistics = _released_statistics(context)
    # HR's own wording is not held to the model's prose rules; cited facts and the quotation ban still apply.
    validated = _verify_analysis(content, categories, context, statistics, check_prose=False)
    new_record = edited_copy(
        record,
        validated,
        _evidence_summary(context, validated),
        fingerprint,
        _version(db, campaign_id, employee_id),
        actor,
        evaluatee_employee_id=employee_id,
    )
    db.add(new_record)
    db.flush()
    _audit_employee(db, actor, new_record, "edited")
    db.commit()
    db.refresh(new_record)
    return _serialize(new_record, fingerprint)


def approve(db: Session, campaign_id: int, employee_id: int, analysis_id: int, *, actor: models.User) -> dict:
    context = _locked_context(db, campaign_id, employee_id, actor, APPROVE)
    record = _record(db, campaign_id, employee_id, analysis_id)
    if record.status != "draft":
        raise HTTPException(status_code=409, detail="Only Draft versions can be approved")
    fingerprint = _fingerprint(db, campaign_id, employee_id)
    if record.source_fingerprint != fingerprint:
        raise HTTPException(status_code=409, detail="Outdated analysis; regenerate before approval")
    try:
        content = EmployeeAIAnalysis.model_validate(record.analysis)
        categories, statistics = _released_statistics(context)
        # The text was checked when it was written; here only its facts must still hold.
        _verify_analysis(content, categories, context, statistics, check_prose=False)
    except (AnalysisGenerationError, ValueError):
        raise HTTPException(status_code=409, detail="Analysis evidence is no longer valid; regenerate") from None
    mark_approved(
        db,
        record,
        db.query(models.EmployeeAIAnalysis)
        .filter(
            models.EmployeeAIAnalysis.campaign_id == campaign_id,
            models.EmployeeAIAnalysis.evaluatee_employee_id == employee_id,
            models.EmployeeAIAnalysis.is_current_approved.is_(True),
        )
        .first(),
        actor,
    )
    _audit_employee(db, actor, record, "approved")
    db.commit()
    db.refresh(record)
    return _serialize(record, fingerprint)
