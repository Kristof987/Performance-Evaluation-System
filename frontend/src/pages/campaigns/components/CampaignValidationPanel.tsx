import { AlertCircle, ArrowUpRight } from 'lucide-react';
import type { CampaignFeedback, CampaignIssue } from '../campaign-feedback';
import './CampaignValidationPanel.css';

export default function CampaignValidationPanel({
  feedback,
  onNavigate,
}: {
  feedback: CampaignFeedback;
  onNavigate: (issue: CampaignIssue) => void;
}) {
  return (
    <section
      className={`campaign-validation-panel campaign-validation-${feedback.kind}`}
      role="alert"
      aria-label={feedback.title}
    >
      <AlertCircle className="campaign-validation-icon" size={21} strokeWidth={1.9} aria-hidden="true" />
      <div className="campaign-validation-content">
        <h2>{feedback.title}</h2>
        <p>{feedback.description}</p>
        {feedback.issues.length > 0 && (
          <ul>
            {feedback.issues.map((issue, index) => (
              <li key={`${index}-${issue.message}`}>
                <span>{issue.message}</span>
                {issue.section && (
                  <button type="button" onClick={() => onNavigate(issue)}>
                    Review issue <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
