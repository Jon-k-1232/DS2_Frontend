import workDescriptionOptions from '../../../../Components/Lookups/workDescriptionOptions';
import { EmptyState, SectionSkeleton } from '../../../../Components/Design/AsyncState';
import useJobSearch from '../../../../Components/Lookups/useJobSearch';
import useJobChoices from '../../../../Components/Lookups/useJobChoices';
import CustomerPicker from '../../../../Components/Lookups/CustomerPicker';
import LoadError from '../../../../Components/LoadError';
import { Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
   Alert,
   Box,
   Button,
   Checkbox,
   Chip,
   LinearProgress,
   FormControlLabel,
   MenuItem,
   Stack,
   Table,
   TableBody,
   TableCell,
   TableHead,
   TablePagination,
   TableRow,
   TableSortLabel,
   TextField,
   Tooltip,
   Typography
} from '@mui/material';
import { context } from '../../../../App';
import { fetchConsolidatedTransactions, fetchDistinctEntities, fetchEarliestUnbilledMonth, updateFinalizedTransaction } from '../../../../Services/ApiCalls/BillingReviewCalls';
import CascadeImpactPanel from '../components/CascadeImpactPanel';
import AutoCompleteWithDialog from '../../../../Components/Dialogs/AutoCompleteWithDialog';
import NewJob from '../../../Jobs/JobForms/AddJob/NewJob';
import { DEFAULT_BILLING_INCREMENT, billingHoursStep, hoursToMinutes, incrementHours, minutesToHoursText, priceTimeQuantity } from '../../TransactionForms/AddTransaction/FormSubComponents/TimeTrackingIncrements';
import useBillingIncrement, { billingIncrementError } from '../../TransactionForms/AddTransaction/FormSubComponents/useBillingIncrement';
import { StatTile, StatTileGroup } from '../../../../Components/Design/SummaryCard';
import FilterToolbar from '../../../../Components/Design/FilterToolbar';
import { formatDate, formatMoney, formatQuantity } from '../../../../Components/Design/gridFormatters';
import { PAGE_SIZE_OPTIONS } from '../../../../Components/DataGrids/pageSizes';

const _todayISO = (offsetDays = 0) => {
   const d = new Date();
   d.setUTCDate(d.getUTCDate() + offsetDays);
   return d.toISOString().slice(0, 10);
};

const _startOfWeek = () => {
   const d = new Date();
   const day = d.getUTCDay() || 7;
   d.setUTCDate(d.getUTCDate() - (day - 1));
   return d.toISOString().slice(0, 10);
};

const _startOfMonth = () => {
   const d = new Date();
   d.setUTCDate(1);
   return d.toISOString().slice(0, 10);
};

const _firstOfThisMonth = () => {
   const d = new Date();
   d.setUTCDate(1);
   return d.toISOString().slice(0, 10);
};

const _isValidISODate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s).getTime());

const _confidenceColor = c => {
   if (c == null) return 'default';
   const n = Number(c);
   if (n < 0.85) return 'error';
   if (n < 0.92) return 'warning';
   return 'success';
};

const NA = '—';


const _trim = (s, max = 90) => {
   if (!s) return '';
   return s.length > max ? `${s.slice(0, max)}…` : s;
};

// A row without a type counts as time only when it came from a tracker.
const _isTimeRow = r => Boolean(r) && (r.transaction_type ? String(r.transaction_type).toUpperCase() === 'TIME' : r.tracker_id != null);

// A saved time line's actual minutes, stored apart from its billed hours (12
// minutes bill as 0.25 h at fifteen minutes). A historical row without them
// falls back to the hours its box shows.
const _hasActualMinutes = row => row.actual_duration_minutes != null && row.actual_duration_minutes !== '';
const _savedMinutes = row => (_hasActualMinutes(row) ? Number(row.actual_duration_minutes) : hoursToMinutes(row.quantity));

// The Hours box of an untouched time line shows its actual duration (12 minutes
// as 0.20, not the billed 0.25), so typing the billed hours is a correction.
const _savedHoursText = row => (_hasActualMinutes(row) ? minutesToHoursText(row.actual_duration_minutes) : row.quantity != null ? row.quantity : '');

// The actual minutes of typed hours, or null when the text is not a duration.
const _typedMinutes = text => (text !== null && text !== '' && Number(text) >= 0 ? hoursToMinutes(Number(text)) : null);

// The edits for hours typed on a time line. Typing the saved duration again
// restores the saved quantity and total (possibly adjusted by hand); any other
// duration, even one that bills the saved hours, is billed at the increment and
// sends its actual minutes (fractions kept), which the server stores apart from
// the billed quantity. While the increment is unknown the total waits (and
// Save is refused).
const _withTypedHours = (edits, saved, text, increment) => {
   const { minutes: _previous, ...rest } = edits;
   if (text === '') return { ...rest, quantity: null };
   const hours = Number(text);
   if (!(hours >= 0)) return { ...rest, quantity: hours };
   const minutes = hoursToMinutes(hours);
   if (minutes === _savedMinutes(saved)) return { ...rest, quantity: saved.quantity, total_transaction: saved.total_transaction };
   if (!increment) return { ...rest, quantity: hours, minutes };
   const quantity = incrementHours(minutes, increment);
   const total = priceTimeQuantity(quantity, edits.unit_cost);
   return { ...rest, quantity, minutes, total_transaction: Number.isFinite(total) ? total : edits.total_transaction };
};

