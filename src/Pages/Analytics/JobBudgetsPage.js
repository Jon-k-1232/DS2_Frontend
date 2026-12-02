import ReportHistoryFilter from '../../Components/Workspace/ReportHistoryFilter';
import ReportingBasis from './ReportingBasis';
import { BusinessScopePicker, FilterToolbar, PageHeader, StatTile, StatTileGroup } from '../../Components/Design';
import React, { useState, useEffect, useContext, useMemo } from 'react';
import {
   Box,
   Stack,
   Typography,
   TextField,
   Paper,
   Chip,
   Tooltip,
   LinearProgress,
   CircularProgress
} from '@mui/material';
import LoadError from '../../Components/LoadError';
import { DataGrid } from '@mui/x-data-grid';
import { context } from '../../App';
import { fetchJobBudgets } from '../../Services/ApiCalls/AnalyticsCalls';
import useExcludedCustomers from './useExcludedCustomers';

const fmtMoney = v => (v == null ? '—' : `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const fmtPct = v => (v == null ? '—' : `${Number(v).toFixed(0)}%`);

const consumedColor = pct => {
   if (pct == null) return 'primary';
   if (pct > 100) return 'error';
   if (pct > 80) return 'warning';
   return 'primary';
};

/**
 * Job Budgets — budget vs actual for jobs with an agreed amount. Budget is
 * the job's agreed_job_amount; actual is what's been billed/logged against
 * the job, so consumed % shows how much of the agreed fee has been used up.
 */
export default function JobBudgetsPage() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [asOf,setAsOf]=useState(new Date().toLocaleDateString('en-CA',{timeZone:'America/Phoenix'}));
   const [recordedThrough,setRecordedThrough]=useState('');
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null);
   const [data, setData] = useState([]);
   const [search, setSearch] = useState('');
   const [openOnly, setOpenOnly] = useState(true);
   const [attempt, setAttempt] = useState(0);
   const { ready, excludedIds, filter, exclusionsError } = useExcludedCustomers();

   useEffect(() => {
      let cancelled = false;
      const load = async () => {
         setLoading(true);
         setData([]);
         setError(null);
         try {
            const res = await fetchJobBudgets(accountID, userID, { exclude: excludedIds, entityId, asOf, recordedThrough });
            if (cancelled) return;
            if (res?.jobBudgets) setData(res.jobBudgets);
            else setError(res?.message || 'Unable to load job budgets.');
         } catch (err) {
            console.error('Error fetching job budgets:', err);
            if (!cancelled) setError(err.response?.data?.message || err.message || 'Unable to load job budgets.');
         } finally {
            if (!cancelled) setLoading(false);
         }
      };
      if (accountID && userID && ready) load();
      return () => {
         cancelled = true;
      };
   }, [accountID, userID, ready, excludedIds, entityId, asOf, recordedThrough, attempt]);

   const rows = useMemo(() => {
      const term = search.trim().toLowerCase();
      return data
         .filter(
            j =>
               (!openOnly || !j.is_complete) &&
               (!term || j.customer_name.toLowerCase().includes(term) || j.job_description.toLowerCase().includes(term))
         )
         .map(j => ({ id: j.customer_job_id, ...j }));
   }, [data, search, openOnly]);

   const totals = useMemo(
      () => ({
         budget: rows.reduce((sum, r) => sum + Number(r.budget || 0), 0),
         actual: rows.reduce((sum, r) => sum + Number(r.actual || 0), 0),
         overBudget: rows.filter(r => r.consumed_pct != null && r.consumed_pct > 100).length
      }),
      [rows]
   );

   const columns = useMemo(
      () => [
         { field: 'customer_name', headerName: 'Client', flex: 1, minWidth: 180 },
         { field: 'job_description', headerName: 'Job', flex: 1, minWidth: 180 },
         {
            field: 'budget',
            headerName: 'Budget',
            width: 120,
            type: 'number',
            valueFormatter: params => fmtMoney(params.value)
         },
         {
            field: 'actual',
            headerName: 'Work entered',
            width: 120,
            type: 'number',
            valueFormatter: params => fmtMoney(params.value)
         },
         {
            field: 'remaining',
            headerName: 'Remaining',
            width: 130,
            type: 'number',
            renderCell: params => (
               <Tooltip describeChild title='Budget − actual billable work entered.'>
                  <Box component='span' tabIndex={params.tabIndex} sx={{ color: params.value < 0 ? 'error.main' : 'inherit' }}>
                     {fmtMoney(params.value)}
                  </Box>
               </Tooltip>
            )
         },
         {
            field: 'consumed_pct',
            headerName: 'Consumed',
            width: 170,
            type: 'number',
            renderCell: params => (
               <Stack direction='row' spacing={1} alignItems='center' sx={{ width: '100%' }}>
                  <LinearProgress
                     variant='determinate'
                     value={Math.min(100, params.value || 0)}
                     color={consumedColor(params.value)}
                     sx={{ flex: 1, height: 8, borderRadius: 4 }}
                  />
                  <Typography variant='caption' sx={{ minWidth: 36, textAlign: 'right' }}>
                     {fmtPct(params.value)}
                  </Typography>
               </Stack>
            )
         },
         {
            field: 'is_complete',
            headerName: 'Status',
            width: 100,
            valueFormatter: params => (params.value ? 'Complete' : 'Open')
         }
      ],
      []
   );

   return (
      <Stack spacing={2}>
         <PageHeader
            title='Job Budgets'
            subtitle='Agreed job budgets compared with billable work entered. Set the agreed amount on a job to include it here.'
            businessPicker={<BusinessScopePicker label='Billing business' all allowInactive value={entityId} onChange={setEntityId} />}
         />
         {/* The tiles show exactly when the grid below does. */}
         {!(!ready && exclusionsError) && !loading && !error && data.length > 0 && (
            <StatTileGroup>
               <StatTile title='Jobs Tracked' value={rows.length.toLocaleString()}
                  explanation='Number of jobs matching the current filters.' />
               <StatTile title='Total Budget' value={fmtMoney(totals.budget)}
                  explanation='Sum of the agreed budgets for the jobs shown.' />
               <StatTile title='Billable work entered' value={fmtMoney(totals.actual)}
                  explanation='Billable work entered against the jobs shown, including unissued work.' />
               <StatTile title='Over Budget' value={totals.overBudget.toLocaleString()} note='Jobs past 100% consumed'
                  explanation='Number of jobs where billable work entered exceeds the agreed budget.' />
            </StatTileGroup>
         )}
         <FilterToolbar>
            <TextField variant='outlined' size='small' type='date' label='As of' value={asOf} onChange={e => setAsOf(e.target.value)} InputLabelProps={{ shrink: true }} />
            <ReportHistoryFilter value={recordedThrough} onChange={setRecordedThrough} />
            {filter}
            <TextField variant='outlined' size='small' label='Search client or job' value={search} onChange={e => setSearch(e.target.value)} sx={{ width: 220 }} />
            <Chip
               label={openOnly ? 'Open jobs' : 'All jobs'}
               color={openOnly ? 'primary' : 'default'}
               onClick={() => setOpenOnly(v => !v)}
               variant={openOnly ? 'filled' : 'outlined'}
            />
         </FilterToolbar>
         <ReportingBasis kind="budgets" />

         {exclusionsError}

         {!ready && exclusionsError ? null : loading ? (
            <Stack alignItems='center' justifyContent='center' sx={{ height: 300 }}>
               <CircularProgress />
            </Stack>
         ) : error ? (
            <LoadError message={error} onRetry={() => setAttempt(n => n + 1)} />
         ) : data.length === 0 ? (
            <Paper variant='outlined' sx={{ p: 3 }}>
               <Typography variant='body2' color='text.secondary'>
                  No jobs have an agreed amount yet. Add an agreed job amount on a client job to start tracking budget vs actual.
               </Typography>
            </Paper>
         ) : (
            <Box sx={{ height: 640, width: '100%' }}>
               <DataGrid
                  rows={rows}
                  columns={columns}
                  density='compact'
                  disableRowSelectionOnClick
                  initialState={{ sorting: { sortModel: [{ field: 'consumed_pct', sort: 'desc' }] } }}
                  pageSizeOptions={[25, 50, 100]}
               />
            </Box>
         )}
      </Stack>
   );
}
