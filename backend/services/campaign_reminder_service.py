"""Campaign emails: a launch email when evaluations open, HR-scheduled reminders before the end, manual reminders."""

import logging
import math
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

import models
import schemas
from database import SessionLocal
from integrations import email_service
from services import demo_account, reporting_service, workspace_settings_service

logger = logging.getLogger(__name__)
MANUAL_COOLDOWN = timedelta(hours=24)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def open_evaluation_breakdown(campaign_id: int, db: Session) -> dict[int, dict[str, int]]:
    """Issued, not yet completed evaluations per evaluator, split into not started and in progress."""
    rows = (db.query(models.FilledForm)
            .filter(models.FilledForm.campaign_id == campaign_id, models.FilledForm.form_snapshot.isnot(None)).all())
    breakdown: dict[int, dict[str, int]] = {}
    for filled_form in rows:
        evaluator_id, status = filled_form.evaluator_id, reporting_service.status_of(filled_form)
        if status != "completed":
            counts = breakdown.setdefault(evaluator_id, {"not_started": 0, "in_progress": 0})
            counts[status] += 1
    return breakdown


def open_evaluation_counts(campaign_id: int, db: Session) -> dict[int, int]:
    return {employee_id: sum(counts.values()) for employee_id, counts in open_evaluation_breakdown(campaign_id, db).items()}


def _recipients(campaign_id: int, db: Session, employee_ids: set[int] | None = None):
    counts = open_evaluation_counts(campaign_id, db)
    if employee_ids is not None:
        counts = {employee_id: count for employee_id, count in counts.items() if employee_id in employee_ids}
    if not counts:
        return []
    people = (db.query(models.Employee, models.User).join(models.User, models.User.id == models.Employee.user_id)
              .filter(models.Employee.id.in_(counts), models.Employee.is_active.is_(True), models.User.is_active.is_(True))
              .order_by(models.Employee.id).all())
    return [(employee, user, counts[employee.id]) for employee, user in people if user.email]


def _deadline_text(end_date: datetime) -> str:
    """Emails go out only for active campaigns, which always have a deadline."""
    local = end_date.astimezone(ZoneInfo(os.getenv("APP_TIMEZONE", "Europe/Budapest")))
    return f"{local.day} {local.strftime('%B %Y, %H:%M')}"


def _time_left(end_date: datetime, now: datetime) -> str:
    days = math.ceil((end_date - now).total_seconds() / 86400)
    if days <= 1:
        return "ends within a day" if days == 1 else "ends today"
    return f"{days} days left"


def _values(campaign: models.Campaign, employee: models.Employee, count: int, now: datetime) -> dict[str, object]:
    return {
        "first_name": (employee.full_name or "").split(" ")[0] or "there",
        "campaign_name": campaign.name,
        "open_count": count,
        "evaluation_word": "evaluation" if count == 1 else "evaluations",
        "deadline": _deadline_text(campaign.end_date),
        "time_left": _time_left(campaign.end_date, now),
        "link": email_service.app_link("/evaluations"),
        "sender_name": email_service.sender_name(),
    }


def _deliver(db: Session, campaign: models.Campaign, employee: models.Employee, user: models.User, count: int, *,
             kind: str, dedupe_key: str, reminder_id: int | None = None, reminder_days: int | None = None,
             actor: models.User | None = None) -> str:
    """Claim the dedupe key first, so a crash or a second worker never sends the same email twice."""
    claimed = db.execute(insert(models.EmailDelivery).values(
        campaign_id=campaign.id, employee_id=employee.id, kind=kind, reminder_id=reminder_id, reminder_days=reminder_days,
        dedupe_key=dedupe_key,
        recipient=user.email, status="pending", created_by=actor.id if actor else None,
    ).on_conflict_do_nothing(index_elements=["dedupe_key"]).returning(models.EmailDelivery.id)).scalar()
    db.commit()
    if claimed is None:
        return "skipped"
    delivery = db.get(models.EmailDelivery, claimed)
    template = "campaign_launch" if kind == "launch" else "campaign_reminder"
    try:
        email_service.send(user.email, *email_service.render(template, _values(campaign, employee, count, _now())))
        delivery.status, delivery.sent_at = "sent", _now()
    except Exception as error:
        logger.warning("Campaign email %s failed (%s)", claimed, type(error).__name__)
        delivery.status, delivery.error = "failed", type(error).__name__[:200]
    db.commit()
    return delivery.status


