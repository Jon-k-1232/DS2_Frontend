import { matchRoutes } from 'react-router-dom';
import navigation from './navigation.json';

export const canOpenPage = (user, permission = 'staff') => {
   const role = (user?.accessLevel || '').toLowerCase();
   if (permission === 'super') return role === 'super admin';
   if (permission === 'admin') return ['admin', 'super admin'].includes(role);
   if (permission === 'manager') return ['admin', 'super admin', 'manager', 'owner'].includes(role);
   // Exactly Manager, Admin and Super Admin, as canExplainAccount: the legacy Owner role is not included.
   if (permission === 'explain') return ['admin', 'super admin', 'manager'].includes(role);
   return Boolean(role);
};

export const sidebarRoutes = navigation;

export function canOpenRecordAction(user, kind, action) {
   if (kind === 'user') return canOpenPage(user, 'super');
   if (kind === 'writeoff' || (kind === 'payment' && action === 'reverse')) return canOpenPage(user, 'admin');
   return canOpenPage(user, 'manager');
}

export const buildSidebarRoutes = user => navigation.map(group => ({
   ...group,
   children: group.children.filter(page => canOpenPage(user, page.permission))
})).filter(group => group.children.length);

// The router matches paths without regard to case, so a path is matched the same way here.
export function pageForPath(pathname) {
   const path = pathname.toLowerCase();
   return navigation.flatMap(group => group.children.map(page => ({ ...page, group: group.title })))
      .sort((a, b) => b.path.length - a.path.length)
      .find(page => path === page.path.toLowerCase() || path.startsWith(page.path.toLowerCase() + '/'));
}

// Routes guarded more strictly than the sidebar page they sit under (WorkspaceRoutes, CustomerProfileSubRoutes).
const stricterRoutes = [
   { pattern: /^\/settings\/entities\/cutover(\/|$)/i, permission: 'admin' },
   // Client tabs under /clients (a manager page), each with the guard of its own tab.
   { pattern: /^\/clients\/[^/]+\/explain(\/|$)/i, permission: 'explain' },
   { pattern: /^\/clients\/[^/]+\/auditrecord(\/|$)/i, permission: 'admin' },
   { pattern: /^\/clients\/[^/]+\/aiaudit(\/|$)/i, permission: 'super' }
];

// These record pages can require more access than their register.
const recordRoutes = [
   { path: '/payments/receipts/legacy/:recordId/:action', kind: 'payment' },
   { path: '/receivables/write-offs/:recordId/*', kind: 'writeoff' }
];

// Whether the user passes the guard of the route at this canonical path, child routes included.
export function canOpenPath(user, pathname) {
   const page = pageForPath(pathname);
   const record = matchRoutes(recordRoutes, pathname)?.[0];
   return (!page || canOpenPage(user, page.permission))
      && (!record || canOpenRecordAction(user, record.route.kind, record.params.action))
      && stricterRoutes.every(route => !route.pattern.test(pathname) || canOpenPage(user, route.permission));
}
export default sidebarRoutes;
