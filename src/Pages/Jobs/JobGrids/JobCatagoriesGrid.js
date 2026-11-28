import { useState } from 'react';
import { Stack } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import NewJobCategory from '../JobForms/AddJob/NewJobCategory';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import useBillingRules from '../../../Components/BillingRules/useBillingRules';
import { BillingRulesContext, BusinessRulesBar, RuleChangeDialog, billableColumn, categoryBusinessColumn, withRuleColumns } from '../../../Components/BillingRules/RuleControls';

export default function JobCatagoriesGrid({ customerData, setCustomerData }) {
   const rules = useBillingRules();
   const [request, setRequest] = useState(null);
   const { jobCategoriesList: { activeJobCategoriesData = {} } = {} } = customerData || {};

   if (!customerData || !customerData.jobCategoriesList || !customerData.jobCategoriesList.activeJobCategoriesData) {
      // Render a loading indicator or an empty state here
      return <div>Loading...</div>;
   }

   // A new category has no rule row yet; re-read the rules so it gets its controls.
   const setDataAndRefreshRules = data => {
      setCustomerData(data);
      rules.refresh();
   };

   const gridButtons = [
      {
         dialogTitle: 'New Job Category',
         tooltipText: 'Add a New Job Category',
         icon: () => <AddIcon style={{ color: palette.primary.main }} />,
         component: () => <NewJobCategory customerData={customerData} setCustomerData={setDataAndRefreshRules} />
      }
   ];

   // The cell stamps the request with the business it is showing.
   const onRequest = change => setRequest(change);

   const arrayOfColumnNames = ['customer_job_category_id', 'customer_job_category', 'is_job_category_active'];
   const filteredGrid = withRuleColumns(filterGridByColumnName(activeJobCategoriesData.grid, arrayOfColumnNames), 'customer_job_category', [
      billableColumn({ rules, kind: 'job_category', idField: 'customer_job_category_id', labelField: 'customer_job_category', onRequest }),
      categoryBusinessColumn({ rules, idField: 'customer_job_category_id', labelField: 'customer_job_category', onRequest })
   ]);

   return (
      <BillingRulesContext.Provider value={rules}>
         <Stack spacing={3}>
            <BusinessRulesBar rules={rules} noun='job categories' />
            <DataGridTable
               title='Job Categories'
               tableData={filteredGrid}
               checkboxSelection={false}
               enableSingleRowClick
               rowSelectionOnly
               arrayOfButtons={gridButtons}
               routeToPass={'/settings/job-categories/deleteJobCategory'}
            />
         </Stack>
         <RuleChangeDialog rules={rules} request={request} onClose={() => setRequest(null)} />
      </BillingRulesContext.Provider>
   );
}
