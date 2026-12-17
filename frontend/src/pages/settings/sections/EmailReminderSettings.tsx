import { useState, type FormEvent } from 'react';
import { useApiResource } from '../../../app/useApiResource';
import { useAppAuth } from '../../../auth/useAppAuth';
import { fetchReminderDefaults, saveReminderDefaults, type ReminderDefaults } from '../workspace.api';
import SaveBar from './SaveBar';
import { reminderDayLabel } from '../../completion-status/campaignEmails.api';
import InlineMessage from '../../../components/feedback/InlineMessage';
import LoadError from '../../../components/feedback/LoadError';
import { useToast } from '../../../components/feedback/feedback-context';
import LoadingState from '../../../components/feedback/LoadingState';
import { errorMessage } from '../../../app/errors';

type Draft = { days: number[]; launch: boolean };

export default function EmailReminderSettings() {
  const toast = useToast();
  const { getAccessToken } = useAppAuth();
  const [draft, setDraft] = useState<Draft>({ days: [], launch: true });
  const [newDays, setNewDays] = useState('3');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const {
    data: saved,
    error: loadError,
    reload,
    setData: setSaved,
  } = useApiResource<ReminderDefaults>(
    async (signal) => {
      const result = await fetchReminderDefaults(getAccessToken, signal);
      setDraft({ days: result.default_reminder_days, launch: result.default_launch_email });
      return result;
    },
    [],
    'Email reminder settings could not load.',
  );

  if (loadError) return <LoadError message={loadError} onRetry={reload} />;
  if (!saved) return <LoadingState variant="page" label="Loading email reminder settings" />;

  const dirty =
    draft.launch !== saved.default_launch_email || draft.days.join(',') !== saved.default_reminder_days.join(',');
  const parsed = Number(newDays);
  const validNew = newDays.trim() !== '' && Number.isInteger(parsed) && parsed >= 0 && parsed <= 90;

  function addDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validNew || draft.days.includes(parsed) || draft.days.length >= 10) return;
    setDraft((current) => ({ ...current, days: [...current.days, parsed].sort((a, b) => b - a) }));
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      const result = await saveReminderDefaults(getAccessToken, {
        default_reminder_days: draft.days,
        default_launch_email: draft.launch,
      });
      setSaved(result);
      setDraft({ days: result.default_reminder_days, launch: result.default_launch_email });
      toast.success('Default reminders saved. Campaigns without their own reminders use them right away');
    } catch (cause) {
      setError(errorMessage(cause, 'Email reminder settings could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-preference-form">
      <section className="card settings-panel" aria-labelledby="email-reminders-title">
        <div className="settings-panel-header">
          <h2 id="email-reminders-title">Email reminders</h2>
          <p>Defaults for every campaign. A campaign can still set its own reminders on its page.</p>
        </div>
        {!saved.email_configured && (
          <InlineMessage tone="warning">
            Email sending isn’t configured on the server, so no emails go out yet.
          </InlineMessage>
        )}
        <label className="settings-reminder-launch">
          <input
            type="checkbox"
            checked={draft.launch}
            disabled={saving}
            onChange={(event) => {
              setDraft((current) => ({ ...current, launch: event.target.checked }));
            }}
          />
          <span>
            <strong>Email everyone when a campaign opens</strong>
            <small>Applies to campaigns created from now on.</small>
          </span>
        </label>
        <h3 className="settings-reminder-heading">Reminders before the end date</h3>
        {draft.days.length === 0 ? (
          <p className="settings-info">No default reminders.</p>
        ) : (
          <ul className="settings-reminder-list">
            {draft.days.map((days) => (
              <li key={days}>
                <span>{reminderDayLabel(days)}</span>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraft((current) => ({ ...current, days: current.days.filter((item) => item !== days) }));
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="settings-reminder-add" onSubmit={addDay}>
          <input
            className="form-control"
            type="number"
            min={0}
            max={90}
            step={1}
            value={newDays}
            aria-label="Days before the end"
            aria-invalid={!validNew}
            disabled={saving}
            onChange={(event) => setNewDays(event.target.value)}
          />
          <span>days before the end</span>
          <button
            className="btn btn-secondary"
            type="submit"
            disabled={saving || !validNew || draft.days.includes(parsed) || draft.days.length >= 10}
          >
            Add
          </button>
        </form>
        <p className="settings-info">
          Only people who still have unfinished evaluations get a reminder. Days are calendar days; 0 means the last
          day.
        </p>
        {error && <InlineMessage tone="error">{error}</InlineMessage>}
      </section>
      <SaveBar
        dirty={dirty}
        saving={saving}
        canSave
        onDiscard={() => setDraft({ days: saved.default_reminder_days, launch: saved.default_launch_email })}
        onSave={() => void save()}
      />
    </div>
  );
}
