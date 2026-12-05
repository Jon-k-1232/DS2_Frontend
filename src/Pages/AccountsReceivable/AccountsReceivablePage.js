import ReportHistoryFilter, { isSavedThroughTime } from '../../Components/Workspace/ReportHistoryFilter';
import { useEffect, useState, useContext, useCallback, useRef } from 'react';
import {
   Box,
   Stack,
   Typography,
   TextField,
   Button,
   Table,
   TableContainer,
   TableHead,
   TableBody,
   TableRow,
   TableCell,
   TableSortLabel,
   Paper,
   Pagination,
   Chip,
   CircularProgress,
   Alert,
   Select,
   Menu,
   MenuItem,
   Tooltip
} from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import CheckIcon from '@mui/icons-material/Check';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import { context } from '../../App';
import { fetchARAging, downloadARAgingCsv } from '../../Services/ApiCalls/AccountsReceivableCalls';
import LoadError from '../../Components/LoadError';
import { BusinessScopePicker, DetailRows, FilterToolbar, PageHeader, SectionSkeleton, StatTile, StatTileGroup, formatMoney } from '../../Components/Design';
import { formatDate } from '../../Components/Design/gridFormatters';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../Components/DataGrids/pageSizes';

const SEARCH_DEBOUNCE_MS = 300;

// Age bucket quick filters — one per column header so the chips and the
// table columns align 1:1.
const AGE_FILTERS = [
   { value: null, label: 'All ages' },
   { value: '30', label: '0–30 days' },
   { value: '60', label: '31–60 days' },
   { value: '90', label: '61–90 days' },
   { value: 'over_90', label: '> 90 days' },{value:'unknown',label:'Unknown age'}
];

const CLIENT_SORTS = [
   { field: 'display_name', label: 'Display name' },
   { field: 'customer_name', label: 'Client name' },
   { field: 'business_name', label: 'Client company' }
];

// (field key on the server, header label, alignment).  Every column except
// the Total-Owed/Last-Payment composite is sortable on the server.
const COLUMNS = [
   { field: 'billing_entity_name', label: 'Billing business', align: 'left' },
   { field: 'display_name', label: 'Client', align: 'left' },
   { field: 'bucket_0_30', label: '0–30 days', align: 'right' },
   { field: 'bucket_31_60', label: '31–60 days', align: 'right' },
   { field: 'bucket_61_90', label: '61–90 days', align: 'right' },
   { field: 'bucket_over_90', label: '> 90 days', align: 'right' },
   { field:'bucket_unknown',label:'Unknown age',align:'right' },
   {field:'statement_credit',label:'Issued credit',align:'right'},
   { field:'unapplied_credit',label:'Held receipt credit',align:'right' },
   { field: 'oldest_days', label: 'Days old', align: 'right' },
   { field: 'total_outstanding', label: 'Balance / credit', align: 'right' },
   { field: 'last_payment_date', label: 'Last payment', align: 'left' },
   { field: 'has_work_since_last_payment', label: 'Work since payment', align: 'center' }
];

const AGE_BUCKETS = ['bucket_0_30', 'bucket_31_60', 'bucket_61_90', 'bucket_over_90', 'bucket_unknown'].map(field =>
   COLUMNS.find(col => col.field === field)
);

const bucketBreakdown = row => (
   <Stack spacing={1}>
      <DetailRows
         rows={[
            ...AGE_BUCKETS.map(({ field, label }) => [label, formatMoney(row[field])]),
            ['Sum of age buckets', formatMoney(AGE_BUCKETS.reduce((sum, { field }) => sum + Number(row[field] || 0), 0))]
         ]}
      />
      <Typography variant='caption'>Issued credit and held receipt credit have their own columns and are not age buckets.</Typography>
   </Stack>
);

// The last payment date is a calendar day, so it shows as that day in every time zone.
const fmtDate = v => formatDate(v, { calendarDate: true });

const bucketCell = amount => {
   if (!amount || Math.abs(Number(amount)) < 0.005) {
      return (
         <Typography variant='body2' color='text.disabled' sx={{ fontVariantNumeric: 'tabular-nums' }}>
            —
         </Typography>
      );
   }
   return (
      <Typography variant='body2' sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>
         {formatMoney(amount)}
      </Typography>
   );
};

