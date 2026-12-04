import { EmptyState, SectionSkeleton } from '../../Components/Design/AsyncState';
import { BusinessScopePicker, FilterToolbar, PageHeader, StatTile, formatDate } from '../../Components/Design';
import { useEffect, useState, useContext, useCallback, useRef } from 'react';
import { Link, useInRouterContext, useLocation } from 'react-router-dom';
import {
   Box,
   Stack,
   Typography,
   TextField,
   Button,
   Table,
   TableHead,
   TableBody,
   TableRow,
   TableCell,
   TableSortLabel,
   Paper,
   Checkbox,
   Pagination,
   Chip,
   CircularProgress,
   Alert,
   Snackbar,
   Select,
   MenuItem,
   LinearProgress,
   FormControlLabel,
   Switch,
   Tooltip
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import { context } from '../../App';
import { fetchAuditableCustomers, runAccountAudits, pollAuditJob } from '../../Services/ApiCalls/AccountAuditCalls';
import AuditDetailDialog from './AuditDetailDialog';
import { fmtDateTime, formatCurrency } from './auditFormatters';
import LoadError from '../../Components/LoadError';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../Components/DataGrids/pageSizes';

const FILTER_OPTIONS = [
   { value: null, label: 'All' },
   { value: 'billing_ready', label: 'Billing ready' },
   { value: 'needs_audit', label: 'Needs audit' },
   { value: 'matched', label: 'Matched' },
   { value: 'mismatched', label: 'Mismatched' }
];

// Columns that support server-side sort. The 'field' is the backend sort key.
const SORTABLE_COLUMNS = {
   customer_id: 'ID',
   display_name: 'Client',
   last_audit_at: 'Last audit',
   last_audit_balance: 'Audit balance',
   last_app_invoice_total: 'App balance',
   last_balance_difference: 'Difference'
};

// The client's "Explain this account" tab, in the business chosen here (none = all businesses).
export const explainPath = (customerId, entityId) => `/clients/${customerId}/explain${entityId ? `?entityId=${entityId}` : ''}`;
function ExplainLink({ customerId, entityId }) {
   const inRouter = useInRouterContext();
   const to = explainPath(customerId, entityId);
   return inRouter
      ? <Button size='small' variant='text' component={Link} to={to}>Explain</Button>
      : <Button size='small' variant='text' href={to}>Explain</Button>;
}

// ?customerId=&entityId= (Explain this account's "Open Account audit for this client" fix) starts the list
// searched to that client ID and in that business; without them the page starts unfiltered.
const positiveId = v => /^\d+$/.test(String(v ?? '')) && Number(v) > 0;
export const initialAuditFilters = search => {
   const query = new URLSearchParams(search || '');
   return {
      search: positiveId(query.get('customerId')) ? String(Number(query.get('customerId'))) : '',
      entityId: positiveId(query.get('entityId')) ? Number(query.get('entityId')) : null
   };
};
function RoutedAccountAuditPage(props) {
   const location = useLocation();
   return <AccountAuditView {...props} initial={initialAuditFilters(location.search)} />;
}
export default function AccountAuditPage(props) {
   const inRouter = useInRouterContext();
   return inRouter ? <RoutedAccountAuditPage {...props} /> : <AccountAuditView {...props} initial={initialAuditFilters(window.location.search)} />;
}

function AccountAuditView({ setPageTitle, initial = { search: '', entityId: null } }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token, displayName } = loggedInUser;

   const [entityId,setEntityId]=useState(initial.entityId);
   const [search, setSearch] = useState(initial.search);
   const [searchInput, setSearchInput] = useState(initial.search);
   const [page, setPage] = useState(1);
   const [limit, setLimit] = useState(DEFAULT_PAGE_SIZE);
   const [filter, setFilter] = useState(null);
   const [sort, setSort] = useState(null);
   const [direction, setDirection] = useState('asc');
   // Opened for one client (Explain's fix link, ?customerId=), the list must show that client even when its app
   // balance is $0, so the zero-balance filter starts off; otherwise it starts on.
   const [hideZeroAppBalance, setHideZeroAppBalance] = useState(() => !initial.search);
   const [pageJumpInput, setPageJumpInput] = useState('');
   const [rows, setRows] = useState([]);
   const [hasLoaded, setHasLoaded] = useState(false);
   const [pagination, setPagination] = useState({ totalPages: 1, totalCount: 0 });
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null);
   // A failed customer list replaces the results; `error` is for audit runs.
   const [loadError, setLoadError] = useState(null);
   const [selected, setSelected] = useState(new Set());
   const [running, setRunning] = useState(false);
   const [jobProgress, setJobProgress] = useState(null); // { jobId, total, done }
   const [runResults, setRunResults] = useState(null);
   const [openAuditId, setOpenAuditId] = useState(null);

   const pollRef = useRef(null);
   const loadRevision = useRef(0);
   // loadRef always points to the latest load fn so the poll callback never goes stale
   const loadRef = useRef(null);

   // Intentionally do NOT override the top-of-screen page title here — the
   // Invoices parent route sets it to 'Invoices' and we want it to stay that
   // way. The report supplies its own heading.

   // Clean up poll interval on unmount
   useEffect(() => () => { clearInterval(pollRef.current); pollRef.current = null; }, []);

   const load = useCallback(async () => {
      const revision = ++loadRevision.current;
      setLoading(true);
      setError(null);
      setLoadError(null);
      try {
         const data = await fetchAuditableCustomers(
            accountID,
            userID,
            { entityId,page, limit, search, filter, sort, direction, hideZeroAppBalance },
            token
         );
         if (revision !== loadRevision.current) return;
         setHasLoaded(true);
         setRows(data.customers || []);
         setPagination(data.pagination || { totalPages: 1, totalCount: 0 });
      } catch (e) {
         if (revision !== loadRevision.current) return;
         setRows([]);
         setLoadError(e.response?.data?.message || e.message || 'Failed to load clients.');
      } finally {
         if (revision === loadRevision.current) setLoading(false);
      }
   }, [
      accountID,
      userID,
      token,
      page,
      limit,
      search,
      filter,
      sort,
      direction,
      hideZeroAppBalance,entityId
   ]);

   // Reset to page 1 when toggle state changes so we don't sit on an empty page
   // after a filter narrows the result set.
   const toggleHideZero = () => { setHideZeroAppBalance(v => !v); setPage(1); };

   // Keep loadRef current
   useEffect(() => { loadRef.current = load; }, [load]);

   useEffect(() => {
      load();
      return () => { loadRevision.current += 1; };
   }, [load]);

   const handleSearchSubmit = e => {
      e.preventDefault();
      setPage(1);
      setSearch(searchInput.trim());
   };

   const handleFilterChange = newFilter => {
      // Toggle: clicking an already-active filter deselects it (→ All)
      setFilter(prev => (prev === newFilter ? null : newFilter));
      setPage(1);
   };

   const handleLimitChange = e => {
      setLimit(Number(e.target.value));
      setPage(1);
   };

   // Click cycles: not-sorted → asc → desc → not-sorted (back to default sort).
   const handleSort = field => {
      setPage(1);
      if (sort !== field) {
         setSort(field);
         setDirection('asc');
      } else if (direction === 'asc') {
         setDirection('desc');
      } else {
         setSort(null);
         setDirection('asc');
      }
   };

   const handlePageJump = e => {
      e.preventDefault();
      const target = parseInt(pageJumpInput, 10);
      if (!isNaN(target) && target >= 1 && target <= (pagination.totalPages || 1)) {
         setPage(target);
         setPageJumpInput('');
      }
   };

   const toggleRow = customerId => {
      setSelected(prev => {
         const next = new Set(prev);
         if (next.has(customerId)) next.delete(customerId);
         else next.add(customerId);
         return next;
      });
   };

   const togglePage = () => {
      const allOnPage = rows.map(r => r.customer_id);
      const allSelected = allOnPage.every(id => selected.has(id));
      setSelected(prev => {
         const next = new Set(prev);
         allOnPage.forEach(id => (allSelected ? next.delete(id) : next.add(id)));
         return next;
      });
   };

   const stopPolling = () => {
      if (pollRef.current) {
         clearInterval(pollRef.current);
         pollRef.current = null;
      }
   };

   const startPolling = useCallback((jobId, total, done = 0) => {
      stopPolling();
      setJobProgress({ jobId, total, done });
      let checking = false;
      let failures = 0;
      const interval = setInterval(async () => {
         if (checking) return;
         checking = true;
         try {
            const data = await pollAuditJob(jobId, accountID, userID, token);
            if (pollRef.current !== interval) return;
            failures = 0;
            if (data.processing_status === 'complete' || data.processing_status === 'failed') {
               stopPolling();
               setRunning(false);
               setJobProgress(null);
               setSelected(new Set());
               loadRef.current?.();
               if (data.processing_status === 'failed') {
                  setError(data.message || 'Audit job failed.');
                  if (data.results?.length) setRunResults(data.results);
               } else {
                  setRunResults(data.results || []);
               }
            } else {
               setJobProgress({ jobId, total: data.total, done: data.done });
            }
         } catch (e) {
            if (pollRef.current !== interval) return;
            if (e.response?.status === 404) {
               stopPolling();
               setRunning(false);
               setJobProgress(null);
               setError('Audit job not found — it may have expired. Please try again.');
            } else if (++failures >= 3) {
               stopPolling();
               setJobProgress(progress => ({ ...progress, error: e.response?.data?.message || e.message || 'Request failed.' }));
            }
         } finally {
            checking = false;
         }
      }, 2000);
      pollRef.current = interval;
   }, [accountID, userID, token]);

   const runSelected = async (ids = null) => {
      if (loading || error || loadError || running || rows.length === 0) return;
      const customerIds = ids || Array.from(selected);
      if (customerIds.length === 0) return;
      setRunResults(null);
      setRunning(true);
      setError(null);
      try {
         const data = await runAccountAudits(accountID, userID, customerIds, null, token,entityId);
         if (data.job_id) {
            // Async job — poll for results
            startPolling(data.job_id, data.total);
         } else {
            // Synchronous fallback (shouldn't happen with current backend)
            setRunResults(data.results || []);
            setSelected(new Set());
            setRunning(false);
            load();
         }
      } catch (e) {
         setError(e.response?.data?.message || e.message || 'Failed to run audit.');
         setRunning(false);
      }
   };

   const allOnPageSelected = rows.length > 0 && rows.every(r => selected.has(r.customer_id));
   const someOnPageSelected = rows.some(r => selected.has(r.customer_id));
   const activeFilterLabel = FILTER_OPTIONS.find(f => f.value === filter)?.label;

   return (
      <Box>
         <Stack spacing={2}>
            <PageHeader
               title='Account audit'
               subtitle={<>Independent recomputation of each client's ledger. Auditor: <strong>{displayName}</strong>. Results are stored and reviewable from the client profile.</>}
               businessPicker={<BusinessScopePicker all disabled={running} value={entityId} onChange={v => {
                  setEntityId(v);
                  setPage(1);
                  setSelected(new Set());
                  setRunResults(null);
               }} />}
               actions={
                  <Button
                     variant='contained'
                     size='small'
                     startIcon={running ? <CircularProgress size={16} color='inherit' /> : <PlayArrowIcon />}
                     disabled={loading || !!error || !!loadError || running || rows.length === 0 || selected.size === 0}
                     onClick={() => runSelected()}
                  >
                     Audit selected ({selected.size})
                  </Button>
               }
            />
            <FilterToolbar>
               <Box component='form' onSubmit={handleSearchSubmit} sx={{ flex: '1 1 270px', minWidth: 0, display: 'flex', gap: 1 }}>
                  <TextField
                     variant='outlined'
                     size='small'
                     placeholder='Search by name or client ID'
                     value={searchInput}
                     onChange={e => setSearchInput(e.target.value)}
                     fullWidth
                     disabled={running}
                  />
                  <Button type='submit' variant='outlined' size='small' disabled={running}>
                     Search
                  </Button>
                  {search && (
                     <Button
                        variant='text'
                        size='small'
                        disabled={running}
                        onClick={() => {
                           setSearch('');
                           setSearchInput('');
                           setPage(1);
                        }}
                     >
                        Clear
                     </Button>
                  )}
               </Box>
               <Button
                  variant='outlined'
                  size='small'
                  startIcon={<RefreshIcon />}
                  disabled={loading || running}
                  onClick={() => {
                     setSelected(new Set());
                     load();
                  }}
               >
                  Refresh
               </Button>
               {FILTER_OPTIONS.map(opt => (
                  <Chip
                     key={String(opt.value)}
                     label={opt.label}
                     size='small'
                     clickable
                     disabled={running}
                     color={filter === opt.value ? 'primary' : 'default'}
                     variant={filter === opt.value ? 'filled' : 'outlined'}
                     onClick={() => handleFilterChange(opt.value)}
                  />
               ))}
               <FormControlLabel
                  control={
                     <Switch
                        size='small'
                        checked={hideZeroAppBalance}
                        onChange={toggleHideZero}
                        disabled={running}
                     />
                  }
                  label={<Typography variant='body2'>Hide $0 app balance</Typography>}
               />
            </FilterToolbar>

            {/* Progress indicator while audit job runs */}
            {jobProgress?.error && (
               <Alert severity='error' action={<Button color='inherit' onClick={() => startPolling(jobProgress.jobId, jobProgress.total, jobProgress.done)}>Resume checking</Button>}>
                  Could not check audit progress. {jobProgress.error}
               </Alert>
            )}
            {running && jobProgress && !jobProgress.error && (
               <Stack role='status' spacing={0.5}>
                     <Typography variant='body2'>
                        Running audits — {jobProgress.done} of {jobProgress.total} complete…
                     </Typography>
                     <LinearProgress
                        variant='determinate'
                        value={jobProgress.total > 0 ? (jobProgress.done / jobProgress.total) * 100 : 0}
                        sx={{ borderRadius: 1 }}
                     />
               </Stack>
            )}

            {error && <Alert severity='error' onClose={() => setError(null)}>{error}</Alert>}
            {loadError && <LoadError message={loadError} onRetry={load} />}

            {loading && (hasLoaded ? <LinearProgress aria-label='Refreshing clients' /> : <SectionSkeleton label='Loading clients' />)}
            {!loadError && !loading && !rows.length && (hideZeroAppBalance ? (
               // The toggle may be what hides every client, so the empty state says so and offers to turn it off.
               <Stack alignItems='center'>
                  <EmptyState title='No clients match.' hint='Clients with a $0 app balance are hidden.' />
                  <Button size='small' variant='outlined' disabled={running} onClick={toggleHideZero}>Show $0 balances</Button>
               </Stack>
            ) : <EmptyState title='No clients match.' />)}
            {!loadError && rows.length > 0 && (<>
            <Paper variant='outlined' sx={{ maxHeight: '70vh', overflow: 'auto' }}>
               <Table size='small' stickyHeader>
                  <TableHead>
                     <TableRow>
                        <TableCell padding='checkbox'>
                           <Checkbox
                              indeterminate={someOnPageSelected && !allOnPageSelected}
                              checked={allOnPageSelected}
                              onChange={togglePage}
                              disabled={loading || !!error || running || rows.length === 0}
                           />
                        </TableCell>
                        {['customer_id', 'display_name', 'last_audit_at', 'last_audit_balance', 'last_app_invoice_total', 'last_balance_difference'].map(field => {
                           const isRight = field === 'last_audit_balance' || field === 'last_app_invoice_total' || field === 'last_balance_difference';
                           const isActive = sort === field;
                           return (
                              <TableCell key={field} align={isRight ? 'right' : 'left'} sortDirection={isActive ? direction : false}>
                                 <TableSortLabel
                                    active={isActive}
                                    direction={isActive ? direction : 'asc'}
                                    onClick={() => handleSort(field)}
                                 >
                                    {SORTABLE_COLUMNS[field]}
                                 </TableSortLabel>
                              </TableCell>
                           );
                        })}
                        <TableCell align='right'>Actions</TableCell>
                     </TableRow>
                  </TableHead>
                  <TableBody>
                     {rows.map(r => (
                           <TableRow key={r.customer_id} hover>
                              <TableCell padding='checkbox'>
                                 <Checkbox disabled={running} checked={selected.has(r.customer_id)} onChange={() => toggleRow(r.customer_id)} />
                              </TableCell>
                              <TableCell>{r.customer_id}</TableCell>
                              <TableCell>
                                 <Typography variant='body2'>{r.display_name}</Typography>
                                 {r.business_name && r.business_name !== r.display_name && (
                                    <Typography variant='caption' color='text.secondary'>{r.business_name}</Typography>
                                 )}
                              </TableCell>
                              <TableCell>
                                 {r.last_audit_at ? (
                                    <Stack direction='row' spacing={1} alignItems='center'>
                                       <Tooltip describeChild title={fmtDateTime(r.last_audit_at)}>
                                          <Typography component='span' tabIndex={0} variant='body2'>{formatDate(r.last_audit_at)}</Typography>
                                       </Tooltip>
                                       <Button size='small' variant='text' onClick={() => setOpenAuditId(r.last_audit_id)}>
                                          View
                                       </Button>
                                    </Stack>
                                 ) : (
                                    <Chip size='small' label='Never audited' variant='outlined' />
                                 )}
                              </TableCell>
                              <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                 {r.last_audit_balance == null ? '—' : formatCurrency(r.last_audit_balance)}
                              </TableCell>
                              <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                 {r.last_app_invoice_total == null ? '—' : formatCurrency(r.last_app_invoice_total)}
                              </TableCell>
                              <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                 {r.last_balance_difference == null ? (
                                    '—'
                                 ) : (
                                    <Tooltip describeChild title='Audit balance − app balance'>
                                       {Math.abs(r.last_balance_difference) < 0.01 ? (
                                          <Chip size='small' tabIndex={0} label='Match' color='success' variant='outlined' />
                                       ) : (
                                          <Typography component='span' tabIndex={0} variant='body2' sx={{ color: 'error.main', fontWeight: 600 }}>
                                             {formatCurrency(r.last_balance_difference)}
                                          </Typography>
                                       )}
                                    </Tooltip>
                                 )}
                              </TableCell>
                              <TableCell align='right'>
                                 <Stack direction='row' spacing={1} justifyContent='flex-end'>
                                    <ExplainLink customerId={r.customer_id} entityId={entityId} />
                                    <Button
                                       size='small'
                                       variant='outlined'
                                       disabled={running}
                                       onClick={() => runSelected([r.customer_id])}
                                    >
                                       Audit
                                    </Button>
                                 </Stack>
                              </TableCell>
                           </TableRow>
                        ))}
                  </TableBody>
               </Table>
            </Paper>

            {/* Bottom bar — count · page jump · pagination · per-page selector */}
            <Stack direction='row' justifyContent='space-between' alignItems='center' flexWrap='wrap' gap={1}>
               {!loading && (
                  <StatTile title='Clients' value={pagination.totalCount?.toLocaleString('en-US') ?? '—'}
                     explanation='Number of clients matching the current filters across all pages.'
                     note={[search && `matching "${search}"`, filter && activeFilterLabel].filter(Boolean).join(' · ')} />
               )}

               <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
                  {/* Page jump */}
                  <Box
                     component='form'
                     onSubmit={handlePageJump}
                     sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
                  >
                     <Typography variant='caption' color='text.secondary' sx={{ whiteSpace: 'nowrap' }}>
                        Go to
                     </Typography>
                     <TextField
                        variant='outlined'
                        size='small'
                        type='number'
                        value={pageJumpInput}
                        onChange={e => setPageJumpInput(e.target.value)}
                        disabled={running}
                        inputProps={{
                           min: 1,
                           max: pagination.totalPages || 1,
                           style: { width: 44, textAlign: 'center', padding: '3px 6px' }
                        }}
                        sx={{ '& .MuiOutlinedInput-root': { height: 28 } }}
                     />
                     <Button
                        type='submit'
                        size='small'
                        variant='outlined'
                        disabled={running}
                        sx={{ minWidth: 'auto', px: 1, height: 28 }}
                     >
                        Go
                     </Button>
                  </Box>

                  <Pagination
                     count={pagination.totalPages || 1}
                     page={page}
                     onChange={(_e, v) => setPage(v)}
                     size='small'
                     disabled={running}
                  />

                  {/* Rows per page */}
                  <Stack direction='row' alignItems='center' spacing={0.5}>
                     <Typography variant='caption' color='text.secondary' sx={{ whiteSpace: 'nowrap' }}>
                        Per page
                     </Typography>
                     <Select
                        value={limit}
                        onChange={handleLimitChange}
                        size='small'
                        disabled={running}
                        sx={{ fontSize: '0.8125rem', '& .MuiSelect-select': { py: 0.5, pr: 3 } }}
                     >
                        {PAGE_SIZE_OPTIONS.map(n => (
                           <MenuItem key={n} value={n}>{n}</MenuItem>
                        ))}
                     </Select>
                  </Stack>
               </Stack>
            </Stack>
            </>)}
         </Stack>

         <Snackbar
            open={!!runResults}
            // A result that did not complete needs reading, so the message then stays until it is closed.
            autoHideDuration={runResults?.some(r => r.status !== 'completed') ? null : 8000}
            onClose={(_event, reason) => {
               if (reason === 'clickaway' && runResults?.some(r => r.status !== 'completed')) return;
               setRunResults(null);
            }}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
         >
            <Alert
               severity={runResults?.some(r => r.status !== 'completed') ? 'warning' : 'success'}
               onClose={() => setRunResults(null)}
               sx={{ minWidth: 280 }}
            >
               {runResults && (
                  <>
                     {runResults.filter(r => r.status === 'completed').length} of {runResults.length} audit(s) completed.
                     {runResults.length === 1 && runResults[0].audit_id && (
                        <Button
                           size='small'
                           onClick={() => setOpenAuditId(runResults[0].audit_id)}
                           sx={{ ml: 1 }}
                        >
                           View
                        </Button>
                     )}
                  </>
               )}
            </Alert>
         </Snackbar>

         <AuditDetailDialog
            auditId={openAuditId}
            open={!!openAuditId}
            onClose={() => setOpenAuditId(null)}
         />
      </Box>
   );
}
