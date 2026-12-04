import React, { useState, useEffect, useContext, useCallback, useMemo, useRef } from 'react';
import {
   Stack,
   TextField,
   Accordion,
   AccordionSummary,
   AccordionDetails,
   Typography,
   Chip,
   Box,
   ButtonBase,
   CircularProgress,
   IconButton,
   Tooltip,
   Snackbar,
   Alert,
   InputAdornment,
   Paper
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DownloadIcon from '@mui/icons-material/Download';
import SearchIcon from '@mui/icons-material/Search';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import dayjs from 'dayjs';
import { uploadInstant } from '../../TimeTracking/uploadInstant';
import { context } from '../../../App';
import { fetchOutstandingTimesheetCounts, fetchAllEmployeeTimesheetsByID } from '../../../Services/ApiCalls/FetchCalls';
import { downloadTimeTrackerByName } from '../../../Services/ApiCalls/TimeTrackingCalls';
import LoadError from '../../../Components/LoadError';
import { EmptyState, FilterToolbar, PageHeader, SectionSkeleton, StatTile, StatTileGroup } from '../../../Components/Design';
import { calendarDay, formatDate, TimestampText } from '../../../Components/Design/gridFormatters';

// A tracker's start or end date is a calendar day, stored as midnight UTC. The same day as YYYY-MM-DD, or blank.
const trackerDayText = value => calendarDay(value)?.format('YYYY-MM-DD') ?? '';

// One rule for the month groups and the "N this month" badge: a tracker belongs to the month it was uploaded, in the
// business zone (America/Phoenix, the zone the server counts in), whatever zone the browser is in. A tracker with no
// readable upload time belongs to no month: it is listed apart, never counted.
const UNKNOWN_UPLOAD_LABEL = 'Unknown upload date';
const REPORTING_ZONE = 'America/Phoenix';
const monthKeyFormat = new Intl.DateTimeFormat('en-US', { timeZone: REPORTING_ZONE, year: 'numeric', month: '2-digit' });
// The instant's month in the reporting zone as { year, month } (month 1-12).
const reportingMonth = instant => {
   const parts = Object.fromEntries(monthKeyFormat.formatToParts(instant).map(part => [part.type, part.value]));
   return { year: Number(parts.year), month: Number(parts.month) };
};
const monthKeyOf = ({ year, month }) => year * 12 + month;
const trackerMonth = ts => {
   const uploaded = ts.created_at ? dayjs(uploadInstant(ts.created_at)) : null;
   return uploaded?.isValid() ? reportingMonth(uploaded.toDate()) : null;
};

// The server's count of trackers uploaded this month (by Phoenix upload month). The older trackers_by_month counted
// by period overlap, so it is not used: without the new field the count is unknown until the trackers load.
const serverMonthCount = employee => {
   const count = employee.trackers_uploaded_this_month;
   if (String(count ?? '').trim() && Number.isFinite(Number(count))) return Number(count);
   return String(employee.trackers_to_date).trim() === '0' ? 0 : null;
};

const getMonthLabel = ({ year, month }) => new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const groupTimesheetsByMonth = timesheets => {
   const current = reportingMonth(new Date());
   const currentLabel = getMonthLabel(current);
   const currentMonth = [];
   const byMonth = {};
   const unknown = [];

   timesheets.forEach(ts => {
      const month = trackerMonth(ts);
      if (!month) {
         unknown.push(ts);
      } else if (monthKeyOf(month) === monthKeyOf(current)) {
         currentMonth.push(ts);
      } else {
         const label = getMonthLabel(month);
         if (!byMonth[label]) {
            byMonth[label] = { trackers: [], sortMs: monthKeyOf(month) };
         }
         byMonth[label].trackers.push(ts);
      }
   });

   const sortedPastMonths = Object.entries(byMonth).sort(([, a], [, b]) => b.sortMs - a.sortMs);

   return { currentLabel, currentMonth, sortedPastMonths, unknown };
};

export default function EmployeeTrackerDashboard({ refreshKey }) {
   const [employees, setEmployees] = useState([]);
   const [loadingEmployees, setLoadingEmployees] = useState(true);
   const [search, setSearch] = useState('');
   const [filterFrom, setFilterFrom] = useState('');
   const [filterTo, setFilterTo] = useState('');
   const [expandedEmployee, setExpandedEmployee] = useState(null);
   const [expandedMonths, setExpandedMonths] = useState({});
   const [timesheetsByEmployee, setTimesheetsByEmployee] = useState({});
   const [loadingTimesheets, setLoadingTimesheets] = useState({});
   const [downloadingKey, setDownloadingKey] = useState({});
   const [downloadError, setDownloadError] = useState('');
   const [employeesFailed, setEmployeesFailed] = useState(false);
   const [employeesAttempt, setEmployeesAttempt] = useState(0);
   const [failedTimesheets, setFailedTimesheets] = useState({});

   const { accountID, userID, token } = useContext(context).loggedInUser;

   // A failed load is not cached, so Retry (or reopening the employee) asks again.
   // Only an employee's latest request may update that employee's state.
   const timesheetRequests = useRef({});
   const loadTimesheets = useCallback(
      async employeeUserId => {
         if (timesheetRequests.current[employeeUserId]) return;
         const request = Symbol();
         timesheetRequests.current[employeeUserId] = request;
         const isLatest = () => timesheetRequests.current[employeeUserId] === request;
         setLoadingTimesheets(prev => ({ ...prev, [employeeUserId]: true }));
         setFailedTimesheets(prev => ({ ...prev, [employeeUserId]: false }));
         try {
            const timesheets = [];
            const limit = 200;
            for (let page = 1; ; page++) {
               const response = await fetchAllEmployeeTimesheetsByID(accountID, userID, employeeUserId, token, page, limit);
               if (!isLatest()) return;
               if (response?.status >= 400 || !Array.isArray(response?.allEmployeeTimesheets)) throw new Error(response?.message);
               const rows = response.allEmployeeTimesheets;
               timesheets.push(...rows);
               const { totalPages, totalItems } = response.pagination || {};
               const hasMore = totalPages != null ? page < totalPages
                  : totalItems != null ? timesheets.length < totalItems : rows.length === limit;
               if (!hasMore || !rows.length) break;
            }
            setTimesheetsByEmployee(prev => ({
               ...prev,
               [employeeUserId]: timesheets
            }));
            setLoadingTimesheets(prev => ({ ...prev, [employeeUserId]: false }));
         } catch {
            if (!isLatest()) return;
            delete timesheetRequests.current[employeeUserId];
            setFailedTimesheets(prev => ({ ...prev, [employeeUserId]: true }));
            setLoadingTimesheets(prev => ({ ...prev, [employeeUserId]: false }));
         }
      },
      [accountID, userID, token]
   );

   useEffect(() => {
      let active = true;
      setLoadingEmployees(true);
      setEmployeesFailed(false);
      setTimesheetsByEmployee({});
      setFailedTimesheets({});
      setLoadingTimesheets({});
      const load = async () => {
         try {
            const data = await fetchOutstandingTimesheetCounts(accountID, userID, token);
            if (!active) return;
            if (data?.status >= 400) throw new Error(data.message);
            const staff = data?.timesheetsByEmployees || [];
            setEmployees(staff);
            setLoadingEmployees(false);
            const missing = staff.filter(employee => serverMonthCount(employee) === null);
            // Limit simultaneous history reads on accounts with a legacy summary.
            const readNext = async () => {
               while (active && missing.length) await loadTimesheets(missing.shift().user_id);
            };
            await Promise.all(Array.from({ length: Math.min(4, missing.length) }, readNext));
         } catch {
            if (active) {
               setEmployees([]);
               setEmployeesFailed(true);
               setLoadingEmployees(false);
            }
         }
      };
      load();
      return () => {
         active = false;
         timesheetRequests.current = {};
      };
   }, [accountID, userID, token, refreshKey, employeesAttempt, loadTimesheets]);

   const handleAccordionChange = useCallback(
      employeeUserId => {
         if (expandedEmployee === employeeUserId) {
            setExpandedEmployee(null);
            return;
         }
         setExpandedEmployee(employeeUserId);

         if (timesheetsByEmployee[employeeUserId] === undefined) loadTimesheets(employeeUserId);
      },
      [expandedEmployee, timesheetsByEmployee, loadTimesheets]
   );

   const triggerDownload = (blob, fileName) => {
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.setAttribute('download', fileName);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
   };

   const handleDownload = useCallback(
      async (employeeUserId, timesheetName) => {
         const key = `${employeeUserId}:${timesheetName}`;
         setDownloadingKey(prev => ({ ...prev, [key]: true }));
         try {
            const { blob, fileName } = await downloadTimeTrackerByName(accountID, userID, employeeUserId, timesheetName, token);
            triggerDownload(blob, fileName);
         } catch (error) {
            const message = error?.response?.data?.message || error?.message || 'Could not download the tracker. Please try again.';
            setDownloadError(message);
         } finally {
            setDownloadingKey(prev => ({ ...prev, [key]: false }));
         }
      },
      [accountID, userID, token]
   );

   const applyDateFilter = useCallback(
      timesheets => {
         if (!filterFrom && !filterTo) return timesheets;
         return timesheets.filter(ts => {
            // Compare as YYYY-MM-DD strings for simplicity
            const start = trackerDayText(ts.time_tracker_start_date);
            const end = trackerDayText(ts.time_tracker_end_date);
            if (filterFrom && end && end < filterFrom) return false;
            if (filterTo && start && start > filterTo) return false;
            return true;
         });
      },
      [filterFrom, filterTo]
   );

   const hasActiveFilters = !!filterFrom || !!filterTo;

   const isMonthExpanded = (userId, label, isCurrent) => {
      const key = `${userId}_${label}`;
      return expandedMonths.hasOwnProperty(key) ? expandedMonths[key] : isCurrent;
   };

   const toggleMonth = (userId, label, isCurrent) => {
      const key = `${userId}_${label}`;
      setExpandedMonths(prev => ({ ...prev, [key]: !isMonthExpanded(userId, label, isCurrent) }));
   };

   const clearFilters = () => {
      setSearch('');
      setFilterFrom('');
      setFilterTo('');
   };

   const filteredEmployees = useMemo(() => {
      if (!search.trim()) return employees;
      const term = search.toLowerCase();
      return employees.filter(e => (e.display_name || '').toLowerCase().includes(term));
   }, [employees, search]);

   // A missing or unreadable count makes the total unknown: show a dash, never a short total.
   // The upload-month count: the server's, else derived from the employee's loaded trackers, else unknown (null).
   const currentMonthKey = monthKeyOf(reportingMonth(new Date()));
   const uploadMonthCount = employee => {
      const server = serverMonthCount(employee);
      if (server !== null) return server;
      const loaded = timesheetsByEmployee[employee.user_id];
      return loaded ? loaded.filter(ts => {
         const month = trackerMonth(ts);
         return month && monthKeyOf(month) === currentMonthKey;
      }).length : null;
   };

   const totalOf = read => {
      const counts = employees.map(read).map(value => String(value ?? '').trim() ? Number(value) : NaN);
      return counts.every(Number.isFinite) ? counts.reduce((sum, count) => sum + count, 0) : '—';
   };

   const renderTrackerRow = (ts, employeeUserId) => {
      const dlKey = `${employeeUserId}:${ts.timesheet_name}`;
      const isDownloading = !!downloadingKey[dlKey];
      return (
         <Box
            key={ts.timesheet_name}
            sx={{
               display: 'flex',
               alignItems: 'center',
               gap: 1.5,
               py: 1,
               px: 2.5,
               borderBottom: '1px solid',
               borderColor: 'divider',
               '&:last-child': { borderBottom: 'none' },
               '&:hover': { bgcolor: 'action.hover' }
            }}
         >
            <Tooltip title={ts.timesheet_name} placement='top-start'>
               <Typography
                  variant='body2'
                  noWrap
                  sx={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: '0.78rem', color: 'text.primary' }}
               >
                  {ts.timesheet_name}
               </Typography>
            </Tooltip>
            <Typography variant='caption' color='text.secondary' sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
               Period {formatDate(ts.time_tracker_start_date, { field: 'time_tracker_start_date' })} – {formatDate(ts.time_tracker_end_date, { field: 'time_tracker_end_date' })}
            </Typography>
            <Typography variant='caption' color='text.secondary' sx={{ whiteSpace: 'nowrap', flexShrink: 0, minWidth: 180, textAlign: 'right' }}>
               Uploaded <TimestampText value={uploadInstant(ts.created_at)} />
            </Typography>
            <Tooltip title={isDownloading ? 'Downloading…' : 'Download original tracker file'}>
               <span>
                  <IconButton size='small' color='primary' aria-label={`Download timesheet ${ts.timesheet_name}`} disabled={isDownloading} onClick={() => handleDownload(employeeUserId, ts.timesheet_name)}>
                     {isDownloading ? <CircularProgress size={16} /> : <DownloadIcon fontSize='small' />}
                  </IconButton>
               </span>
            </Tooltip>
         </Box>
      );
   };

   const renderMonthSection = (label, trackers, employeeUserId, isCurrent, defaultOpen = isCurrent) => {
      if (!trackers || !trackers.length) return null;
      const open = isMonthExpanded(employeeUserId, label, defaultOpen);
      return (
         <Box key={label}>
            <ButtonBase
               component='div'
               aria-expanded={open}
               onClick={() => toggleMonth(employeeUserId, label, defaultOpen)}
               sx={{
                  width: '100%',
                  px: 2.5,
                  py: 0.75,
                  display: 'flex',
                  justifyContent: 'flex-start',
                  alignItems: 'center',
                  gap: 1,
                  textAlign: 'left',
                  borderBottom: '1px solid',
                  borderColor: 'divider',
                  bgcolor: isCurrent ? 'rgba(25, 118, 210, 0.06)' : 'grey.50',
                  cursor: 'pointer',
                  userSelect: 'none',
                  '&:hover': { filter: 'brightness(0.97)' }
               }}
            >
               <ExpandMoreIcon
                  sx={{
                     fontSize: 18,
                     color: isCurrent ? 'primary.main' : 'text.secondary',
                     transform: open ? 'rotate(0deg)' : 'rotate(-90deg)',
                     transition: 'transform 0.2s'
                  }}
               />
               <Typography variant='subtitle2' color={isCurrent ? 'primary.main' : 'text.secondary'} fontWeight={isCurrent ? 600 : 500}>
                  {label}
               </Typography>
               {isCurrent && <Chip label='Current month' size='small' color='primary' variant='outlined' sx={{ height: 20, fontSize: '0.7rem' }} />}
               <Chip
                  label={`${trackers.length} tracker${trackers.length !== 1 ? 's' : ''}`}
                  size='small'
                  variant='outlined'
                  sx={{ height: 20, fontSize: '0.7rem' }}
               />
            </ButtonBase>
            {open && trackers.map(ts => renderTrackerRow(ts, employeeUserId))}
         </Box>
      );
   };

   return (
      <Stack spacing={2}>
         {/* The header carries its own bottom margin; the stack supplies the spacing here. */}
         <Box sx={{ '& > div': { mb: 0 } }}>
            <PageHeader
               title='Employee trackers'
               subtitle={!loadingEmployees && !employeesFailed ? `${filteredEmployees.length} employee${filteredEmployees.length !== 1 ? 's' : ''}` : undefined}
            />
         </Box>

         {!loadingEmployees && !employeesFailed && (
            <StatTileGroup>
               <StatTile title='Staff' value={employees.length} explanation='Everyone in the employee list. Search and date filters do not change this.' />
               <StatTile title='Trackers this month' value={totalOf(uploadMonthCount)} explanation="Tracker files uploaded this month (by upload date, not the dates the tracker covers), from active staff (the developer's own account is not counted)." />
               <StatTile title='Trackers to date' value={totalOf(e => e.trackers_to_date)} explanation="Tracker files to date, from active staff (the developer's own account is not counted)." />
            </StatTileGroup>
         )}

         <Paper variant='outlined' sx={{ borderRadius: 2 }}>
            <FilterToolbar activeCount={[search.trim(), filterFrom, filterTo].filter(Boolean).length} onClear={clearFilters}>
               <TextField
                  size='small'
                  placeholder='Search employees…'
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  sx={{ width: 240, maxWidth: '100%' }}
                  InputProps={{
                     startAdornment: (
                        <InputAdornment position='start'>
                           <SearchIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                        </InputAdornment>
                     )
                  }}
               />
               <TextField
                  size='small'
                  label='From'
                  type='date'
                  value={filterFrom}
                  onChange={e => setFilterFrom(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{ width: 160 }}
               />
               <TextField
                  size='small'
                  label='To'
                  type='date'
                  value={filterTo}
                  onChange={e => setFilterTo(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{ width: 160 }}
               />
            </FilterToolbar>
         </Paper>

         {loadingEmployees && <SectionSkeleton tiles={3} label='Loading employee trackers' />}

         {employeesFailed && <LoadError message='Employee trackers could not be loaded.' onRetry={() => setEmployeesAttempt(n => n + 1)} />}

         {!loadingEmployees && !employeesFailed && filteredEmployees.length === 0 && <EmptyState title='No employees found.' />}

         {!loadingEmployees && filteredEmployees.map(employee => {
            const timesheets = timesheetsByEmployee[employee.user_id];
            const isLoadingTs = !!loadingTimesheets[employee.user_id];
            const isExpanded = expandedEmployee === employee.user_id;
            const filteredTimesheets = timesheets && (isExpanded || hasActiveFilters) ? applyDateFilter(timesheets) : null;
            const grouped = filteredTimesheets ? groupTimesheetsByMonth(filteredTimesheets) : null;
            // Once the trackers are loaded the badge is the size of the current-month group as rendered (after the
            // date filter); until then it is the upload-month count, or a dash while that count is not yet known.
            const monthCount = grouped ? grouped.currentMonth.length : uploadMonthCount(employee) ?? '—';

            return (
               <Accordion
                  key={employee.user_id}
                  expanded={isExpanded}
                  onChange={() => handleAccordionChange(employee.user_id)}
                  disableGutters
                  elevation={0}
                  sx={{
                     border: '1px solid',
                     borderColor: 'divider',
                     borderRadius: '8px !important',
                     '&:before': { display: 'none' },
                     '&.Mui-expanded': { borderColor: 'primary.light' }
                  }}
               >
                  <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: 2, minHeight: 56 }}>
                     <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1, minWidth: 0 }}>
                        <PersonOutlineIcon sx={{ fontSize: 20, color: 'text.secondary', flexShrink: 0 }} />
                        <Typography variant='subtitle1' fontWeight={600} noWrap>
                           {employee.display_name}
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, ml: 1 }}>
                           <Chip
                              label={`${monthCount} this month`}
                              size='small'
                              color={typeof monthCount === 'number' && monthCount > 0 ? 'primary' : 'default'}
                              variant='outlined'
                              sx={{ height: 22, fontSize: '0.72rem' }}
                           />
                           <Chip
                              label={`${employee.trackers_to_date} total`}
                              size='small'
                              variant='outlined'
                              sx={{ height: 22, fontSize: '0.72rem' }}
                           />
                        </Box>
                     </Box>
                  </AccordionSummary>

                  <AccordionDetails sx={{ p: 0, borderTop: '1px solid', borderColor: 'divider' }}>
                     {isLoadingTs && (
                        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', py: 4, gap: 1.5 }}>
                           <CircularProgress size={22} />
                           <Typography variant='body2' color='text.secondary'>
                              Loading trackers…
                           </Typography>
                        </Box>
                     )}

                     {failedTimesheets[employee.user_id] && (
                        <Box sx={{ px: 2.5, py: 2 }}>
                           <LoadError message={`Trackers for ${employee.display_name} could not be loaded.`} onRetry={() => loadTimesheets(employee.user_id)} />
                        </Box>
                     )}

                     {!isLoadingTs && filteredTimesheets && filteredTimesheets.length === 0 && (
                        <Box sx={{ px: 2.5, py: 3 }}>
                           <Typography variant='body2' color='text.secondary'>
                              {hasActiveFilters ? 'No trackers match the selected date range.' : 'No time trackers submitted yet.'}
                           </Typography>
                        </Box>
                     )}

                     {!isLoadingTs && grouped && (
                        <Box>
                           {renderMonthSection(grouped.currentLabel, grouped.currentMonth, employee.user_id, true)}
                           {grouped.sortedPastMonths.map(([label, { trackers }]) =>
                              renderMonthSection(label, trackers, employee.user_id, false)
                           )}
                           {/* No upload date, so no month: shown open, with its period, and not counted in any month. */}
                           {renderMonthSection(UNKNOWN_UPLOAD_LABEL, grouped.unknown, employee.user_id, false, true)}
                        </Box>
                     )}
                  </AccordionDetails>
               </Accordion>
            );
         })}

         <Snackbar open={!!downloadError} autoHideDuration={6000} onClose={() => setDownloadError('')} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
            <Alert onClose={() => setDownloadError('')} severity='error' sx={{ width: '100%' }}>
               {downloadError}
            </Alert>
         </Snackbar>
      </Stack>
   );
}
