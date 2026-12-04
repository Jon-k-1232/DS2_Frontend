import { gridFor } from '../../../Services/listViews';
import { LoadError, SectionSkeleton } from '../../../Components/Design/AsyncState';
import { Stack } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';

export default function CustomerProfileTransactions({ onRetry, profileData }) {
   if (!profileData) return <SectionSkeleton label='Loading work entries' />;
   const block = profileData?.customerTransactionData;
   const grid = block?.grid;
   const customerTransactions = Array.isArray(grid?.rows) ? grid
      : Array.isArray(block?.customerTransactions) ? gridFor(block.customerTransactions) : null;

   if (!customerTransactions) return <LoadError message='Work entries could not be loaded.' onRetry={onRetry} />;

   const arrayOfColumnNames = [
      'transaction_id',
      'customer_name',
      'transaction_type',
      'quantity',
      'unit_cost',
      'total_transaction',
      'customer_invoice_id',
      'retainer_id',
      'is_transaction_billable',
      'is_excess_to_subscription',
      'created_at',
      'logged_for_user_name',
      'job_description',
      'general_work_description',
      'detailed_work_description'
   ];
   const filteredGrid = filterGridByColumnName(customerTransactions, arrayOfColumnNames, { oneBusiness: true });

   return (
      <>
         <Stack spacing={3}>
            <DataGridTable tableData={filteredGrid} />
         </Stack>
      </>
   );
}
