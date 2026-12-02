import { useEffect, useState } from 'react';
import { Box, Paper, Tab, Tabs, Stack } from '@mui/material';
import PageHeader from '../../../Components/Design/PageHeader';
import NeedsReviewTab from './tabs/NeedsReviewTab';
import GroupedTab from './tabs/GroupedTab';
import ConsolidatedTab from './tabs/ConsolidatedTab';

export default function BillingReviewPage({ setPageTitle, customerData, setCustomerData }) {
   const [tab, setTab] = useState('needsReview');
   useEffect(() => {
      if (typeof setPageTitle === 'function') setPageTitle('Work review');
   }, [setPageTitle]);

   return (
      <Stack>
         <PageHeader
            title='Work review'
            subtitle="Spot-check rows the AI couldn't auto-apply, review consolidated work entries for the period, and flag anomalies before invoices go out."
         />
         <Paper variant='outlined' sx={{ borderRadius: 2, minWidth: 0 }}>
            <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 1 }}>
               <Tabs value={tab} onChange={(_e, v) => setTab(v)}>
                  <Tab label='Needs review' value='needsReview' />
                  <Tab label='Grouped' value='grouped' />
                  <Tab label='Processed & not billed' value='processedUnbilled' />
               </Tabs>
            </Box>
            <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
               {tab === 'needsReview' && <NeedsReviewTab customerData={customerData} setCustomerData={setCustomerData} />}
               {tab === 'grouped' && <GroupedTab />}
               {tab === 'processedUnbilled' && <ConsolidatedTab period='unbilled' customerData={customerData} setCustomerData={setCustomerData} />}
            </Box>
         </Paper>
      </Stack>
   );
}
