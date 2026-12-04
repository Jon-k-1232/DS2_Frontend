import { shownAmount } from '../../utils/moneyInput';
import { gridLocaleText } from '../../Components/DataGrids/presentationColumns';
import { formatMoney, formatQuantity } from '../../Components/Design/gridFormatters';
import { EmptyState, SectionSkeleton } from '../../Components/Design/AsyncState';
import ReportingBasis from './ReportingBasis';
import { BusinessScopePicker, FilterToolbar, PageHeader, StatTile, StatTileGroup } from '../../Components/Design';
import React, { useState, useEffect, useContext, useMemo, useRef } from 'react';
import {
   Box,
   Stack,
   Typography,
   TextField,
   MenuItem,
   Button,
   Paper,
   Chip,
   Dialog,
   DialogTitle,
   DialogContent,
   DialogActions,
   Table,
   TableHead,
   TableRow,
   TableCell,
   TableBody,
   LinearProgress,
   Tooltip
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import { Alert, CircularProgress } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import { context } from '../../App';
import { fetchClientRates, downloadClientRatesCsv, saveRateAgreement } from '../../Services/ApiCalls/AnalyticsCalls';
import useExcludedCustomers from './useExcludedCustomers';
import ConfirmDialog from '../../Components/Dialogs/ConfirmDialog';
import LoadError from '../../Components/LoadError';

const fmtPct = v => (v == null ? '—' : `${v > 0 ? '+' : ''}${Number(v).toFixed(1)}%`);

/**
 * Client Rates — what each client was actually charged per hour, per year,
 * side by side with every other client. Effective rate = time billings ÷ time
 * hours, so it reflects realized pricing rather than book rates.
 */
export default function ClientRatesPage() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null);
   const [yearsBack, setYearsBack] = useState(6);
   const [data, setData] = useState(null);
   const [search, setSearch] = useState('');
   const [activeOnly, setActiveOnly] = useState(true);
   const [detailClient, setDetailClient] = useState(null);
   const [agreementYear, setAgreementYear] = useState(new Date().getFullYear());
   const [agreementRate, setAgreementRate] = useState('');
   const [savingAgreement, setSavingAgreement] = useState(false);
   const [pendingAgreement, setPendingAgreement] = useState(null);
   const [agreementError, setAgreementError] = useState(null);
   const savingFlight = useRef(false);
   const [loadError, setLoadError] = useState(null);

   const [reloadTick, setReloadTick] = useState(0);
   const { ready, excludedIds, filter, exclusionsError } = useExcludedCustomers();

   useEffect(() => {
      let cancelled = false;
      const load = async () => {
         setLoading(true);
         setError(null);
         setLoadError(null);
         try {
            const res = await fetchClientRates(accountID, userID, { yearsBack, exclude: excludedIds, entityId });
            if (cancelled) return;
            if (res?.clientRates) setData(res.clientRates);
            else setLoadError(res?.message || 'Unable to load client rates.');
         } catch (err) {
            console.error('Error fetching client rates:', err);
            if (!cancelled) setLoadError(err.response?.data?.message || err.message || 'Unable to load client rates.');
         } finally {
            if (!cancelled) setLoading(false);
         }
      };
      if (accountID && userID && ready) load();
      return () => {
         cancelled = true;
      };
   }, [accountID, userID, yearsBack, reloadTick, ready, excludedIds, entityId]);

   const years = useMemo(() => data?.years || [], [data]);
   const firm = data?.firm;

   const detailYears = years.filter(year => detailClient?.years[year]);
   const suggestionFormula = firm?.suggestion_formula;
   const marginDefinition = data?.definitions?.margin || 'Net issued for the cohort minus the cost of its labor. Margin is unavailable when labor cost is unknown.';

   const rows = useMemo(() => {
      if (!data) return [];
      const term = search.trim().toLowerCase();
      return data.clients
         .filter(c => (!activeOnly || c.is_active) && (!term || c.display_name.toLowerCase().includes(term)))
         .map(c => {
            const row = { id: c.customer_id, ...c };
            years.forEach(y => {
               row[`rate_${y}`] = c.years[y]?.effective_rate ?? null;
               row[`billed_${y}`] = c.years[y]?.total_billed ?? null;
            });
            const lastFullYear = data.firm?.last_full_year;
            row.agreed_rate_last = c.years[lastFullYear]?.agreed_rate ?? null;
            row.rate_variance_last = c.years[lastFullYear]?.rate_variance ?? null;
            row.margin_last = c.years[lastFullYear]?.margin ?? null;
            row.cost_basis = c.years[lastFullYear]?.cost_status || 'No issued cohort';
            return row;
         });
   }, [data, search, activeOnly, years]);

   const columns = useMemo(() => {
      const yearCols = years.map(y => ({
         field: `rate_${y}`,
         headerName: `${y} rate`,
         width: 110,
         type: 'number',
         valueFormatter: params => formatMoney(params.value),
         renderCell: params => {
            const hours = params.row.years[y]?.hours ?? 0;
            const rateText = hours > 0
               ? `, while the rate is the time portion of that year's issued statements divided by their ${hours} supporting hours.`
               : ". The rate is unavailable because that year's issued statements have no supporting hours.";
            return (
               <Tooltip title={`Billed ${formatMoney(params.row[`billed_${y}`])} is all net billing dated in the year${rateText}`}>
                  <span>{formatMoney(params.value)}</span>
               </Tooltip>
            );
         }
      }));
      return [
         { field: 'display_name', headerName: 'Client', flex: 1, minWidth: 220 },
         ...yearCols,
         {
            field: 'yoy_pct',
            headerName: 'YoY',
            width: 90,
            type: 'number',
            valueFormatter: params => fmtPct(params.value)
         },
         {
            field: 'agreed_rate_last',
            headerName: 'Agreed',
            width: 95,
            type: 'number',
            valueFormatter: params => formatMoney(params.value)
         },
         {
            field: 'rate_variance_last',
            headerName: 'Var',
            width: 85,
            type: 'number',
            renderCell: params => (
               <Tooltip describeChild title='Effective hourly rate minus the agreed hourly rate for the last full year.'>
                  <Box component='span' tabIndex={params.tabIndex} sx={{ color: params.value == null ? 'inherit' : params.value < 0 ? 'error.main' : 'success.main' }}>{formatMoney(params.value)}</Box>
               </Tooltip>
            )
         },
         {
            field: 'cost_basis', headerName:'Cost basis', width:140
         },
         {
            field: 'margin_last',
            headerName: 'Margin',
            width: 110,
            type: 'number',
            renderCell: params => (
               <Tooltip describeChild title={marginDefinition}>
                  <Box component='span' tabIndex={params.tabIndex} sx={{ color: params.value < 0 ? 'error.main' : 'inherit' }}>{formatMoney(params.value)}</Box>
               </Tooltip>
            )
         },
         {
            field: 'suggested_rate',
            headerName: `Suggested ${new Date().getFullYear()}`,
            width: 140,
            type: 'number',
            valueFormatter: params => formatMoney(params.value),
            renderCell: params => (
               <Tooltip describeChild title={suggestionFormula}>
                  <span tabIndex={params.tabIndex}>{formatMoney(params.value)}</span>
               </Tooltip>
            )
         }
      ];
   }, [years, marginDefinition, suggestionFormula]);

   const closeDetail = () => {
      setDetailClient(null);
      setAgreementError(null);
   };

   // The confirmation stays open (busy) until the request settles; a save error shows in the history dialog.
   const saveAgreement = async ({ customerId, year, agreedRate }) => {
      if (savingFlight.current) return;
      savingFlight.current = true;
      setSavingAgreement(true);
      setAgreementError(null);
      try {
         const res = await saveRateAgreement(accountID, userID, { customerId, year, agreedRate });
         if (res?.status !== 200) setAgreementError(res?.message || 'Unable to save the agreed rate.');
         else {
            closeDetail();
            setReloadTick(t => t + 1);
         }
      } catch (err) {
         setAgreementError(err.response?.data?.message || err.message || 'Unable to save the agreed rate.');
      } finally {
         savingFlight.current = false;
         setSavingAgreement(false);
         setPendingAgreement(null);
      }
   };

   return (
      <Stack spacing={2}>
         <PageHeader
            title='Client rates'
            subtitle='Issued cohort hourly rate per client and year. Work entered and estimated costs are shown separately.'
            businessPicker={<BusinessScopePicker label='Billing business' all allowInactive value={entityId} onChange={setEntityId} />}
         />
         {!loadError && firm && (
            <StatTileGroup>
               <StatTile title={`Firm median rate ${firm.last_full_year}`} value={formatMoney(firm.years?.[firm.last_full_year]?.median_rate)}
                  explanation='Median effective hourly rate across clients for the last full year.' />
               <StatTile title='Median YoY rate growth' value={fmtPct(firm.median_yoy_pct)}
                  explanation={['The median percentage change in effective rate for clients with a nonzero rate in both of the last two full years; 0% is shown when no client qualifies.', suggestionFormula && `Suggested rate = ${suggestionFormula}`].filter(Boolean).join(' ')}
                  note={suggestionFormula && `Suggested rate = ${suggestionFormula}`} />
            </StatTileGroup>
         )}
         <FilterToolbar>
            {filter}
            <TextField select variant='outlined' size='small' label='Years' value={yearsBack} onChange={e => setYearsBack(Number(e.target.value))} sx={{ width: 110 }}>
               {[3, 4, 5, 6, 8, 10].map(n => (
                  <MenuItem key={n} value={n}>
                     Last {n}
                  </MenuItem>
               ))}
            </TextField>
            <TextField variant='outlined' size='small' label='Search client' value={search} onChange={e => setSearch(e.target.value)} sx={{ width: 200 }} />
            <Chip
               label={activeOnly ? 'Active clients' : 'All clients'}
               color={activeOnly ? 'primary' : 'default'}
               onClick={() => setActiveOnly(v => !v)}
               variant={activeOnly ? 'filled' : 'outlined'}
            />
            <Button
               variant='outlined'
               startIcon={<DownloadIcon />}
               disabled={!ready}
               onClick={() => downloadClientRatesCsv(accountID, userID, { yearsBack, exclude: excludedIds, entityId }).catch(err => setError(err.message || 'CSV export failed.'))}
            >
               CSV
            </Button>
         </FilterToolbar>
         <ReportingBasis kind="rates" />

         {error && <Alert severity='error' onClose={() => setError(null)}>{error}</Alert>}
         {exclusionsError}
         {loading && data && <LinearProgress aria-label='Refreshing client rates' />}

         {!ready && exclusionsError ? null : loadError ? (
            <LoadError message={loadError} onRetry={() => setReloadTick(t => t + 1)} />
         ) : (
            <Box sx={{ height: 640, width: '100%' }}>
               {loading && !data ? (
                  <SectionSkeleton label='Loading client rates' />
               ) : (
                  <DataGrid
                     localeText={gridLocaleText()}
                     rows={rows}
                     columns={columns}
                     density='compact'
                     disableRowSelectionOnClick
                     onRowClick={params => setDetailClient(params.row)}
                     initialState={{ sorting: { sortModel: [{ field: `rate_${years[years.length - 2] ?? years[years.length - 1]}`, sort: 'desc' }] } }}
                     pageSizeOptions={[25, 50, 100]}
                  />
               )}
            </Box>
         )}

         <Dialog open={Boolean(detailClient)} onClose={closeDetail} maxWidth='md' fullWidth aria-labelledby='client-rate-history-title'>
            <DialogTitle id='client-rate-history-title'>{detailClient?.display_name} — billing history</DialogTitle>
            <DialogContent>
               {agreementError && <Alert severity='error' sx={{ mb: 2 }} onClose={() => setAgreementError(null)}>{agreementError}</Alert>}
               {!detailYears.length ? <EmptyState title='No billing history for this client.' /> : <Table size='small'>
                  <TableHead>
                     <TableRow>
                        <TableCell>Year</TableCell>
                        <TableCell align='right'>Hours</TableCell>
                        <TableCell align='right'>Time billed</TableCell>
                        <TableCell align='right'>Fixed charges</TableCell>
                        <TableCell align='right'>Net issued</TableCell><TableCell align='right'>Work entered</TableCell><TableCell>Cost basis</TableCell>
                        <TableCell align='right'>Write-offs</TableCell>
                        <TableCell align='right'>Realization</TableCell>
                        <TableCell align='right'>Rate</TableCell>
                        <TableCell align='right'>Agreed</TableCell>
                        <TableCell align='right'>Var</TableCell>
                        <TableCell align='right'>Margin</TableCell>
                        <TableCell align='right'>Firm %ile</TableCell>
                     </TableRow>
                  </TableHead>
                  <TableBody>
                     {detailYears.map(y => {
                              const r = detailClient.years[y];
                              return (
                                 <TableRow key={y}>
                                    <TableCell>{y}</TableCell>
                                    <TableCell align='right'>{formatQuantity(r.hours)}</TableCell>
                                    <TableCell align='right'>{formatMoney(r.time_billed)}</TableCell>
                                    <TableCell align='right'>{formatMoney(r.charges_billed)}</TableCell>
                                    <TableCell align='right'>{formatMoney(r.total_billed)}</TableCell><TableCell align='right'>{formatMoney(r.work_entered_value)}</TableCell><TableCell>{r.cost_status || 'unknown'} ({r.estimated_cost_count || 0} estimated / {r.unknown_cost_count || 0} unknown)</TableCell>
                                    <TableCell align='right'>{formatMoney(shownAmount(r.writeoffs))}</TableCell>
                                    <TableCell align='right'>{r.realization_pct == null ? '—' : `${r.realization_pct}%`}</TableCell>
                                    <TableCell align='right'>{formatMoney(r.effective_rate)}</TableCell>
                                    <TableCell align='right'>{formatMoney(r.agreed_rate)}</TableCell>
                                    <TableCell align='right' sx={{ color: r.rate_variance == null ? 'inherit' : r.rate_variance < 0 ? 'error.main' : 'success.main' }}>
                                       {formatMoney(r.rate_variance)}
                                    </TableCell>
                                    <TableCell align='right' sx={{ color: r.margin != null && r.margin < 0 ? 'error.main' : 'inherit' }}>{formatMoney(r.margin)}</TableCell>
                                    <TableCell align='right'>{r.firm_percentile == null ? '—' : `${r.firm_percentile}`}</TableCell>
                                 </TableRow>
                              );
                           })}
                  </TableBody>
               </Table>}
               <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 1 }}>
                  Realization = cohort net issued ÷ the same work’s standard value. Margin uses captured labor rates; estimated and unknown costs are identified. Firm %ile compares this client's issued rate against all
                  clients with ≥1 hour that year.
               </Typography>

               <Paper variant='outlined' sx={{ p: 1.5, mt: 2 }}>
                  <Typography variant='subtitle2' sx={{ mb: 1 }}>
                     Set agreed rate (engagement letter)
                  </Typography>
                  <Stack direction='row' spacing={1} alignItems='center'>
                     <TextField select variant='outlined' size='small' label='Year' value={agreementYear} onChange={e => setAgreementYear(Number(e.target.value))} sx={{ width: 100 }}>
                        {[...years].reverse().map(y => (
                           <MenuItem key={y} value={y}>
                              {y}
                           </MenuItem>
                        ))}
                     </TextField>
                     <TextField
                        variant='outlined'
                        size='small'
                        label='Agreed $/hr'
                        type='number'
                        value={agreementRate}
                        onChange={e => setAgreementRate(e.target.value)}
                        sx={{ width: 130 }}
                     />
                     <Typography variant='caption' color='text.secondary'>
                        Variance against this shows in the Agreed/Var columns.
                     </Typography>
                  </Stack>
               </Paper>
            </DialogContent>
            <DialogActions>
               <Button variant='text' onClick={closeDetail}>Close</Button>
               <Button
                  variant='contained'
                  disabled={savingAgreement || !(Number(agreementRate) > 0)}
                  aria-busy={savingAgreement || undefined}
                  startIcon={savingAgreement ? <CircularProgress size={16} color='inherit' /> : undefined}
                  onClick={() =>
                     setPendingAgreement({
                        customerId: detailClient.customer_id,
                        clientName: detailClient.display_name,
                        year: agreementYear,
                        agreedRate: Number(agreementRate)
                     })
                  }
               >
                  Save agreed rate
               </Button>
            </DialogActions>
         </Dialog>

         {pendingAgreement && (
            <ConfirmDialog
               title='Save agreed rate'
               description={`Save an agreed rate of ${formatMoney(pendingAgreement.agreedRate)}/hr for ${pendingAgreement.clientName} for ${pendingAgreement.year}?`}
               confirmLabel='Save rate'
               confirmColor='primary'
               busy={savingAgreement}
               onCancel={() => setPendingAgreement(null)}
               onConfirm={() => saveAgreement(pendingAgreement)}
            />
         )}
      </Stack>
   );
}
