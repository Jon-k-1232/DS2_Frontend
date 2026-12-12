import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Checkbox, Chip, CircularProgress, Box, TextField, FormControlLabel, Stack, Tooltip, Typography } from '@mui/material';
import { DataGrid, GRID_CHECKBOX_SELECTION_COL_DEF, gridFilteredSortedRowIdsSelector, useGridApiContext, useGridSelector } from '@mui/x-data-grid';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import useColumnVisibility from './useColumnVisibility';
import gridHeight from './gridHeight';
import getDynamicColumnWidths from './DynamicColumnSizing';
import CheckIcon from '@mui/icons-material/Check';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { checkText, checksCountLabel, checksLabel, checksStatusText, invoiceSelectionSummary, invoiceTotalCents, lateWorkLabel, longDate } from '../../Pages/Invoices/CreateNewInvoice/billingPeriod';
import { formatMoney, moneyColumn } from '../Design/gridFormatters';

// Fields present in row data for logic purposes but not rendered as visible columns.
// Late-work and checks fields are shown as chips instead (see below). The row's
// openDraftId is not displayed: the waiting label comes from waitingCustomerIds,
// the page's open-drafts list for this business.
const HIDDEN_FIELDS = new Set(['customer_id', 'write_off_count', 'customer_name', 'last_audit_at', 'billed_today', 'is_credit_statement',
   'lastWorkThrough', 'lateCount', 'lateAmount', 'lateOldestDate', 'lateAlert', 'openDraftId', 'checks']);
// Rows also carry display-only late_label / checks_label so column sizing can
// measure the chip text. Submission reads the original balance rows.

export const LateWorkChip = ({ row }) => {
   const label = lateWorkLabel(row);
   if (!label) return null;
   const title = `${row.lateAlert ? 'Oldest late line is more than 60 days old. ' : ''}Dated on or before the last statement's work-through date${row.lastWorkThrough ? ` (${longDate(row.lastWorkThrough)})` : ''}. Included by default; an admin can write it off.`;
   return (
      <Tooltip title={title}>
         <Chip size='small' color={row.lateAlert ? 'warning' : 'default'} icon={row.lateAlert ? <WarningAmberIcon fontSize='small' /> : undefined} label={label} aria-label={`${label}. ${title}`} />
      </Tooltip>
   );
};

// The count chip (provisional while pending), plus the pending / unavailable state.
export const ChecksChip = ({ row }) => {
   const label = checksCountLabel(row);
   const status = checksStatusText(row);
   if (!label && !status) return null;
   const codes = (row.checks?.codes || []).map(checkText);
   const chip = label ? (
      <Tooltip title={codes.length ? <Box component='ul' sx={{ m: 0, pl: 2 }}>{codes.map(c => <li key={c}>{c}</li>)}</Box> : label}>
         <Chip size='small' color='warning' variant='outlined' label={label} aria-label={codes.length ? `${label}: ${codes.join('; ')}` : label} />
      </Tooltip>
   ) : null;
   if (!status) return chip;
   return (
      <Stack direction='row' spacing={0.5} alignItems='center'>
         {chip}
         {row.checks.status === 'pending' && <CircularProgress size={14} aria-hidden='true' />}
         <Typography variant='caption' color='text.secondary'>{status}</Typography>
      </Stack>
   );
};

const CURRENCY_FIELDS = {
   outstanding_invoice_total: 'Outstanding balance',
   billable_transactions_total: 'New work total',
   held_credit_available: 'Available receipt credit',
   held_credit_applied: 'Receipt credit applied',
   invoice_total: 'Invoice total'
};

// The amounts a row carries towards its Invoice Total, with the sign each takes.
const TOTAL_PARTS = [['outstanding_invoice_total', 1], ['billable_transactions_total', 1], ['held_credit_applied', -1]];
const cents = value => Math.round(Number(value) * 100);
const hasAmount = value => String(value ?? '').trim() !== '' && Number.isFinite(Number(value));

