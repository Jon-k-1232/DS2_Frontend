import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AiMonitoringPage, { addDays, aggregate, correctedRows, costSummary, ratesFor, spanDays } from './AiMonitoringPage';
import { context } from '../../../App';
import { fetchAiMonitoringRows, fetchAiMonitoringSummary } from '../../../Services/ApiCalls/AiMonitoringCalls';
import { phoenixToday } from '../../Invoices/CreateNewInvoice/billingPeriod';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/AiMonitoringCalls', () => ({ fetchAiMonitoringSummary: jest.fn(), fetchAiMonitoringRows: jest.fn() }));

// The documented per-day shape: counts, correctedByField (per FIELD — one row
// corrected in job and hours appears twice) and server rates; no corrected-row count.
const days = [
   { day: '2026-11-20', processed: 10, autoPosted: 8, heldByReason: { no_matching_job: 2 }, correctedByField: { job: 1, hours: 1 },
      judge: { agree: 6, disagree: 2, unsure: 0, unavailable: 0, mode: 'shadow' },
      bedrock: [{ model: 'haiku', feature: 'tracker', calls: 12, errors: 1, fallbacks: 0, p50Ms: 300, p95Ms: 900, costUsd: null }],
      rates: { autoPostRate: 0.8, correctionRate: 0.125, judgeDisagreementRate: 0.25 } },
   { day: '2026-11-21', processed: 10, autoPosted: 7, heldByReason: { judge_disagreed: 3 }, correctedByField: {},
      judge: { agree: 5, disagree: 1, unsure: 1, unavailable: 1, mode: 'shadow' },
      bedrock: [{ model: 'haiku', feature: 'tracker', calls: 10, errors: 2, fallbacks: 1, p50Ms: 250, p95Ms: 800, costUsd: null }],
      rates: { autoPostRate: 0.7, correctionRate: 0, judgeDisagreementRate: 1 / 7 } }
];
const deferred = () => {
   let resolve;
   const promise = new Promise(res => { resolve = res; });
   return { promise, resolve };
};

const mount = async () => {
   await act(async () => render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
            <AiMonitoringPage />
         </context.Provider>
      </MemoryRouter>
   ));
};

beforeEach(() => jest.clearAllMocks());

test('KPI math: aggregated rates from daily counts', () => {
   const totals = aggregate(days);
   expect(totals.processed).toBe(20);
   expect(totals.autoPosted).toBe(15);
   expect(totals.heldByReason).toEqual({ no_matching_job: 2, judge_disagreed: 3 });
   const rates = ratesFor(totals);
   expect(rates.autoPostRate).toBeCloseTo(0.75);
   expect(rates.correctionRate).toBeCloseTo(1 / 15);
   expect(rates.judgeDisagreementRate).toBeCloseTo(3 / 15); // unavailable is not a verdict
   expect(ratesFor({ processed: 4, autoPosted: 1, rates: { autoPostRate: 0.5 } }).autoPostRate).toBe(0.5); // server rates win
   expect(costSummary([{ costUsd: null }])).toBe('unknown');
   expect(costSummary([{ costUsd: 0.5 }, { costUsd: null }])).toBe('$0.50 + unknown');
   expect(costSummary([{ costUsd: 0.25 }, { costUsd: 0.5 }])).toBe('$0.75');
   // A model with some unpriced calls keeps its known spend.
   expect(costSummary([{ costUsd: null, knownCostUsd: 0.5 }])).toBe('$0.50 + unknown');
   expect(spanDays('2026-11-01', '2026-11-30')).toBe(30);
});

test('correction rate is weighted by auto-posted rows and counts a row corrected in two fields once', () => {
   // One day, 8 auto-posted, server correction rate 25%: the period is 25%, not unknown.
   const single = [{ day: '2026-11-22', processed: 10, autoPosted: 8, correctedByField: { job: 2, hours: 1 }, rates: { correctionRate: 0.25 } }];
   expect(ratesFor(aggregate(single)).correctionRate).toBeCloseTo(0.25);
   expect(correctedRows(single[0])).toBe(2);
   // Day 1 has one row corrected in two fields: 1 corrected row, not 2.
   expect(correctedRows(days[0])).toBe(1);
   // Weighted: (0.125 × 8 + 0.5 × 2) / 10 = 20%, not the 31.25% plain mean.
   const weighted = [{ autoPosted: 8, rates: { correctionRate: 0.125 } }, { autoPosted: 2, rates: { correctionRate: 0.5 } }];
   expect(ratesFor(aggregate(weighted)).correctionRate).toBeCloseTo(0.2);
   // A distinct corrected-row count from the server wins over the rate.
   expect(correctedRows({ autoPosted: 8, corrected: 3, rates: { correctionRate: 0.25 } })).toBe(3);
   // No rate and no count for a day with auto-posted rows: unknown, never guessed from fields.
   expect(ratesFor(aggregate([{ autoPosted: 4, correctedByField: { job: 1 } }])).correctionRate).toBeNull();
});

