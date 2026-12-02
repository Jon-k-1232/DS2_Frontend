import { SectionSkeleton } from '../../../Components/Design/AsyncState';
import { Stack } from '@mui/material';
import ExpandableGrid from '../../../Components/DataGrids/ExpandableGrid';
import { jobGridColumnOverrides } from '../../Jobs/NonBillableChip';

export default function CustomerProfileJobs({ profileData }) {
   const { customerJobData = {} } = profileData || {};

   if (!profileData || !profileData.customerJobData) {
      return <SectionSkeleton label='Loading jobs' />;
   }

   const displayColumnNames = [
      'customer_job_id',
      'parent_job_id',
      'customer_name',
      'job_description',
      'is_billable',
      'customer_job_category',
      'agreed_job_amount',
      'current_job_total',
      'book_rate',
      'is_job_complete',
      'is_quote',
      'job_quote_amount',
      'created_at',
      'created_by_user',
      'notes'
   ];

   return (
      <>
         <Stack spacing={3}>
            <ExpandableGrid
               idField='customer_job_id'
               parentColumnName='parent_job_id'
               tableData={customerJobData}
               checkboxSelection
               rowSelectionOnly
               displayColumnNames={displayColumnNames}
               oneBusiness
               columnOverrides={jobGridColumnOverrides}
            />
         </Stack>
      </>
   );
}