// Explains one row's Invoice Total from that row's own amounts. They are shown as
// a sum only when they add up to the total; the server calculates the total.
export const invoiceTotalExplanation = row => {
   const parts = TOTAL_PARTS.filter(([field]) => hasAmount(row[field]));
   if (!parts.length) return 'Invoice total as calculated by the server for this statement.';
   const amount = ([field]) => `${CURRENCY_FIELDS[field]} ${formatMoney(row[field])}`;
   const addsUp = hasAmount(row.invoice_total) && parts.reduce((sum, [field, sign]) => sum + sign * cents(row[field]), 0) === cents(row.invoice_total);
   if (!addsUp) return `Calculated by the server and can include amounts not listed here. This row has: ${parts.map(amount).join('; ')}.`;
   const sum = parts.map((part, index) => `${part[1] < 0 ? '− ' : index ? '+ ' : ''}${amount(part)}`).join(' ');
   return `${sum} = ${CURRENCY_FIELDS.invoice_total} ${formatMoney(row.invoice_total)}`;
};

const InvoiceTotalCell = ({ row, tabIndex }) => (
   <Tooltip arrow describeChild title={invoiceTotalExplanation(row)}>
      <Box component='span' tabIndex={tabIndex} sx={{ cursor: 'help' }}>{formatMoney(row.invoice_total)}</Box>
   </Tooltip>
);

// One function for the life of the module: a new one every render makes the grid read all rows again.
const getRowId = row => row.customer_id;

const isCredit = row => Number(row.invoice_total) < 0;
const visibleEligibleIds = (apiRef, visibleIds) => visibleIds.filter(id => {
   const row = apiRef.current.getRow(id);
   return row && !row.billed_today && Number(row.invoice_total) >= 0;
});

function SelectEligibleClients({ selectedIds, setSelectedIds, header = false }) {
   const apiRef = useGridApiContext();
   const visibleIds = useGridSelector(apiRef, gridFilteredSortedRowIdsSelector);
   const eligible = visibleEligibleIds(apiRef, visibleIds);
   const count = eligible.filter(id => selectedIds.has(id)).length;
   const checked = count > 0 && count === eligible.length;
   const mixed = count > 0 && !checked;
   const toggle = () => {
      const ids = new Set(eligible);
      setSelectedIds(prev => checked ? prev.filter(id => !ids.has(id)) : [...new Set([...prev, ...eligible])]);
   };
   const checkbox = (
      <Checkbox
         checked={checked}
         indeterminate={mixed}
         disabled={!eligible.length}
         inputProps={{
            'aria-label': header ? 'Select all visible debit or zero clients not billed today' : undefined,
            'aria-checked': mixed ? 'mixed' : checked
         }}
         onChange={toggle}
         onKeyDown={header ? event => {
            // The grid treats Space in the header as page down.
            if (event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat && eligible.length) toggle();
         } : undefined}
      />
   );
   return header ? checkbox : <FormControlLabel control={checkbox} label='Select all eligible clients' />;
}

