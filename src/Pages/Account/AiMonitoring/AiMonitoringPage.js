import React, { useContext, useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Chip, Link, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { FilterToolbar, formatDate, PageHeader, StatTile, StatTileGroup, SummaryCard } from '../../../Components/Design';
import { context } from '../../../App';
import EntityPicker from '../../../Components/BillingEntities/EntityPicker';
import { fetchAiMonitoringRows, fetchAiMonitoringSummary } from '../../../Services/ApiCalls/AiMonitoringCalls';
import { phoenixToday } from '../../Invoices/CreateNewInvoice/billingPeriod';
import { CLIENT_REASON_LABELS } from '../../Transactions/BillingReview/components/HoldReasonBadge';

export const MAX_DAYS = 92;
const DAY_MS = 86400000;
const toStamp = value => Date.parse(`${value}T00:00:00Z`);
export const addDays = (value, n) => new Date(toStamp(value) + n * DAY_MS).toISOString().slice(0, 10);
export const spanDays = (from, to) => Math.round((toStamp(to) - toStamp(from)) / DAY_MS) + 1;

const num = v => Number(v) || 0;
const sumValues = obj => Object.values(obj || {}).reduce((a, b) => a + num(b), 0);
const mergeCounts = (a = {}, b = {}) => Object.entries(b || {}).reduce((acc, [k, v]) => ({ ...acc, [k]: num(acc[k]) + num(v) }), { ...a });

// Rates arrive as fractions (0.82 = 82%).
export const pct = v => (v == null || !Number.isFinite(Number(v)) ? '—' : `${(Number(v) * 100).toFixed(1)}%`);
const usd = v => Number(v).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const ratio = (n, d) => (d > 0 ? n / d : null);

// Cost is unknown when Bedrock did not report a price for a model.
// A model with some unpriced calls still shows its known spend ("$0.50 + unknown").
export const costSummary = bedrock => {
   const list = bedrock || [];
   if (!list.length) return usd(0);
   const unknown = list.some(b => b.costUsd == null);
   const known = list.reduce((a, b) => a + num(b.costUsd ?? b.knownCostUsd), 0);
   if (!unknown) return usd(known);
   return known > 0 ? `${usd(known)} + unknown` : 'unknown';
};

// Daily p50/p95 cannot be combined into period percentiles, so a model seen on
// more than one day gets null latency (shown as unavailable) unless the server
// sends period totals with its own percentiles.
const mergeBedrock = lists => {
   const byKey = new Map();
   for (const b of lists.flat()) {
      const key = `${b.model}|${b.feature}`;
      const prev = byKey.get(key);
      byKey.set(key, prev
         ? { ...prev, calls: num(prev.calls) + num(b.calls), errors: num(prev.errors) + num(b.errors), fallbacks: num(prev.fallbacks) + num(b.fallbacks),
            costUsd: prev.costUsd == null || b.costUsd == null ? null : num(prev.costUsd) + num(b.costUsd),
            knownCostUsd: num(prev.costUsd ?? prev.knownCostUsd) + num(b.costUsd ?? b.knownCostUsd),
            p50Ms: null, p95Ms: null }
         : { ...b });
   }
   return [...byKey.values()];
};

const finite = v => v != null && Number.isFinite(Number(v));

// Corrected ROWS for one bucket (a row corrected in two fields counts once).
// The documented shape has rates.correctionRate (corrected rows / auto-posted)
// and correctedByField (per field, so it can double count a row); a distinct
// `corrected` row count is used only if the server sends one. Null = unknown.
export const correctedRows = bucket => {
   if (finite(bucket?.corrected)) return num(bucket.corrected);
   if (finite(bucket?.rates?.correctionRate)) return Math.round(Number(bucket.rates.correctionRate) * num(bucket.autoPosted));
   return num(bucket?.autoPosted) === 0 ? 0 : null;
};

// Cloud and on-prem usage, shown for the period, each day and each business.
// Older backends do not send these fields, so a missing one counts as 0.
const PROVIDER_FIGURES = [
   ['Cloud AI calls (Bedrock)', b => num(b.providerCalls?.bedrock), 'AI calls sent to Bedrock. Client names are never sent to cloud AI.'],
   ['On-prem AI calls (office Nemotron)', b => num(b.providerCalls?.local), 'AI calls run on the office server.'],
   ['On-prem failures', b => num(b.local?.failed), 'On-prem failures mean the line went to human review.'],
   ['Blocked by the name guard', b => num(b.piiBlocked), 'Calls stopped because a known client or staff name was found in the prompt.']
];

// Combine daily buckets when the server sends no totals. Correction rates are
// combined weighted by auto-posted rows (via corrected-row counts).
export const aggregate = days => days.reduce((t, d) => {
   const corrected = correctedRows(d);
   return {
      processed: t.processed + num(d.processed),
      autoPosted: t.autoPosted + num(d.autoPosted),
      heldByReason: mergeCounts(t.heldByReason, d.heldByReason),
      correctedByField: mergeCounts(t.correctedByField, d.correctedByField),
      corrected: corrected == null || t.corrected == null ? null : t.corrected + corrected,
      judge: { ...mergeCounts(t.judge, { agree: d.judge?.agree, disagree: d.judge?.disagree, unsure: d.judge?.unsure, unavailable: d.judge?.unavailable }), mode: d.judge?.mode || t.judge.mode },
      bedrock: mergeBedrock([t.bedrock, d.bedrock || []]),
      providerCalls: mergeCounts(t.providerCalls, d.providerCalls),
      local: mergeCounts(t.local, d.local),
      piiBlocked: t.piiBlocked + num(d.piiBlocked)
   };
}, { processed: 0, autoPosted: 0, heldByReason: {}, correctedByField: {}, corrected: 0, judge: { agree: 0, disagree: 0, unsure: 0, unavailable: 0, mode: null }, bedrock: [],
   providerCalls: { bedrock: 0, local: 0 }, local: { calls: 0, succeeded: 0, failed: 0 }, piiBlocked: 0 });

// Prefer the server's rates; fall back to the documented definitions.
export const ratesFor = bucket => {
   const judge = bucket.judge || {};
   const judged = num(judge.agree) + num(judge.disagree) + num(judge.unsure);
   const corrected = correctedRows(bucket);
   return {
      autoPostRate: bucket.rates?.autoPostRate ?? ratio(num(bucket.autoPosted), num(bucket.processed)),
      correctionRate: bucket.rates?.correctionRate ?? (corrected == null ? null : ratio(corrected, num(bucket.autoPosted))),
      judgeDisagreementRate: bucket.rates?.judgeDisagreementRate ?? ratio(num(judge.disagree), judged)
   };
};

const dayOf = d => d.day || d.date;
// A daily row names a calendar day, so it reads the same in every time zone.
const dayLabel = value => formatDate(value, { field: 'date' });
const METRICS = [
   ['processed', 'Processed', d => num(d.processed)],
   ['autoPosted', 'Auto-posted', d => num(d.autoPosted)],
   ['held', 'Held', d => sumValues(d.heldByReason)],
   // Corrected rows (not field corrections) — the same definition as the drill-down.
   ['corrected', 'Corrected', d => correctedRows(d)],
   ['judgeDisagree', 'Judge disagreed', d => num(d.judge?.disagree)],
   ['bedrockErrors', 'Bedrock errors', d => (d.bedrock || []).reduce((a, b) => a + num(b.errors), 0)]
];
const rowId = r => r.entryId ?? r.timesheetEntryId ?? r.rowId ?? r.id;
const rowCodes = r => (Array.isArray(r.reasonCodes) ? r.reasonCodes : Array.isArray(r.codes) ? r.codes : [r.reasonCode || r.holdReason || r.reason].filter(Boolean));
const reasonText = (code, fallback = code) => (code === 'not_processed' ? 'Not processed yet' : CLIENT_REASON_LABELS[code] || fallback);

function MonitoringTableSection({ title, hint, children }) {
   return (
      <SummaryCard label={title} header={<Typography component='h2' variant='h6'>{title}</Typography>}>
         {hint && <Typography variant='body2' color='text.secondary'>{hint}</Typography>}
         <Box sx={{ overflowX: 'auto' }}>{children}</Box>
      </SummaryCard>
   );
}

export default function AiMonitoringPage() {
   const { loggedInUser: { accountID, userID } } = useContext(context);
   const today = phoenixToday();
   const [from, setFrom] = useState(addDays(today, -29));
   const [to, setTo] = useState(today);
   const [entityId, setEntityId] = useState(null);
   // { filter, data }: a summary is shown, and drilled into, only for the exact
   // filter it was loaded for. While a new filter loads the old numbers are
   // hidden, so a count and its rows always describe the same population.
   const [result, setResult] = useState(null);
   const [loading, setLoading] = useState(false);
   const [error, setError] = useState('');
   const [reload, setReload] = useState(0);
   const [drill, setDrill] = useState(null);
   // Every open, close or filter change invalidates the pending drill-down, so
   // a slower earlier request can never reopen the panel with old rows.
   const drillSeq = useRef(0);
   const closeDrill = () => { drillSeq.current += 1; setDrill(null); };

   const rangeError = !from || !to || from > to ? 'Choose a start date on or before the end date.'
      : to > today ? `The end date cannot be after today (${today}).`
      : spanDays(from, to) > MAX_DAYS ? `Choose at most ${MAX_DAYS} days.` : '';

   useEffect(() => {
      let live = true;
      closeDrill();
      if (rangeError) { setResult(null); return undefined; }
      const filter = { from, to, entityId };
      setLoading(true);
      setError('');
      fetchAiMonitoringSummary(accountID, userID, filter)
         .then(res => { if (live) setResult({ filter, data: res }); })
         .catch(e => { if (live) { setResult(null); setError(e.message); } })
         .finally(() => { if (live) setLoading(false); });
      return () => { live = false; };
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, from, to, entityId, rangeError, reload]);

   const shown = result && result.filter.from === from && result.filter.to === to && result.filter.entityId === entityId ? result : null;
   const data = shown?.data || null;

   const openDrill = async (metric, label, day) => {
      if (!shown) return;
      const seq = ++drillSeq.current;
      setDrill({ metric, label, day, loading: true, rows: [] });
      let next;
      try {
         // The business of the summary being shown, never a newer pending one.
         const res = await fetchAiMonitoringRows(accountID, userID, { metric, day, entityId: shown.filter.entityId, limit: 50 });
         next = { metric, label, day, loading: false, notDeployed: res.notDeployed, rows: res.rows || res.items || [] };
      } catch (e) {
         next = { metric, label, day, loading: false, error: e.message, rows: [] };
      }
      if (seq === drillSeq.current) setDrill(next);
   };

   const days = data && !data.notDeployed ? data.days || data.byDay || data.daily || [] : [];
   const businesses = data && !data.notDeployed ? data.businesses || data.byBusiness || data.byEntity || [] : [];
   const totals = data && !data.notDeployed ? data.totals || data.total || aggregate(days) : null;
   const rates = totals ? ratesFor(totals) : null;
   const bedrock = totals?.bedrock || [];
   const errors = bedrock.reduce((a, b) => a + num(b.errors), 0);
   const calls = bedrock.reduce((a, b) => a + num(b.calls), 0);
   const fallbacks = bedrock.reduce((a, b) => a + num(b.fallbacks), 0);
   const cards = totals ? [
      ['Auto-post rate', pct(rates.autoPostRate), `${num(totals.autoPosted)} of ${num(totals.processed)} processed rows were posted without review.`],
      ['Correction rate (auto-posted)', pct(rates.correctionRate), 'Share of auto-posted rows a reviewer later corrected.'],
      ['Judge disagreement rate', pct(rates.judgeDisagreementRate), `Judge mode: ${totals.judge?.mode || 'unknown'}. Unavailable: ${num(totals.judge?.unavailable)}.`],
      ['Bedrock errors', String(errors), `${calls} calls, ${fallbacks} fallbacks.`],
      ['Bedrock cost', costSummary(bedrock), 'Unknown when Bedrock did not report a price for a model.'],
      ...PROVIDER_FIGURES.map(([label, value, hint]) => [label, String(value(totals)), hint])
   ] : [];

   return (
      <Stack spacing={2}>
         <PageHeader
            title='AI accuracy'
            subtitle='How often tracker rows post automatically, how often reviewers correct them, and how the judge model and Bedrock are doing.'
            businessPicker={<EntityPicker toolbar all allowInactive value={entityId} onChange={setEntityId} />}
         />
         {/* Page order: header, figures, filters, content. The filters stay below whether or not figures loaded. */}
         {totals && (
            <StatTileGroup columns={3} role='group' aria-label='Key figures' sx={{ fontVariantNumeric: 'tabular-nums' }}>
               {cards.map(([label, value, hint]) => <StatTile key={label} title={label} value={value} explanation={hint} />)}
            </StatTileGroup>
         )}
         <FilterToolbar>
            <TextField type='date' size='small' label='From' value={from} onChange={e => setFrom(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: to || today }} />
            <TextField type='date' size='small' label='To' value={to} onChange={e => setTo(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: today, 'aria-describedby': 'ai-range-limit' }} />
            <Button variant='outlined' onClick={() => setReload(n => n + 1)} disabled={loading || Boolean(rangeError)}>Refresh</Button>
            <Typography id='ai-range-limit' variant='caption' color='text.secondary'>Up to {MAX_DAYS} days.</Typography>
         </FilterToolbar>
         {rangeError && <Alert severity='error'>{rangeError}</Alert>}
         {error && <Alert severity='error'>{error}</Alert>}
         {loading && <Typography role='status'>Loading AI accuracy…</Typography>}
         {data?.notDeployed && (
            <Alert severity='info'>AI monitoring is not available on this server yet. Nothing to show.</Alert>
         )}
         {totals && (
            <>
               {!num(totals.processed) && <Alert severity='info'>No tracker rows were processed in this period.</Alert>}
               {Object.keys(totals.heldByReason || {}).length > 0 && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }} aria-label='Held by reason'>
                     {Object.entries(totals.heldByReason).map(([reason, count]) => <Chip key={reason} size='small' label={`Held – ${reasonText(reason, reason.replace(/_/g, ' '))}: ${count}`} />)}
                  </Box>
               )}

               <MonitoringTableSection title='By day' hint='Select a number to list the rows behind it.'>
                  <Table size='small' aria-label='Daily AI accuracy'>
                     <TableHead>
                        <TableRow>
                           <TableCell>Day</TableCell>
                           {METRICS.map(([key, label]) => <TableCell key={key} align='right'>{label}</TableCell>)}
                           <TableCell align='right'>Auto-post rate</TableCell>
                           <TableCell align='right'>Cost</TableCell>
                           {PROVIDER_FIGURES.map(([label]) => <TableCell key={label} align='right'>{label}</TableCell>)}
                        </TableRow>
                     </TableHead>
                     <TableBody>
                        {days.map(d => (
                           <TableRow key={dayOf(d)}>
                              <TableCell>{dayLabel(dayOf(d))}</TableCell>
                              {METRICS.map(([key, label, value]) => {
                                 const n = value(d);
                                 return (
                                    <TableCell key={key} align='right'>
                                       {n == null ? '—' : n > 0
                                          ? <Button size='small' sx={{ minWidth: 0 }} onClick={() => openDrill(key, label, dayOf(d))} aria-label={`Show ${label.toLowerCase()} rows for ${dayLabel(dayOf(d))}`}>{n}</Button>
                                          : 0}
                                    </TableCell>
                                 );
                              })}
                              <TableCell align='right'>{pct(ratesFor(d).autoPostRate)}</TableCell>
                              <TableCell align='right'>{costSummary(d.bedrock)}</TableCell>
                              {PROVIDER_FIGURES.map(([label, value]) => <TableCell key={label} align='right'>{value(d)}</TableCell>)}
                           </TableRow>
                        ))}
                     </TableBody>
                  </Table>
               </MonitoringTableSection>

               {drill && (
                  <Paper variant='outlined' sx={{ p: 2 }} component='section' aria-label='Rows behind the selected number'>
                     <Stack direction='row' justifyContent='space-between' alignItems='center'>
                        <Typography variant='subtitle1'>{`${drill.label} on ${dayLabel(drill.day)}`}</Typography>
                        <Button size='small' onClick={closeDrill}>Close</Button>
                     </Stack>
                     {drill.loading && <Typography role='status'>Loading rows…</Typography>}
                     {drill.error && <Alert severity='error'>{drill.error}</Alert>}
                     {drill.notDeployed && <Alert severity='info'>Row details are not available on this server yet.</Alert>}
                     {!drill.loading && !drill.error && !drill.notDeployed && !drill.rows.length && <Typography>No rows.</Typography>}
                     {drill.rows.length > 0 && (
                        <>
                           {/* Work review has no row deep link yet, so this does not promise to open the row. */}
                           <Typography variant='body2' sx={{ mb: 1 }}>
                              <Link component={RouterLink} to='/work/review'>Open Work review</Link>
                              {' and look for these row IDs there. It cannot open a specific row yet.'}
                           </Typography>
                           <Box component='ul' sx={{ m: 0, pl: 2.5 }} aria-label='Row IDs'>
                              {drill.rows.map(r => (
                                 <li key={rowId(r)}>
                                    {`Row ${rowId(r)}`}
                                    {rowCodes(r).length > 0 && ` – ${rowCodes(r).map(code => reasonText(code)).join(', ')}`}
                                 </li>
                              ))}
                           </Box>
                        </>
                     )}
                  </Paper>
               )}

               {bedrock.length > 0 && (
                  <MonitoringTableSection title='Bedrock models'
                     hint='Daily latency percentiles cannot be combined, so p50/p95 show only for a single day or when the server reports them for the whole period.'>
                     <Table size='small' aria-label='Bedrock models'>
                        <TableHead>
                           <TableRow>
                              {['Model', 'Feature', 'Calls', 'Errors', 'Fallbacks', 'p50 ms', 'p95 ms', 'Cost'].map(h => <TableCell key={h}>{h}</TableCell>)}
                           </TableRow>
                        </TableHead>
                        <TableBody>
                           {bedrock.map(b => (
                              <TableRow key={`${b.model}|${b.feature}`}>
                                 <TableCell>{b.model}</TableCell>
                                 <TableCell>{b.feature}</TableCell>
                                 <TableCell>{num(b.calls)}</TableCell>
                                 <TableCell>{num(b.errors)}</TableCell>
                                 <TableCell>{num(b.fallbacks)}</TableCell>
                                 <TableCell>{b.p50Ms ?? 'n/a'}</TableCell>
                                 <TableCell>{b.p95Ms ?? 'n/a'}</TableCell>
                                 <TableCell>{costSummary([b])}</TableCell>
                              </TableRow>
                           ))}
                        </TableBody>
                     </Table>
                  </MonitoringTableSection>
               )}

               {businesses.length > 0 && (
                  <MonitoringTableSection title='By business'>
                     <Table size='small' aria-label='AI accuracy by business'>
                        <TableHead>
                           <TableRow>
                              {['Billing business', 'Processed', 'Auto-post rate', 'Correction rate', 'Judge disagreement', ...PROVIDER_FIGURES.map(([label]) => label)].map(h => <TableCell key={h}>{h}</TableCell>)}
                           </TableRow>
                        </TableHead>
                        <TableBody>
                           {businesses.map(b => {
                              const r = ratesFor(b);
                              return (
                                 <TableRow key={b.entityId ?? b.billing_entity_id ?? b.name}>
                                    <TableCell>{b.name || b.entityName || `Business ${b.entityId}`}</TableCell>
                                    <TableCell>{num(b.processed)}</TableCell>
                                    <TableCell>{pct(r.autoPostRate)}</TableCell>
                                    <TableCell>{pct(r.correctionRate)}</TableCell>
                                    <TableCell>{pct(r.judgeDisagreementRate)}</TableCell>
                                    {PROVIDER_FIGURES.map(([label, value]) => <TableCell key={label}>{value(b)}</TableCell>)}
                                 </TableRow>
                              );
                           })}
                        </TableBody>
                     </Table>
                  </MonitoringTableSection>
               )}
            </>
         )}
      </Stack>
   );
}
