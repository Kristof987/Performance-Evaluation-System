import { useState, type ReactNode } from 'react';
import Sidebar, { type SidebarPage } from './Sidebar';
import { useDemoAccount } from '../../auth/useDemoAccount';
import './app-layout.css';
type AppLayoutProps = {
  activePage: SidebarPage;
  pageClassName: string;
  children: ReactNode;
};
export default function AppLayout({ activePage, pageClassName, children }: AppLayoutProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const demoAccount = useDemoAccount();
  const content = (
    <div className={`${activePage === 'people' ? 'page ' : ''}layout${isSidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <Sidebar
        activePage={activePage}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggle={() => setIsSidebarCollapsed((current) => !current)}
      />
      {children}
      {demoAccount && (
        <p
          className="demo-account-badge"
          role="note"
          title="AI generation, emails, Excel imports, password reset and workspace changes are turned off for this account."
        >
          <strong>Demo account</strong> · fictional data · AI generation, emails and imports are off
        </p>
      )}
    </div>
  );
  return activePage === 'people' ? (
    pageClassName ? (
      <div className={pageClassName}>{content}</div>
    ) : (
      content
    )
  ) : (
    <main className={`page ${pageClassName}`}>{content}</main>
  );
}