test('period latency percentiles are not combined from daily percentiles', () => {
   expect(aggregate(days).bedrock[0]).toMatchObject({ calls: 22, errors: 3, p50Ms: null, p95Ms: null });
   expect(aggregate([days[0]]).bedrock[0]).toMatchObject({ p50Ms: 300, p95Ms: 900 });
});

test('shows KPI cards for the default 30-day range, with null cost as unknown', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ days });
   await mount();
   const today = phoenixToday();
   expect(fetchAiMonitoringSummary).toHaveBeenCalledWith(9001, 90013, { from: addDays(today, -29), to: today, entityId: null });
   const cards = await screen.findByRole('group', { name: 'Key figures' });
   expect(screen.getByRole('heading', { level: 1, name: 'AI accuracy' })).toBeVisible();
   [
      ['Auto-post rate', '75.0%'],
      ['Correction rate (auto-posted)', '6.7%'],
      ['Judge disagreement rate', '20.0%'],
      ['Bedrock errors', '3'],
      ['Bedrock cost', 'unknown']
   ].forEach(([name, value]) => expect(within(within(cards).getByRole('group', { name })).getByText(value)).toBeVisible());
   expect(within(cards).getByRole('group', { name: 'Bedrock errors' })).toHaveAccessibleDescription('22 calls, 1 fallbacks.');
   const table = screen.getByRole('table', { name: 'Daily AI accuracy' });
   expect(within(table).getAllByRole('row')).toHaveLength(3);
   expect(within(table).getByRole('cell', { name: 'Nov 20, 2026' })).toBeVisible();
   expect(within(table).getByText('80.0%')).toBeInTheDocument();
   // Corrected rows, not field corrections.
   expect(within(table).getByRole('button', { name: 'Show corrected rows for Nov 20, 2026' })).toHaveTextContent(/^1$/);
   // Two days of latency cannot be merged into period percentiles.
   const models = screen.getByRole('table', { name: 'Bedrock models' });
   expect(within(models).getAllByText('n/a')).toHaveLength(2);
});

const PROVIDER_LABELS = ['Cloud AI calls (Bedrock)', 'On-prem AI calls (office Nemotron)', 'On-prem failures', 'Blocked by the name guard'];
// The last four cells of a table row are the provider figures.
const providerCells = (table, rowIndex) => within(within(table).getAllByRole('row')[rowIndex]).getAllByRole('cell').slice(-4).map(c => c.textContent);
const usage = (bedrock, local, failed, piiBlocked) => ({ providerCalls: { bedrock, local }, local: { calls: local, succeeded: local - failed, failed }, piiBlocked });

test('shows cloud, on-prem and name-guard figures for the period, each day and each business', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({
      totals: { ...aggregate(days), ...usage(30, 20, 4, 5) },
      days: [{ ...days[0], ...usage(12, 9, 3, 2) }, { ...days[1], ...usage(18, 11, 1, 3) }],
      businesses: [{ entityId: 1, name: 'First business', ...usage(21, 14, 2, 1) }]
   });
   await mount();
   const cards = await screen.findByRole('group', { name: 'Key figures' });
   [30, 20, 4, 5].forEach((n, i) => expect(within(within(cards).getByRole('group', { name: PROVIDER_LABELS[i] })).getByText(String(n))).toBeVisible());
   const daily = screen.getByRole('table', { name: 'Daily AI accuracy' });
   const byBusiness = screen.getByRole('table', { name: 'AI accuracy by business' });
   PROVIDER_LABELS.forEach(label => {
      expect(within(daily).getByRole('columnheader', { name: label })).toBeInTheDocument();
      expect(within(byBusiness).getByRole('columnheader', { name: label })).toBeInTheDocument();
   });
   expect(providerCells(daily, 1)).toEqual(['12', '9', '3', '2']);
   expect(providerCells(daily, 2)).toEqual(['18', '11', '1', '3']);
   expect(providerCells(byBusiness, 1)).toEqual(['21', '14', '2', '1']);
});