export default function AccountsReceivablePage() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [asOf,setAsOf]=useState(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
   // The field's text, and the last complete timestamp (or blank) actually used for the list and export:
   // a half-typed value must not send a request per keystroke.
   const [recordedThroughInput,setRecordedThroughInput]=useState('');
   const [recordedThrough,setRecordedThrough]=useState('');
   const recordedThroughInvalid=recordedThroughInput.trim()!=='' && !isSavedThroughTime(recordedThroughInput);
   const handleRecordedThrough=value=>{
      setRecordedThroughInput(value);
      const next=value.trim();
      if(next!=='' && !isSavedThroughTime(next))return;
      if(next!==recordedThrough){setRecordedThrough(next);setPage(1);}
   };
   const [search, setSearch] = useState('');
   const [searchInput, setSearchInput] = useState('');
   const [page, setPage] = useState(1);
   const [limit, setLimit] = useState(DEFAULT_PAGE_SIZE);
   const [filter, setFilter] = useState(null);
   const [sort, setSort] = useState(null);
   const [direction, setDirection] = useState('desc');
   const [clientSortAnchor, setClientSortAnchor] = useState(null);
   const clientSort = CLIENT_SORTS.find(option => option.field === sort);
   const [rows, setRows] = useState([]);
   const [pagination, setPagination] = useState({ totalPages: 1, totalItems: 0 });
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null); // export failures
   // A failed read replaces the table, totals and pages: no earlier selection's balances stay on screen.
   const [loadError, setLoadError] = useState(null);
   const [exporting, setExporting] = useState(false);
   const requestRevision = useRef(0);
   const cancelPending = useCallback(() => { requestRevision.current += 1; }, []);

   const load = useCallback(async () => {
      const revision = ++requestRevision.current;
      setLoading(true);
      setError(null);
      setLoadError(null);
      try {
         const data = await fetchARAging(
            accountID,
            userID,
            { page, limit, search, filter, sort, direction, entityId,asOf,recordedThrough },
            token
         );
         if (revision !== requestRevision.current) return;
         if (!data?.arAging) throw new Error(data?.message || 'Failed to load accounts receivable.');
         setRows(data.arAging.customers || []);
         setPagination(data.arAging.pagination || { totalPages: 1, totalItems: 0 });
      } catch (e) {
         if (revision !== requestRevision.current) return;
         setRows([]);
         setPagination({ totalPages: 1, totalItems: 0 });
         setLoadError(e.response?.data?.message || e.message || 'Failed to load accounts receivable.');
      } finally {
         if (revision === requestRevision.current) setLoading(false);
      }
   }, [accountID, userID, token, page, limit, search, filter, sort, direction, entityId,asOf,recordedThrough]);

   useEffect(() => {
      load();
      return cancelPending;
   }, [load, cancelPending]);

   // Typing searches after a pause; Enter searches at once.
   useEffect(() => {
      const next = searchInput.trim();
      if (next === search) return undefined;
      const timer = setTimeout(() => {
         setPage(1);
         setSearch(next);
      }, SEARCH_DEBOUNCE_MS);
      return () => clearTimeout(timer);
   }, [searchInput, search]);

   const handleSearchKeyDown = e => {
      // Enter that only confirms an input-method composition is not a search.
      if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
      e.preventDefault();
      setPage(1);
      setSearch(e.target.value.trim());
   };

   // Until the typed text is applied, an export would still use the previous search.
   const searchPending = searchInput.trim() !== search;

   const handleClearSearch = () => {
      setSearch('');
      setSearchInput('');
      setPage(1);
   };

   const handleLimitChange = e => {
      setLimit(Number(e.target.value));
      setPage(1);
   };

   const handleFilterChange = next => {
      // Toggle: clicking an active chip clears it.
      setFilter(prev => (prev === next ? null : next));
      setPage(1);
   };

   // Sort cycle on header click: not-sorted → desc → asc → not-sorted (default).
   // Numbers default to descending because that's the more useful "biggest first".
   const handleSort = field => {
      setPage(1);
      if (sort !== field) {
         setSort(field);
         setDirection('desc');
      } else if (direction === 'desc') {
         setDirection('asc');
      } else {
         setSort(null);
         setDirection('desc');
      }
   };

   const handleExport = async () => {
      setExporting(true);
      setError(null);
      try {
         await downloadARAgingCsv(accountID, userID, { search, filter, sort, direction, entityId,asOf,recordedThrough }, token);
      } catch (e) {
         setError(e.response?.data?.message || e.message || 'Failed to export AR aging.');
      } finally {
         setExporting(false);
      }
   };

   // Totals row across the currently loaded page
   const pageTotals = rows.reduce(
      (acc, r) => ({
         bucket_0_30: acc.bucket_0_30 + Number(r.bucket_0_30 || 0),
         bucket_31_60: acc.bucket_31_60 + Number(r.bucket_31_60 || 0),
         bucket_61_90: acc.bucket_61_90 + Number(r.bucket_61_90 || 0),
         bucket_over_90: acc.bucket_over_90 + Number(r.bucket_over_90 || 0),
         bucket_unknown: acc.bucket_unknown + Number(r.bucket_unknown || 0),
         statement_credit: acc.statement_credit + Number(r.statement_credit || 0),
         unapplied_credit: acc.unapplied_credit + Number(r.unapplied_credit || 0),
         total: acc.total + Number(r.total_outstanding || 0)
      }),
      { bucket_0_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_over_90: 0, bucket_unknown: 0, statement_credit: 0, unapplied_credit: 0, total: 0 }
   );

   // The tiles add up the loaded rows, so with more pages they cover only the page shown.
   const pageOnly = pagination.totalPages > 1 || pagination.totalItems > rows.length;
   const totalsNote = pageOnly ? 'This page only' : 'All matching balances';
   // With more pages the titles say so, so a page total is not read as the whole receivable.
   const tileTitle = (title, pageTitle) => (pageOnly ? pageTitle : title);
   const explainTotal = what =>
      `${what} ${pageOnly ? 'Totals are for the page shown; other pages are not included.' : 'Covers every balance matching the current filters.'}`;

   // With one business selected its column would repeat the same name on every row.
   const showBusiness = !entityId;
   const columns = showBusiness ? COLUMNS : COLUMNS.filter(col => col.field !== 'billing_entity_name');

   return (
      <Box>
         <PageHeader
            title='Accounts receivable'
            businessPicker={
               <BusinessScopePicker label='Billing business' value={entityId} all onChange={value=>{setEntityId(value);setPage(1);}} />
            }
         />
         <Stack spacing={2}>
            <Typography variant='caption' color='text.secondary'>
               Balances are kept separately for each business. Ages follow the original debt dates through every statement rollover. Held receipt credit is separate from billed balances. Legacy estimates and unknown ages are identified.
            </Typography>

            {!loadError && (loading ? <SectionSkeleton tiles={6} rows={0} label='Loading totals' /> : (
               <StatTileGroup>
                  <StatTile hero title={tileTitle('Total outstanding', 'Total on this page')} value={formatMoney(pageTotals.total)} note={totalsNote}
                     explanation={explainTotal('Balance / credit amounts added together; credits reduce the total.')} />
                  <StatTile title={tileTitle('0–30 days', '0–30 days on this page')} value={formatMoney(pageTotals.bucket_0_30)} note={totalsNote}
                     explanation={explainTotal('Amounts aged 0 to 30 days.')} />
                  <StatTile title={tileTitle('31–60 days', '31–60 days on this page')} value={formatMoney(pageTotals.bucket_31_60)} note={totalsNote}
                     explanation={explainTotal('Amounts aged 31 to 60 days.')} />
                  <StatTile title={tileTitle('61–90 days', '61–90 days on this page')} value={formatMoney(pageTotals.bucket_61_90)} note={totalsNote}
                     explanation={explainTotal('Amounts aged 61 to 90 days.')} />
                  <StatTile title={tileTitle('> 90 days', '> 90 days on this page')} note={totalsNote} explanation={explainTotal('Amounts aged more than 90 days.')}
                     value={
                        <Box component='span' sx={{ color: pageTotals.bucket_over_90 > 0 ? 'error.main' : 'text.primary' }}>
                           {formatMoney(pageTotals.bucket_over_90)}
                        </Box>
                     } />
                  <StatTile title='Clients with balance' value={pagination.totalItems ?? '—'} note='All pages'
                     explanation='Client-and-business rows matching the filters across all pages, including credit balances and rows that only hold receipt credit.' />
               </StatTileGroup>
            ))}

            <Paper variant='outlined' sx={{ borderRadius: 2 }}>
               <FilterToolbar>
                  <TextField
                     variant='outlined'
                     size='small'
                     label='Aging as of'
                     type='date'
                     InputLabelProps={{ shrink: true }}
                     value={asOf}
                     onChange={e=>{setAsOf(e.target.value);setPage(1);}}
                     sx={{ width: 180, maxWidth: '100%' }}
                  />
                  <Box sx={{ flex: '1 1 280px', display: 'flex', gap: 1 }}>
                     <TextField
                        variant='outlined'
                        size='small'
                        placeholder='Search by business name, client name, display name, or ID'
                        value={searchInput}
                        onChange={e => setSearchInput(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        fullWidth
                     />
                     {search && (
                        <Button variant='text' size='small' onClick={handleClearSearch}>
                           Clear
                        </Button>
                     )}
                  </Box>
                  <Button
                     variant='outlined'
                     size='small'
                     startIcon={exporting ? <CircularProgress size={16} color='inherit' /> : <FileDownloadIcon />}
                     disabled={exporting || loading || searchPending || !!error || !!loadError || rows.length === 0}
                     onClick={handleExport}
                     sx={{ ml: 'auto' }}
                  >
                     Export CSV
                  </Button>
                  <Stack direction='row' useFlexGap flexWrap='wrap' gap={1} sx={{ width: '100%' }}>
                     {AGE_FILTERS.map(opt => (
                        <Chip
                           key={String(opt.value)}
                           label={opt.label}
                           size='small'
                           clickable
                           color={filter === opt.value ? 'primary' : 'default'}
                           variant={filter === opt.value ? 'filled' : 'outlined'}
                           onClick={() => handleFilterChange(opt.value)}
                        />
                     ))}
                  </Stack>
                  <Box sx={{ width: '100%' }}>
                     <ReportHistoryFilter value={recordedThroughInput} onChange={handleRecordedThrough} error={recordedThroughInvalid?'Enter the full saved-through time with its time zone (for example, 2026-09-26T17:00:00Z). The list keeps its last applied cutoff until then.':null} />
                  </Box>
               </FilterToolbar>
            </Paper>

            {error && (
               <Alert severity='error' onClose={() => setError(null)}>
                  {error}
               </Alert>
            )}

            {loadError ? <LoadError message={`Accounts receivable could not be loaded. ${loadError}`} onRetry={load} /> : <>
            {/* The header sticks within this box, which also scrolls sideways. It stays clear of the top bar. */}
            <TableContainer component={Paper} variant='outlined' sx={{ maxHeight: 'max(320px, calc(100vh - 124px))' }}>
               <Table stickyHeader size='small' sx={{minWidth:1300,'& th':{whiteSpace:'nowrap',bgcolor:'background.paper'},'& td':{verticalAlign:'top'},[`& td:nth-of-type(n+${showBusiness ? 3 : 2})`]:{whiteSpace:'nowrap'}}}>
                  <TableHead>
                     <TableRow>
                        {columns.map(col => {
                           if (col.field === 'display_name') return (
                              <TableCell key={col.field} id='ar-col-display_name' sortDirection={clientSort ? direction : false}>
                                 <Button
                                    size='small'
                                    color='inherit'
                                    sx={{ textTransform: 'none' }}
                                    aria-haspopup='menu'
                                    aria-expanded={Boolean(clientSortAnchor)}
                                    title={clientSort ? `Sorted by ${clientSort.label} (${direction})` : 'Sort clients'}
                                    endIcon={clientSort ? undefined : <ArrowDropDownIcon />}
                                    onClick={event => setClientSortAnchor(event.currentTarget)}
                                 >
                                    Client{clientSort && ` · ${clientSort.label} ${direction === 'desc' ? '↓' : '↑'}`}
                                 </Button>
                                 <Menu anchorEl={clientSortAnchor} open={Boolean(clientSortAnchor)} onClose={() => setClientSortAnchor(null)}
                                    MenuListProps={{ 'aria-label': 'Sort clients by' }}>
                                    {CLIENT_SORTS.map(({ field, label }) => (
                                       <MenuItem key={field} selected={sort === field} onClick={() => {
                                          setClientSortAnchor(null);
                                          handleSort(field);
                                       }}>
                                          {label}{sort === field && (direction === 'desc' ? ' ↓' : ' ↑')}
                                       </MenuItem>
                                    ))}
                                 </Menu>
                              </TableCell>
                           );
                           const isActive = sort === col.field;
                           return (
                              <TableCell
                                 key={col.field}
                                 id={`ar-col-${col.field}`}
                                 align={col.align}
                                 sortDirection={isActive ? direction : false}
                              >
                                 <TableSortLabel
                                    active={isActive}
                                    direction={isActive ? direction : 'desc'}
                                    onClick={() => handleSort(col.field)}
                                 >
                                    {col.label}
                                 </TableSortLabel>
                              </TableCell>
                           );
                        })}
                     </TableRow>
                  </TableHead>
                  <TableBody>
                     {loading && (
                        <TableRow>
                           <TableCell colSpan={columns.length} align='center' sx={{ py: 4 }}>
                              <CircularProgress size={24} />
                           </TableCell>
                        </TableRow>
                     )}
                     {!loading && rows.length === 0 && (
                        <TableRow>
                           <TableCell colSpan={columns.length} align='center' sx={{ py: 4, color: 'text.secondary' }}>
                              No balances match these filters. Try another business, date or search.
                           </TableCell>
                        </TableRow>
                     )}
                     {!loading &&
                        rows.map(r => (
                           <TableRow key={r.entity_key || r.customer_id} hover>
                              {showBusiness && <TableCell>{r.billing_entity_name || 'Business name unavailable'}</TableCell>}
                              <TableCell headers='ar-col-display_name'>
                                 {r.display_name || '—'}
                                 {r.business_name && r.business_name !== r.display_name && (
                                    <Typography variant='caption' display='block' color='text.secondary'>{r.business_name}</Typography>
                                 )}
                                 {r.reconstructed && <Tooltip title='Some balances were estimated from historical records. Amounts stay in their supported age bucket; only amounts without a reliable date appear under Unknown age.'><Chip label='Estimated' aria-label='Estimated from historical records' size='small' variant='outlined' sx={{display:'block',width:'fit-content',mt:0.5}}/></Tooltip>}
                              </TableCell>
                              <TableCell headers='ar-col-bucket_0_30' align='right'>{bucketCell(r.bucket_0_30)}</TableCell>
                              <TableCell headers='ar-col-bucket_31_60' align='right'>{bucketCell(r.bucket_31_60)}</TableCell>
                              <TableCell headers='ar-col-bucket_61_90' align='right'>{bucketCell(r.bucket_61_90)}</TableCell>
                              <TableCell headers='ar-col-bucket_over_90' align='right'>
                                 {Math.abs(r.bucket_over_90) > 0.005 ? (
                                    <Typography
                                       variant='body2'
                                       sx={{
                                          fontVariantNumeric: 'tabular-nums',
                                          fontWeight: 600,
                                          color: r.total_outstanding < 0 ? 'info.main' : 'error.main'
                                       }}
                                    >
                                       {formatMoney(r.bucket_over_90)}
                                    </Typography>
                                 ) : (
                                    <Typography variant='body2' color='text.disabled'>
                                       —
                                    </Typography>
                                 )}
                              </TableCell>
                              <TableCell headers='ar-col-bucket_unknown' align='right'>{bucketCell(r.bucket_unknown)}</TableCell>
                              <TableCell align='right'>{bucketCell(r.statement_credit)}</TableCell>
                              <TableCell align='right'>{bucketCell(r.unapplied_credit)}</TableCell>
                              <TableCell align='right'>
                                 <Typography
                                    variant='body2'
                                    sx={{
                                       fontVariantNumeric: 'tabular-nums',
                                       color: r.total_outstanding < 0 ? 'info.main' : r.oldest_days > 90 ? 'error.main' : r.oldest_days > 60 ? 'warning.main' : 'text.primary'
                                    }}
                                 >
                                    {r.oldest_days ?? '—'}
                                 </Typography>
                              </TableCell>
                              <TableCell
                                 align='right'
                                 sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
                              >
                                 <Tooltip arrow describeChild title={bucketBreakdown(r)}>
                                    <Box component='span' tabIndex={0} sx={{ textDecoration: 'underline dotted', textUnderlineOffset: 3, cursor: 'help' }}>
                                       {formatMoney(r.total_outstanding)}
                                    </Box>
                                 </Tooltip>
                                 {r.total_outstanding < 0 && <Typography variant='caption' display='block' color='info.main'>Credit — no payment due</Typography>}
                              </TableCell>
                              <TableCell>
                                 <Stack spacing={0}>
                                    <Typography variant='body2'>{fmtDate(r.last_payment_date)}</Typography>
                                    {r.last_payment_amount != null && (
                                       <Typography variant='caption' color='text.secondary' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                                          {formatMoney(r.last_payment_amount)}
                                       </Typography>
                                    )}
                                 </Stack>
                              </TableCell>
                              <TableCell align='center'>
                                 {r.has_work_since_last_payment ? (
                                    <Tooltip title="Billable work is dated after the client's last payment date, or billable work exists and no payment is on file.">
                                       <CheckIcon sx={{ color: '#02ab55' }} fontSize='small' />
                                    </Tooltip>
                                 ) : (
                                    <Typography variant='body2' color='text.disabled'>
                                       —
                                    </Typography>
                                 )}
                              </TableCell>
                           </TableRow>
                        ))}
                     {!loading && rows.length > 0 && (
                        <TableRow sx={{ '& td': { borderTop: '2px solid', borderTopColor: 'divider', fontWeight: 700 } }}>
                           <TableCell colSpan={showBusiness ? 2 : 1}>Page totals</TableCell>
                           <TableCell headers='ar-col-bucket_0_30' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.bucket_0_30)}
                           </TableCell>
                           <TableCell headers='ar-col-bucket_31_60' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.bucket_31_60)}
                           </TableCell>
                           <TableCell headers='ar-col-bucket_61_90' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.bucket_61_90)}
                           </TableCell>
                           <TableCell headers='ar-col-bucket_over_90' align='right' sx={{ fontVariantNumeric: 'tabular-nums', color: pageTotals.bucket_over_90 > 0 ? 'error.main' : 'text.primary' }}>
                              {formatMoney(pageTotals.bucket_over_90)}
                           </TableCell>
                           <TableCell headers='ar-col-bucket_unknown' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.bucket_unknown)}
                           </TableCell>
                           <TableCell headers='ar-col-statement_credit' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.statement_credit)}
                           </TableCell>
                           <TableCell headers='ar-col-unapplied_credit' align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.unapplied_credit)}
                           </TableCell>
                           <TableCell />
                           <TableCell align='right' sx={{ fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(pageTotals.total)}
                           </TableCell>
                           <TableCell colSpan={2} />
                        </TableRow>
                     )}
                  </TableBody>
               </Table>
            </TableContainer>

            <Stack direction='row' justifyContent='space-between' alignItems='center' flexWrap='wrap' gap={1}>
               <Typography variant='caption' color='text.secondary'>
                  {!loading && <>
                     {pagination.totalItems} client{pagination.totalItems === 1 ? '' : 's'} with outstanding balance
                     {search ? ` matching "${search}"` : ''}
                     {filter ? ` · ${AGE_FILTERS.find(f => f.value === filter)?.label}` : ''}
                  </>}
               </Typography>
               <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
                  <Pagination
                     count={pagination.totalPages || 1}
                     page={page}
                     onChange={(_e, v) => setPage(v)}
                     size='small'
                  />
                  <Stack direction='row' alignItems='center' spacing={0.5}>
                     <Typography variant='caption' color='text.secondary' sx={{ whiteSpace: 'nowrap' }}>
                        Per page
                     </Typography>
                     <Select
                        value={limit}
                        onChange={handleLimitChange}
                        size='small'
                        sx={{ fontSize: '0.8125rem', '& .MuiSelect-select': { py: 0.5, pr: 3 } }}
                     >
                        {PAGE_SIZE_OPTIONS.map(n => (
                           <MenuItem key={n} value={n}>
                              {n}
                           </MenuItem>
                        ))}
                     </Select>
                  </Stack>
               </Stack>
            </Stack>
            </>}
         </Stack>
      </Box>
   );
}
