import { canOpenPath } from '../Routes/SidebarRoutes';
import { canonicalPath } from '../Routes/routePaths';

const CUSTOMER_ACCESS_LEVELS = ['admin', 'manager', 'super admin'];

export const getDefaultLandingRoute = accessLevel => {
   const normalized = typeof accessLevel === 'string' ? accessLevel.toLowerCase() : '';
   return CUSTOMER_ACCESS_LEVELS.includes(normalized) ? '/clients' : '/time-tracking/upload';
};

// Where a sign-in goes: the page the user was sent away from, when it is a local path whose destination their role
// can open, else their own landing page. A legacy path is resolved first, so the guard checked is the destination's.
export const getPostLoginRoute = (accessLevel, from) => {
   const home = getDefaultLandingRoute(accessLevel);
   if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.startsWith('/login')) return home;
   const target = canonicalPath(from);
   return target.startsWith('/login') || !canOpenPath({ accessLevel }, target.split(/[?#]/)[0]) ? home : target;
};
