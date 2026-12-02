import { SectionSkeleton, EmptyState } from '../../Components/Design/AsyncState';
import ReportingBasis from './ReportingBasis';
import { BusinessScopePicker, FilterToolbar, PageHeader, StatTile, StatTileGroup, formatQuantity } from '../../Components/Design';
import React, { useState, useEffect, useContext } from 'react';
import {
   Accordion,
   AccordionSummary,
   AccordionDetails,
   Stack,
   Typography,
   TextField,
   MenuItem,
   Paper,
   Table,
   TableHead,
   TableRow,
   TableCell,
   TableBody,
   LinearProgress,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LoadError from '../../Components/LoadError';
import { context } from '../../App';
import { fetchTaxSeasonCapacity } from '../../Services/ApiCalls/AnalyticsCalls';
import useExcludedCustomers from './useExcludedCustomers';

const sumByWeek = rows => {
   const map = {};
   (rows || []).forEach(r => {
      map[r.week] = (map[r.week] || 0) + Number(r.hours);
   });
   return map;
};

const groupByEmployee = rows => {
   const map = {};
   (rows || []).forEach(r => {
      const id = r.user_id ?? r.employee;
      if (!map[id]) map[id] = {};
      map[id][r.week] = (map[id][r.week] || 0) + Number(r.hours);
   });
   return map;
};

const totalOf = byWeek => Object.values(byWeek).reduce((s, v) => s + v, 0);

const HoursBar = ({ value, max }) => (
   <LinearProgress variant='determinate' value={max > 0 ? Math.min(100, (value / max) * 100) : 0} sx={{ height: 8, borderRadius: 4, minWidth: 80 }} />
);

const WeekTable = ({ year, currentByWeek, priorByWeek }) => {
   const weeks = [...new Set([...Object.keys(currentByWeek), ...Object.keys(priorByWeek)].map(Number))].sort((a, b) => a - b);
   const max = Math.max(1, ...Object.values(currentByWeek), ...Object.values(priorByWeek));
   return (
      <Table size='small'>
         <TableHead>
            <TableRow>
               <TableCell>Week</TableCell>
               <TableCell align='right'>{year} hrs</TableCell>
               <TableCell sx={{ width: 120 }} />
               <TableCell align='right'>{year - 1} hrs</TableCell>
               <TableCell sx={{ width: 120 }} />
            </TableRow>
         </TableHead>
         <TableBody>
            {weeks.map(w => (
               <TableRow key={w}>
                  <TableCell>{w}</TableCell>
                  <TableCell align='right'>{formatQuantity(currentByWeek[w] || 0)}</TableCell>
                  <TableCell>
                     <HoursBar value={currentByWeek[w] || 0} max={max} />
                  </TableCell>
                  <TableCell align='right'>{formatQuantity(priorByWeek[w] || 0)}</TableCell>
                  <TableCell>
                     <HoursBar value={priorByWeek[w] || 0} max={max} />
                  </TableCell>
               </TableRow>
            ))}
         </TableBody>
      </Table>
   );
};

/**
 * Tax Season Capacity — hours per employee per ISO week across the tax season
 * window (Jan 1 – Apr 15), comparing the selected year against the prior year.
 */
export default function TaxSeasonCapacityPage() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [entityId,setEntityId]=useState(null);
   const [loading, setLoading] = useState(true);
   const [error, setError] = useState(null);
   const [year, setYear] = useState(new Date().getFullYear());
   const [data, setData] = useState(null);
   const [attempt, setAttempt] = useState(0);
   const { ready, excludedIds, filter, exclusionsError } = useExcludedCustomers();

   useEffect(() => {
      let cancelled = false;
      const load = async () => {
         setLoading(true);
         setError(null);
         try {
            const res = await fetchTaxSeasonCapacity(accountID, userID, { year, exclude: excludedIds, entityId });
            if (cancelled) return;
            if (res?.taxSeasonCapacity) setData(res.taxSeasonCapacity);
            else setError(res?.message || 'Unable to load tax season capacity.');
         } catch (err) {
            console.error('Error fetching tax season capacity:', err);
            if (!cancelled) setError(err.response?.data?.message || err.message || 'Unable to load tax season capacity.');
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
   const nowYear = new Date().getFullYear();
   const yearOptions = [...new Set([nowYear, nowYear - 1, nowYear - 2, year])].sort((a, b) => b - a);

   const current = data?.current || [];
   const prior = data?.prior || [];
   const firmCurrentByWeek = sumByWeek(current);
   const firmPriorByWeek = sumByWeek(prior);
   const totalCurrent = totalOf(firmCurrentByWeek);
   const totalPrior = totalOf(firmPriorByWeek);
   const changePct = totalPrior === 0 ? null : ((totalCurrent - totalPrior) / totalPrior) * 100;
   const peakWeek = Object.keys(firmCurrentByWeek).length
      ? Number(Object.keys(firmCurrentByWeek).reduce((a, b) => (firmCurrentByWeek[a] >= firmCurrentByWeek[b] ? a : b)))
      : null;

   const employeeLabels = Object.fromEntries([...prior, ...current].map(r => [r.user_id ?? r.employee,
      r.user_id != null ? `${r.employee} (#${r.user_id})${r.is_active === false ? ' — inactive' : ''}` : r.employee]));
   const currentByEmployee = groupByEmployee(current);
   const priorByEmployee = groupByEmployee(prior);
   const employees = [...new Set([...Object.keys(currentByEmployee), ...Object.keys(priorByEmployee)])].sort(
      (a, b) => totalOf(currentByEmployee[b] || {}) - totalOf(currentByEmployee[a] || {})
   );

   return (
      <Stack spacing={2}>
         <PageHeader
            title='Tax season capacity'
            subtitle={`Hours per employee per week, January 1 – April 15 — ${year} vs ${year - 1}.`}
            businessPicker={<BusinessScopePicker label='Billing business' all allowInactive value={entityId} onChange={setEntityId} />}
         />
         {/* The tiles show exactly when the tables below do. */}
         {!(!ready && exclusionsError) && !error && data && (
            <StatTileGroup>
               <StatTile title={`Total hours ${year}`} value={formatQuantity(totalCurrent)}
                  explanation='Posted time-entry hours dated January 1 through April 15 of the selected year for clients not filtered out, excluding unposted tracker time.' />
               <StatTile title={`Total hours ${year - 1}`} value={formatQuantity(totalPrior)}
                  explanation='Posted time-entry hours dated January 1 through April 15 of the prior year for clients not filtered out, excluding unposted tracker time.' />
               <StatTile
                  title='Change %'
                  explanation='Change in total hours divided by prior-year hours, expressed as a percentage.'
                  value={changePct == null ? '—' : `${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}%`}
                  note={`vs ${year - 1}`}
               />
               <StatTile title='Peak week' value={peakWeek == null ? '—' : `Week ${peakWeek}`} note={`highest total hours in ${year}`}
                  explanation='The week with the most posted time-entry hours in the season, excluding unposted tracker time and filtered-out clients.' />
            </StatTileGroup>
         )}
         <FilterToolbar>
            {filter}
            <TextField select variant='outlined' size='small' label='Year' value={year} onChange={e => setYear(Number(e.target.value))} sx={{ width: 110 }}>
               {yearOptions.map(y => (
                  <MenuItem key={y} value={y}>
                     {y}
                  </MenuItem>
               ))}
            </TextField>
         </FilterToolbar>
         <ReportingBasis kind="capacity" />

         {exclusionsError}
         {loading && data && <LinearProgress aria-label='Refreshing tax season capacity' />}

         {!ready && exclusionsError ? null : error ? (
            <LoadError message={error} onRetry={() => setAttempt(n => n + 1)} />
         ) : !data ? (
            <SectionSkeleton label='Loading tax season capacity' />
         ) : (
            !current.length && !prior.length ? <EmptyState title='No hours in these tax seasons.' /> : <>
               <Paper variant='outlined' sx={{ p: 2 }}>
                  <Typography variant='subtitle1' sx={{ mb: 1 }}>
                     All staff by week
                  </Typography>
                  <WeekTable year={year} currentByWeek={firmCurrentByWeek} priorByWeek={firmPriorByWeek} />
               </Paper>

               {employees.map((employee, index) => {
                  const curByWeek = currentByEmployee[employee] || {};
                  const priByWeek = priorByEmployee[employee] || {};
                  return (
                     <Accordion key={employee} variant='outlined' disableGutters defaultExpanded={index === 0}>
                        <AccordionSummary id={`employee-${index}-header`} aria-controls={`employee-${index}-weeks`} expandIcon={<ExpandMoreIcon />}>
                           <Stack direction='row' flexWrap='wrap' useFlexGap gap={1} alignItems='baseline'>
                              <Typography variant='subtitle1'>{employeeLabels[employee]}</Typography>
                              <Typography variant='body2' color='text.secondary'>
                                 {formatQuantity(totalOf(curByWeek))} hrs vs {formatQuantity(totalOf(priByWeek))} last year
                              </Typography>
                           </Stack>
                        </AccordionSummary>
                        <AccordionDetails>
                           <WeekTable year={year} currentByWeek={curByWeek} priorByWeek={priByWeek} />
                        </AccordionDetails>
                     </Accordion>
                  );
               })}
            </>
         )}
      </Stack>
   );
}
