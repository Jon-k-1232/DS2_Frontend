import { useContext, useMemo, useState } from 'react';
import { Alert, Button, Stack, TextField } from '@mui/material';
import dayjs from 'dayjs';
import { context } from '../../../App';
import ExpandableGrid from '../../../Components/DataGrids/ExpandableGrid';
import { downloadCustomerStatement } from '../../../Services/ApiCalls/AnalyticsCalls';

// zeroOutAbsorbedInvoices stamps an absorbed parent's notes with
// "[absorbed_by:INV-...@date]" once a newer chain has rolled its balance
// forward. Older/pre-fix data can still carry a stale non-zero
// remaining_balance_on_invoice on those rows even though the debt has moved
// on — showing them plainly reads as unpaid debt. Label them instead of
// hiding them so the account's full billing history stays visible.
const ABSORBED_TAG = '[absorbed_by:';
const isAbsorbedRow = row => typeof row?.notes === 'string' && row.notes.includes(ABSORBED_TAG);

const labelAbsorbedRow = row => {
   if (!row) return row;
   const decorated = isAbsorbedRow(row) ? { ...row, invoice_number: `${row.invoice_number || ''} (Rolled forward)`.trim() } : row;
   if (!Array.isArray(row.children)) return decorated;
   return { ...decorated, children: row.children.map(labelAbsorbedRow) };
};

// The statement PDF of one business over a date range.
function StatementDownload({ customerID, entityId }) {
   const { accountID, userID } = useContext(context).loggedInUser || {};
   const [start, setStart] = useState(dayjs().startOf('year').format('YYYY-MM-DD'));
   const [end, setEnd] = useState(dayjs().format('YYYY-MM-DD'));
   const [downloading, setDownloading] = useState(false);
   const [error, setError] = useState('');

   const download = async () => {
      setDownloading(true);
      setError('');
      try {
         await downloadCustomerStatement(accountID, userID, customerID, { start, end, entityId });
      } catch (e) {
         setError(e.response?.data?.message || e.message || 'Statement download failed.');
      } finally {
         setDownloading(false);
      }
   };

   return (
      <Stack spacing={1}>
         <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
            <TextField size='small' label='Statement from' type='date' value={start} onChange={e => setStart(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField size='small' label='to' type='date' value={end} onChange={e => setEnd(e.target.value)} InputLabelProps={{ shrink: true }} />
            <Button size='small' variant='outlined' disabled={downloading} onClick={download}>
               {downloading ? 'Building…' : 'Download Statement (PDF)'}
            </Button>
         </Stack>
         {error && <Alert severity='error'>{error}</Alert>}
      </Stack>
   );
}

export default function CustomerProfileInvoices({ profileData, entityId }) {
   const { customerInvoiceData = {} } = profileData || {};

   // Re-derived only when the underlying tree actually changes — label passes
   // over every row (children included), same cost concern as ExpandableGrid's
   // own column-filter memo.
   const decoratedInvoiceData = useMemo(() => {
      if (!customerInvoiceData?.treeGrid) return customerInvoiceData;
      return {
         ...customerInvoiceData,
         treeGrid: {
            ...customerInvoiceData.treeGrid,
            rows: (customerInvoiceData.treeGrid.rows || []).map(labelAbsorbedRow)
         }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [customerInvoiceData]);

   if (!profileData || !profileData.customerInvoiceData) {
      // Render a loading indicator or an empty state here
      return <div>Loading...</div>;
   }

   // Names before IDs.
   const displayColumnNames = [
      'customer_name',
      'invoice_number',
      'invoice_date',
      'due_date',
      'beginning_balance',
      'total_payments',
      'total_charges',
      'total_write_offs',
      'total_retainers',
      'total_amount_due',
      'remaining_balance_on_invoice',
      'is_invoice_paid_in_full',
      'fully_paid_date',
      'created_at',
      'created_by_user_name',
      'billing_entity_name',
      'customer_invoice_id',
      'parent_invoice_id'
   ];

   return (
      <>
         <Stack spacing={3}>
            <StatementDownload customerID={profileData.customerData?.customerData?.customer_id} entityId={entityId} />
            <ExpandableGrid
               idField='customer_invoice_id'
               expandColumn='invoice_number'
               parentColumnName='parent_invoice_id'
               tableData={decoratedInvoiceData}
               checkboxSelection
               rowSelectionOnly
               enableSingleRowClick
               routeToPass='/billing/invoices/selected/invoiceTransactions'
               displayColumnNames={displayColumnNames}
            />
         </Stack>
      </>
   );
}
