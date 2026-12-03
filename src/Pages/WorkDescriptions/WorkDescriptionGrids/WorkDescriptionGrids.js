import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Stack } from '@mui/material';
import { validId } from '../../../Routes/routePaths';
import { applyStandardColumnTypes, SectionSkeleton } from '../../../Components/Design';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import AddWorkDescription from '../WorkDescriptionForms/AddWorkDescription/AddWorkDescription';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import RecheckUnbilled from '../../../Components/BillingRules/RecheckUnbilled';
import useBillingRules from '../../../Components/BillingRules/useBillingRules';
import { BillingRulesContext, BusinessRulesBar, RuleChangeDialog, billableColumn, withRuleColumns } from '../../../Components/BillingRules/RuleControls';

export default function WorkDescriptionsGrid({ customerData, setCustomerData }) {
   // A link from a job names that job's billing business.
   const [searchParams] = useSearchParams();
   const linkedEntityId = searchParams.get('entityId');
   const rules = useBillingRules(validId(linkedEntityId) ? Number(linkedEntityId) : null);
   const [request, setRequest] = useState(null);

   if (!customerData || !customerData.workDescriptionsList || !customerData.workDescriptionsList.activeWorkDescriptionsData) {
      return <SectionSkeleton label='Loading work descriptions' />;
   }

   const {
      workDescriptionsList: { activeWorkDescriptionsData }
   } = customerData;

   // A new work type has no rule row yet; re-read the rules so it gets its controls.
   const setDataAndRefreshRules = data => {
      setCustomerData(data);
      rules.refresh();
   };

   // The cell stamps the request with the business it is showing.
   const onRequest = change => setRequest(change);

   const arrayOfColumnNames = ['general_work_description_id', 'general_work_description', 'estimated_time', 'is_general_work_description_active'];
   const filteredGrid = withRuleColumns(filterGridByColumnName(activeWorkDescriptionsData.grid, arrayOfColumnNames), 'general_work_description', [
      billableColumn({ rules, kind: 'work_description', idField: 'general_work_description_id', labelField: 'general_work_description', onRequest })
   ]);

   return (
      <BillingRulesContext.Provider value={rules}>
         <Stack spacing={3}>
            <BusinessRulesBar
               rules={rules} noun='work types' title='Work descriptions'
               addLabel='Add work description' dialogTitle='Add work description'
               addForm={<AddWorkDescription customerData={customerData} setCustomerData={setDataAndRefreshRules} />}
            >
               {rules.canEdit && <RecheckUnbilled key={rules.selectedId} entityId={rules.selectedId} name={rules.selectedEntity?.name} disabled={!rules.actionsEnabled} />}
            </BusinessRulesBar>
            <DataGridTable
               tableData={{ ...filteredGrid, columns: applyStandardColumnTypes(filteredGrid.columns, { hours: ['estimated_time'] }) }}
               checkboxSelection={false}
               pageSize={20}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/settings/work-descriptions/editWorkDescription'}
            />
         </Stack>
         <RuleChangeDialog rules={rules} request={request} onClose={() => setRequest(null)} />
      </BillingRulesContext.Provider>
   );
}