def workspace_reminder_defaults(db: Session) -> tuple[list[int], bool]:
    """Saved deduplicated and newest-first; a missing settings row means no reminders and a launch email."""
    row = db.get(models.WorkspaceSettings, "default")
    return (row.default_reminder_days, row.default_launch_email) if row else ([], True)


def effective_reminders(campaign: models.Campaign, db: Session) -> list[tuple[int, int | None]]:
    """(days before the end, campaign reminder id); workspace defaults have no id."""
    if campaign.custom_reminders:
        return [(reminder.days_before_end, reminder.id) for reminder in campaign_reminders(campaign.id, db)]
    return [(days, None) for days in workspace_reminder_defaults(db)[0]]


def due_reminder(campaign: models.Campaign, now: datetime, db: Session) -> tuple[int, int | None] | None:
    """The latest reminder that is due; earlier ones it supersedes are never sent late in a burst."""
    end, start = campaign.end_date, campaign.start_date
    if now >= end:
        return None
    due = [item for item in effective_reminders(campaign, db)
           if end - timedelta(days=item[0]) <= now
           # A reminder falling before the start would just repeat the launch email.
           and end - timedelta(days=item[0]) > start]
    return min(due, key=lambda item: item[0], default=None)


def campaign_reminders(campaign_id: int, db: Session) -> list[models.CampaignReminder]:
    return (db.query(models.CampaignReminder).filter(models.CampaignReminder.campaign_id == campaign_id)
            .order_by(models.CampaignReminder.days_before_end.desc()).all())


def customize_reminders(campaign: models.Campaign, actor: models.User, db: Session) -> None:
    """Copy the workspace defaults onto the campaign before its first own change."""
    if campaign.custom_reminders:
        return
    for days in workspace_reminder_defaults(db)[0]:
        db.add(models.CampaignReminder(campaign_id=campaign.id, days_before_end=days, created_by=actor.id))
    campaign.custom_reminders = True
    db.flush()


def send_due_emails(db: Session, now: datetime | None = None) -> int:
    now = now or _now()
    sent = 0
    campaigns = (db.query(models.Campaign).filter(models.Campaign.status == models.CampaignStatus.ACTIVE.value,
                                                  models.Campaign.is_archived.is_(False)).order_by(models.Campaign.id).all())
    # Campaigns a demo account created send nothing: visitors may type real people's addresses.
    demo_creators = demo_account.demo_user_ids(db)
    for campaign in campaigns:
        if campaign.created_by in demo_creators:
            continue
        reminder = due_reminder(campaign, now, db)
        # Skip already claimed emails up front instead of re-inserting them on every worker cycle;
        # the unique dedupe key in _deliver still decides races between replicas.
        claimed = {key for (key,) in db.query(models.EmailDelivery.dedupe_key)
                   .filter(models.EmailDelivery.campaign_id == campaign.id).all()}
        for employee, user, count in _recipients(campaign.id, db):
            key = f"launch:{campaign.id}:{employee.id}"
            if campaign.launch_email_enabled and key not in claimed:
                sent += _deliver(db, campaign, employee, user, count, kind="launch", dedupe_key=key) == "sent"
            if reminder is not None:
                days, reminder_id = reminder
                key = f"reminder:{campaign.id}:{days}:{employee.id}"
                if key not in claimed:
                    sent += _deliver(db, campaign, employee, user, count, kind="reminder", reminder_id=reminder_id,
                                     reminder_days=days, dedupe_key=key) == "sent"
    return sent