test('provider figures missing from an older backend show as 0', async () => {
   // Totals exactly as an older server sends them, without the new fields.
   const { providerCalls, local, piiBlocked, ...oldTotals } = aggregate(days);
   fetchAiMonitoringSummary.mockResolvedValue({ totals: oldTotals, days, businesses: [{ entityId: 1, name: 'First business' }] });
   await mount();
   const cards = await screen.findByRole('group', { name: 'Key figures' });
   PROVIDER_LABELS.forEach(label => expect(within(within(cards).getByRole('group', { name: label })).getByText('0')).toBeVisible());
   expect(providerCells(screen.getByRole('table', { name: 'Daily AI accuracy' }), 1)).toEqual(['0', '0', '0', '0']);
   expect(providerCells(screen.getByRole('table', { name: 'AI accuracy by business' }), 1)).toEqual(['0', '0', '0', '0']);
});

test('provider figures are summed from the days when the server sends no totals', () => {
   const totals = aggregate([{ ...days[0], ...usage(12, 9, 3, 2) }, days[1], { ...days[1], ...usage(18, 11, 1, 3) }]);
   expect(totals).toMatchObject({ providerCalls: { bedrock: 30, local: 20 }, local: { calls: 20, succeeded: 16, failed: 4 }, piiBlocked: 5 });
});

const follows = (earlier, later) => expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

test('the page reads header, key figures, date filters, then the tables', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ days });
   await mount();
   const cards = await screen.findByRole('group', { name: 'Key figures' });
   const heading = screen.getByRole('heading', { level: 1, name: 'AI accuracy' });
   const from = screen.getByLabelText('From');
   follows(heading, cards);
   follows(cards, from);
   follows(screen.getByRole('button', { name: 'Refresh' }), screen.getByRole('table', { name: 'Daily AI accuracy' }));
});

test.each([
   ['loading', () => new Promise(() => {}), () => expect(screen.getByRole('status')).toHaveTextContent('Loading AI accuracy…')],
   ['an error', () => Promise.reject(new Error('Summary failed')), async () => expect(await screen.findByText('Summary failed')).toBeInTheDocument()],
   ['an empty period', () => Promise.resolve({ days: [] }), async () => expect(await screen.findByText('No tracker rows were processed in this period.')).toBeInTheDocument()]
])('the date filters stay available during %s', async (_name, answer, check) => {
   fetchAiMonitoringSummary.mockImplementation(answer);
   await mount();
   await check();
   expect(screen.getByLabelText('From')).toBeEnabled();
   expect(screen.getByLabelText('To')).toBeEnabled();
   const cards = screen.queryByRole('group', { name: 'Key figures' });
   if (cards) follows(cards, screen.getByLabelText('From'));
});

test('a range longer than 92 days is refused without calling the server', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ days });
   await mount();
   const today = phoenixToday();
   await act(async () => fireEvent.change(screen.getByLabelText('From'), { target: { value: addDays(today, -100) } }));
   expect(screen.getByText('Choose at most 92 days.')).toBeInTheDocument();
   expect(fetchAiMonitoringSummary).toHaveBeenCalledTimes(1);
});

test('endpoint not deployed (404) shows an empty state', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ notDeployed: true });
   await mount();
   expect(await screen.findByText(/AI monitoring is not available on this server yet/)).toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Key figures' })).toBeNull();
});

test('clicking a number lists the row IDs as plain text with a single link to Work review', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ days });
   fetchAiMonitoringRows.mockResolvedValue({ rows: [{ entryId: 501, reasonCode: 'judge_disagreed' }, { entryId: 502, reasonCodes: ['judge_disagreed', 'no_matching_job'] }] });
   await mount();
   await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
   expect(fetchAiMonitoringRows).toHaveBeenCalledWith(9001, 90013, { metric: 'held', day: '2026-11-21', entityId: null, limit: 50 });
   const panel = await screen.findByRole('region', { name: 'Rows behind the selected number' });
   expect(within(panel).getByText('Held on Nov 21, 2026')).toBeInTheDocument();
   const ids = within(panel).getByRole('list', { name: 'Row IDs' });
   expect(ids).toHaveTextContent('Row 501 – judge_disagreed');
   await waitFor(() => expect(ids).toHaveTextContent('Row 502 – judge_disagreed, no_matching_job'));
   // Work review has no per-row deep link, so the page links to it once and
   // does not pretend a row link will locate the row.
   expect(within(panel).getByRole('link', { name: 'Open Work review' })).toHaveAttribute('href', '/work/review');
   expect(within(panel).getAllByRole('link')).toHaveLength(1);
   expect(within(ids).queryByRole('link')).toBeNull();
});

test('the not_processed hold reason is shown as "Not processed yet"', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ days: [{ ...days[1], heldByReason: { not_processed: 3 } }] });
   fetchAiMonitoringRows.mockResolvedValue({ rows: [{ entryId: 501, reasonCode: 'not_processed' }] });
   await mount();
   expect(await screen.findByText('Held – Not processed yet: 3')).toBeInTheDocument();
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
   expect(await screen.findByRole('list', { name: 'Row IDs' })).toHaveTextContent('Row 501 – Not processed yet');
});

