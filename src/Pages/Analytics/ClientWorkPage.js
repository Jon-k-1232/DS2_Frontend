import React, { useContext, useEffect, useRef, useState } from 'react';
import {
   Alert, Autocomplete, Button, Paper, Stack, Table, TableBody, TableCell, TableContainer,
   TableHead, TableRow, TextField, Typography
} from '@mui/material';
import { context } from '../../App';
import { BusinessScopePicker, FilterToolbar, PageHeader } from '../../Components/Design';
import { EmptyState, LoadError, SectionSkeleton } from '../../Components/Design/AsyncState';
import { formatDate, formatMoney, TimestampText } from '../../Components/Design/gridFormatters';
import { downloadClientWork, fetchClientWork, fetchExclusions } from '../../Services/ApiCalls/AnalyticsCalls';

const hours = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const columns = [
   ['hours', 'Hours', hours.format],
   ['unposted_hours', 'Unposted hours', hours.format],
   ['work_value', 'Work value', formatMoney],
   ['written_off', 'Written off', formatMoney],
   ['billed', 'Billed', formatMoney]
];

function Summary({ report }) {
   const { clients, totals, definitions, period } = report;
   const empty = !clients.length || (!Number(totals.entries) && columns.every(([key]) => !Number(totals[key]))
      && ![report.detail, report.writeoffs, report.billing, report.unposted].some(rows => rows?.length));
   return <>
      <Typography variant='caption'>
         Through {formatDate(period.asOf, { calendarDate: true })}. Known at <TimestampText value={period.recordedThrough} />. Amounts in USD.
      </Typography>
      {empty && <EmptyState title='No activity for these clients in this period.' />}
      {!!clients.length && <TableContainer component={Paper} variant='outlined'>
         <Table size='small' aria-label='Client work summary'>
            <TableHead><TableRow>
               <TableCell>Client</TableCell>
               {columns.map(([key, label]) => <TableCell key={key} align='right'>{label}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
               {[...clients, totals].map(row => (
                  <TableRow key={row.customer_id ?? 'total'} sx={row === totals ? { '& > *': { fontWeight: 'bold' } } : {}}>
                     <TableCell component='th' scope='row'>{row === totals ? 'Total' : `${row.customer} (#${row.customer_id})`}</TableCell>
                     {columns.map(([key, , format]) => (
                        <TableCell key={key} align='right'>{row[key] == null ? '—' : format(row[key])}</TableCell>
                     ))}
                  </TableRow>
               ))}
            </TableBody>
         </Table>
      </TableContainer>}
      <Stack spacing={1}>
         <Typography variant='h6'>Definitions</Typography>
         {Object.entries(definitions || {}).map(([key, text]) => (
            <Typography key={key} variant='body2'><strong>{key.replace(/_/g, ' ')}</strong> — {text}</Typography>
         ))}
      </Stack>
   </>;
}

function rememberedClients(key, customers) {
   try {
      const ids = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(ids)) {
         const saved = new Set(ids.map(String));
         return customers.filter(client => saved.has(String(client.customer_id)));
      }
   } catch {
      // Storage can be unavailable or contain a malformed selection.
   }
   return [];
}

export default function ClientWorkPage() {
   const { loggedInUser: { accountID, userID } } = useContext(context);
   return <ClientWork key={`${accountID}-${userID}`} accountID={accountID} userID={userID} />;
}

function ClientWork({ accountID, userID }) {
   const storageKey = `ds2_client_work_${accountID}`;
   const year = new Date().getFullYear() - 1;
   const [start, setStart] = useState(`${year}-01-01`);
   const [end, setEnd] = useState(`${year}-12-31`);
   const [entityId, setEntityId] = useState(null);
   const [customers, setCustomers] = useState(null);
   const [selected, setSelected] = useState([]);
   const [listError, setListError] = useState('');
   const [attempt, setAttempt] = useState(0);
   const [result, setResult] = useState(null);
   const [busy, setBusy] = useState('');
   const [error, setError] = useState('');
   const request = useRef(null);

   useEffect(() => {
      let cancelled = false;
      setListError('');
      fetchExclusions(accountID, userID, { includeInactive: true }).then(data => {
         if (cancelled) return;
         const list = data?.customers ?? data?.exclusions?.customers;
         if (!Array.isArray(list)) throw new Error(data?.message || 'Unable to load clients.');
         setCustomers(list);
         setSelected(rememberedClients(storageKey, list));
      }).catch(err => {
         if (!cancelled) setListError(err.message || 'Unable to load clients.');
      });
      return () => { cancelled = true; };
   }, [accountID, userID, storageKey, attempt]);

   useEffect(() => () => request.current?.abort(), []);

   function invalidate() {
      request.current?.abort();
      setBusy('');
      setError('');
      setResult(null);
   }

   function selectClients(_, clients) {
      invalidate();
      setSelected(clients);
      try {
         localStorage.setItem(storageKey, JSON.stringify(clients.map(client => client.customer_id)));
      } catch {
         // The report still works without persistence.
      }
   }

   async function run(format) {
      const controller = new AbortController();
      request.current = controller;
      setError('');
      setBusy(format || 'report');
      try {
         if (format) {
            await downloadClientWork(accountID, userID, { format, ...result.filters }, controller.signal);
         } else {
            setResult(null);
            const filters = { customers: selected.map(client => client.customer_id), start, end, entityId: entityId ?? 'all' };
            const response = await fetchClientWork(accountID, userID, filters);
            if (controller.signal.aborted) return;
            const report = response?.clientWork;
            if (!report?.period?.recordedThrough || !Array.isArray(report.clients) || !report.totals) throw new Error(response?.message || 'Unable to load client work.');
            const { recordedThrough, asOf } = report.period;
            setResult({ report, filters: { ...filters, recordedThrough, asOf } });
         }
      } catch (err) {
         if (!controller.signal.aborted) setError(err.response?.data?.message || err.message || 'Report unavailable.');
      } finally {
         if (!controller.signal.aborted) setBusy('');
      }
   }

   const validRange = start.length === 10 && end.length === 10 && start <= end;
   return <Stack spacing={2}>
      <PageHeader title='Client Work Report'
         subtitle='Review work by client and download a CSV or PDF for your tax records.'
         businessPicker={<BusinessScopePicker label='Billing business' all allowInactive value={entityId}
            onChange={value => { invalidate(); setEntityId(value); }} />}
      />
      <FilterToolbar>
         <Autocomplete multiple size='small' filterSelectedOptions options={customers || []} value={selected}
            sx={{ flex: '1 1 300px', minWidth: 0 }} disabled={!customers} onChange={selectClients}
            getOptionLabel={client => `${client.display_name} (#${client.customer_id})`}
            renderInput={params => <TextField {...params} label='Clients' placeholder='Search clients' />} />
         {[[start, setStart, 'Start date'], [end, setEnd, 'End date']].map(([value, set, label]) => (
            <TextField key={label} size='small' type='date' label={label} value={value} InputLabelProps={{ shrink: true }}
               onChange={event => { invalidate(); set(event.target.value); }} />
         ))}
         <Button variant='contained' disabled={!selected.length || !validRange || !!busy} onClick={() => run()}>Run</Button>
         {['csv', 'pdf'].map(format => (
            <Button key={format} variant='outlined' disabled={!result || !!busy} onClick={() => run(format)}>
               {format.toUpperCase()}
            </Button>
         ))}
      </FilterToolbar>
      {!validRange && <Alert severity='warning'>Choose valid dates with start on or before end.</Alert>}
      {listError && <LoadError message={listError} onRetry={() => setAttempt(n => n + 1)} />}
      {!customers && !listError && <SectionSkeleton label='Loading clients' rows={1} />}
      {customers?.length === 0 && <EmptyState title='No clients available for this account.' />}
      <Alert severity='info'>Hours include written-off time. Unposted tracker hours are shown separately and excluded from Hours.</Alert>
      {error && <Alert severity='error'>{error}</Alert>}
      {busy === 'report' && <SectionSkeleton label='Loading client work' />}
      {busy && busy !== 'report' && <Typography role='status'>Preparing {busy.toUpperCase()}…</Typography>}
      {result && <Summary report={result.report} />}
   </Stack>;
}
