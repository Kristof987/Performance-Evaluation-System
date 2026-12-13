"""Demo accounts: a shared login handed to visitors, with the actions that cost money or reach outside turned off.

List the accounts' email addresses in DEMO_ACCOUNT_EMAILS (comma separated), on the backend and on the
lifecycle worker. A demo account keeps its system role (typically HR), so it sees and does what that role
allows, except:

- AI generation (analyses and questionnaire drafts): every call costs money;
- email of any kind: manual reminders, sign-in invitations, and the automatic launch and reminder
  emails of the campaigns it creates;
- Excel imports;
- changes to workspace settings, email defaults and role permissions (it can still read them);
- password reset and profile photo: the login is shared.

The checks run on the server, so they hold whatever the browser sends.
"""
import os

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

import models

MESSAGE = "This action is turned off for the demo account."


def demo_emails() -> set[str]:
    return {item.strip().lower() for item in os.getenv("DEMO_ACCOUNT_EMAILS", "").split(",") if item.strip()}


def is_demo(user: models.User | None) -> bool:
    return user is not None and bool(user.email) and user.email.strip().lower() in demo_emails()


def require_not_demo(user: models.User) -> None:
    if is_demo(user):
        raise HTTPException(status_code=403, detail=MESSAGE)


def demo_user_ids(db: Session) -> set[int]:
    emails = demo_emails()
    if not emails:
        return set()
    return {user_id for (user_id,) in db.query(models.User.id).filter(func.lower(models.User.email).in_(emails))}
