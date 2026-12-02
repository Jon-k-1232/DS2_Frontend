import CustomerPicker from '../../../../Components/Lookups/CustomerPicker';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TableSortLabel, TextField, Tooltip, Typography } from '@mui/material';
import { context } from '../../../../App';
import { fetchPendingHeldEntries, fetchReprocessCount, fetchDistinctEntities, triggerReprocess } from '../../../../Services/ApiCalls/BillingReviewCalls';
import HoldReasonBadge from '../components/HoldReasonBadge';
import ReviewBillingDialog from '../components/ReviewBillingDialog';
import NoMatchingJobSuggestions from '../components/NoMatchingJobSuggestions';
import LoadError from '../../../../Components/LoadError';
import { SectionSkeleton } from '../../../../Components/Design/AsyncState';
import FilterToolbar from '../../../../Components/Design/FilterToolbar';
import { StatTile, StatTileGroup } from '../../../../Components/Design/SummaryCard';
import { formatDate, formatQuantity } from '../../../../Components/Design/gridFormatters';

const NA = 'Not Available';

// The first ten characters are the calendar day; a timestamp is not moved into local time.
const _formatDay = d => {
   if (!d) return NA;
   const day = d instanceof Date ? d : String(d).slice(0, 10);
   const shown = formatDate(day, { calendarDate: true });
   return shown === '—' ? NA : shown;
};

const _trim = (s, max = 80) => {
   if (!s) return '';
   return s.length > max ? `${s.slice(0, max)}…` : s;
};

const HOLD_REASON_OPTIONS = [
   { value: '', label: '(any)' },
   { value: 'no_matching_customer', label: 'No matching client' },
   { value: 'low_ai_confidence', label: 'Low AI confidence' },
   { value: 'missing_required_field', label: 'Missing required field' },
   { value: 'ambiguous_category', label: 'Ambiguous category' },
   { value: 'new_customer_needs_addition', label: 'New client needs addition' },
   { value: 'employee_not_matched', label: 'Employee not matched' },
   { value: 'bedrock_error', label: 'Bedrock error' },
   { value: 'ai_cost_cap_reached', label: 'AI cost cap reached' },
   { value: 'legacy_pre_ai', label: 'Legacy (pre-AI)' },
   { value: 'ambiguous_customer_match', label: 'Ambiguous client match' },
   { value: 'missing_current_year_job', label: 'No job for the requested tax year' },
   { value: 'no_matching_job', label: 'No matching job' },
   { value: 'transaction_deleted', label: 'Transaction deleted — review again' },
   { value: 'not_processed', label: 'Not processed yet' }
];

