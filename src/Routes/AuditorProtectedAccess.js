import { useContext } from 'react';
import { context } from '../App';
import AccessDeniedNotice from '../Components/Design/AccessDeniedNotice';

export const canAccessAccountAudit = loggedInUser => {
   if (!loggedInUser) return false;
   const access = (loggedInUser.accessLevel || '').toLowerCase();
   return access === 'super admin';
};

export const accountAuditRunHint = 'A super admin can run an account audit.';
export const accountAuditAccessNotice = 'Only super admins can open account audits.';

const AuditorProtectedAccessRoute = ({ children, notice = accountAuditAccessNotice }) => {
   const { loggedInUser } = useContext(context);
   if (canAccessAccountAudit(loggedInUser)) return children;
   return <AccessDeniedNotice accessLevel={loggedInUser?.accessLevel}>{notice}</AccessDeniedNotice>;
};

export default AuditorProtectedAccessRoute;
