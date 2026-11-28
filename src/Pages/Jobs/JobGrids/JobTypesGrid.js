import { useState } from 'react';
import { Stack } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import NewJobType from '../JobForms/AddJob/NewJobType';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import useBillingRules from '../../../Components/BillingRules/useBillingRules';
import { BillingRulesContext, BusinessRulesBar, RuleChangeDialog, billableColumn, withRuleColumns } from '../../../Components/BillingRules/RuleControls';

export default function JobTypesGrid({ customerData, setCustomerData }) {
   const rules = useBillingRules();
   const [request, setRequest] = useState(null);
   const { jobTypesList: { activeJobTypesData = {} } = {} } = customerData || {};

   if (!customerData || !customerData.jobTypesList || !customerData.jobTypesList.activeJobTypesData) {
      // Render a loading indicator or an empty state here
      return <div>Loading...</div>;
   }

   // A new job type has no rule row yet; re-read the rules so it gets its controls.
   const setDataAndRefreshRules = data => {
      setCustomerData(data);
      rules.refresh();
   };

   const gridButtons = [
      {
         dialogTitle: 'New Type Of Job',
         tooltipText: 'Add New Type of Job',
         icon: () => <AddIcon style={{ color: palette.primary.main }} />,
         component: () => <NewJobType customerData={customerData} setCustomerData={setDataAndRefreshRules} />
      }
   ];

   // The cell stamps the request with the business it is showing.
   const onRequest = change => setRequest(change);

   const arrayOfColumnNames = ['job_type_id', 'job_description', 'customer_job_category', 'customer_job_category_id', 'is_job_type_active', 'estimated_straight_time', 'book_rate'];
   const filteredGrid = withRuleColumns(filterGridByColumnName(activeJobTypesData.grid, arrayOfColumnNames), 'job_description', [
      billableColumn({ rules, kind: 'job_type', idField: 'job_type_id', labelField: 'job_description', onRequest })
   ]);

   return (
      <BillingRulesContext.Provider value={rules}>
         <Stack spacing={3}>
            <BusinessRulesBar rules={rules} noun='job types' />
            <DataGridTable
               title='Job Options'
               tableData={filteredGrid}
               checkboxSelection={false}
               arrayOfButtons={gridButtons}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/settings/job-types/deleteJobType'}
            />
         </Stack>
         <RuleChangeDialog rules={rules} request={request} onClose={() => setRequest(null)} />
      </BillingRulesContext.Provider>
   );
}