export default function NeedsReviewTab({ customerData, setCustomerData }) {
   const { accountID, userID, token } = useContext(context).loggedInUser;
   const [rows, setRows] = useState([]);
   const [total, setTotal] = useState(0);
   const [loading, setLoading] = useState(true);
   const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
   // Set while the latest completed list request failed: no count or "all clear" is shown then.
   const [loadError, setLoadError] = useState('');
   const [selected, setSelected] = useState(null);
   const [dialogOpen, setDialogOpen] = useState(false);

   const [reprocessCount, setReprocessCount] = useState(0);
   const [reprocessEligible, setReprocessEligible] = useState(false);
   // A run is tracked by what it covers, so duplicates are refused without
   // blocking other work: `submitting` while the request itself is pending,
   // `runningAll` for a "pending" run, and `runningIds` for selected entries.
   const [submitting, setSubmitting] = useState(false);
   const [runningAll, setRunningAll] = useState(false);
   const [runningIds, setRunningIds] = useState(new Set());
   const [reprocessNotice, setReprocessNotice] = useState('');
   const [selectedIds, setSelectedIds] = useState(new Set());
   const reprocessPollRef = useRef(null);
   const pollGeneration = useRef(0);
   const [page, setPage] = useState(0);
   const [pageSize, setPageSize] = useState(50);

   // Filter state — mirrors ConsolidatedTab where the field exists in this dataset.
   const [filterCustomerId, setFilterCustomerId] = useState('');
   const [filterEmployeeUserId, setFilterEmployeeUserId] = useState('');
   const [filterWorkDescId, setFilterWorkDescId] = useState('');
   const [filterDateStart, setFilterDateStart] = useState('');
   const [filterDateEnd, setFilterDateEnd] = useState('');
   const [filterHoldReason, setFilterHoldReason] = useState('');
   const [filterEntity, setFilterEntity] = useState('');
   const [filterEmployee, setFilterEmployee] = useState('');
   const [filterTracker, setFilterTracker] = useState('');
   const [filterNotes, setFilterNotes] = useState('');
   const [debouncedEmployee, setDebouncedEmployee] = useState('');
   const [debouncedTracker, setDebouncedTracker] = useState('');
   const [debouncedNotes, setDebouncedNotes] = useState('');
   // Shows or hides the less-used filter fields; their values apply either way.
   const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
   useEffect(() => { const t = setTimeout(() => setDebouncedEmployee(filterEmployee), 300); return () => clearTimeout(t); }, [filterEmployee]);
   useEffect(() => { const t = setTimeout(() => setDebouncedTracker(filterTracker), 300); return () => clearTimeout(t); }, [filterTracker]);
   useEffect(() => { const t = setTimeout(() => setDebouncedNotes(filterNotes), 300); return () => clearTimeout(t); }, [filterNotes]);

   const employees = customerData?.teamMembersList?.activeUserData?.activeUsers || [];
   const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions || [];

   // Distinct entities for the dropdown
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

   // Sort state
   const [sortField, setSortField] = useState('created_at');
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
      filterDateStart, filterDateEnd, filterHoldReason,
      filterEntity, debouncedEmployee, debouncedTracker, debouncedNotes
   ].filter(v => v !== '' && v != null).length;
   const moreFilterCount = [filterWorkDescId, filterEmployee, filterTracker].filter(v => v !== '' && v != null).length;

   const clearFilters = () => {
      setFilterCustomerId(''); setFilterEmployeeUserId(''); setFilterWorkDescId('');
      setFilterDateStart(''); setFilterDateEnd(''); setFilterHoldReason('');
      setFilterEntity(''); setFilterEmployee(''); setFilterTracker(''); setFilterNotes('');
      setPage(0);
   };

   // The pending count and eligibility are known only after a successful answer.
   const [countLoaded, setCountLoaded] = useState(false);
   const [countError, setCountError] = useState('');
   const refreshReprocessCount = useCallback(async (generation) => {
      // No mode dropdown anymore — always count "all held". Filters narrow what's
      // visible in the table; multi-select still scopes the per-selection button.
      const r = await fetchReprocessCount(accountID, userID, token, { mode: 'all_held' });
      if (generation !== undefined && generation !== pollGeneration.current) return r;
      setCountError(r?.error || '');
      if (r?.error) return r;
      setCountLoaded(true);
      setReprocessCount(Number(r?.count || 0));
      setReprocessEligible(Boolean(r?.eligible));
      return r;
   }, [accountID, userID, token]);
   const countKnown = countLoaded && !countError;
   const knownIneligible = countKnown && !reprocessEligible;

   // Only the most recent list request may apply rows, total and page
   // corrections; an older response (e.g. for filters since changed) is dropped.
   const reloadSeq = useRef(0);
   // Counts successful list reads; the review dialog drops its entry locks on each.
   const [heldListVersion, setHeldListVersion] = useState(0);
   const reload = useCallback(async (generation) => {
      const mine = ++reloadSeq.current;
      const requestPage = page;
      const requestPageSize = pageSize;
      setLoading(true);
      const res = await fetchPendingHeldEntries(accountID, userID, token, {
         page: page + 1,
         limit: pageSize,
         dateStart: filterDateStart || undefined,
         dateEnd: filterDateEnd || undefined,
         holdReason: filterHoldReason || undefined,
         entityEquals: filterEntity || undefined,
         employeeContains: debouncedEmployee || undefined,
         trackerContains: debouncedTracker || undefined,
         notesContains: debouncedNotes || undefined,
         customerId: filterCustomerId || undefined,
         employeeUserId: filterEmployeeUserId || undefined,
         workDescId: filterWorkDescId || undefined,
         sortField,
         sortDirection
      });
      if (mine !== reloadSeq.current || (generation !== undefined && generation !== pollGeneration.current)) return { ...res, stale: true };
      // Cleared only by a successful answer, so a retry never flashes an empty queue.
      setLoadError(res?.error || '');
      if (!res?.error) setHeldListVersion(version => version + 1);
      const entries = res?.entries || [];
      const totalNow = Number(res?.total || 0);
      setRows(entries);
      setTotal(totalNow);
      // The requested page ran off the end (e.g. its last entry was just
      // posted): move to the last valid page for this request's page size.
      if (!res?.error && !entries.length && requestPage > 0) {
         const lastPage = Math.max(0, Math.ceil(totalNow / requestPageSize) - 1);
         if (requestPage > lastPage) setPage(lastPage);
      }
      setLoading(false);
      setHasLoadedOnce(true);
      return res;
   }, [
      accountID, userID, token, page, pageSize,
      filterCustomerId, filterEmployeeUserId, filterWorkDescId,
      filterDateStart, filterDateEnd, filterHoldReason,
      filterEntity, debouncedEmployee, debouncedTracker, debouncedNotes,
      sortField, sortDirection
   ]);

   useEffect(() => {
      setPage(0);
   }, [
      filterCustomerId, filterEmployeeUserId, filterWorkDescId,
      filterDateStart, filterDateEnd, filterHoldReason,
      filterEntity, debouncedEmployee, debouncedTracker, debouncedNotes
   ]);

   useEffect(() => {
      reload();
      refreshReprocessCount();
      // NOTE: no interval cleanup here — reload's identity changes on every
      // filter/sort/page change (it's a useCallback closed over that state),
      // which re-runs this effect. A cleanup tied to THIS effect used to clear
      // reprocessPollRef on every such change too, silently killing an
      // in-flight reprocess poll the moment the user touched a filter. Poll
      // teardown is handled by the mount/unmount-only effect below instead.
   }, [reload, refreshReprocessCount]);

   // Keep a live pointer to the latest reload so the poll (started once, kept
   // running across filter/sort/page changes) fetches with current filters
   // instead of whatever was in scope when the poll began.
   const reloadRef = useRef(reload);
   useEffect(() => {
      reloadRef.current = reload;
   }, [reload]);

   useEffect(() => {
      return () => {
         pollGeneration.current += 1;
         if (reprocessPollRef.current) clearInterval(reprocessPollRef.current);
      };
   }, []);

   const onEdit = entry => {
      setSelected(entry);
      setDialogOpen(true);
   };

   const onApplied = useCallback(async () => {
      const list = await reload();
      await refreshReprocessCount();
      // Tells the review dialog whether the rows were actually replaced.
      return list;
   }, [reload, refreshReprocessCount]);

   // "Post to <job>" on a no_matching_job hold: the entry is no longer held, so
   // drop it from the selection (keeping the rest) and reload the current
   // filtered page and total. reload() itself moves off a page that became empty.
   const [postedNotice, setPostedNotice] = useState('');
   const onPosted = useCallback(async (entryId, text) => {
      setPostedNotice(text);
      setSelectedIds(prev => {
         if (!prev.has(entryId)) return prev;
         const next = new Set(prev);
         next.delete(entryId);
         return next;
      });
      await reloadRef.current();
      await refreshReprocessCount();
   }, [refreshReprocessCount]);

   const toggleRow = id => {
      setSelectedIds(prev => {
         const next = new Set(prev);
         if (next.has(id)) next.delete(id);
         else next.add(id);
         return next;
      });
   };

   const toggleAll = () => {
      setSelectedIds(prev => {
         if (prev.size === rows.length && rows.length > 0) return new Set();
         return new Set(rows.map(r => r.timesheet_entry_id));
      });
   };

   const startReprocessPolling = () => {
      // Stop polling when the held count stops changing for STABLE_TICKS polls
      // in a row. We can't ask the orchestrator "are you done?" — it runs in
      // setImmediate — but the held count drops every time an entry auto-inserts,
      // so a long stretch of zero change is a reliable "nothing more is moving"
      // signal. MAX_ELAPSED is the absolute safety net.
      let elapsed = 0;
      let lastCount = null;
      let stableTicks = 0;
      const POLL_INTERVAL_MS = 4000;
      const STABLE_TICKS = 8; // 32s of unchanged count
      const MAX_ELAPSED = 900; // 15 min hard cap
      const generation = ++pollGeneration.current;
      const isCurrent = () => generation === pollGeneration.current;
      if (reprocessPollRef.current) clearInterval(reprocessPollRef.current);

      const finish = (msg, autoDismiss = true) => {
         if (!isCurrent()) return;
         if (reprocessPollRef.current) {
            clearInterval(reprocessPollRef.current);
            reprocessPollRef.current = null;
         }
         setRunningAll(false);
         setRunningIds(new Set());
         setReprocessNotice(msg);
         if (autoDismiss) setTimeout(() => { if (isCurrent()) setReprocessNotice(''); }, 5000);
      };

      reprocessPollRef.current = setInterval(async () => {
         if (!isCurrent()) return;
         elapsed += POLL_INTERVAL_MS / 1000;
         // reloadRef, not reload directly — this closure was created once when
         // the poll started, so calling reload() here would keep re-fetching
         // with whatever filters/sort/page were active at that moment even
         // after the user changed them.
         const list = await reloadRef.current(generation);
         if (!isCurrent()) return;
         const r = await refreshReprocessCount(generation);
         if (!isCurrent()) return;
         // A failed read says nothing about what is left, so it cannot report completion.
         if (list?.error || r?.error) {
            if (elapsed >= MAX_ELAPSED) finish('Auto-refresh stopped after 15 minutes. Click again if more remain.', false);
            return;
         }
         const currentCount = Number(r?.count || 0);

         if (lastCount !== null && currentCount === lastCount) stableTicks += 1;
         else stableTicks = 0;
         lastCount = currentCount;

         if (currentCount === 0 || stableTicks >= STABLE_TICKS) {
            finish(`Reprocess complete. ${currentCount} entr${currentCount === 1 ? 'y' : 'ies'} still need review.`);
            return;
         }
         if (elapsed >= MAX_ELAPSED) {
            finish('Auto-refresh stopped after 15 minutes. Click again if more remain.', false);
         }
      }, POLL_INTERVAL_MS);
   };

   const onReprocessSelected = async () => {
      if (selectedIds.size === 0) return;
      const ids = Array.from(selectedIds);
      setSubmitting(true);
      setReprocessNotice('');
      try {
         const result = await triggerReprocess(accountID, userID, token, { ids });
         setReprocessNotice(`Queued ${result.queued} selected entries. Refreshing as the orchestrator works through them…`);
         setRunningIds(current => new Set([...current, ...ids]));
         setSelectedIds(new Set());
         startReprocessPolling();
      } catch (err) {
         setReprocessNotice(`Failed: ${err.message}${err.code ? ` (${err.code})` : ''}`);
      } finally {
         setSubmitting(false);
      }
   };

   const onReprocess = async () => {
      setSubmitting(true);
      setReprocessNotice('');
      try {
         const result = await triggerReprocess(accountID, userID, token, { mode: 'all_held' });
         setReprocessNotice(`Queued ${result.queued} entries. Refreshing as the orchestrator works through them…`);
         setRunningAll(true);
         startReprocessPolling();
      } catch (err) {
         setReprocessNotice(`Failed: ${err.message}${err.code ? ` (${err.code})` : ''}`);
      } finally {
         setSubmitting(false);
      }
   };

   // A "pending" run covers every held entry; a selected run only its own.
   const selectionRunning = submitting || runningAll || [...selectedIds].some(id => runningIds.has(id));
   // "Pending" would repeat any entry already running, so any run holds it back.
   const pendingHeld = submitting || runningAll || runningIds.size > 0;
   const pendingBusy = submitting || runningAll || (countKnown && runningIds.size > 0);

   if (loading && !hasLoadedOnce) {
      return <SectionSkeleton tiles={3} label='Loading held entries' />;
   }

   return (
      <Stack spacing={2}>
         {!loadError && (
            <StatTileGroup>
               <StatTile hero title='Held entries' value={total} note='Matching the current filters'
                  explanation='Held entries that need review and match the current filters, across all pages.' />
               <StatTile title='AI-eligible' value={countKnown ? reprocessCount : '—'}
                  note={knownIneligible ? 'Automated matching is off' : 'Pending, ignoring filters'}
                  explanation='All unprocessed held entries regardless of filters (counted up to 2,000), of which one "Run AI on pending" click queues at most the oldest 500.' />
               <StatTile title='Selected' value={selectedIds.size} note='Ticked for a selected run'
                  explanation='Entries ticked in the table. "Run AI on selected" sends only these.' />
            </StatTileGroup>
         )}
         <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' justifyContent='flex-end' gap={1}>
            {loading && hasLoadedOnce && <CircularProgress size={14} thickness={5} />}
            {/* Selected rows can be run without the pending count; only "pending" depends on it. */}
            {!loadError && (
               <>
                  <Button
                     variant='contained'
                     color='secondary'
                     size='small'
                     disabled={selectionRunning || knownIneligible || selectedIds.size === 0}
                     onClick={onReprocessSelected}
                     title={knownIneligible ? 'Ask an administrator about automated matching' : ''}
                  >
                     {selectionRunning ? 'Processing…' : `Run AI on ${selectedIds.size} selected`}
                  </Button>
                  <Button
                     variant='contained'
                     color='primary'
                     size='small'
                     disabled={pendingHeld || !countKnown || !reprocessEligible || reprocessCount === 0}
                     onClick={onReprocess}
                     title={knownIneligible ? 'Ask an administrator about automated matching' : ''}
                  >
                     {pendingBusy ? 'Processing…' : countKnown ? `Run AI on ${reprocessCount} pending` : 'Run AI on pending'}
                  </Button>
               </>
            )}
         </Stack>
         {!loadError && knownIneligible && (
            <Alert severity='info'>
               Automated matching is unavailable for this account. Review held entries manually or ask an administrator for help.
            </Alert>
         )}
         {reprocessNotice && <Alert severity='info'>{reprocessNotice}</Alert>}
         {postedNotice && <Alert severity='success' onClose={() => setPostedNotice('')}>{postedNotice}</Alert>}
         {loadError && <LoadError message={`Held entries could not be loaded. ${loadError}`} onRetry={() => reload()} />}
         {countError && <LoadError message={`The pending count for automated matching could not be loaded. ${countError}`} onRetry={() => refreshReprocessCount()} />}
         {entitiesError && <LoadError message={`Entity choices could not be loaded. ${entitiesError}`} onRetry={loadEntities} />}
         <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, backgroundColor: 'grey.50' }}>
            {/* Common filters stay in view; the rest sit behind "More filters". */}
            <FilterToolbar activeCount={activeFilterCount} onClear={clearFilters}>
               <TextField
                  size='small'
                  type='date'
                  label='Date from'
                  InputLabelProps={{ shrink: true }}
                  value={filterDateStart}
                  onChange={e => setFilterDateStart(e.target.value)}
                  sx={{ minWidth: 160 }}
               />
               <TextField
                  size='small'
                  type='date'
                  label='Date to'
                  InputLabelProps={{ shrink: true }}
                  value={filterDateEnd}
                  onChange={e => setFilterDateEnd(e.target.value)}
                  sx={{ minWidth: 160 }}
               />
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
                  label='Notes contains'
                  value={filterNotes}
                  onChange={e => setFilterNotes(e.target.value)}
                  sx={{ minWidth: 200 }}
               />
               <TextField
                  select
                  size='small'
                  label='Hold reason'
                  value={filterHoldReason}
                  onChange={e => setFilterHoldReason(e.target.value)}
                  sx={{ minWidth: 220 }}
               >
                  {HOLD_REASON_OPTIONS.map(o => (
                     <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                  ))}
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
                  {employees.map(u => (
                     <MenuItem key={u.user_id} value={u.user_id}>{u.display_name}</MenuItem>
                  ))}
               </TextField>
               {/* The toggle precedes the fields it reveals, so Tab moves into them. */}
               <Button size='small' aria-expanded={moreFiltersOpen} onClick={() => setMoreFiltersOpen(open => !open)}>
                  {moreFiltersOpen ? 'Fewer filters' : `More filters${moreFilterCount ? ` (${moreFilterCount} active)` : ''}`}
               </Button>
               {moreFiltersOpen && (
                  <>
                     <TextField
                        select
                        id='needs-review-work-description'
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
                        label='Employee contains'
                        value={filterEmployee}
                        onChange={e => setFilterEmployee(e.target.value)}
                        sx={{ minWidth: 180 }}
                     />
                     <TextField
                        size='small'
                        label='Time tracker contains'
                        value={filterTracker}
                        onChange={e => setFilterTracker(e.target.value)}
                        placeholder='Johnson_Marsha…'
                        sx={{ minWidth: 200 }}
                     />
                  </>
               )}
            </FilterToolbar>
            <Typography variant='caption' component='p' color='text.secondary' sx={{ px: 2, pb: 1 }}>
               All filters combine (AND). Free-text fields debounce by 300ms.
            </Typography>
         </Box>
         {loadError ? null : rows.length === 0 ? (
            !loading && <Alert severity='success'>0 rows match the current filters. Either everything's been applied or the filters are too narrow.</Alert>
         ) : (
            <Box sx={{ overflow: 'auto', maxWidth: '100%' }}>
               <Table size='small' stickyHeader sx={{ minWidth: 1700, fontVariantNumeric: 'tabular-nums', '& th, & td': { px: 1.25, py: 0.75 } }}>
                  <TableHead>
                     <TableRow>
                        <TableCell padding='checkbox'>
                           <Checkbox
                              size='small'
                              checked={rows.length > 0 && selectedIds.size === rows.length}
                              indeterminate={selectedIds.size > 0 && selectedIds.size < rows.length}
                              onChange={toggleAll}
                           />
                        </TableCell>
                        <TableCell sx={{ minWidth: 110 }}>
                           <TableSortLabel {...sortHeaderProps('date')}>Date</TableSortLabel>
                        </TableCell>
                        <TableCell sx={{ minWidth: 180 }}>
                           <TableSortLabel {...sortHeaderProps('entity')}>Entity</TableSortLabel>
                        </TableCell>
                        <TableCell sx={{ minWidth: 200 }}>
                           <TableSortLabel {...sortHeaderProps('customer')}>Client</TableSortLabel>
                        </TableCell>
                        <TableCell sx={{ minWidth: 140 }}>Job</TableCell>
                        <TableCell sx={{ minWidth: 180 }}>
                           <TableSortLabel {...sortHeaderProps('work_description')}>Work Description</TableSortLabel>
                        </TableCell>
                        <TableCell sx={{ minWidth: 280 }}>Notes</TableCell>
                        <TableCell sx={{ minWidth: 160 }}>
                           <TableSortLabel {...sortHeaderProps('hold_reason')}>Hold reason</TableSortLabel>
                        </TableCell>
                        <TableCell align='right' sx={{ minWidth: 80 }}>
                           <TableSortLabel {...sortHeaderProps('hours')}>Hours</TableSortLabel>
                        </TableCell>
                        <TableCell align='right' sx={{ minWidth: 100 }}>Total</TableCell>
                        <TableCell sx={{ minWidth: 110 }}>Billable</TableCell>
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
                     {rows.map(r => {
                        const hours = r.duration != null ? formatQuantity(Number(r.duration) / 60) : null;
                        const customerLabel =
                           r.suggested_customer_display ||
                           r.suggested_customer_display_name ||
                           r.company_name ||
                           [r.first_name, r.last_name].filter(Boolean).join(' ') ||
                           NA;
                        return (
                           <TableRow
                              key={r.timesheet_entry_id}
                              hover
                              selected={selectedIds.has(r.timesheet_entry_id)}
                              onClick={() => onEdit(r)}
                              sx={{ cursor: 'pointer' }}
                           >
                              <TableCell padding='checkbox' onClick={e => e.stopPropagation()}>
                                 <Checkbox
                                    size='small'
                                    checked={selectedIds.has(r.timesheet_entry_id)}
                                    onChange={() => toggleRow(r.timesheet_entry_id)}
                                 />
                              </TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>{_formatDay(r.date)}</TableCell>
                              <TableCell>{r.entity || NA}</TableCell>
                              <TableCell>{customerLabel}</TableCell>
                              {/* Job — held entries don't have a job until applied */}
                              <TableCell>{NA}</TableCell>
                              <TableCell>{r.suggested_work_description || r.category || NA}</TableCell>
                              <TableCell sx={{ maxWidth: 280 }}>
                                 {r.notes ? (
                                    <Tooltip title={r.notes}>
                                       <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                          {_trim(r.notes, 60)}
                                       </span>
                                    </Tooltip>
                                 ) : (
                                    <em style={{ color: '#888' }}>(empty)</em>
                                 )}
                              </TableCell>
                              <TableCell>
                                 <HoldReasonBadge reason={r.hold_reason} />
                                 {r.hold_reason === 'no_matching_job' && <NoMatchingJobSuggestions entry={r} employees={employees} onPosted={onPosted} />}
                              </TableCell>
                              <TableCell align='right'>{hours != null ? hours : NA}</TableCell>
                              {/* Total — no billing rate locked in until apply */}
                              <TableCell align='right'>{NA}</TableCell>
                              {/* Billable — decided at apply time */}
                              <TableCell>{NA}</TableCell>
                              <TableCell>{r.employee_name || NA}</TableCell>
                              <TableCell>
                                 {r.timesheet_name ? (
                                    <Tooltip title={r.timesheet_name}>
                                       <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                                          {_trim(r.timesheet_name, 32)}
                                       </span>
                                    </Tooltip>
                                 ) : (
                                    NA
                                 )}
                              </TableCell>
                              <TableCell>
                                 <Button
                                    size='small'
                                    onClick={e => {
                                       e.stopPropagation();
                                       onEdit(r);
                                    }}
                                 >
                                    Edit
                                 </Button>
                              </TableCell>
                           </TableRow>
                        );
                     })}
                  </TableBody>
               </Table>
               <TablePagination
                  component='div'
                  count={total}
                  page={page}
                  onPageChange={(_e, newPage) => setPage(newPage)}
                  rowsPerPage={pageSize}
                  onRowsPerPageChange={e => { setPageSize(Number(e.target.value)); setPage(0); }}
                  rowsPerPageOptions={[25, 50, 100, 200]}
                  showFirstButton
                  showLastButton
               />
            </Box>
         )}
         <ReviewBillingDialog
            open={dialogOpen}
            entry={selected}
            onClose={() => setDialogOpen(false)}
            onApplied={onApplied}
            heldListVersion={heldListVersion}
            customerData={customerData}
            setCustomerData={setCustomerData}
         />
      </Stack>
   );
}