test('client-related hold codes are shown with client wording in the summary and drill-down', async () => {
   fetchAiMonitoringSummary.mockResolvedValue({ days: [{ ...days[1], heldByReason: { no_matching_customer: 3, new_customer_needs_addition: 2 } }] });
   fetchAiMonitoringRows.mockResolvedValue({ rows: [{ entryId: 501, reasonCodes: ['no_matching_customer', 'new_customer_needs_addition', 'ambiguous_customer_match'] }] });
   await mount();
   expect(await screen.findByText('Held – No client match: 3')).toBeInTheDocument();
   expect(screen.getByText('Held – New client – needs to be added: 2')).toBeInTheDocument();
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
   const ids = await screen.findByRole('list', { name: 'Row IDs' });
   expect(ids).toHaveTextContent('Row 501 – No client match, New client – needs to be added, Ambiguous client match');
   expect(ids).not.toHaveTextContent(/customer/i);
});

test('while a new business loads, the old counts are hidden; drill-down uses the business of the numbers shown', async () => {
   const next = deferred();
   fetchAiMonitoringSummary.mockResolvedValueOnce({ days }).mockImplementationOnce(() => next.promise);
   fetchAiMonitoringRows.mockResolvedValue({ rows: [] });
   await mount();
   expect(await screen.findByRole('button', { name: 'Show held rows for Nov 21, 2026' })).toBeInTheDocument();
   const picker = screen.getByLabelText(/Billing business/);
   await waitFor(() => expect(picker).toBeEnabled());
   await act(async () => fireEvent.change(picker, { target: { value: '900101' } }));
   expect(fetchAiMonitoringSummary).toHaveBeenLastCalledWith(9001, 90013, expect.objectContaining({ entityId: 900101 }));
   // The all-business counts cannot be clicked while the 900101 summary is pending.
   expect(screen.queryByRole('button', { name: 'Show held rows for Nov 21, 2026' })).toBeNull();
   expect(screen.queryByRole('table', { name: 'Daily AI accuracy' })).toBeNull();
   expect(screen.getByRole('status')).toHaveTextContent('Loading AI accuracy…');

   await act(async () => next.resolve({ days: [days[1]] }));
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
   expect(fetchAiMonitoringRows).toHaveBeenCalledTimes(1);
   expect(fetchAiMonitoringRows).toHaveBeenCalledWith(9001, 90013, { metric: 'held', day: '2026-11-21', entityId: 900101, limit: 50 });
});

describe('drill-down requests that resolve late', () => {
   test('two requests resolving out of order show only the latest selection', async () => {
      fetchAiMonitoringSummary.mockResolvedValue({ days });
      const held = deferred(), corrected = deferred();
      fetchAiMonitoringRows.mockImplementationOnce(() => held.promise).mockImplementationOnce(() => corrected.promise);
      await mount();
      await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Show corrected rows for Nov 20, 2026' })));
      await act(async () => corrected.resolve({ rows: [{ entryId: 701, reasonCode: 'job_changed' }] }));
      await act(async () => held.resolve({ rows: [{ entryId: 601, reasonCode: 'judge_disagreed' }] }));
      const panel = screen.getByRole('region', { name: 'Rows behind the selected number' });
      expect(within(panel).getByText('Corrected on Nov 20, 2026')).toBeInTheDocument();
      expect(panel).toHaveTextContent('Row 701');
      expect(panel).not.toHaveTextContent('Row 601');
   });

   test('closing the panel or changing the range discards the pending request', async () => {
      fetchAiMonitoringSummary.mockResolvedValue({ days });
      const first = deferred(), second = deferred();
      fetchAiMonitoringRows.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
      await mount();
      await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
      fireEvent.click(within(screen.getByRole('region', { name: 'Rows behind the selected number' })).getByRole('button', { name: 'Close' }));
      await act(async () => first.resolve({ rows: [{ entryId: 601 }] }));
      expect(screen.queryByRole('region', { name: 'Rows behind the selected number' })).toBeNull();

      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Show held rows for Nov 21, 2026' })));
      await act(async () => fireEvent.change(screen.getByLabelText('From'), { target: { value: addDays(phoenixToday(), -10) } }));
      await act(async () => second.resolve({ rows: [{ entryId: 602 }] }));
      expect(screen.queryByRole('region', { name: 'Rows behind the selected number' })).toBeNull();
      expect(fetchAiMonitoringSummary).toHaveBeenCalledTimes(2);
   });
});
