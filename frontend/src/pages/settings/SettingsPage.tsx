import { Navigate, useParams } from 'react-router';
import { useApiResource } from '../../app/useApiResource';
import AppLayout from '../layout/AppLayout';
import { useAppAuth } from '../../auth/useAppAuth';
import { useDemoAccount } from '../../auth/useDemoAccount';
import { ApiAccessError } from '../../auth/authenticated-api';
import SettingsNavigation from './SettingsNavigation';
import { canOpenSection, isSettingsSection, SETTINGS_GROUPS } from './settings-sections';
import { usePageTitle } from '../../app/usePageTitle';
import ProfileSettings from './sections/ProfileSettings';
import SecuritySettings from './sections/SecuritySettings';
import PreferenceSettings from './sections/PreferenceSettings';
import PrivacySettings from './sections/PrivacySettings';
import AISettings from './sections/AISettings';
import EmailReminderSettings from './sections/EmailReminderSettings';
import PermissionsSettings from './sections/PermissionsSettings';
import AuditLogSettings from './sections/AuditLogSettings';
import { fetchAccountSettingsProfile } from './settings.api';
import { usePreferences } from './preferences-context';
import './settings.css';
import InlineMessage from '../../components/feedback/InlineMessage';
import LoadError from '../../components/feedback/LoadError';
import LoadingState from '../../components/feedback/LoadingState';

export default function SettingsPage() {
  const { section } = useParams();
  const { state, getAccessToken } = useAppAuth();
  const demoAccount = useDemoAccount();
  const preferenceState = usePreferences();
  const userId = state.status === 'authenticated' ? state.user.id : null;
  const permissions = state.status === 'authenticated' ? state.user.permissions : [];
  const loaded = useApiResource(
    userId === null ? null : (signal) => fetchAccountSettingsProfile(getAccessToken, signal),
    [userId],
    'Settings could not be loaded.',
  );
  const profile = loaded.data;
  const error =
    loaded.failure instanceof ApiAccessError
      ? loaded.failure.status === 401
        ? 'Your session expired. Sign in again to view Settings.'
        : 'You do not have permission to view Settings.'
      : loaded.error;

  const sectionLabel = SETTINGS_GROUPS.flatMap((group) => group.items).find((item) => item.id === section)?.label;
  usePageTitle(sectionLabel, 'Settings');

  if (!isSettingsSection(section)) return <Navigate to="/settings/profile" replace />;
  if (userId !== null && !canOpenSection(section, permissions)) return <Navigate to="/settings/profile" replace />;

  const loading = userId !== null && profile === null && error === '';
  const workspace =
    section === 'privacy' ||
    section === 'emails' ||
    section === 'ai' ||
    section === 'permissions' ||
    section === 'audit';

  return (
    <AppLayout activePage="settings" pageClassName="settings-page">
      <main className="main-content settings-main">
        <header className="settings-header">
          <h1>Settings</h1>
          <p>Manage your account, preferences and workspace.</p>
        </header>
        <div className="settings-layout">
          <SettingsNavigation permissions={permissions} />
          <div className="settings-content">
            {userId === null && <InlineMessage tone="error">Sign in again to view settings.</InlineMessage>}
            {userId !== null && workspace && (
              <>
                {demoAccount && section !== 'audit' && (
                  <InlineMessage tone="info">
                    Read-only in the demo account: workspace settings can be viewed but not changed.
                  </InlineMessage>
                )}
                {/* The demo login reads workspace settings; a disabled fieldset turns off every control and Save. */}
                <fieldset className="settings-readonly-fieldset" disabled={demoAccount}>
                  {section === 'privacy' && <PrivacySettings />}
                  {section === 'emails' && <EmailReminderSettings />}
                  {section === 'ai' && <AISettings />}
                  {section === 'permissions' && <PermissionsSettings />}
                </fieldset>
                {section === 'audit' && <AuditLogSettings />}
              </>
            )}
            {!workspace && loading && <LoadingState variant="page" label="Loading settings" />}
            {!workspace && error && <InlineMessage tone="error">{error}</InlineMessage>}
            {!workspace && profile && section === 'profile' && <ProfileSettings profile={profile} />}
            {!workspace && profile && section === 'security' && <SecuritySettings />}
            {!workspace &&
              profile &&
              section === 'appearance' &&
              (preferenceState.loading ? (
                <LoadingState variant="page" label="Loading preferences" />
              ) : preferenceState.error ? (
                <LoadError message={preferenceState.error} onRetry={preferenceState.retry} />
              ) : (
                <PreferenceSettings key={userId} />
              ))}
          </div>
        </div>
      </main>
    </AppLayout>
  );
}
