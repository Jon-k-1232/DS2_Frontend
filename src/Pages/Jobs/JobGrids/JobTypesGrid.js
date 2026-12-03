import { useState } from 'react';
import { Stack } from '@mui/material';
import { applyStandardColumnTypes, SectionSkeleton } from '../../../Components/Design';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import NewJobType from '../JobForms/AddJob/NewJobType';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import useBillingRules from '../../../Components/BillingRules/useBillingRules';
import { BillingRulesContext, BusinessRulesBar, RuleChangeDialog, billableColumn, withRuleColumns } from '../../../Components/BillingRules/RuleControls';

export default function JobTypesGrid({ customerData, setCustomerData }) {
   const rules = useBillingRules();
   const [request, setRequest] = useState(null);
   const { jobTypesList: { activeJobTypesData = {} } = {} } = customerData || {};

   if (!customerData || !customerData.jobTypesList || !customerData.jobTypesList.activeJobTypesData) {
      return <SectionSkeleton label='Loading job types' />;
   }

   // A new job type has no rule row yet; re-read the rules so it gets its controls.
   const setDataAndRefreshRules = data => {
      setCustomerData(data);
      rules.refresh();
   };

   // The cell stamps the request with the business it is showing.
   const onRequest = change => setRequest(change);

   const arrayOfColumnNames = ['job_type_id', 'job_description', 'customer_job_category', 'customer_job_category_id', 'is_job_type_active', 'estimated_straight_time', 'book_rate'];
   const filteredGrid = withRuleColumns(filterGridByColumnName(activeJobTypesData.grid, arrayOfColumnNames), 'job_description', [
      billableColumn({ rules, kind: 'job_type', idField: 'job_type_id', labelField: 'job_description', onRequest })
   ]);

   return (
      <BillingRulesContext.Provider value={rules}>
         <Stack spacing={3}>
            <BusinessRulesBar
               rules={rules} noun='job types' title='Job types'
               addLabel='Add job type' dialogTitle='Add job type'
               addForm={<NewJobType customerData={customerData} setCustomerData={setDataAndRefreshRules} />}
            />
            <DataGridTable
               tableData={{ ...filteredGrid, columns: applyStandardColumnTypes(filteredGrid.columns, { money: ['book_rate'], hours: ['estimated_straight_time'] }) }}
               checkboxSelection={false}
               pageSize={20}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/settings/job-types/editJobType'}
            />
         </Stack>
         <RuleChangeDialog rules={rules} request={request} onClose={() => setRequest(null)} />
      </BillingRulesContext.Provider>
   );
}
