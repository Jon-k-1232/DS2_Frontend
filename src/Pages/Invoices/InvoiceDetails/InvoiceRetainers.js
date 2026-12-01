import { Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';
import ExpandableGrid from '../../../Components/DataGrids/ExpandableGrid';
import { SectionSkeleton } from '../../../Components/Design/AsyncState';
import { formatDate, formatMoney } from '../../../Components/Design/gridFormatters';

const nowrap = { whiteSpace: 'nowrap' };

export default function InvoiceRetainers({ invoiceData }) {
   if (!invoiceData || !invoiceData?.invoiceRetainersData) {
      return <SectionSkeleton label='Loading retainers' />;
   }

   const customerRetainers = invoiceData?.invoiceRetainersData ?? {};

   const displayColumnNames = [
      'retainer_id',
      'parent_retainer_id',
      'customer_name',
      'display_name',
      'type_of_hold',
      'starting_amount',
      'current_amount',
      'form_of_payment',
      'payment_reference_number',
      'is_retainer_active',
      'created_at',
      'created_by_user_name',
      'notes'
   ];

   return (
      <>
         <Stack spacing={3}>
            {!!customerRetainers.events?.length && (
               <TableContainer component={Paper} variant='outlined' sx={{ mt: 2 }}>
                  <Table size='small' aria-label='Retainer events' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                     <TableHead>
                        <TableRow>
                           <TableCell>Date</TableCell>
                           <TableCell>Event</TableCell>
                           <TableCell align='right'>Amount</TableCell>
                           <TableCell align='right'>Available after</TableCell>
                           <TableCell>Reason</TableCell>
                           <TableCell>Method / reference</TableCell>
                        </TableRow>
                     </TableHead>
                     <TableBody>
                        {customerRetainers.events.map(e => (
                           <TableRow key={e.event_id}>
                              <TableCell sx={nowrap}>{formatDate(e.event_date, { field: 'event_date' })}</TableCell>
                              <TableCell>{e.kind} {e.direction}</TableCell>
                              <TableCell align='right' sx={nowrap}>{formatMoney(e.amount)}</TableCell>
                              <TableCell align='right' sx={nowrap}>{formatMoney(e.available_after)}</TableCell>
                              <TableCell>{e.reason}</TableCell>
                              <TableCell>{e.method} {e.reference}</TableCell>
                           </TableRow>
                        ))}
                     </TableBody>
                  </Table>
               </TableContainer>
            )}
            <ExpandableGrid title='Retainers' idField='retainer_id' parentColumnName='parent_retainer_id' tableData={customerRetainers} displayColumnNames={displayColumnNames} />
         </Stack>
      </>
   );
}
