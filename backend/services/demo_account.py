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

It also sees only some campaigns: those listed in DEMO_VISIBLE_CAMPAIGN_IDS (comma separated IDs) and
those it created itself. Leave the variable empty to show every campaign.

The checks run on the server, so they hold whatever the browser sends.
"""
import os

from fastapi import HTTPException
from sqlalchemy import event, false, func, or_
from sqlalchemy.orm import Session, with_loader_criteria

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


# --------------------------------------------------------------------------------------------
# Which campaigns a demo account sees
# --------------------------------------------------------------------------------------------

_SCOPE_KEY = "demo_campaign_scope"


def visible_campaign_ids() -> set[int] | None:
    """The campaigns shown to demo accounts besides their own; None means no limit is configured."""
    raw = os.getenv("DEMO_VISIBLE_CAMPAIGN_IDS", "").strip()
    if not raw:
        return None
    return {int(item) for item in raw.split(",") if item.strip().isdigit()}


def limit_campaigns(db: Session, user: models.User, path_params: dict, query_params) -> None:
    """Called once per request after sign-in. For a demo account, every query of this request sees only
    its campaigns (see _hide_other_campaigns), and a URL naming any other campaign answers 404."""
    ids = visible_campaign_ids()
    if ids is None or not is_demo(user):
        return
    db.info[_SCOPE_KEY] = (frozenset(ids), user.id)
    for value in (path_params.get("campaign_id"), query_params.get("campaign_id")):
        if value is None:
            continue
        try:
            campaign_id = int(value)
        except (TypeError, ValueError):
            continue
        if db.get(models.Campaign, campaign_id) is None:
            raise HTTPException(status_code=404, detail="Campaign not found")


@event.listens_for(Session, "do_orm_execute")
def _hide_other_campaigns(state) -> None:
    scope = state.session.info.get(_SCOPE_KEY)
    if scope is None or not state.is_select:
        return
    ids, user_id = scope
    visible = or_(models.Campaign.id.in_(ids) if ids else false(), models.Campaign.created_by == user_id)
    # Applies to every SELECT of this session that loads or joins campaigns, lists and lookups alike.
    state.statement = state.statement.options(with_loader_criteria(models.Campaign, visible, include_aliases=True))
