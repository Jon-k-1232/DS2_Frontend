import { useContext } from 'react';
import { context } from '../App';
import AccessDeniedNotice from '../Components/Design/AccessDeniedNotice';

// Super admin is a real access_level value in the users table — sits above
// "Admin" / "Manager" / "User". Gate destructive admin-of-admin actions
// (user CRUD, master tracker template upload) on this check.
export const isSuperAdmin = loggedInUser => {
   if (!loggedInUser) return false;
   const access = (loggedInUser.accessLevel || '').trim().toLowerCase();
   return access === 'super admin';
};

export const superAdminAccessNotice = 'Only super admins can open this page.';

const SuperAdminProtectedAccessRoute = ({ children }) => {
   const { loggedInUser } = useContext(context);
   if (isSuperAdmin(loggedInUser)) return children;
   return <AccessDeniedNotice accessLevel={loggedInUser?.accessLevel}>{superAdminAccessNotice}</AccessDeniedNotice>;
};

export default SuperAdminProtectedAccessRoute;
