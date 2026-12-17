import { useEffect, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, BarChart3, LockKeyhole } from 'lucide-react';
import CampaignStats from '../CampaignStats';
import CampaignTimeline from '../CampaignTimeline';
import CampaignSetupSummary, { type SetupSummaryItem } from '../CampaignSetupSummary';
import CampaignEmails from '../../../completion-status/CampaignEmails';
import { fetchDashboard } from '../../../hr-home/services/dashboardService';
import type { Campaign } from '../../campaign.types';
import type { AccessTokenGetter } from '../../../../auth/authenticated-api';

type Props = {
  campaign: Campaign;
  getAccessToken: AccessTokenGetter;
  canReadReports: boolean;
  summary: SetupSummaryItem[];
  onOpenSection: (section: SetupSummaryItem['section']) => void;
  onLeave: (event: MouseEvent<HTMLAnchorElement>) => void;
};

type Breakdown = { campaignId: string; total: number; submitted: number; inProgress: number };

export default function CampaignOverviewTab({
  campaign,
  getAccessToken,
  canReadReports,
  summary,
  onOpenSection,
  onLeave,
}: Props) {
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboard(getAccessToken, Number(campaign.id), controller.signal)
      .then((dashboard) => {
        if (controller.signal.aborted) return;
        const metrics = dashboard.metrics;
        if (
          dashboard.selected_campaign_id === Number(campaign.id) &&
          metrics &&
          metrics.assignment_count === campaign.sent &&
          metrics.submitted_count === campaign.done
        ) {
          setBreakdown({
            campaignId: campaign.id,
            total: metrics.assignment_count,
            submitted: metrics.submitted_count,
            inProgress: metrics.in_progress_count,
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setBreakdown(null);
      });
    return () => controller.abort();
  }, [campaign.id, campaign.sent, campaign.done, getAccessToken]);

  // An older breakdown is shown only while it still matches the campaign's counts.
  const inProgress =
    breakdown?.campaignId === campaign.id && breakdown.total === campaign.sent && breakdown.submitted === campaign.done
      ? breakdown.inProgress
      : null;
  const resultsStage = campaign.status === 'review' || campaign.status === 'closed';

  return (
    <div className="campaign-detail-overview">
      <div className="campaign-overview-top">
        <div className="campaign-overview-progress-wrap">
          <CampaignStats campaign={campaign} inProgressCount={inProgress} />
          {resultsStage && canReadReports ? (
            <Link className="campaign-overview-report" to={`/reports/campaigns/${campaign.id}`} onClick={onLeave}>
              <span className="campaign-overview-report-icon">
                <BarChart3 size={18} aria-hidden="true" />
              </span>
              <span className="campaign-overview-report-copy">
                <strong>View report overview</strong>
                <small>See results, question insights, employee reports, and AI analysis.</small>
              </span>
              <ArrowUpRight className="campaign-overview-report-arrow" size={18} aria-hidden="true" />
            </Link>
          ) : (
            <div className="campaign-overview-report campaign-overview-report-unavailable" role="status">
              <span className="campaign-overview-report-icon">
                <LockKeyhole size={17} aria-hidden="true" />
              </span>
              <span className="campaign-overview-report-copy">
                <strong>
                  {resultsStage
                    ? 'Reports access required'
                    : campaign.status === 'paused'
                      ? 'Reports unavailable while paused'
                      : 'Reports available in Review'}
                </strong>
                <small>
                  {resultsStage
                    ? 'Reports require reports.read permission.'
                    : campaign.status === 'paused'
                      ? 'Resume the campaign to access reports when permitted.'
                      : 'Performance results are not available before Review.'}
                </small>
              </span>
            </div>
          )}
        </div>
        <CampaignTimeline campaign={campaign} />
      </div>
      <CampaignSetupSummary items={summary} onOpen={onOpenSection} />
      <CampaignEmails
        campaignId={Number(campaign.id)}
        isActive={campaign.status === 'active' && !campaign.isArchived}
        hasEndDate={Boolean(campaign.endDate)}
      />
      {campaign.status !== 'draft' && campaign.status !== 'scheduled' && (
        <Link className="campaign-details-link" to={`/campaigns/${campaign.id}/completion`} onClick={onLeave}>
          View completion status →
        </Link>
      )}
    </div>
  );
}