// Native date inputs pad segments as they are typed. For example, the first
// digit of December looks like a complete January date in the change event.
function CommittedDateField({ value, onCommit, ...props }) {
   const [draft, setDraft] = useState(null);
   const digits = useRef('');
   const completeDate = date => _isValidISODate(date) && !date.startsWith('0');
   const commit = date => {
      digits.current = '';
      setDraft(null);
      if (completeDate(date) && date !== value) onCommit(date);
   };
   return (
      <TextField
         {...props}
         type='date'
         value={draft ?? value}
         onPointerDown={() => { digits.current = ''; }}
         onKeyDown={e => {
            if (/^\d$/.test(e.key)) {
               digits.current = (digits.current + e.key).slice(-2);
            } else {
               digits.current = '';
               if (['Tab', 'Enter', 'ArrowLeft', 'ArrowRight', '/'].includes(e.key) && completeDate(draft)) commit(draft);
            }
         }}
         onChange={e => {
            const date = e.target.value;
            const [, month, day] = date.split('-');
            const [, previousMonth, previousDay] = (draft ?? value).split('-');
            // Only 1 can start a two-digit month, and only 1–3 a two-digit
            // day. An explicit leading zero finishes either segment.
            const isPrefix = segment => segment === '0' + digits.current.slice(-1) && digits.current !== segment;
            const pendingMonth = month !== previousMonth && month === '01' && isPrefix(month);
            const pendingDay = day !== previousDay && /^0[1-3]$/.test(day) && isPrefix(day);
            if (!completeDate(date) || digits.current === '0' || pendingMonth || pendingDay) setDraft(date);
            else commit(date);
         }}
         onBlur={e => commit(e.target.value)}
      />
   );
}

