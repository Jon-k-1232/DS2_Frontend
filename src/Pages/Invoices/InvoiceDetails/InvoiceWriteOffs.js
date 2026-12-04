import { Stack } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';
import { SectionSkeleton } from '../../../Components/Design/AsyncState';

export default function InvoiceWriteOffs({ invoiceData }) {
   if (!invoiceData || !invoiceData?.invoiceWriteoffsData) {
      return <SectionSkeleton label='Loading write-offs' />;
   }

   const customerWriteOffs = invoiceData?.invoiceWriteoffsData?.grid ?? {};

   const arrayOfColumnNames = [
      'writeoff_id',
      'customer_id',
      'customer_name',
      'job_description',
      'writeoff_amount',
      'transaction_type',
      'created_at',
      'created_by_user_name',
      'writeoff_reason',
      'note'
   ];
   const writeOffGrid = filterGridByColumnName(customerWriteOffs, arrayOfColumnNames, { oneBusiness: true });
   // These rows are write-offs, so the shared "Work entry type" label does not fit.
   const filteredGrid = { ...writeOffGrid, columns: writeOffGrid.columns.map(c => (c.field === 'transaction_type' ? { ...c, exactHeader: 'Type' } : c)) };

   return (
      <>
         <Stack spacing={3}>
            <DataGridTable title='Write-offs' tableData={filteredGrid} />
         </Stack>
      </>
   );
}
