import { useContext } from 'react';
import { context } from '../App';
import AccessDeniedNotice from '../Components/Design/AccessDeniedNotice';

export const managerAccessNotice = 'Only managers, admins and super admins can open this page.';

const ManagerAndAdminProtectedAccessRoute = ({ children }) => {
   const { loggedInUser } = useContext(context);
   const { accessLevel } = loggedInUser;

   const hasAccess = () => {
      const access = accessLevel?.toLowerCase();
      const allowedAccessLevels = ['admin', 'manager', 'super admin', 'owner'];
      return allowedAccessLevels.includes(access);
   };

   return hasAccess() ? children : <AccessDeniedNotice accessLevel={accessLevel}>{managerAccessNotice}</AccessDeniedNotice>;
};

export default ManagerAndAdminProtectedAccessRoute;