function InvoiceToolbar({ searchText, setSearchText, hideZero, setHideZero, selectedIds, setSelectedIds, selectedData, rowCount, heldCount, internalExcludedCount }) {
   const apiRef = useGridApiContext();
   const visibleIds = useGridSelector(apiRef, gridFilteredSortedRowIdsSelector);
   const hiddenCount = rowCount - visibleIds.length;
   const hiddenSelected = selectedIds.size - visibleIds.filter(id => selectedIds.has(id)).length;
   return (
      <Stack direction='row' gap={2} alignItems='center' flexWrap='wrap' sx={{ p: 1 }}>
         <TextField size='small' placeholder='Search by name or business' value={searchText} onChange={e => setSearchText(e.target.value)} sx={{ width: 280 }} />
         <FormControlLabel control={<Checkbox checked={hideZero} onChange={e => setHideZero(e.target.checked)} size='small' />} label='Hide zero balance' />
         <SelectEligibleClients selectedIds={selectedIds} setSelectedIds={setSelectedIds} />
         <Stack aria-live='polite'>
            <Typography variant='body2'>{invoiceSelectionSummary(selectedData)}</Typography>
            <Typography variant='body2'>{heldCount} held (carry forward to the next bill)</Typography>
            {hiddenSelected > 0 && <Typography variant='caption'>{hiddenSelected} selected client{hiddenSelected === 1 ? '' : 's'} hidden by filters</Typography>}
         </Stack>
         {hiddenCount > 0 && <Typography variant='caption' color='text.secondary'>{hiddenCount} row{hiddenCount === 1 ? '' : 's'} hidden</Typography>}
         {internalExcludedCount > 0 && (
            <Typography variant='caption' color='text.secondary'>
               {internalExcludedCount} internal client{internalExcludedCount === 1 ? '' : 's'} (the firm itself) not billed
            </Typography>
         )}
      </Stack>
   );
}

