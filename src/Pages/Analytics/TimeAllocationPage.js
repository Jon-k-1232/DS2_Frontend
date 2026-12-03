import { formatMoney } from '../../Components/Design/gridFormatters';
import { SectionSkeleton, EmptyState } from '../../Components/Design/AsyncState';
import ReportingBasis from './ReportingBasis';
import { BusinessScopePicker, FilterToolbar, PageHeader, StatTile, StatTileGroup, formatQuantity, hoursColumn } from '../../Components/Design';
import React, { useState, useEffect, useContext, useMemo } from 'react';
import {
   Box,
   Stack,
   Typography,
   TextField,
   MenuItem,
   Button,
   Paper,
   Grid,
   Table,
   TableHead,
   TableRow,
   TableCell,
   TableBody,
   LinearProgress,
   Chip
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import { Alert } from '@mui/material';
import { context } from '../../App';
import { fetchTimeAllocation, downloadTimeAllocationCsv, downloadYearEndPacket } from '../../Services/ApiCalls/AnalyticsCalls';
import useExcludedCustomers from './useExcludedCustomers';
import LoadError from '../../Components/LoadError';
import DataGridTable from '../../Components/DataGrids/PaginationGrid';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Effort figures are exact: hours as the grids show them (so the categories
// visibly add up to the total) and labor cost in cents.
// labor_cost is null only when some of the row's cost is unknown.
const laborCost = v => (v == null ? 'Unknown' : formatMoney(v));
const share = v => (v == null ? '—' : `${v}%`);
// Per-row cost labels. A row can mix priced and unpriced work: labor_cost is
// then Unknown, but known_labor_cost still totals the priced part, which may
// itself include estimated cost.
const rowLaborCost = r => (r.labor_cost == null ? 'Unknown' : `${formatMoney(r.labor_cost)}${r.estimated_cost_count > 0 ? ' (estimated)' : ''}`);
const rowKnownCost = r => `${formatMoney(r.known_labor_cost)}${r.estimated_cost_count > 0 ? ' (incl. estimated)' : ''}`;
// Names are not unique: the contract keys staff by user_id and clients by
// customer_id. Shared names show the ID; a tracker name with no matched
// employee (user_id null) is labelled as such.
const nameCounts = (rows, nameField, idField) => rows.reduce((m, r) => (r[idField] == null ? m : m.set(r[nameField], (m.get(r[nameField]) || 0) + 1)), new Map());
const staffLabel = (r, counts) => (r.user_id == null ? `${r.staff} (unmatched tracker name)` : counts.get(r.staff) > 1 ? `${r.staff} (#${r.user_id})` : r.staff);
const clientLabel = (r, counts) => (r.customer_id != null && counts.get(r.customer) > 1 ? `${r.customer} (#${r.customer_id})` : r.customer);

const HoursBar = ({ value, max }) => (
   <LinearProgress variant='determinate' value={max > 0 ? Math.min(100, (value / max) * 100) : 0} sx={{ height: 8, borderRadius: 4, minWidth: 80 }} />
);

const ReportGrid = ({ rows, columns, getRowId }) => <DataGridTable tableData={{ rows, columns, totalCount: rows.length }} getRowId={getRowId} passedHeight='100%' useClientPagination renderExport={() => null} />;
// Sorts on the numeric field; the cell shows the row's cost label.
const amountColumn = (field, headerName, label, width = 170) => ({ field, headerName, width, type: 'number', align: 'right', headerAlign: 'right', renderCell: p => label(p.row) });
const measureHours = (field, headerName) => hoursColumn({ field, headerName, width: 130 });
const MEASURE_COLUMNS = [
   measureHours('hours', 'Total hours'),
   measureHours('billable_hours', 'Billable hours'),
   measureHours('nonbillable_hours', 'Non-billable hours'),
   measureHours('unposted_hours', 'Unposted hours'),
   { field: 'share_of_hours_pct', headerName: 'Share of hours', width: 130, type: 'number', valueFormatter: p => share(p.value) },
   amountColumn('labor_cost', 'Labor cost', rowLaborCost),
   amountColumn('known_labor_cost', 'Known labor cost', rowKnownCost),
   { field: 'cost_status', headerName: 'Cost basis', width: 120 }
];
const WORK_TYPE_COLUMNS = [{ field: 'work_type', headerName: 'Work type', minWidth: 240, flex: 1 }, ...MEASURE_COLUMNS];
const STAFF_COLUMNS = [
   { field: 'staff_label', headerName: 'Staff (includes inactive)', minWidth: 200, flex: 1 },
   { field: 'is_active', headerName: 'Active', width: 90, valueFormatter: p => (p.value == null ? '' : p.value ? 'Yes' : 'No') },
   ...MEASURE_COLUMNS
];
const CLIENT_COLUMNS = [{ field: 'customer_label', headerName: 'Client', minWidth: 220, flex: 1 }, ...MEASURE_COLUMNS];
// Display-only fields derived in the page (not from the contract): `staff_label`
// and `customer_label` (see staffLabel / clientLabel) and `period` (YYYY-MM,
// from year and month so the column sorts chronologically).
const MONTH_COLUMNS = [{ field: 'period', headerName: 'Month', width: 110, valueFormatter: p => (p.value ? `${MONTHS[Number(p.value.slice(5, 7)) - 1]} ${p.value.slice(0, 4)}` : '') }, ...MEASURE_COLUMNS];

const EffortGrid = ({ title, rows, columns, getRowId }) => (
   <Box role='region' aria-label={title}>
      <Typography variant='subtitle1' sx={{ mb: 1 }}>
         {title}
      </Typography>
      <Box sx={{ height: 320 }}>
         <ReportGrid rows={rows} columns={columns} getRowId={getRowId} />
      </Box>
   </Box>
);

/**
 * Effort: all tracked time (posted billable, posted non-billable and unposted
 * tracker work) and its labor cost at the rate captured with the work. It needs
 * no billing, so it serves businesses that never bill by time.
 * The summary is the page summary (directly under the page header); the
 * breakdowns sit in the report body below the filters.
 */
const EffortSummary = ({ effort }) => {
   const s = effort.summary || {};
   const definitions = effort.definitions || {};
   const estimated = s.estimated_cost_count > 0;
   const costHint = [
      estimated ? `${s.estimated_cost_count.toLocaleString()} estimated ${s.estimated_cost_count === 1 ? 'entry' : 'entries'} (${formatMoney(s.estimated_labor_cost)}) priced from a historical rate or quantity-only hours.` : '',
      s.unknown_cost_count > 0 ? `${s.unknown_cost_count.toLocaleString()} ${s.unknown_cost_count === 1 ? 'entry has' : 'entries have'} no known cost; the rest total ${formatMoney(s.known_labor_cost)}.` : ''
   ]
      .filter(Boolean)
      .join(' ');

   return (
      <Box role='region' aria-label='Effort summary'>
         <Typography variant='h6'>Effort and labor cost</Typography>
         <Typography variant='body2' color='text.secondary' sx={{ mb: 1 }}>
            Where staff time went and what it cost, whether or not it is billed.
         </Typography>
         <StatTileGroup>
            <StatTile title='Total hours' value={formatQuantity(s.hours)} explanation={definitions.hours}
               note={s.entries == null ? '' : `${s.entries.toLocaleString()} entries`} />
            <StatTile title='Billable hours' value={formatQuantity(s.billable_hours)} explanation='Posted hours classified as billable.' />
            <StatTile title='Non-billable hours' value={formatQuantity(s.nonbillable_hours)} explanation='Posted hours classified as non-billable.' />
            <StatTile title='Unposted hours' value={formatQuantity(s.unposted_hours)} explanation={definitions.unposted || 'Tracker hours that have not been posted.'} />
            <StatTile title='Labor cost' value={laborCost(s.labor_cost)} explanation={definitions.labor_cost}
               note={<>{estimated && <Chip component='span' size='small' color='warning' label='Estimated' sx={{ mr: 0.5 }} />}{costHint}</>} />
         </StatTileGroup>
         <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
            {`Billable ${formatQuantity(s.billable_hours)} + non-billable ${formatQuantity(s.nonbillable_hours)} + unposted ${formatQuantity(s.unposted_hours)} = ${formatQuantity(s.hours)} total hours`}
         </Typography>
         {s.unknown_cost_count > 0 && (
            <Alert severity='warning' sx={{ mt: 1 }}>
               Some work has no known cost rate, so total labor cost is unavailable. Known cost is shown where it exists.
            </Alert>
         )}
         {s.entries === 0 && (
            <Alert severity='info' sx={{ mt: 1 }}>
               No tracked time for this selection.
            </Alert>
         )}
      </Box>
   );
};

const EffortDetails = ({ effort }) => {
   const months = useMemo(() => (effort.byMonth || []).map(r => ({ ...r, period: `${r.year}-${String(r.month).padStart(2, '0')}` })), [effort.byMonth]);
   const staff = useMemo(() => {
      const rows = effort.byStaff || [];
      const counts = nameCounts(rows, 'staff', 'user_id');
      return rows.map(r => ({ ...r, staff_label: staffLabel(r, counts) }));
   }, [effort.byStaff]);
   // topClientsByHours is a slice of byClient, so byClient decides which names repeat.
   const [clients, topClients] = useMemo(() => {
      const all = effort.byClient || [];
      const top = effort.topClientsByHours || [];
      const counts = nameCounts(all.length ? all : top, 'customer', 'customer_id');
      const label = r => ({ ...r, customer_label: clientLabel(r, counts) });
      return [all.map(label), top.map(label)];
   }, [effort.byClient, effort.topClientsByHours]);

   return (
      <Stack spacing={2}>
         <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
               <Paper variant='outlined' sx={{ p: 2 }} role='region' aria-label='Top clients by hours'>
                  <Typography variant='subtitle1' sx={{ mb: 1 }}>
                     Top clients by hours
                  </Typography>
                  {topClients.length === 0 ? <EmptyState title='No records for this selection.' /> : <Table size='small'>
                     <TableHead>
                        <TableRow>
                           <TableCell>Client</TableCell>
                           <TableCell align='right'>Hours</TableCell>
                           <TableCell align='right'>Share</TableCell>
                           <TableCell align='right'>Labor cost</TableCell>
                           <TableCell align='right'>Known labor cost</TableCell>
                        </TableRow>
                     </TableHead>
                     <TableBody>
                        {topClients.map(r => (
                           <TableRow key={r.customer_id}>
                              <TableCell>{r.customer_label}</TableCell>
                              <TableCell align='right'>{formatQuantity(r.hours)}</TableCell>
                              <TableCell align='right'>{share(r.share_of_hours_pct)}</TableCell>
                              <TableCell align='right'>{rowLaborCost(r)}</TableCell>
                              <TableCell align='right'>{rowKnownCost(r)}</TableCell>
                           </TableRow>
                        ))}
                     </TableBody>
                  </Table>}
               </Paper>
            </Grid>
            <Grid item xs={12} md={6}>
               <Paper variant='outlined' sx={{ p: 2 }} role='region' aria-label='Top work types by labor cost'>
                  <Typography variant='subtitle1' sx={{ mb: 1 }}>
                     Top work types by labor cost
                  </Typography>
                  {!effort.topWorkTypesByCost?.length ? <EmptyState title='No work types for this selection.' /> : <Table size='small'>
                     <TableHead>
                        <TableRow>
                           <TableCell>Work type</TableCell>
                           <TableCell align='right'>Known labor cost</TableCell>
                           <TableCell align='right'>Labor cost</TableCell>
                           <TableCell>Cost basis</TableCell>
                           <TableCell align='right'>Hours</TableCell>
                        </TableRow>
                     </TableHead>
                     <TableBody>
                        {(effort.topWorkTypesByCost || []).map(r => (
                           <TableRow key={r.work_type}>
                              <TableCell>{r.work_type}</TableCell>
                              <TableCell align='right'>{rowKnownCost(r)}</TableCell>
                              <TableCell align='right'>{rowLaborCost(r)}</TableCell>
                              <TableCell>{r.cost_status}</TableCell>
                              <TableCell align='right'>{formatQuantity(r.hours)}</TableCell>
                           </TableRow>
                        ))}
                     </TableBody>
                  </Table>}
               </Paper>
            </Grid>
         </Grid>

         <EffortGrid title='Effort by work type' rows={effort.byWorkType || []} columns={WORK_TYPE_COLUMNS} getRowId={r => r.work_type} />
         <EffortGrid title='Effort by staff' rows={staff} columns={STAFF_COLUMNS} getRowId={r => (r.user_id == null ? `name:${r.staff}` : `id:${r.user_id}`)} />
         <EffortGrid title='Effort by client' rows={clients} columns={CLIENT_COLUMNS} getRowId={r => (r.customer_id == null ? 'unassigned' : r.customer_id)} />
         <EffortGrid title='Effort by month (includes unposted time)' rows={months} columns={MONTH_COLUMNS} getRowId={r => r.period} />
      </Stack>
   );
};

/**
 * Time Allocation — where the year's hours actually went: client work vs
 * administrative and everything else. Two lenses: finalized transactions
 * (what reached the ledger) and the raw tracker (everything logged, including
 * held/unprocessed rows).
 */
export default function TimeAllocationPage() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null);
   const [year, setYear] = useState(new Date().getFullYear() - 1);
   const [data, setData] = useState(null);
   // Report load failures are kept apart from export failures so only the former replace the report.
   const [loadError, setLoadError] = useState(null);
   const [attempt, setAttempt] = useState(0);
   const { ready, excludedIds, filter, exclusionsError } = useExcludedCustomers();

   useEffect(() => {
      let cancelled = false;
      const load = async () => {
         setLoading(true);
         setError(null);
         setLoadError(null);
         try {
            const res = await fetchTimeAllocation(accountID, userID, { year, exclude: excludedIds, entityId });
            if (cancelled) return;
            if (res?.timeAllocation) setData(res.timeAllocation);
            else setLoadError(res?.message || 'Unable to load time allocation.');
         } catch (err) {
            console.error('Error fetching time allocation:', err);
            if (!cancelled) setLoadError(err.response?.data?.message || err.message || 'Unable to load time allocation.');
         } finally {
            if (!cancelled) setLoading(false);
         }
      };
      if (accountID && userID && ready) load();
      return () => {
         cancelled = true;
      };
   }, [accountID, userID, year, ready, excludedIds, entityId, attempt]);

   // Always include the selected year so the controlled Select never holds a
   // value missing from its options.
   // effort.availableYears also counts years with only unposted or charged
   // tracker time, which matters for a business that never bills by time.
   const knownYears = [...new Set([...(data?.availableYears || []), ...(data?.effort?.availableYears || [])])];
   const yearOptions = knownYears.length
      ? knownYears.includes(year)
         ? knownYears.sort((a, b) => b - a)
         : [...knownYears, year].sort((a, b) => b - a)
      : [year];
   const maxDescHours = Math.max(1, ...(data?.byWorkDescription || []).map(r => r.hours));
   const maxMonthHours = Math.max(1, ...(data?.monthly || []).map(r => r.billable_hours + r.nonbillable_hours));
   const maxTrackerHours = Math.max(1, ...(data?.trackerByCategory || []).map(r => r.hours));
   // The report body below shows exactly when this is true (same exclusions, error and loading checks).
   const reportShown = !(!ready && exclusionsError) && !loadError && Boolean(data);
   const summaryTiles = reportShown && (
      <StatTileGroup>
         <StatTile title='Total hours' value={formatQuantity(data.summary.total_hours)} note={`${data.summary.entries.toLocaleString()} entries`}
            explanation='Billable and non-billable hours posted for the selected year.' />
         <StatTile title='Billable hours' value={formatQuantity(data.summary.billable_hours)} note={data.summary.billable_pct == null ? '' : `${data.summary.billable_pct}% of total`}
            explanation='Posted billable hours and their share of total posted hours.' />
         <StatTile title='Non-billable hours' value={formatQuantity(data.summary.nonbillable_hours)}
            explanation='Posted hours classified as non-billable.' />
         <StatTile title='Work entered value' value={formatMoney(data.summary.work_entered_value)}
            explanation='Value of work entered, including unissued work.' />
         <StatTile title='Net issued' value={formatMoney(data.summary.billed_amount)}
            explanation='Net issued amount based on statement and correction dates.' />
      </StatTileGroup>
   );

   return (
      <Stack spacing={2}>
         <PageHeader
            title='Time allocation'
            subtitle={`Where ${year}'s hours went — client work vs administrative and everything else.`}
            businessPicker={<BusinessScopePicker label='Billing business' all allowInactive value={entityId} onChange={setEntityId} />}
         />
         {/* The page summary sits directly under the header: the effort summary when effort is present (the posted tiles
             then stay under their own heading in the body), otherwise the posted tiles. */}
         {reportShown && (data.effort ? <EffortSummary effort={data.effort} /> : summaryTiles)}
         <FilterToolbar>
            {filter}
            <TextField select variant='outlined' size='small' label='Year' value={year} onChange={e => setYear(Number(e.target.value))} sx={{ width: 110 }}>
               {yearOptions.map(y => (
                  <MenuItem key={y} value={y}>
                     {y}
                  </MenuItem>
               ))}
            </TextField>
            <Button
               startIcon={<DownloadIcon />}
               variant='outlined'
               disabled={!ready}
               onClick={() => downloadTimeAllocationCsv(accountID, userID, { year, exclude: excludedIds, entityId }).catch(err => setError(err.message || 'CSV export failed.'))}
            >
               CSV
            </Button>
            <Button
               startIcon={<DownloadIcon />}
               variant='outlined'
               disabled={!ready}
               onClick={() => downloadYearEndPacket(accountID, userID, { year, exclude: excludedIds, entityId }).catch(err => setError(err.message || 'Packet export failed.'))}
            >
               Year-end packet
            </Button>
         </FilterToolbar>
         <ReportingBasis kind="time" />

         {error && <Alert severity='error' onClose={() => setError(null)}>{error}</Alert>}
         {exclusionsError}
         {loading && data && <LinearProgress aria-label='Refreshing time allocation' />}

         {!ready && exclusionsError ? null : loadError ? (
            <LoadError message={loadError} onRetry={() => setAttempt(n => n + 1)} />
         ) : !data ? (
            <SectionSkeleton label='Loading time allocation' />
         ) : (
            <>
               {data.effort && <EffortDetails effort={data.effort} />}
               {data.effort && (
                  <Stack spacing={2} role='region' aria-label='Posted work and billing'>
                     <Typography variant='h6'>Posted work and billing</Typography>
                     {summaryTiles}
                  </Stack>
               )}

               <Grid container spacing={2}>
                  <Grid item xs={12} md={7}>
                     <Paper variant='outlined' sx={{ p: 2 }}>
                        <Typography variant='subtitle1' sx={{ mb: 1 }}>
                           By work description
                        </Typography>
                        {data.byWorkDescription.length === 0 ? <EmptyState title='No records for this selection.' /> : <Table size='small'>
                           <TableHead>
                              <TableRow>
                                 <TableCell>Work</TableCell>
                                 <TableCell align='right'>Hours</TableCell>
                                 <TableCell sx={{ width: 120 }} />
                                 <TableCell align='right'>Net issued</TableCell>
                              </TableRow>
                           </TableHead>
                           <TableBody>
                              {data.byWorkDescription.map(r => (
                                 <TableRow key={r.work_description}>
                                    <TableCell>{r.work_description}</TableCell>
                                    <TableCell align='right'>{formatQuantity(r.hours)}</TableCell>
                                    <TableCell>
                                       <HoursBar value={r.hours} max={maxDescHours} />
                                    </TableCell>
                                    <TableCell align='right'>{formatMoney(r.billed_amount)}</TableCell>
                                 </TableRow>
                              ))}
                           </TableBody>
                        </Table>}
                     </Paper>
                  </Grid>

                  <Grid item xs={12} md={5}>
                     <Stack spacing={2}>
                        <Paper variant='outlined' sx={{ p: 2 }}>
                           <Typography variant='subtitle1' sx={{ mb: 1 }}>
                              By month
                           </Typography>
                           {data.monthly.length === 0 ? <EmptyState title='No records for this selection.' /> : <Table size='small'>
                              <TableBody>
                                 {data.monthly.map(r => (
                                    <TableRow key={r.month}>
                                       <TableCell sx={{ width: 48 }}>{MONTHS[r.month - 1]}</TableCell>
                                       <TableCell>
                                          <HoursBar value={r.billable_hours + r.nonbillable_hours} max={maxMonthHours} />
                                       </TableCell>
                                       <TableCell align='right'>{formatQuantity(r.billable_hours + r.nonbillable_hours)}</TableCell>
                                    </TableRow>
                                 ))}
                              </TableBody>
                           </Table>}
                        </Paper>
                     </Stack>
                  </Grid>

                  <Grid item xs={12} md={7}>
                     <Paper variant='outlined' sx={{ p: 2 }}>
                        <Typography variant='subtitle1'>Raw tracker by category</Typography>
                        <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mb: 1 }}>
                           Everything logged in the time tracker for {year}, including held/unprocessed rows — may differ from finalized transactions above.
                        </Typography>
                        {data.trackerByCategory.length === 0 ? <EmptyState title='No records for this selection.' /> : <Table size='small'>
                           <TableBody>
                              {data.trackerByCategory.map(r => (
                                 <TableRow key={r.category}>
                                    <TableCell>{r.category}</TableCell>
                                    <TableCell align='right'>{formatQuantity(r.hours)}</TableCell>
                                    <TableCell sx={{ width: 140 }}>
                                       <HoursBar value={r.hours} max={maxTrackerHours} />
                                    </TableCell>
                                 </TableRow>
                              ))}
                           </TableBody>
                        </Table>}
                     </Paper>
                  </Grid>

                  <Grid item xs={12} md={5}>
                     <Paper variant='outlined' sx={{ p: 2 }} role='region' aria-label='Posted top clients by hours'>
                        <Typography variant='subtitle1' sx={{ mb: 1 }}>
                           Top clients by hours
                        </Typography>
                        {data.byCustomer.length === 0 ? <EmptyState title='No records for this selection.' /> : <Table size='small'>
                           <TableBody>
                              {data.byCustomer.map(r => (
                                 <TableRow key={r.customer_id}>
                                    <TableCell>{r.customer} (#{r.customer_id})</TableCell>
                                    <TableCell align='right'>{formatQuantity(r.hours)}</TableCell>
                                    <TableCell align='right'>{formatMoney(r.billed_amount)}</TableCell>
                                 </TableRow>
                              ))}
                           </TableBody>
                        </Table>}
                     </Paper>
                  </Grid>
               </Grid>
            </>
         )}
      </Stack>
   );
}
