import { gridFor } from '../../../Services/listViews';
import { LoadError, SectionSkeleton } from '../../../Components/Design/AsyncState';
import ReceiptsPage from '../../Payments/ReceiptsPage';
import { Link, Stack, Typography } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import { filterGridByColumnName } from '../../../Services/SharedFunctions';

export default function CustomerProfilePayments({ onRetry, profileData, entityId, defaultEntityId }) {
   const block = profileData?.customerPaymentData;
   const grid = block?.grid;
   const customerPayments = Array.isArray(grid?.rows) ? grid
      : Array.isArray(block?.customerPayments) ? gridFor(block.customerPayments) : null;

   const arrayOfColumnNames = [
      'payment_id',
      'customer_id',
      'customer_name',
      'payment_date',
      'payment_amount',
      'form_of_payment',
      'payment_reference_number',
      'customer_invoice_id',
      'customer_job_id',
      'retainer_id',
      'is_transaction_billable',
      'created_at',
      'created_by_user_name',
      'note'
   ];
   const filteredGrid = customerPayments && filterGridByColumnName(customerPayments, arrayOfColumnNames, { oneBusiness: true });

   return (
      <Stack spacing={3}>
         <Stack component='nav' aria-label='Client receipt sections' direction='row' spacing={2}>
            <Link href='#payment-applications'>Payment applications</Link>
            <Link href='#receipts'>Receipts</Link>
         </Stack>
         <section aria-labelledby='payment-applications'>
            <Typography id='payment-applications' component='h2' variant='h6'>Payment applications and legacy entries</Typography>
            {!profileData ? <SectionSkeleton label='Loading payment applications' /> : filteredGrid ? <DataGridTable tableData={filteredGrid} />
               : <LoadError message='Payment applications could not be loaded.' onRetry={onRetry} />}
         </section>
         <section id='receipts' aria-label='Receipts'>
            <ReceiptsPage key={`${profileData?.customerData?.customerData?.customer_id}:${entityId || 'all'}`} customerId={profileData?.customerData?.customerData?.customer_id} billingEntityId={entityId} defaultEntityId={defaultEntityId}/>
         </section>
      </Stack>
   );
}
