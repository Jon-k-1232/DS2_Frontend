import { useContext } from 'react';
import { context } from '../App';
import AccessDeniedNotice from '../Components/Design/AccessDeniedNotice';

// The deterministic client Audit Record is Admin/Super Admin only. This is a
// distinct permission from AI Audit (Super Admin), and the API enforces it too.
export const canAccessAuditRecord = user => ['admin', 'super admin'].includes((user?.accessLevel || '').toLowerCase());
export const auditRecordAccessNotice = 'Only admins and super admins can open the audit record.';
export default function AuditRecordProtectedAccess({ children }) {
   const { loggedInUser } = useContext(context);
   return canAccessAuditRecord(loggedInUser) ? children : <AccessDeniedNotice accessLevel={loggedInUser?.accessLevel}>{auditRecordAccessNotice}</AccessDeniedNotice>;
}
