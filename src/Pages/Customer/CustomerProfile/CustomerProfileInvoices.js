import { useContext, useMemo, useState } from 'react';
import { Alert, Button, Stack, TextField } from '@mui/material';
import dayjs from 'dayjs';
import { context } from '../../../App';
import ExpandableGrid from '../../../Components/DataGrids/ExpandableGrid';
import formattedFilterOperators from '../../../Components/DataGrids/formattedFilterOperators';
import { downloadCustomerStatement } from '../../../Services/ApiCalls/AnalyticsCalls';
import { formatGridDate } from '../../../Services/SharedFunctions';
import { dateColumn, FilterToolbar, formatDate, formatMoney, moneyColumn, SectionSkeleton } from '../../../Components/Design';

const MONEY_FIELDS = ['beginning_balance', 'total_payments', 'total_charges', 'total_write_offs', 'total_retainers', 'total_amount_due', 'remaining_balance_on_invoice'];
const CALENDAR_FIELDS = ['invoice_date', 'due_date', 'fully_paid_date'];

// Dollars on screen, right-aligned. The column stays a text column, so its filters, search, sorting and exports use the stored amount.
const amountColumn = column => {
   const { align, headerAlign, cellClassName } = moneyColumn(column);
   return { ...column, align, headerAlign, cellClassName, renderCell: ({ value }) => formatMoney(value) };
};

const calendarLabel = value => value && formatDate(value, { calendarDate: true });
const CALENDAR_FILTERS = formattedFilterOperators(calendarLabel);
// A timestamp arrives written out in local time. Filters match that full time, or the short day the cell shows.
// Blank stays blank for "is empty".
const timestampFilters = () => {
   const full = formattedFilterOperators(formatGridDate);
   const short = formattedFilterOperators(value => value && formatDate(value));
   return full.map((operator, index) => {
      const either = key => operator[key] && {
         [key]: (item, column) => {
            const tests = [operator, short[index]].map(each => each[key](item, column)).filter(Boolean);
            return tests.length ? (...args) => tests.some(test => test(...args)) : null;
         }
      };
      return { ...operator, ...either('getApplyFilterFn'), ...either('getApplyFilterFnV7') };
   });
};
const TIMESTAMP_FILTERS = timestampFilters();

const everyRow = rows => (rows || []).flatMap(row => [row, ...everyRow(row.children)]);

// A test for the toolbar search against the calendar day shown. No search filters nothing.
const shownDayTest = search => {
   const term = String(search || '').toLowerCase();
   return term ? value => Boolean(calendarLabel(value)?.toLowerCase().includes(term)) : null;
};

// The grid's rows hold dates already moved to local time, which puts a calendar date on the wrong day,
// so the calendar date columns read each invoice's value as received.
const statementColumns = rows => {
   const received = new Map(everyRow(rows).map(row => [row.customer_invoice_id, row]));
   const calendarColumn = field => ({
      ...dateColumn({ calendarDate: true }),
      valueGetter: ({ row }) => received.get(row.customer_invoice_id)?.[field],
      valueFormatter: ({ value }) => calendarLabel(value),
      // No tooltip: a calendar date has no time of day.
      renderCell: ({ value }) => calendarLabel(value) || '—',
      filterOperators: CALENDAR_FILTERS,
      getApplyQuickFilterFn: search => {
         const matches = shownDayTest(search);
         return matches && (({ value }) => matches(value));
      },
      // Later 6.x releases prefer this form.
      getApplyQuickFilterFnV7: shownDayTest
   });
   return Object.fromEntries([
      ...MONEY_FIELDS.map(field => [field, amountColumn({})]),
      ...CALENDAR_FIELDS.map(field => [field, calendarColumn(field)]),
      // Exports keep the full time.
      ['created_at', { ...dateColumn({}), valueFormatter: ({ value }) => value, filterOperators: TIMESTAMP_FILTERS }]
   ]);
};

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
         <FilterToolbar>
            <TextField size='small' label='Statement from' type='date' value={start} onChange={e => setStart(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField size='small' label='to' type='date' value={end} onChange={e => setEnd(e.target.value)} InputLabelProps={{ shrink: true }} />
            <Button size='small' variant='contained' disabled={downloading} onClick={download}>
               {downloading ? 'Building…' : 'Download Statement (PDF)'}
            </Button>
         </FilterToolbar>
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

   const columnOverrides = useMemo(
      () => statementColumns(customerInvoiceData?.treeGrid?.rows),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [customerInvoiceData]
   );

   if (!profileData || !profileData.customerInvoiceData) {
      return <SectionSkeleton label='Loading statements' />;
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
               columnOverrides={columnOverrides}
            />
         </Stack>
      </>
   );
}
