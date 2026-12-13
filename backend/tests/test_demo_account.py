"""A shared demo login keeps its HR role, but cannot spend money, send email or change the workspace."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import main
import models
from api import dependencies
from database import SessionLocal
from services import campaign_reminder_service, demo_account, invitation_service


@pytest.fixture
def db():
    session = SessionLocal()
    session.commit = session.flush
    try:
        yield session
    finally:
        session.rollback()
        session.close()


def hr_user(db, email: str) -> models.User:
    role = db.query(models.SystemRole).filter(models.SystemRole.name == "HR").one()
    company_role = models.CompanyRole(name=f"Demo role {uuid4().hex[:8]}")
    db.add(company_role)
    db.flush()
    user = models.User(username=f"u-{uuid4().hex[:8]}", email=email, password_hash="", system_role_id=role.id, is_active=True)
    user.employee = models.Employee(full_name="Demo Visitor", company_role_id=company_role.id, is_active=True)
    db.add(user)
    db.flush()
    return user


@pytest.fixture
def demo(db, monkeypatch):
    email = f"demo-{uuid4().hex[:8]}@example.com"
    monkeypatch.setenv("DEMO_ACCOUNT_EMAILS", f"someone@example.com, {email.upper()}")
    return hr_user(db, email)


@pytest.fixture
def client(db):
    def use(user):
        main.app.dependency_overrides[dependencies.get_current_user] = lambda: user
        main.app.dependency_overrides[dependencies.get_db] = lambda: db
        return TestClient(main.app)
    yield use
    main.app.dependency_overrides.clear()


BLOCKED = [
    ("post", "/forms/ai/generate", {"description": "x", "evaluation_type": "peer", "length": "short"}),
    ("post", "/forms/import", None),
    ("post", "/people/employees/import", None),
    ("post", "/people/groups/import", None),
    ("post", "/people/employees/1/invitation", None),
    ("post", "/campaigns/1/emails/send", {"employee_ids": []}),
    ("patch", "/workspace/settings", {"ai_enabled": False}),
    ("put", "/workspace/email-reminders", {"default_reminder_days": [], "default_launch_email": False}),
    ("put", "/workspace/permissions", {"roles": []}),
    ("post", "/workspace/permissions/roles", {"name": "Owner"}),
    ("delete", "/workspace/permissions/roles/1", None),
    ("post", "/me/security/password-reset", None),
    ("put", "/me/profile-photo", None),
    ("post", "/reports/campaigns/1/employees/1/ai-analysis/generate", None),
    ("post", "/reports/campaigns/1/groups/1/ai-analysis/generate", None),
    ("post", "/reports/campaigns/1/ai-analysis/generate", None),
]


@pytest.mark.parametrize("method,path,body", BLOCKED)
def test_demo_account_cannot_spend_send_or_reconfigure(demo, client, method, path, body):
    response = getattr(client(demo), method)(path, **({"json": body} if body is not None else {}))
    assert response.status_code == 403
    assert response.json()["detail"] == demo_account.MESSAGE


def test_demo_account_reads_like_hr_and_says_it_is_a_demo(demo, client):
    api = client(demo)
    me = api.get("/auth/me").json()
    assert me["demo_account"] is True and "campaigns.manage" in me["permissions"]
    for path in ("/workspace/settings", "/workspace/permissions", "/workspace/email-reminders", "/people", "/forms"):
        assert api.get(path).status_code == 200, path


def test_demo_account_can_create_forms_campaigns_and_people_without_invitations(demo, client, db):
    api = client(demo)
    assert api.post("/forms", json={"name": f"Demo form {uuid4().hex[:6]}", "questions": []}).status_code == 200
    start = (datetime.now(timezone.utc) + timedelta(days=30)).date().isoformat()
    assert api.post("/campaigns", json={"name": f"Demo campaign {uuid4().hex[:6]}", "start_date": start}).status_code == 200
    created = api.post("/people/employees", json={"name": "New Person", "email": f"new-{uuid4().hex[:6]}@example.com", "role": "Analyst"})
    assert created.status_code == 200
    user = db.get(models.Employee, created.json()["id"]).user
    assert (user.invitation_status, user.invitation_error, user.auth0_user_id) == ("not_sent", "demo_account", None)


def test_real_hr_keeps_every_action(db, demo, client, monkeypatch):
    hr = hr_user(db, f"hr-{uuid4().hex[:8]}@example.com")
    assert client(hr).get("/auth/me").json()["demo_account"] is False
    calls = []
    monkeypatch.setattr(invitation_service.auth0_management, "password_reset_available", lambda: calls.append(1) or False)
    invitation_service.invite_user(hr, hr, db)
    assert calls  # a real account goes on to the identity provider check


def test_campaigns_created_by_a_demo_account_send_no_email(db, demo, monkeypatch):
    now = datetime.now(timezone.utc)
    campaign = models.Campaign(name=f"Demo emails {uuid4().hex[:6]}", status="active", is_active=True,
                               start_date=now - timedelta(days=1), end_date=now + timedelta(days=5), created_by=demo.id)
    db.add(campaign)
    db.flush()
    looked_up = []
    monkeypatch.setattr(campaign_reminder_service, "_recipients",
                        lambda campaign_id, _db, employee_ids=None: looked_up.append(campaign_id) or [])
    campaign_reminder_service.send_due_emails(db, now)
    assert campaign.id not in looked_up


def test_no_demo_accounts_configured_means_nobody_is_one(db, monkeypatch):
    monkeypatch.delenv("DEMO_ACCOUNT_EMAILS", raising=False)
    user = hr_user(db, f"hr-{uuid4().hex[:8]}@example.com")
    assert not demo_account.is_demo(user) and demo_account.demo_user_ids(db) == set()



def test_interface_flags_hide_generation_and_password_reset(db, demo, monkeypatch):
    from services import account_service, ai_workflow_service
    monkeypatch.setattr(account_service.auth0_management, "password_reset_available", lambda: True)
    demo.auth0_user_id = "auth0|demo"
    assert account_service.get_my_security(actor=demo)["password_reset_available"] is False
    monkeypatch.setattr(ai_workflow_service.workspace_settings_service, "ai_enabled", lambda _db: True)
    flags = ai_workflow_service.capabilities(demo, db, archived=False)
    assert (flags["can_generate"], flags["can_manage"], flags["can_approve"]) == (False, True, True)


def make_campaign(db, name: str, created_by: int) -> models.Campaign:
    now = datetime.now(timezone.utc)
    campaign = models.Campaign(name=f"{name} {uuid4().hex[:6]}", status="draft", is_active=True,
                               start_date=now + timedelta(days=10), end_date=now + timedelta(days=20), created_by=created_by)
    db.add(campaign)
    db.flush()
    return campaign


def test_demo_account_sees_only_listed_campaigns_and_its_own(db, demo, monkeypatch):
    other = hr_user(db, f"hr-{uuid4().hex[:8]}@example.com").id
    listed, hidden, own = make_campaign(db, "Listed", other), make_campaign(db, "Hidden", other), make_campaign(db, "Own", demo.id)
    monkeypatch.setenv("DEMO_VISIBLE_CAMPAIGN_IDS", f"{listed.id}, 999999")
    ids = [listed.id, hidden.id, own.id]
    db.expunge_all()  # a fresh request starts with an empty identity map
    demo = db.get(models.User, demo.id)
    demo_account.limit_campaigns(db, demo, {}, {})
    seen = {row.id for row in db.query(models.Campaign).filter(models.Campaign.id.in_(ids))}
    assert seen == {listed.id, own.id}
    assert db.get(models.Campaign, hidden.id) is None
    with pytest.raises(HTTPException) as missing:
        demo_account.limit_campaigns(db, demo, {"campaign_id": str(hidden.id)}, {})
    assert missing.value.status_code == 404
    with pytest.raises(HTTPException):
        demo_account.limit_campaigns(db, demo, {}, {"campaign_id": str(hidden.id)})
    demo_account.limit_campaigns(db, demo, {"campaign_id": str(own.id)}, {})


def test_campaigns_are_not_limited_without_the_setting_or_for_real_accounts(db, demo, monkeypatch):
    hr = hr_user(db, f"hr-{uuid4().hex[:8]}@example.com")
    hidden = make_campaign(db, "Hidden", hr.id)
    monkeypatch.delenv("DEMO_VISIBLE_CAMPAIGN_IDS", raising=False)
    demo_account.limit_campaigns(db, demo, {"campaign_id": str(hidden.id)}, {})
    assert "demo_campaign_scope" not in db.info
    monkeypatch.setenv("DEMO_VISIBLE_CAMPAIGN_IDS", "999999")
    demo_account.limit_campaigns(db, hr, {"campaign_id": str(hidden.id)}, {})
    assert "demo_campaign_scope" not in db.info and db.get(models.Campaign, hidden.id) is not None