def run_due() -> None:
    """Worker entry point; without SMTP nothing is claimed, so enabling email later still sends what is due."""
    if not email_service.configured():
        return
    with SessionLocal() as db:
        send_due_emails(db)


def send_manual(campaign: models.Campaign, actor: models.User, employee_ids: list[int] | None, db: Session) -> dict:
    if campaign.status != models.CampaignStatus.ACTIVE.value or campaign.is_archived:
        raise HTTPException(status_code=409, detail="Reminders can only be sent while the campaign is active")
    if not email_service.configured():
        raise HTTPException(status_code=503, detail="Email sending is not configured on the server")
    since = _now() - MANUAL_COOLDOWN
    recent = {employee_id for (employee_id,) in db.query(models.EmailDelivery.employee_id).filter(
        models.EmailDelivery.campaign_id == campaign.id, models.EmailDelivery.kind == "manual",
        models.EmailDelivery.status == "sent", models.EmailDelivery.sent_at >= since).all()}
    result = {"sent": 0, "failed": 0, "skipped_recently_reminded": 0}
    for employee, user, count in _recipients(campaign.id, db, set(employee_ids) if employee_ids is not None else None):
        if employee.id in recent:
            result["skipped_recently_reminded"] += 1
            continue
        status = _deliver(db, campaign, employee, user, count, kind="manual", actor=actor,
                          dedupe_key=f"manual:{campaign.id}:{employee.id}:{uuid4().hex}")
        result["sent" if status == "sent" else "failed"] += 1
    workspace_settings_service.record_audit(db, "notifications", actor, f"Reminder emails sent for {campaign.name}",
                                            {"campaign_id": campaign.id, **result})
    db.commit()
    return result


def email_overview(campaign: models.Campaign, db: Session) -> dict:
    now = _now()
    deliveries = db.query(models.EmailDelivery).filter(models.EmailDelivery.campaign_id == campaign.id).all()
    by_days: dict[int, list[models.EmailDelivery]] = {}
    for delivery in deliveries:
        if delivery.kind == "reminder" and delivery.reminder_days is not None:
            by_days.setdefault(delivery.reminder_days, []).append(delivery)
    end = campaign.end_date
    reminders = []
    for days, reminder_id in effective_reminders(campaign, db):
        sent = [item for item in by_days.get(days, []) if item.status == "sent"]
        reminders.append({
            "id": reminder_id,
            "days_before_end": days,
            "scheduled_for": end - timedelta(days=days) if end else None,
            "sent_count": len(sent),
            "last_sent_at": max((item.sent_at for item in sent), default=None),
        })
    launch = [item for item in deliveries if item.kind == "launch"]
    manual = [item for item in deliveries if item.kind == "manual" and item.status == "sent"]
    return {
        "email_configured": email_service.configured(),
        "launch_email_enabled": campaign.launch_email_enabled,
        "uses_workspace_defaults": not campaign.custom_reminders,
        "launch_sent_count": sum(item.status == "sent" for item in launch),
        "failed_count": sum(item.status == "failed" for item in deliveries),
        "manual_last_sent_at": max((item.sent_at for item in manual), default=None),
        "open_recipients": len(_recipients(campaign.id, db)),
        "reminders": reminders,
        "now": now,
    }


def recipient_list(campaign: models.Campaign, db: Session) -> list[dict]:
    """People with open evaluations, for choosing who gets a manual reminder."""
    breakdown = open_evaluation_breakdown(campaign.id, db)
    last_manual = dict(db.query(models.EmailDelivery.employee_id, func.max(models.EmailDelivery.sent_at)).filter(
        models.EmailDelivery.campaign_id == campaign.id, models.EmailDelivery.status == "sent",
        models.EmailDelivery.kind == "manual").group_by(models.EmailDelivery.employee_id).all())
    since = _now() - MANUAL_COOLDOWN
    return [{
        "employee_id": employee.id, "name": employee.full_name, "email": user.email,
        "not_started": breakdown[employee.id]["not_started"], "in_progress": breakdown[employee.id]["in_progress"],
        "last_reminded_at": last_manual.get(employee.id),
        "recently_reminded": last_manual.get(employee.id) is not None and last_manual[employee.id] >= since,
    } for employee, user, _count in sorted(_recipients(campaign.id, db), key=lambda item: item[0].full_name.lower())]


