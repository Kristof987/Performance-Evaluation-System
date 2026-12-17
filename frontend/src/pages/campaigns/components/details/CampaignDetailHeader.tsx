import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ChevronDown, Info } from 'lucide-react';
import CampaignStatusBadge from '../CampaignStatusBadge';
import InlineMessage from '../../../../components/feedback/InlineMessage';
import Pending from '../../../../components/feedback/Pending';
import { useDates, zoneLabel } from '../../../../app/dates';
import type { Campaign } from '../../campaign.types';
import type { CampaignDetailsState } from './details-shared';

type Props = {
  campaign: Campaign;
  details: CampaignDetailsState;
  canEdit: boolean;
  onLeave: (event: MouseEvent<HTMLAnchorElement>) => void;
};

export default function CampaignDetailHeader({ campaign, details, canEdit, onLeave }: Props) {
  const dates = useDates();
  const {
    canManageCampaigns,
    isChangingSchedule,
    isSavingCampaign,
    isChangingLifecycle,
    isLoadingMetrics,
    isChangingArchive,
    isLoadingEligibility,
    deletionEligibility,
    openEdit,
    handleScheduleAction,
    handleLifecycleAction,
    openLifecycleConfirmation,
    openDestructiveConfirmation,
  } = details;
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsRoot = useRef<HTMLDivElement>(null);
  const actionsTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!actionsOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!actionsRoot.current?.contains(event.target as Node)) setActionsOpen(false);
    }
    function onFocusIn(event: FocusEvent) {
      if (!actionsRoot.current?.contains(event.target as Node)) setActionsOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActionsOpen(false);
        actionsTrigger.current?.focus();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const options = Array.from(
        actionsRoot.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [],
      );
      if (!options.length) return;
      event.preventDefault();
      const current = options.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? options.length - 1
            : event.key === 'ArrowDown'
              ? (current + 1) % options.length
              : (current - 1 + options.length) % options.length;
      options[next].focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [actionsOpen]);

  // Closes the menu, gives focus back to its button, then runs the chosen action.
  function choose(action: () => void) {
    return () => {
      setActionsOpen(false);
      actionsTrigger.current?.focus();
      action();
    };
  }

  return (
    <header className="campaign-heading campaign-detail-heading">
      <div>
        <Link className="campaign-detail-breadcrumb" to="/campaigns" onClick={onLeave}>
          <ArrowLeft size={15} aria-hidden="true" /> All campaigns
        </Link>
        <h1>{campaign.name}</h1>
        <div className="campaign-detail-meta">
          <CampaignStatusBadge status={campaign.status} />
          {campaign.isArchived && <span className="campaign-archived-label"> Archived</span>}
          <span>
            {dates.dateTime(campaign.startAt)} - {campaign.endAt ? dates.dateTime(campaign.endAt) : 'No deadline'}
          </span>
          {(campaign.activationError || campaign.lifecycleError) && (
            <span className="campaign-detail-warning" role="status">
              Transition needs attention
            </span>
          )}
          <details className="campaign-lifecycle-details">
            <summary>
              <Info size={14} aria-hidden="true" /> Details
            </summary>
            <div className="campaign-lifecycle-popover">
              <h2>Lifecycle details</h2>
              <dl className="campaign-lifecycle-facts">
                <div>
                  <dt>Status on record</dt>
                  <dd>
                    <CampaignStatusBadge status={campaign.status} />
                  </dd>
                </div>
                {campaign.status === 'paused' && (
                  <div>
                    <dt>Previous status</dt>
                    <dd>
                      {campaign.pausedFromStatus ? (
                        <CampaignStatusBadge status={campaign.pausedFromStatus} />
                      ) : (
                        'Not recorded'
                      )}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Start date</dt>
                  <dd>
                    {dates.dateTime(campaign.startAt)} ({zoneLabel(dates.settings)})
                  </dd>
                </div>
                <div>
                  <dt>End date</dt>
                  <dd>
                    {campaign.endAt
                      ? `${dates.dateTime(campaign.endAt)} (${zoneLabel(dates.settings)})`
                      : 'No deadline'}
                  </dd>
                </div>
                <div>
                  <dt>Activation history</dt>
                  <dd className={campaign.activationError ? 'campaign-activation-failed' : undefined}>
                    {campaign.status === 'scheduled'
                      ? campaign.activationError
                        ? 'Failed, awaiting retry'
                        : 'Waiting for start date'
                      : campaign.status === 'draft'
                        ? 'Not scheduled'
                        : 'Previously activated'}
                  </dd>
                </div>
                {campaign.activationRetryAt && campaign.status === 'scheduled' && (
                  <div>
                    <dt>Next activation retry</dt>
                    <dd>
                      {dates.dateTime(campaign.activationRetryAt)} ({zoneLabel(dates.settings)})
                    </dd>
                  </div>
                )}
                {campaign.activationError && campaign.activationAttempts > 0 && campaign.status === 'scheduled' && (
                  <div>
                    <dt>Activation attempts</dt>
                    <dd>{campaign.activationAttempts}</dd>
                  </div>
                )}
                {campaign.lifecycleRetryAt && campaign.lifecycleError && campaign.status === 'active' && (
                  <div>
                    <dt>Next review transition retry</dt>
                    <dd>
                      {dates.dateTime(campaign.lifecycleRetryAt)} ({zoneLabel(dates.settings)})
                    </dd>
                  </div>
                )}
                {campaign.lastTransitionAt && (
                  <div>
                    <dt>Last status change</dt>
                    <dd>
                      {dates.dateTime(campaign.lastTransitionAt)} ({zoneLabel(dates.settings)})
                    </dd>
                  </div>
                )}
              </dl>
              {campaign.activationError && campaign.status === 'scheduled' && (
                <InlineMessage tone="error" className="campaign-inline-message">
                  <strong>Activation couldn’t complete</strong>
                  <p>{campaign.activationError}</p>
                  <p>Review the error and correct the campaign setup or schedule. Activation retries automatically.</p>
                </InlineMessage>
              )}
              {campaign.lifecycleError && campaign.status === 'active' && (
                <InlineMessage tone="error" className="campaign-inline-message">
                  <strong>Review transition couldn’t complete</strong>
                  <p>{campaign.lifecycleError}</p>
                  <p>Review the error and correct the issue. The transition retries automatically.</p>
                </InlineMessage>
              )}
            </div>
          </details>
        </div>
      </div>
      <div className="campaign-heading-actions">
        {(canEdit ||
          (canManageCampaigns &&
            (campaign.status === 'scheduled' ||
              campaign.status === 'active' ||
              campaign.status === 'review' ||
              campaign.status === 'paused' ||
              campaign.status === 'closed' ||
              campaign.status === 'draft'))) && (
          <div className="campaign-more-actions" ref={actionsRoot}>
            <button
              className="btn btn-secondary campaign-more-trigger"
              ref={actionsTrigger}
              type="button"
              aria-haspopup="menu"
              aria-expanded={actionsOpen}
              aria-controls={actionsOpen ? 'campaign-more-menu' : undefined}
              onClick={() => setActionsOpen((open) => !open)}
              onKeyDown={(event) => {
                if (['ArrowDown', 'ArrowUp'].includes(event.key) && !actionsOpen) {
                  event.preventDefault();
                  setActionsOpen(true);
                  requestAnimationFrame(() => {
                    const options = actionsRoot.current?.querySelectorAll<HTMLButtonElement>(
                      '[role="menuitem"]:not(:disabled)',
                    );
                    options?.[event.key === 'ArrowUp' ? options.length - 1 : 0]?.focus();
                  });
                }
              }}
            >
              More actions <ChevronDown size={15} aria-hidden="true" />
            </button>
            {actionsOpen && (
              <div className="campaign-more-menu" id="campaign-more-menu" role="menu" aria-label="Campaign actions">
                {canEdit && (
                  <button type="button" role="menuitem" onClick={choose(openEdit)}>
                    Edit campaign
                  </button>
                )}
                {canManageCampaigns && !campaign.isArchived && campaign.status === 'scheduled' && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isChangingSchedule || isSavingCampaign}
                    onClick={choose(() => handleScheduleAction('unschedule'))}
                  >
                    Return to draft
                  </button>
                )}
                {canManageCampaigns &&
                  !campaign.isArchived &&
                  (campaign.status === 'active' || campaign.status === 'review') && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isChangingLifecycle}
                      onClick={choose(() => handleLifecycleAction('pause'))}
                    >
                      Pause campaign
                    </button>
                  )}
                {canManageCampaigns && (campaign.status === 'paused' || campaign.status === 'closed') && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isChangingArchive || isChangingLifecycle}
                    onClick={choose(() => openDestructiveConfirmation(campaign.isArchived ? 'unarchive' : 'archive'))}
                  >
                    {campaign.isArchived ? 'Unarchive campaign' : 'Archive campaign'}
                  </button>
                )}
                {canManageCampaigns && (campaign.status === 'draft' || campaign.status === 'scheduled') && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLoadingEligibility || isChangingArchive || !deletionEligibility?.can_delete}
                    title={deletionEligibility?.reason ?? undefined}
                    onClick={choose(() => openDestructiveConfirmation('delete'))}
                  >
                    Delete campaign
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {canManageCampaigns && campaign.status === 'draft' && !campaign.isArchived && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={isChangingSchedule || isSavingCampaign}
            onClick={() => handleScheduleAction('schedule')}
          >
            {isChangingSchedule ? <Pending label="Updating" /> : 'Schedule campaign'}
          </button>
        )}
        {canManageCampaigns && !campaign.isArchived && campaign.status === 'active' && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={isChangingLifecycle || isLoadingMetrics}
            onClick={() => openLifecycleConfirmation('review')}
          >
            Move to review
          </button>
        )}
        {canManageCampaigns && !campaign.isArchived && campaign.status === 'review' && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={isChangingLifecycle || isLoadingMetrics}
            onClick={() => openLifecycleConfirmation('close')}
          >
            Close campaign
          </button>
        )}
        {canManageCampaigns && !campaign.isArchived && campaign.status === 'paused' && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={isChangingLifecycle}
            onClick={() => handleLifecycleAction('resume')}
          >
            {isChangingLifecycle ? <Pending label="Updating" /> : 'Resume campaign'}
          </button>
        )}
      </div>
    </header>
  );
}
