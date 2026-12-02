import { useContext } from 'react';
import { context } from '../App';
import AccessDeniedNotice from '../Components/Design/AccessDeniedNotice';

export const adminAccessNotice = 'Only admins and super admins can open this page.';

const AdminProtectedAccessRoute = ({ children }) => {
   const { loggedInUser } = useContext(context);
   const { accessLevel } = loggedInUser;

   const hasAccess = () => {
      const access = accessLevel?.toLowerCase();
      const allowedAccessLevels = ['admin', 'super admin'];
      return allowedAccessLevels.includes(access);
   };

   return hasAccess() ? children : <AccessDeniedNotice accessLevel={accessLevel}>{adminAccessNotice}</AccessDeniedNotice>;
};

export default AdminProtectedAccessRoute;
