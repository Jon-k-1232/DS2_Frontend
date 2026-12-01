import ReportHistoryFilter from '../../Components/Workspace/ReportHistoryFilter';
import ReportingBasis from './ReportingBasis';
import { BusinessScopePicker, FilterToolbar, PageHeader, StatTile, StatTileGroup, dateColumn } from '../../Components/Design';
import React, { useState, useEffect, useContext, useMemo } from 'react';
import { Box, Stack, TextField, Chip, CircularProgress } from '@mui/material';
import LoadError from '../../Components/LoadError';
import { DataGrid } from '@mui/x-data-grid';
import { context } from '../../App';
import { fetchWipAging } from '../../Services/ApiCalls/AnalyticsCalls';
import useExcludedCustomers from './useExcludedCustomers';

const fmtMoney = v => (v == null ? '—' : `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const fmtHours = v => (v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }));

/**
 * WIP / Unbilled Aging — billable work that was performed but never made it
 * onto an invoice, aged from the transaction date into 0-30 / 31-60 / 61-90 /
 * >90 day buckets.
 */
export default function WipAgingPage() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [asOf,setAsOf]=useState(new Date().toLocaleDateString('en-CA',{timeZone:'America/Phoenix'}));
   const [recordedThrough,setRecordedThrough]=useState('');
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null);
   const [data, setData] = useState(null);
   const [search, setSearch] = useState('');
   const [activeOnly, setActiveOnly] = useState(true);
   const [attempt, setAttempt] = useState(0);
   const { ready, excludedIds, filter, exclusionsError } = useExcludedCustomers();

   useEffect(() => {
      let cancelled = false;
      const load = async () => {
         setLoading(true);
         setData(null);
         setError(null);
         try {
            const res = await fetchWipAging(accountID, userID, { exclude: excludedIds, entityId, asOf, recordedThrough });
            if (cancelled) return;
            if (res?.wipAging) setData(res.wipAging);
            else setError(res?.message || 'Unable to load WIP aging.');
         } catch (err) {
            console.error('Error fetching WIP aging:', err);
            if (!cancelled) setError(err.response?.data?.message || err.message || 'Unable to load WIP aging.');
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
      if (!data) return [];
      const term = search.trim().toLowerCase();
      return data
         .filter(r => (!activeOnly || r.is_active) && (!term || r.display_name.toLowerCase().includes(term)))
         .map(r => ({ id: r.customer_id, ...r }));
   }, [data, search, activeOnly]);

   const summary = useMemo(
      () =>
         rows.reduce(
            (acc, r) => ({
               unbilled: acc.unbilled + (r.unbilled_amount || 0),
               hours: acc.hours + (r.unbilled_hours || 0),
               over90: acc.over90 + (r.bucket_over_90 || 0)
            }),
            { unbilled: 0, hours: 0, over90: 0 }
         ),
      [rows]
   );

   const columns = useMemo(() => {
      const moneyCol = (field, headerName, width = 110) => ({
         field,
         headerName,
         width,
         type: 'number',
         valueFormatter: params => fmtMoney(params.value)
      });
      return [
         { field: 'display_name', headerName: 'Client', flex: 1, minWidth: 220 },
         moneyCol('unbilled_amount', 'Unbilled $', 130),
         moneyCol('held_amount', 'Held work $', 130),
         {
            field: 'unbilled_hours',
            headerName: 'Hours',
            width: 90,
            type: 'number',
            valueFormatter: params => fmtHours(params.value)
         },
         { field: 'entries', headerName: 'Entries', width: 90, type: 'number' },
         dateColumn({ field: 'oldest_date', headerName: 'Oldest', width: 120, calendarDate: true }),
         {
            field: 'days_old',
            headerName: 'Days Old',
            width: 100,
            type: 'number',
            valueFormatter: params => (params.value == null ? '—' : params.value)
         },
         moneyCol('bucket_0_30', '0-30'),
         moneyCol('bucket_31_60', '31-60'),
         moneyCol('bucket_61_90', '61-90'),
         moneyCol('bucket_over_90', '>90')
      ];
   }, []);

   return (
      <Stack spacing={2}>
         <PageHeader
            title='WIP / Unbilled Aging'
            subtitle='Billable work performed but not yet invoiced, aged from the transaction date.'
            businessPicker={<BusinessScopePicker all allowInactive value={entityId} onChange={setEntityId} />}
         />
         <FilterToolbar>
            <TextField size='small' type='date' label='As of' value={asOf} onChange={e => setAsOf(e.target.value)} InputLabelProps={{ shrink: true }} />
            <ReportHistoryFilter value={recordedThrough} onChange={setRecordedThrough} />
            {filter}
            <TextField size='small' label='Search client' value={search} onChange={e => setSearch(e.target.value)} sx={{ width: 200 }} />
            <Chip
               label={activeOnly ? 'Active clients' : 'All clients'}
               color={activeOnly ? 'primary' : 'default'}
               onClick={() => setActiveOnly(v => !v)}
               variant={activeOnly ? 'filled' : 'outlined'}
            />
         </FilterToolbar>
         <ReportingBasis kind="wip" />

         {exclusionsError}

         {!ready && exclusionsError ? null : loading ? (
            <Stack alignItems='center' justifyContent='center' sx={{ height: 300 }}>
               <CircularProgress />
            </Stack>
         ) : error ? (
            <LoadError message={error} onRetry={() => setAttempt(n => n + 1)} />
         ) : (
            <>
               <StatTileGroup>
                  <StatTile title='Total Unbilled' value={fmtMoney(summary.unbilled)}
                     explanation='Unbilled value across the clients shown.' />
                  <StatTile title='Total Hours' value={fmtHours(summary.hours)}
                     explanation='Unbilled hours across the clients shown.' />
                  <StatTile title='Clients' value={rows.length.toLocaleString('en-US')}
                     explanation='Number of clients shown in this report.' />
                  <StatTile title='Over 90 Days' value={fmtMoney(summary.over90)} note='Oldest unbilled work'
                     explanation='Unbilled value aged more than 90 days from the transaction date.' />
               </StatTileGroup>

               <Box sx={{ height: 640, width: '100%' }}>
                  <DataGrid
                     rows={rows}
                     columns={columns}
                     density='compact'
                     disableRowSelectionOnClick
                     initialState={{ sorting: { sortModel: [{ field: 'days_old', sort: 'desc' }] } }}
                     pageSizeOptions={[25, 50, 100]}
                  />
               </Box>
            </>
         )}
      </Stack>
   );
}