export default function CreateInvoiceGridTable({ gridData, passedHeight, setSelectedRowsToInvoice, batchRevision = 0, completedCustomerIds = [], internalExcludedCount = 0, waitingCustomerIds = [] }) {
   const [checkboxes, setCheckboxes] = useState({});
   const [textValues, setTextValues] = useState({});
   const [selectedRowIds, setSelectedRowIds] = useState([]);
   const selectedIds = useMemo(() => new Set(selectedRowIds), [selectedRowIds]);
   const byId = useMemo(() => new Map(gridData.rows.map(row => [row.customer_id, row])), [gridData.rows]);
   const [previousById, setPreviousById] = useState(byId);
   const [previousRevision, setPreviousRevision] = useState(batchRevision);
   // Reconcile before publishing rows. A commit clears every check even when the
   // new balances arrive with it. Only issued clients lose their per-row drafts.
   if (batchRevision !== previousRevision) {
      setPreviousRevision(batchRevision);
      setPreviousById(byId);
      setSelectedRowIds([]);
      const completed = new Set(completedCustomerIds.map(String));
      const keepPending = values => Object.fromEntries(Object.entries(values).filter(([id]) => !completed.has(id)));
      setCheckboxes(keepPending);
      setTextValues(keepPending);
   } else if (byId !== previousById) {
      setPreviousById(byId);
      const kept = selectedRowIds.filter(id => {
         const row = byId.get(id);
         const previous = previousById.get(id);
         return row && previous && (!row.billed_today || previous.billed_today) && (!isCredit(row) || isCredit(previous));
      });
      if (kept.length !== selectedRowIds.length) setSelectedRowIds(kept);
   }

   // Filter controls — hide-zero ON by default
   const [searchText, setSearchText] = useState('');
   const [hideZero, setHideZero] = useState(true);

   const gridProps = {
      // Row identity is customer_id, not the grid's positional row index —
      // checkboxes/notes/write-off toggles below are keyed off whatever id
      // DataGrid resolves here, so this makes that key stable across filter
      // changes and re-fetches instead of a position that can shift under it.
      getRowId,
      // Controlled selection: selectedRowIds is the single source of truth, so
      // the DataGrid's own visible checked state can never drift from what
      // actually gets submitted (it used to be uncontrolled — DataGrid tracked
      // its own internal selection and this only ever RECEIVED changes via
      // onRowSelectionModelChange, so a header "select all" click could leave
      // a billed-today row visibly checked while the row-count-based guard
      // below silently dropped it from state, or vice versa). Row-vs-header
      // provenance no longer needs to be inferred from how many ids changed at
      // once — the header checkbox is a separate, eligible-only control below.
      rowSelectionModel: selectedRowIds,
      onRowSelectionModelChange: setSelectedRowIds,
      keepNonExistentRowsSelected: true,
      checkboxSelection: true,
      pageSize: 25
   };

   const CheckboxRenderer = props => {
      const rowId = props.id;
      const field = props.field;
      const isRowSelected = selectedIds.has(rowId);
      const isChecked = checkboxes[rowId] && checkboxes[rowId][field];

      return (
         <Checkbox
            disabled={!isRowSelected}
            checked={isChecked || false}
            color='primary'
            onChange={e => {
               e.stopPropagation();
               setCheckboxes(prev => ({
                  ...prev,
                  [rowId]: { ...prev[rowId], [field]: e.target.checked }
               }));
            }}
            onClick={e => e.stopPropagation()}
         />
      );
   };

   const TextRenderer = props => {
      const rowId = props.id;
      const field = props.field;
      const value = textValues[rowId] && textValues[rowId][field];
      const isRowSelected = selectedIds.has(rowId);

      return (
         <TextField
            disabled={!isRowSelected}
            variant='standard'
            size='small'
            sx={{ width: '300px' }}
            value={value || ''}
            onChange={e => {
               e.stopPropagation();
               setTextValues(prev => ({
                  ...prev,
                  [rowId]: { ...prev[rowId], [field]: e.target.value }
               }));
            }}
            label='(Optional) note to appear on invoice'
            onKeyDown={e => {
               if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) {
                  e.stopPropagation();
               }
            }}
            onClick={e => e.stopPropagation()}
         />
      );
   };

   // Audit column — "Passed Audit Today" (green ✅) if the most recent audit
   // was today AND it passed, "Passed Audit [date]" muted if passed on a prior
   // day, blank if the most recent audit failed or none has ever run.  Backend
   // only sends last_audit_at when the most recent audit passed.
   const AuditResult = ({ row }) => {
      const val = row.last_audit_at;
      if (!val) return null;

      const auditDate = new Date(val);
      const now = new Date();
      const isToday =
         auditDate.getFullYear() === now.getFullYear() &&
         auditDate.getMonth() === now.getMonth() &&
         auditDate.getDate() === now.getDate();

      if (isToday) {
         return (
            <Stack direction='row' spacing={0.5} alignItems='center'>
               <CheckCircleIcon sx={{ color: 'success.dark', fontSize: 18 }} />
               <Typography variant='caption' sx={{ color: 'success.dark', fontWeight: 600 }}>
                  Passed audit today
               </Typography>
            </Stack>
         );
      }

      return (
         <Typography variant='caption' color='text.secondary'>
            {'Passed audit '}
            {auditDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
         </Typography>
      );
   };

   // A row already billed today is a same-day-rebill hazard, not an audit
   // result, so its warning chip sits above the audit status.
   const AuditRenderer = ({ row }) => {
      if (!row.billed_today) return <AuditResult row={row} />;
      return (
         <Stack spacing={0.25} alignItems='flex-start'>
            <Chip
               size='small'
               color='warning'
               icon={<WarningAmberIcon fontSize='small' />}
               label='Billed today'
            />
            <AuditResult row={row} />
         </Stack>
      );
   };

   // Base rows — stable so useMemo deps don't flap
   const rows = useMemo(
      () => gridData.rows.map(row => ({ ...row, invoiceNote: row.invoiceNote || '', late_label: lateWorkLabel(row), checks_label: checksLabel(row) })),
      [gridData]
   );

   // Client-side filtered rows
   const filteredRows = useMemo(() => {
      return rows.filter(row => {
         // Hide-zero uses the real invoice_total from the backend calculation
         // engine. Must compare the MAGNITUDE — a credit balance (negative
         // invoice_total) is not "zero" and shouldn't be swept away with it.
         if (hideZero && !Number(row.retainer_event_count) && !Number(row.held_credit_applied) && Math.abs(Number(row.invoice_total) || 0) < 0.005) return false;

         // Name search
         const term = searchText.trim().toLowerCase();
         if (term) {
            return (
               (row.display_name || '').toLowerCase().includes(term) ||
               (row.business_name || '').toLowerCase().includes(term) ||
               (row.customer_name || '').toLowerCase().includes(term)
            );
         }

         return true;
      });
   }, [rows, hideZero, searchText]);

   // Build visible columns:
   //   1. Auto-generated columns from backend, minus hidden fields
   //   2. Custom columns spliced in after display_name
   //   3. Currency formatting applied
   //   4. Audit column appended at the end
   const visibleAutoColumns = gridData.columns.filter(col => !HIDDEN_FIELDS.has(col.field));

   const showWriteOffsColumn = {
      field: 'showWriteOffs',
      headerName: 'Show write-offs',
      width: 130,
      renderCell: CheckboxRenderer,
      disableClickEventBubbling: true,
      sortable: false
   };

   const writeOffsPresentColumn = {
      field: 'writeOffs',
      headerName: 'Write-offs',
      width: 90,
      renderCell: params =>
         params.row.write_off_count > 0 ? (
            <Box display='flex' justifyContent='center' width='100%'>
               <CheckIcon style={{ color: '#02ab55' }} />
            </Box>
         ) : null,
      disableClickEventBubbling: true,
      sortable: false
   };

   const invoiceNoteColumn = {
      field: 'invoiceNote',
      headerName: 'Invoice note',
      width: 350,
      renderCell: TextRenderer,
      disableClickEventBubbling: true,
      sortable: false
   };

   const auditColumn = {
      field: 'last_audit_at',
      headerName: 'Audit status',
      width: 160,
      // Room for "Passed Audit <date>" on one line.
      minWidth: 190,
      renderCell: params => <AuditRenderer row={params.row} />,
      sortable: true
   };

   // Splice custom columns in after display_name:
   //   display_name → Show Write Offs → Write Offs → Audit Status → Invoice Note → …
   const waiting = new Set(waitingCustomerIds.map(String));
   const isWaiting = row => waiting.has(String(row.customer_id));
   const creditColumn = {
      field: 'statement_type',
      headerName: 'Statement',
      width: 190,
      // Room for both labels when a credit client also has an open draft.
      minWidth: gridData.rows.some(row => isCredit(row) && isWaiting(row)) ? 340 : 190,
      renderCell: ({ row }) => (
         <Stack direction='row' spacing={0.5}>
            {isCredit(row) && <Chip size='small' color='info' label='Credit — no payment due' />}
            {isWaiting(row) && <Chip size='small' color='secondary' label='Waiting for approval' />}
         </Stack>
      )
   };
   const lateColumn = { field: 'late_label', headerName: 'Late work', width: 280, sortable: true, renderCell: ({ row }) => <LateWorkChip row={row} /> };
   const checksColumn = { field: 'checks_label', headerName: 'Checks', width: 110, sortable: true, renderCell: ({ row }) => <ChecksChip row={row} /> };
   const allColumns = [...visibleAutoColumns];
   // Replace only the bulk control. Every row keeps its individual MUI checkbox.
   allColumns.unshift({
      ...GRID_CHECKBOX_SELECTION_COL_DEF,
      renderHeader: () => <SelectEligibleClients header selectedIds={selectedIds} setSelectedIds={setSelectedRowIds} />
   });
   const displayNameIndex = allColumns.findIndex(col => col.field === 'display_name');
   const insertAt = displayNameIndex >= 0 ? displayNameIndex + 1 : allColumns.length;
   allColumns.splice(insertAt, 0, creditColumn, checksColumn, lateColumn, showWriteOffsColumn, writeOffsPresentColumn, auditColumn, invoiceNoteColumn);

   // Apply currency formatters and friendly header names. Presentation only: a
   // column keeps its own type, which decides its filter operators and sorting.
   const formattedColumns = allColumns.map(col => {
      if (CURRENCY_FIELDS[col.field]) {
         return moneyColumn({
            ...col,
            headerName: CURRENCY_FIELDS[col.field],
            width: 150,
            // Keep the column's own sizing: the grid measures raw values and caches the widths.
            measureValue: col.measureValue,
            ...(col.field === 'invoice_total' ? { renderCell: InvoiceTotalCell } : {})
         });
      }
      return col;
   });

   // Measuring every cell of every column is the costliest step of a render. The widths depend only
   // on the rows shown and on each column's field, header and fixed width, so they are measured again
   // only when those change, not for a selection, a typed note or a re-render of the page.
   const measured = useRef({ rows: null, signature: '', widths: [] });
   const signature = JSON.stringify(formattedColumns.map(col => [col.field, col.headerName, col.hide, col.width, col.widthSample]));
   // A column that measures through a function cannot be compared by its signature.
   const cacheable = !formattedColumns.some(col => col.measureValue);
   if (!cacheable || measured.current.rows !== filteredRows || measured.current.signature !== signature) {
      measured.current = { rows: filteredRows, signature, widths: getDynamicColumnWidths(filteredRows, formattedColumns).map(col => col.width) };
   }
   const columns = formattedColumns.map((col, index) => ({ ...col, width: measured.current.widths[index] }));

   // The grid, confirmation and request all use the latest rows for the whole batch.
   const selectedData = useMemo(() => gridData.rows.filter(row => selectedIds.has(row.customer_id)).map(row => ({
      ...row,
      includeCreditStatement: isCredit(row),
      issueReason: isCredit(row) ? 'Finalize explicitly selected credit statement (sent and locked).' : 'Finalize selected statement (sent and locked).',
      showWriteOffs: checkboxes[row.customer_id]?.showWriteOffs || false,
      invoiceNote: textValues[row.customer_id]?.invoiceNote || ''
   })), [gridData.rows, selectedIds, checkboxes, textValues]);
   const heldCount = gridData.rows.filter(row => !selectedIds.has(row.customer_id) && Boolean(invoiceTotalCents(row))).length;

   useEffect(() => {
      setSelectedRowsToInvoice(selectedData);
      // Publish when the payload changes; the page provides a new callback on render.
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [selectedData]);

   const { autoHeight, sx } = gridHeight(passedHeight);
   const { columnVisibility } = useColumnVisibility(columns);

   return (
      <Box>
         <Typography variant='body2' sx={{ mb: 1 }}>Credit balances are not selected by Select all. Clients billed today also require individual selection. Select each credit client to issue a credit statement. Skipped activity stays pending. Drafts stay editable. Finalize means sent and locks the statement and its items.</Typography>
         <Box sx={{ ...sx, width: 1 }}>
            <DataGrid
               rows={filteredRows}
               columns={columns}
               autoHeight={autoHeight}
               {...columnVisibility}
               {...gridProps}
               onCellKeyDown={(_, event) => {
                  if (event.key !== 'a' || !(event.ctrlKey || event.metaKey)) return;
                  // MUI's select-all shortcut otherwise selects even column-filtered rows.
                  event.defaultMuiPrevented = true;
                  if (event.target.tagName === 'INPUT' && event.target.type !== 'checkbox') return;
                  event.preventDefault();
                  const { apiRef } = columnVisibility;
                  const eligible = visibleEligibleIds(apiRef, gridFilteredSortedRowIdsSelector(apiRef));
                  setSelectedRowIds(prev => [...new Set([...prev, ...eligible])]);
               }}
               slots={{ toolbar: InvoiceToolbar }}
               slotProps={{ toolbar: {
                  searchText, setSearchText, hideZero, setHideZero, selectedIds, setSelectedIds: setSelectedRowIds,
                  selectedData, rowCount: rows.length, heldCount, internalExcludedCount
               } }}
            />
         </Box>
      </Box>
   );
}