def campaign_for_emails(campaign_id: int, db: Session, *, lock: bool = False) -> models.Campaign:
    query = db.query(models.Campaign).filter(models.Campaign.id == campaign_id)
    campaign = (query.with_for_update() if lock else query).first()
    if campaign is None:
        raise HTTPException(status_code=404, detail="Campaign not found")
    return campaign


def require_email_schedule_editable(campaign: models.Campaign) -> None:
    if campaign.is_archived or campaign.status in {models.CampaignStatus.CLOSED.value, models.CampaignStatus.REVIEW.value}:
        raise HTTPException(status_code=409, detail="Emails can no longer be scheduled for this campaign")


def add_campaign_reminder(*, campaign_id: int, payload: schemas.CampaignReminderCreate, db: Session, actor: models.User):
    campaign = campaign_for_emails(campaign_id, db, lock=True)
    require_email_schedule_editable(campaign)
    if campaign.end_date is None:
        raise HTTPException(status_code=409, detail="Set a campaign end date before scheduling reminders")
    customize_reminders(campaign, actor, db)
    if db.query(models.CampaignReminder.id).filter_by(campaign_id=campaign.id, days_before_end=payload.days_before_end).first():
        raise HTTPException(status_code=409, detail="A reminder is already scheduled for that day")
    db.add(models.CampaignReminder(campaign_id=campaign.id, days_before_end=payload.days_before_end, created_by=actor.id))
    workspace_settings_service.record_audit(db, "notifications", actor, f"Reminder added for {campaign.name}",
                                            {"campaign_id": campaign.id, "days_before_end": payload.days_before_end})
    db.commit()
    return email_overview(campaign, db)


def delete_campaign_reminder(*, campaign_id: int, days_before_end: int, db: Session, actor: models.User):
    campaign = campaign_for_emails(campaign_id, db, lock=True)
    require_email_schedule_editable(campaign)
    customize_reminders(campaign, actor, db)
    reminder = db.query(models.CampaignReminder).filter_by(campaign_id=campaign.id, days_before_end=days_before_end).first()
    if reminder is None:
        raise HTTPException(status_code=404, detail="Reminder not found")
    workspace_settings_service.record_audit(db, "notifications", actor, f"Reminder removed for {campaign.name}",
                                            {"campaign_id": campaign.id, "days_before_end": days_before_end})
    db.delete(reminder)
    db.commit()
    return email_overview(campaign, db)


def reset_campaign_reminders(*, campaign_id: int, db: Session, actor: models.User):
    """Drop the campaign's own reminders and follow the workspace defaults again."""
    campaign = campaign_for_emails(campaign_id, db, lock=True)
    require_email_schedule_editable(campaign)
    db.query(models.CampaignReminder).filter_by(campaign_id=campaign.id).delete()
    campaign.custom_reminders = False
    workspace_settings_service.record_audit(db, "notifications", actor, f"Reminders reset to defaults for {campaign.name}",
                                            {"campaign_id": campaign.id})
    db.commit()
    return email_overview(campaign, db)


def update_campaign_launch_email(*, campaign_id: int, payload: schemas.CampaignLaunchEmailUpdate, db: Session, actor: models.User):
    campaign = campaign_for_emails(campaign_id, db, lock=True)
    require_email_schedule_editable(campaign)
    campaign.launch_email_enabled = payload.enabled
    workspace_settings_service.record_audit(db, "notifications", actor,
                                            f"Launch email {'enabled' if payload.enabled else 'disabled'} for {campaign.name}",
                                            {"campaign_id": campaign.id})
    db.commit()
    return email_overview(campaign, db)
