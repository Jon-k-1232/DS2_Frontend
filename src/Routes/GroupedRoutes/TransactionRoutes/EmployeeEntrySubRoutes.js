import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import EmployeeTrackerDashboard from '../../../Pages/Transactions/TransactionGrids/EmployeeTrackerDashboard';

export default function EmployeeTimeTrackerSubRoutes({ setPageTitle }) {
   const [refreshKey] = useState(new Date());

   useEffect(() => {
      if (setPageTitle) {
         setPageTitle('Tracking Administration');
      }
   }, [setPageTitle]);

   return (
      <Box sx={{ p: { xs: 2, md: 3 } }}>
         <EmployeeTrackerDashboard refreshKey={refreshKey} />
      </Box>
   );
}
