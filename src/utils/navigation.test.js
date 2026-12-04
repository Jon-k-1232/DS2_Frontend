import { getDefaultLandingRoute, getPostLoginRoute } from './navigation';

test.each(['User', 'user', 'Employee', undefined])('%s lands on Time tracking by default', accessLevel => {
   expect(getDefaultLandingRoute(accessLevel)).toBe('/time-tracking/upload');
});

describe('after sign-in', () => {
   it.each(['User', 'Employee'])('sends a %s who was on a manager page to Time tracking', accessLevel => {
      expect(getPostLoginRoute(accessLevel, '/clients')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute(accessLevel, '/clients/7/statements?entityId=3#top')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute(accessLevel, '/reports/account-audit')).toBe('/time-tracking/upload');
   });

   it('keeps a page the role can open', () => {
      expect(getPostLoginRoute('User', '/time-tracking/history?x=1')).toBe('/time-tracking/history?x=1');
      expect(getPostLoginRoute('Manager', '/clients/7/statements')).toBe('/clients/7/statements');
      expect(getPostLoginRoute('Super Admin', '/reports/account-audit')).toBe('/reports/account-audit');
   });

   it('checks the destination of a legacy path, not the path as saved', () => {
      expect(getPostLoginRoute('User', '/customers/customersList')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute('User', '/customers/customersList/customerProfile/7?entityId=3')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute('Manager', '/customers/customersList')).toBe('/clients');
      expect(getPostLoginRoute('Manager', '/analytics')).toBe('/clients');
      expect(getPostLoginRoute('Super Admin', '/analytics')).toBe('/reports/billing-performance');
   });

   it('checks the stricter route of a child page, not only the sidebar page it sits under', () => {
      expect(getPostLoginRoute('Manager', '/settings/entities/cutover')).toBe('/clients');
      expect(getPostLoginRoute('Manager', '/settings/entities/3')).toBe('/settings/entities/3');
      expect(getPostLoginRoute('Admin', '/settings/entities/cutover')).toBe('/settings/entities/cutover');
      expect(getPostLoginRoute('Manager', '/receivables/write-offs')).toBe('/receivables/write-offs');
      expect(getPostLoginRoute('Manager', '/receivables/write-offs/5/edit')).toBe('/clients');
      expect(getPostLoginRoute('Admin', '/receivables/write-offs/5/edit')).toBe('/receivables/write-offs/5/edit');
   });

   it('checks the guard of a client tab, not only the /clients page it sits under', () => {
      expect(getPostLoginRoute('Manager', '/clients/7/auditRecord')).toBe('/clients');
      expect(getPostLoginRoute('Admin', '/clients/7/aiAudit')).toBe('/clients');
      expect(getPostLoginRoute('Owner', '/clients/7/explain')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute('Manager', '/clients/7/explain?entityId=3')).toBe('/clients/7/explain?entityId=3');
      expect(getPostLoginRoute('Admin', '/clients/7/auditRecord')).toBe('/clients/7/auditRecord');
      expect(getPostLoginRoute('Super Admin', '/clients/7/aiAudit')).toBe('/clients/7/aiAudit');
      expect(getPostLoginRoute('Owner', '/clients/7/statements')).toBe('/clients/7/statements');
   });

   it('matches paths without regard to case, as the router does', () => {
      expect(getPostLoginRoute('User', '/Clients')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute('User', '/CLIENTS/7/Statements')).toBe('/time-tracking/upload');
      expect(getPostLoginRoute('Manager', '/Clients/7/AuditRecord')).toBe('/clients');
      expect(getPostLoginRoute('Admin', '/clients/7/AIAUDIT')).toBe('/clients');
      expect(getPostLoginRoute('Manager', '/Settings/Entities/Cutover')).toBe('/clients');
      expect(getPostLoginRoute('Manager', '/Receivables/Write-Offs/5/edit')).toBe('/clients');
      expect(getPostLoginRoute('Manager', '/Clients')).toBe('/Clients');
   });

   it('sends an admin who was on a super admin page to their own landing page', () => {
      expect(getPostLoginRoute('Admin', '/reports/account-audit')).toBe('/clients');
   });

   it.each([undefined, '', '//evil.example', 'https://evil.example', '/login'])('lands on the default page for %p', from => {
      expect(getPostLoginRoute('Manager', from)).toBe('/clients');
      expect(getPostLoginRoute('User', from)).toBe('/time-tracking/upload');
   });
});