export default function ConsolidatedTab({ period, customerData, setCustomerData }) {
   const { accountID, userID, token } = useContext(context).loggedInUser;
   // Provisional start while we fetch the earliest unbilled month from the
   // backend. For 'unbilled' we initially use the first of the current month
   // and then update once the API returns; for the other periods (kept for
   // legacy callers that may pass them) we keep the old behaviour.
   const initialStart = period === 'unbilled' ? _firstOfThisMonth() : period === 'month' ? _startOfMonth() : _startOfWeek();
   const [start, setStart] = useState(initialStart);
   const [end, setEnd] = useState(_todayISO());
   const [startInitialized, setStartInitialized] = useState(period !== 'unbilled');
   const [rows, setRows] = useState([]);
   const [totalSum, setTotalSum] = useState(0);
   const [totalCount, setTotalCount] = useState(0);
   const [loading, setLoading] = useState(false);
   const [editingId, setEditingId] = useState(null);
   const [editingCustomer, setEditingCustomer] = useState(null);
   const [edits, setEdits] = useState({});
   const [error, setError] = useState('');
   // List failures are separate from save errors; totals show only after a successful read.
   const [loadError, setLoadError] = useState('');
   const [hasLoaded, setHasLoaded] = useState(false);
   const reloadSeq = useRef(0);
   const [sideEffects, setSideEffects] = useState([]);
   // Default to AI-only — most reviewers care about what the AI just auto-applied,
   // not the long tail of manually-added rows.
   const [aiOnly, setAiOnly] = useState(true);
   const [page, setPage] = useState(0);
   const [pageSize, setPageSize] = useState(50);
   // Inline-edit Job dropdown's "Add job" dialog state. Only one row edits
   // at a time so a single piece of state covers all rows.
   const [jobDialogOpen, setJobDialogOpen] = useState(false);

   // Filter state — controls combine on the backend with AND.
   const [filterCustomerId, setFilterCustomerId] = useState('');
   const [filterEmployeeUserId, setFilterEmployeeUserId] = useState('');
   const [filterWorkDescId, setFilterWorkDescId] = useState('');
   const [filterJob, setFilterJob] = useState('');
   const [filterNote, setFilterNote] = useState('');
   const [filterEntity, setFilterEntity] = useState('');
   const [filterAiMin, setFilterAiMin] = useState('');
   const [filterBillable, setFilterBillable] = useState(''); // '' | 'true' | 'false'
   const [debouncedJob, setDebouncedJob] = useState('');
   const [debouncedNote, setDebouncedNote] = useState('');
   useEffect(() => { const t = setTimeout(() => setDebouncedJob(filterJob), 300); return () => clearTimeout(t); }, [filterJob]);
   useEffect(() => { const t = setTimeout(() => setDebouncedNote(filterNote), 300); return () => clearTimeout(t); }, [filterNote]);

   // Distinct entities for the Entity dropdown — fetched on mount and on Retry
   const [entityOptions, setEntityOptions] = useState([]);
   const [entitiesError, setEntitiesError] = useState('');
   const loadEntities = useCallback(async () => {
      try {
         const entities = await fetchDistinctEntities(accountID, userID, token);
         setEntityOptions(entities || []);
         setEntitiesError('');
      } catch (err) {
         setEntitiesError(err.message || 'Request failed.');
      }
   }, [accountID, userID, token]);
   useEffect(() => {
      loadEntities();
   }, [loadEntities]);

   // Default Start = first of the earliest unbilled month. No transactions are
   // queried until this lookup succeeds: starting from the provisional current
   // month instead would hide older unbilled work behind a valid-looking total.
   const [startError, setStartError] = useState('');
   const [startAttempt, setStartAttempt] = useState(0);
   useEffect(() => {
      if (period !== 'unbilled') return;
      let cancelled = false;
      setStartError('');
      (async () => {
         try {
            const s = await fetchEarliestUnbilledMonth(accountID, userID, token);
            if (cancelled) return;
            if (s && /^\d{4}-\d{2}-\d{2}$/.test(s)) setStart(s);
            setStartInitialized(true);
         } catch (err) {
            if (!cancelled) setStartError(err.message || 'Request failed.');
         }
      })();
      return () => { cancelled = true; };
   }, [accountID, userID, token, period, startAttempt]);

   // Sort state
   const [sortField, setSortField] = useState('transaction_date');
   const [sortDirection, setSortDirection] = useState('desc');
   const handleSort = field => {
      if (sortField === field) {
         setSortDirection(d => (d === 'asc' ? 'desc' : 'asc'));
      } else {
         setSortField(field);
         setSortDirection('asc');
      }
   };
   const sortHeaderProps = field => ({
      active: sortField === field,
      direction: sortField === field ? sortDirection : 'asc',
      onClick: () => handleSort(field)
   });

   const activeFilterCount = [
      filterCustomerId, filterEmployeeUserId, filterWorkDescId,
      debouncedJob, debouncedNote, filterEntity, filterAiMin, filterBillable, aiOnly
   ].filter(v => v !== '' && v !== false && v != null).length;

   const clearFilters = () => {
      setFilterCustomerId(''); setFilterEmployeeUserId(''); setFilterWorkDescId('');
      setFilterJob(''); setFilterNote(''); setFilterEntity('');
      setFilterAiMin(''); setFilterBillable('');
      setAiOnly(false);
      setPage(0);
   };

   const reload = useCallback(async () => {
      if (!startInitialized) return;
      if (!_isValidISODate(start) || !_isValidISODate(end)) {
         setError('');
         return;
      }
      const mine = ++reloadSeq.current;
      setLoading(true);
      setError('');
      const res = await fetchConsolidatedTransactions(accountID, userID, token, {
         start,
         end,
         customerId: filterCustomerId || undefined,
         employeeUserId: filterEmployeeUserId || undefined,
         workDescId: filterWorkDescId || undefined,
         jobContains: debouncedJob || undefined,
         noteContains: debouncedNote || undefined,
         entityEquals: filterEntity || undefined,
         aiConfMin: filterAiMin || undefined,
         billableOnly: filterBillable || undefined,
         sortField,
         sortDirection,
         unbilledOnly: true,
         aiOnly,
         page: page + 1,
         limit: pageSize
      });
      // An older answer must not replace, or clear the failure of, a newer request.
      if (mine !== reloadSeq.current) return;
      setLoadError(res?.error || '');
      if (!res?.error) setHasLoaded(true);
      setRows(res?.transactions || []);
      setTotalSum(Number(res?.totalSum || 0));
      setTotalCount(Number(res?.totalCount || 0));
      setLoading(false);
   }, [
      accountID, userID, token, startInitialized, start, end, aiOnly, page, pageSize,
      filterCustomerId, filterEmployeeUserId, filterWorkDescId,
      debouncedJob, debouncedNote, filterEntity, filterAiMin, filterBillable,
      sortField, sortDirection
   ]);

   useEffect(() => {
      setPage(0);
   }, [filterCustomerId, filterEmployeeUserId, filterWorkDescId, debouncedJob, debouncedNote, filterEntity, filterAiMin, filterBillable, aiOnly]);

   useEffect(() => {
      reload();
   }, [reload]);

   // Server-side filters now do unbilled + aiOnly. The page only renders what came back.
   const filteredRows = rows;

   const editingOriginal = useMemo(
      () => (editingId ? rows.find(x => x.transaction_id === editingId) : null),
      [editingId, rows]
   );

   // A time line is repriced by its own business's increment. The text typed in
   // the Hours box is kept apart from the billed quantity that gets saved.
   const [typedHours, setTypedHours] = useState(null);
   const timeRow = _isTimeRow(editingOriginal) ? editingOriginal : null;
   const billing = useBillingIncrement(timeRow?.billing_entity_id);
   // A line with no business keeps the six-minute default.
   const rowIncrement = timeRow?.billing_entity_id ? billing.increment : DEFAULT_BILLING_INCREMENT;
   const typedMinutes = timeRow ? _typedMinutes(typedHours) : null;
   const durationChanged = typedMinutes !== null && typedMinutes !== _savedMinutes(timeRow);
   // The Hours box shows actual hours; the billed hours are noted when they
   // differ (not while a changed duration waits for the increment).
   const shownHours = timeRow ? (typedHours !== null ? typedHours : _savedHoursText(timeRow)) : null;
   const billedHint =
      timeRow && edits.quantity != null && (!durationChanged || rowIncrement) && Number(edits.quantity) !== Number(shownHours)
         ? `Billed ${formatQuantity(edits.quantity)} h`
         : undefined;

   // Bills hours that were typed before the increment arrived.
   useEffect(() => {
      if (durationChanged && rowIncrement) setEdits(p => _withTypedHours(p, timeRow, typedHours, rowIncrement));
      // Typing applies the hours itself.
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [rowIncrement]);

   const startEdit = txn => {
      if (txn.sent_locked) return;
      setEditingId(txn.transaction_id);
      setEditingCustomer({customer_id:txn.customer_id,display_name:txn.customer_display_name || ''});
      setEdits({
         customer_id: txn.customer_id,
         customer_job_id: txn.customer_job_id,
         general_work_description_id: txn.general_work_description_id,
         transaction_date: String(txn.transaction_date).slice(0, 10),
         quantity: txn.quantity,
         unit_cost: txn.unit_cost,
         total_transaction: txn.total_transaction,
         is_transaction_billable: txn.is_transaction_billable !== false,
         note: txn.note || ''
      });
      setTypedHours(null);
      setSideEffects([]);
      setError('');
   };

   const saveEdit = async transactionId => {
      // Changing the customer clears customer_job_id (see the Customer select's
      // onChange below) — require a job for the NEW customer be picked before
      // saving, rather than silently sending null and losing the job link.
      if (!edits.customer_job_id) {
         setError('Select a job for this work entry before saving.');
         return;
      }
      // Hours typed on a time line must be a number of zero or more.
      if (timeRow && typedHours !== null && !(typedHours.trim() !== '' && Number.isFinite(Number(typedHours)) && Number(typedHours) >= 0)) {
         setError('Enter hours of zero or more before saving.');
         return;
      }
      // Unrelated edits keep the saved hours and need no increment.
      const incrementError = durationChanged && timeRow.billing_entity_id ? billingIncrementError(billing, timeRow.billing_entity_id) : null;
      if (incrementError) {
         setError(incrementError);
         return;
      }
      try {
         const customerChanged = editingOriginal && Number(edits.customer_id) !== Number(editingOriginal.customer_id);
         const res = await updateFinalizedTransaction(
            accountID,
            userID,
            transactionId,
            { updates: edits, confirmCustomerChange: customerChanged },
            token
         );
         setSideEffects(res.sideEffects || []);
         setEditingId(null);
         await reload();
      } catch (err) {
         setError(`${err.message}${err.code ? ` (${err.code})` : ''}`);
      }
   };

   const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions || [];
   const [jobSearch,setJobSearch,jobScope]=useJobSearch(edits.customer_id,editingOriginal?.billing_entity_id);
   const jobChoices=useJobChoices(edits.customer_id,editingOriginal?.billing_entity_id,jobSearch,0,edits.customer_job_id);
   const jobsForSelectedCustomer=jobChoices.rows;

   const employeeOptions = customerData?.teamMembersList?.activeUserData?.activeUsers || [];
   const showResults = hasLoaded && !loadError;

   return (
      <Stack spacing={2}>
         {showResults && (
            <StatTileGroup>
               <StatTile title='Matching work entries' value={totalCount} note={`Showing ${filteredRows.length} on this page`}
                  explanation='Work entries not yet on an invoice that match the dates and filters, across all pages.' />
               <StatTile title='Total amount' value={formatMoney(totalSum)} note='All matching pages'
                  explanation='The sum of every matching work entry, not only the ones on this page.' />
            </StatTileGroup>
         )}
         <Stack direction='row' spacing={2} alignItems='center' flexWrap='wrap' useFlexGap>
            <CommittedDateField label='Start' size='small' InputLabelProps={{ shrink: true }} sx={{ minWidth: 160 }} value={startInitialized ? start : ''} disabled={!startInitialized} onCommit={date => { setStart(date); setError(''); setPage(0); }} />
            <CommittedDateField label='End' size='small' InputLabelProps={{ shrink: true }} sx={{ minWidth: 160 }} value={end} onCommit={date => { setEnd(date); setError(''); setPage(0); }} />
            <Button variant='outlined' onClick={reload} disabled={!startInitialized}>Refresh</Button>
            <FormControlLabel
               control={<Checkbox size='small' checked={aiOnly} onChange={e => setAiOnly(e.target.checked)} />}
               label='AI auto-inserted only (hide everything else)'
            />
            <Typography variant='caption' color='text.secondary'>
               Showing only work entries not yet on an invoice.
            </Typography>
         </Stack>
         <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, backgroundColor: 'grey.50' }}>
            <Typography variant='subtitle2' component='h2' sx={{ px: 2, pt: 1.5 }}>Filters</Typography>
            {/* Filter order follows column order: Entity, Customer, Job, Work Description, Notes, AI score, Billable, Employee. */}
            <FilterToolbar activeCount={activeFilterCount} onClear={clearFilters}>
               <TextField
                  select
                  size='small'
                  label='Tracker business'
                  value={filterEntity}
                  onChange={e => setFilterEntity(e.target.value)}
                  sx={{ minWidth: 200 }}
               >
                  <MenuItem value=''>(any)</MenuItem>
                  {entityOptions.map(e => (
                     <MenuItem key={e} value={e}>{e}</MenuItem>
                  ))}
               </TextField>
               <CustomerPicker menu customerData={customerData}
                  
                  size='small'
                  label='Client'
                  value={filterCustomerId}
                  onChange={value=> setFilterCustomerId(value)}
                  sx={{ minWidth: 220 }}
                />
               <TextField
                  size='small'
                  label='Job contains'
                  value={filterJob}
                  onChange={e => setFilterJob(e.target.value)}
                  placeholder='Conference, Tax…'
                  sx={{ minWidth: 180 }}
               />
               <TextField
                  select
                  size='small'
                  label='Work description'
                  value={filterWorkDescId}
                  onChange={e => setFilterWorkDescId(e.target.value)}
                  sx={{ minWidth: 200 }}
               >
                  <MenuItem value=''>(any)</MenuItem>
                  {workDescriptions.map(w => (
                     <MenuItem key={w.general_work_description_id} value={w.general_work_description_id}>
                        {w.general_work_description}
                     </MenuItem>
                  ))}
               </TextField>
               <TextField
                  size='small'
                  label='Note contains'
                  value={filterNote}
                  onChange={e => setFilterNote(e.target.value)}
                  placeholder='Conference with Jim…'
                  sx={{ minWidth: 200 }}
               />
               <TextField
                  size='small'
                  type='number'
                  label='AI score min'
                  value={filterAiMin}
                  onChange={e => setFilterAiMin(e.target.value)}
                  inputProps={{ step: '0.05', min: '0', max: '1' }}
                  placeholder='0.85'
                  sx={{ width: 130 }}
               />
               <TextField
                  select
                  size='small'
                  label='Billable'
                  value={filterBillable}
                  onChange={e => setFilterBillable(e.target.value)}
                  sx={{ minWidth: 140 }}
               >
                  <MenuItem value=''>(any)</MenuItem>
                  <MenuItem value='true'>Billable only</MenuItem>
                  <MenuItem value='false'>Non-billable only</MenuItem>
               </TextField>
               <TextField
                  select
                  size='small'
                  label='Employee'
                  value={filterEmployeeUserId}
                  onChange={e => setFilterEmployeeUserId(e.target.value)}
                  sx={{ minWidth: 180 }}
               >
                  <MenuItem value=''>(any)</MenuItem>
                  {employeeOptions.map(u => (
                     <MenuItem key={u.user_id} value={u.user_id}>{u.display_name}</MenuItem>
                  ))}
               </TextField>
            </FilterToolbar>
            <Typography variant='caption' component='p' color='text.secondary' sx={{ px: 2, pb: 1 }}>
               All filters combine (AND). Free-text fields debounce by 300ms.
            </Typography>
         </Box>
         {(loading || (!startInitialized && !startError)) && (hasLoaded ? <LinearProgress aria-label='Refreshing work entries' /> : <SectionSkeleton label='Loading work entries' />)}
         {error && <Alert severity='error'>{error}</Alert>}
         {startError && !startInitialized && <LoadError message={`The earliest unbilled month could not be loaded, so no work entries are shown yet. ${startError}`} onRetry={() => setStartAttempt(n => n + 1)} />}
         {entitiesError && <LoadError message={`Tracker business choices could not be loaded. ${entitiesError}`} onRetry={loadEntities} />}
         {loadError && <LoadError message={`Work entries could not be loaded. ${loadError}`} onRetry={reload} />}
         {billing.error && <LoadError message={`This business's billing increment could not be loaded, so changed hours cannot be saved yet. ${billing.error}`} onRetry={billing.retry} />}
         <CascadeImpactPanel sideEffects={sideEffects} />
         {showResults && !loading && !rows.length && <EmptyState title='No work entries match these filters.' />}
         {showResults && rows.length > 0 && (<>
         <Box sx={{ overflow: 'auto', maxWidth: '100%' }}>
            <Table size='small' stickyHeader sx={{ minWidth: 1600, fontVariantNumeric: 'tabular-nums', '& th, & td': { px: 1.25, py: 0.75 } }}>
               <TableHead>
                  <TableRow>
                     <TableCell sx={{ minWidth: 100, width: 100 }}>Source</TableCell>
                     <TableCell sx={{ minWidth: 110, width: 110 }}>
                        <TableSortLabel {...sortHeaderProps('transaction_date')}>Date</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 180 }}>
                        <TableSortLabel {...sortHeaderProps('entity')}>Tracker business</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 200 }}>
                        <TableSortLabel {...sortHeaderProps('customer')}>Client</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 180 }}>
                        <TableSortLabel {...sortHeaderProps('job')}>Job</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 180 }}>
                        <TableSortLabel {...sortHeaderProps('work_description')}>Work description</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 300 }}>Notes</TableCell>
                     <TableCell sx={{ minWidth: 110, width: 110 }}>
                        <TableSortLabel {...sortHeaderProps('ai_confidence')}>AI score</TableSortLabel>
                     </TableCell>
                     <TableCell align='right' sx={{ minWidth: 80, width: 80 }}>
                        <TableSortLabel {...sortHeaderProps('hours')}>Hours</TableSortLabel>
                     </TableCell>
                     <TableCell align='right' sx={{ minWidth: 100, width: 100 }}>
                        <TableSortLabel {...sortHeaderProps('total')}>Total</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 110, width: 110 }}>
                        <TableSortLabel {...sortHeaderProps('billable')}>Billable</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 140 }}>
                        <TableSortLabel {...sortHeaderProps('employee')}>Employee</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 200 }}>
                        <TableSortLabel {...sortHeaderProps('timesheet_name')}>Time tracker</TableSortLabel>
                     </TableCell>
                     <TableCell sx={{ minWidth: 80, width: 80 }}></TableCell>
                  </TableRow>
               </TableHead>
               <TableBody>
                  {filteredRows.map(r => {
                     const isEditing = editingId === r.transaction_id;
                     const hasTrackerOrigin = r.tracker_id != null;
                     const txnDate = formatDate(r.transaction_date, { field: 'transaction_date' });
                     const trackerDate = formatDate(r.tracker_date, { field: 'tracker_date' });
                     const trackerHours = r.tracker_duration_minutes != null ? (Number(r.tracker_duration_minutes) / 60).toFixed(2) : null;
                     const dateMismatch = trackerDate !== NA && trackerDate !== txnDate;
                     const hoursMismatch = trackerHours && Number(trackerHours).toFixed(2) !== Number(r.quantity).toFixed(2);

                     return (
                        <Fragment key={r.transaction_id}>
                           <TableRow hover sx={{ '& td': { borderBottom: hasTrackerOrigin ? 'none' : undefined }, backgroundColor: 'rgba(46, 125, 50, 0.04)' }}>
                              <TableCell>
                                 <Tooltip title='This line is the saved work entry.'>
                                    <Chip
                                       size='small'
                                       label='● APPLIED'
                                       color='success'
                                       sx={{ height: 22, fontWeight: 700, fontSize: '0.7rem' }}
                                    />
                                 </Tooltip>
                              </TableCell>
                              <TableCell>
                                 {isEditing ? (
                                    <TextField
                                       size='small'
                                       type='date'
                                       value={String(edits.transaction_date || '').slice(0, 10)}
                                       onChange={e => setEdits(p => ({ ...p, transaction_date: e.target.value }))}
                                       sx={{ minWidth: 140 }}
                                    />
                                 ) : (
                                    txnDate
                                 )}
                              </TableCell>
                              {/* Entity (employer the work was logged under — read-only; comes from tracker) */}
                              <TableCell>{r.tracker_entity || NA}</TableCell>
                              {/* Customer */}
                              <TableCell>
                                 {isEditing ? (
                                    <CustomerPicker
                                       customerData={customerData}
                                       label='Client for work entry'
                                       size='small'
                                       value={editingCustomer}
                                       onChange={client => {setEditingCustomer(client);setEdits(p => ({ ...p, customer_id: client?.customer_id || null, customer_job_id: null }));}}
                                       sx={{ minWidth: 200 }}
                                    />
                                 ) : (
                                    r.customer_display_name || NA
                                 )}
                                 {isEditing && Number(edits.customer_id) !== Number(r.customer_id) && (
                                    <Typography variant='caption' component='div' color='warning.dark'>
                                       Changing the client clears the invoice + job link.
                                    </Typography>
                                 )}
                              </TableCell>
                              {/* Job — uses AutoCompleteWithDialog so "Add job" is inline */}
                              <TableCell>
                                 {isEditing ? (
                                    <AutoCompleteWithDialog
                                       key={jobScope}
                                       dialogTitle='Add job'
                                       dialogOpen={jobDialogOpen}
                                       setDialogOpen={setJobDialogOpen}
                                       autoCompleteProps={{
                                          autoCompleteLabel: 'Select job',
                                          autoCompleteOptionsList: jobsForSelectedCustomer,
                                          onSearch:setJobSearch,remote:true,loading:jobChoices.loading,error:jobChoices.error,
                                          onChangeKey: 'selectedJob',
                                          optionLabelProperty: 'job_description',
                                          valueTestProperty: 'customer_job_id',
                                          addedOptionLabel: 'Add job',
                                          selectedOption: jobsForSelectedCustomer.find(j => j.customer_job_id === edits.customer_job_id) || null,
                                          handleAutocompleteChange: (_key, value) => setEdits(p => ({ ...p, customer_job_id: value?.customer_job_id || null }))
                                       }}
                                       onAdded={newJob => {
                                          if (newJob) setEdits(p => ({ ...p, customer_job_id: newJob.customer_job_id }));
                                       }}
                                    >
                                       <NewJob
                                          customerData={customerData}
                                          setCustomerData={data => setCustomerData && setCustomerData(data)}
                                          defaultCustomer={editingCustomer}
                                       />
                                    </AutoCompleteWithDialog>
                                 ) : (
                                    r.customer_job_description || NA
                                 )}
                              </TableCell>
                              {/* Work Description */}
                              <TableCell>
                                 {isEditing ? (
                                    <TextField
                                       select
                                       size='small'
                                       label='Work description'
                                       value={edits.general_work_description_id || ''}
                                       onChange={e => setEdits(p => ({ ...p, general_work_description_id: Number(e.target.value) }))}
                                       sx={{ minWidth: 180 }}
                                    >
                                       {workDescriptionOptions(workDescriptions, edits.general_work_description_id).map(w => (
                                          <MenuItem key={w.general_work_description_id} value={w.general_work_description_id}>
                                             {w.general_work_description}
                                          </MenuItem>
                                       ))}
                                    </TextField>
                                 ) : (
                                    r.general_work_description || NA
                                 )}
                              </TableCell>
                              {/* Notes */}
                              <TableCell sx={{ maxWidth: 300 }}>
                                 {r.detailed_work_description || r.note ? (
                                    <Tooltip title={r.detailed_work_description || r.note}>
                                       <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                          {_trim(r.detailed_work_description || r.note, 80)}
                                       </span>
                                    </Tooltip>
                                 ) : (
                                    <em style={{ color: '#888' }}>—</em>
                                 )}
                              </TableCell>
                              {/* AI score */}
                              <TableCell>
                                 {hasTrackerOrigin && r.ai_confidence != null && (
                                    <Tooltip title={r.ai_reason || 'AI confidence — higher = more sure'}>
                                       <Chip
                                          size='small'
                                          label={`AI ${Number(r.ai_confidence).toFixed(2)}`}
                                          color={_confidenceColor(r.ai_confidence)}
                                          variant='outlined'
                                       />
                                    </Tooltip>
                                 )}
                                 {hasTrackerOrigin && r.ai_confidence == null && (
                                    <Tooltip title='Applied via held-entry dialog (not auto-inserted by AI)'>
                                       <Chip size='small' label='from tracker' variant='outlined' />
                                    </Tooltip>
                                 )}
                                 {!hasTrackerOrigin && NA}
                              </TableCell>
                              {/* Hours */}
                              <TableCell align='right'>
                                 {isEditing ? (
                                    <TextField
                                       size='small'
                                       type='number'
                                       inputProps={{ step: timeRow ? String(billingHoursStep(rowIncrement)) : '0.01', min: '0', 'aria-label': 'Hours' }}
                                       value={timeRow ? shownHours : edits.quantity != null ? edits.quantity : ''}
                                       helperText={billedHint}
                                       onChange={e => {
                                          const text = e.target.value;
                                          if (timeRow) {
                                             setTypedHours(text);
                                             setEdits(p => _withTypedHours(p, timeRow, text, rowIncrement));
                                             return;
                                          }
                                          const nextQuantity = e.target.value === '' ? null : Number(e.target.value);
                                          setEdits(p => {
                                             // Total = hours × rate — editing Hours alone used to leave a
                                             // stale Total that no longer matched what was about to be saved.
                                             const rate = Number(p.unit_cost);
                                             const recomputedTotal =
                                                nextQuantity != null && Number.isFinite(nextQuantity) && Number.isFinite(rate)
                                                   ? Math.round(nextQuantity * rate * 100) / 100
                                                   : p.total_transaction;
                                             return { ...p, quantity: nextQuantity, total_transaction: recomputedTotal };
                                          });
                                       }}
                                       sx={{ width: 90 }}
                                    />
                                 ) : r.quantity != null ? (
                                    formatQuantity(r.quantity)
                                 ) : (
                                    NA
                                 )}
                              </TableCell>
                              {/* Total */}
                              <TableCell align='right'>
                                 {isEditing ? (
                                    <TextField
                                       size='small'
                                       type='number'
                                       inputProps={{ step: '0.01', min: '0' }}
                                       value={edits.total_transaction != null ? edits.total_transaction : ''}
                                       onChange={e => setEdits(p => ({ ...p, total_transaction: e.target.value === '' ? null : Number(e.target.value) }))}
                                       sx={{ width: 110 }}
                                    />
                                 ) : r.total_transaction != null ? (
                                    formatMoney(r.total_transaction)
                                 ) : (
                                    NA
                                 )}
                              </TableCell>
                              {/* Billable */}
                              <TableCell>
                                 {isEditing ? (
                                    <FormControlLabel
                                       sx={{ m: 0 }}
                                       control={
                                          <Checkbox
                                             size='small'
                                             checked={edits.is_transaction_billable !== false}
                                             onChange={e => setEdits(p => ({ ...p, is_transaction_billable: e.target.checked }))}
                                          />
                                       }
                                       label={<Typography variant='caption'>Billable</Typography>}
                                    />
                                 ) : (
                                    <Tooltip title={r.is_transaction_billable === false ? 'Not billed to client' : 'Billable to client'}>
                                       <Chip
                                          size='small'
                                          label={r.is_transaction_billable === false ? 'No' : 'Yes'}
                                          color={r.is_transaction_billable === false ? 'default' : 'success'}
                                          variant={r.is_transaction_billable === false ? 'outlined' : 'filled'}
                                          sx={{ height: 20, fontSize: '0.72rem' }}
                                       />
                                    </Tooltip>
                                 )}
                              </TableCell>
                              {/* Employee */}
                              <TableCell>
                                 {isEditing ? (
                                    <Tooltip title='Employee is not editable here. Re-create the work entry if you need to change who logged it.'>
                                       <span>{r.logged_for_user_display_name || NA}</span>
                                    </Tooltip>
                                 ) : (
                                    r.logged_for_user_display_name || NA
                                 )}
                              </TableCell>
                              {/* Time tracker filename */}
                              <TableCell>
                                 {r.tracker_filename ? (
                                    <Tooltip title={r.tracker_filename}>
                                       <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
                                          {_trim(r.tracker_filename, 32)}
                                       </span>
                                    </Tooltip>
                                 ) : (
                                    NA
                                 )}
                              </TableCell>
                              {/* Edit */}
                              <TableCell>
                                 {isEditing ? (
                                    <Stack direction='row' spacing={1}>
                                       <Button size='small' variant='text' onClick={() => setEditingId(null)}>Cancel</Button>
                                       <Button size='small' variant='contained' onClick={() => saveEdit(r.transaction_id)}>Save</Button>
                                    </Stack>
                                 ) : (
                                    <Stack>
                                       {r.sent_locked && <Typography variant='caption'>Sent — locked · {r.locked_invoice_number}</Typography>}
                                       {/* Recurring charges carry no work description; the server refuses to edit them here. */}
                                       {r.general_work_description_id === null ? (
                                          <>
                                             <Tooltip title="Edit recurring charges from the client's recurring plan.">
                                                <Stack component='span' tabIndex={0}>
                                                   <Button size='small' disabled>Edit</Button>
                                                </Stack>
                                             </Tooltip>
                                             {r.recurring_plan_id != null && (
                                                <Button size='small' component={Link} to={`/billing/recurring/${r.recurring_plan_id}`}>Open recurring plan</Button>
                                             )}
                                          </>
                                       ) : (
                                          <Button size='small' onClick={() => startEdit(r)} disabled={r.sent_locked || r.is_invoice_paid_in_full}>Edit</Button>
                                       )}
                                    </Stack>
                                 )}
                              </TableCell>
                           </TableRow>
                           {hasTrackerOrigin && (
                              <TableRow
                                 sx={{
                                    backgroundColor: 'action.hover',
                                    '& td': { color: 'text.secondary', fontSize: '0.78rem', fontStyle: 'italic', borderBottomStyle: 'dashed', py: 0.5 }
                                 }}
                              >
                                 <TableCell>
                                    <Tooltip title='Original line from the uploaded tracker XLSX (read-only)'>
                                       <Chip
                                          size='small'
                                          label='tracker'
                                          variant='outlined'
                                          sx={{ height: 20, fontSize: '0.7rem', fontStyle: 'normal' }}
                                       />
                                    </Tooltip>
                                 </TableCell>
                                 <TableCell sx={{ color: dateMismatch ? 'warning.main' : 'text.secondary', fontWeight: dateMismatch ? 600 : undefined }}>
                                    {trackerDate}
                                 </TableCell>
                                 {/* Entity (from tracker — employer the work was logged under) */}
                                 <TableCell>{r.tracker_entity || NA}</TableCell>
                                 {/* Customer (from tracker) */}
                                 <TableCell>
                                    {(() => {
                                       const trackerCustomer =
                                          r.tracker_company_name ||
                                          (r.tracker_first_name && r.tracker_last_name
                                             ? `${r.tracker_first_name} ${r.tracker_last_name}`
                                             : null) ||
                                          r.tracker_first_name ||
                                          r.tracker_last_name;
                                       return trackerCustomer || NA;
                                    })()}
                                 </TableCell>
                                 {/* Job — tracker doesn't have one */}
                                 <TableCell>{NA}</TableCell>
                                 {/* Work Description (tracker category) */}
                                 <TableCell>{r.tracker_category || NA}</TableCell>
                                 {/* Notes */}
                                 <TableCell sx={{ maxWidth: 300 }}>
                                    {r.tracker_notes ? (
                                       <Tooltip title={r.tracker_notes}>
                                          <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                             {_trim(r.tracker_notes, 80)}
                                          </span>
                                       </Tooltip>
                                    ) : (
                                       NA
                                    )}
                                 </TableCell>
                                 {/* AI score */}
                                 <TableCell>{NA}</TableCell>
                                 {/* Hours */}
                                 <TableCell align='right' sx={{ color: hoursMismatch ? 'warning.main' : 'text.secondary', fontWeight: hoursMismatch ? 600 : undefined }}>
                                    {trackerHours != null ? `${formatQuantity(Number(r.tracker_duration_minutes) / 60)} h` : NA}
                                 </TableCell>
                                 {/* Total */}
                                 <TableCell align='right'>{NA}</TableCell>
                                 {/* Billable */}
                                 <TableCell>{NA}</TableCell>
                                 {/* Employee */}
                                 <TableCell>{r.tracker_employee_name || NA}</TableCell>
                                 {/* Time tracker filename */}
                                 <TableCell>
                                    {r.tracker_filename ? (
                                       <Tooltip title={r.tracker_filename}>
                                          <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
                                             {_trim(r.tracker_filename, 32)}
                                          </span>
                                       </Tooltip>
                                    ) : (
                                       NA
                                    )}
                                 </TableCell>
                                 {/* Edit (no action on tracker offset row) */}
                                 <TableCell />
                              </TableRow>
                           )}
                        </Fragment>
                     );
                  })}
               </TableBody>
            </Table>
         </Box>
         <TablePagination
            component='div'
            count={totalCount}
            page={page}
            onPageChange={(_e, newPage) => setPage(newPage)}
            rowsPerPage={pageSize}
            onRowsPerPageChange={e => { setPageSize(Number(e.target.value)); setPage(0); }}
            rowsPerPageOptions={PAGE_SIZE_OPTIONS}
            showFirstButton
            showLastButton
         />
         </>)}
      </Stack>
   );
}
