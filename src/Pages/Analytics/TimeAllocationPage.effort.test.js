import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import TimeAllocationPage from './TimeAllocationPage';
import { fetchTimeAllocation } from '../../Services/ApiCalls/AnalyticsCalls';

// The real report grid is used so header clicks really sort; only the data source is mocked.
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({ fetchTimeAllocation: jest.fn(), downloadTimeAllocationCsv: jest.fn(), downloadYearEndPacket: jest.fn() }));
jest.mock('./useExcludedCustomers', () => {
   const state = { ready: true, excludedIds: [], filter: null };
   return () => state;
});
jest.mock('../../Components/BillingEntities/EntityPicker', () => ({ value, onChange, all }) => (
   <select aria-label='Billing business' value={value || ''} onChange={e => onChange(Number(e.target.value) || null)}>
      {all && <option value=''>All businesses</option>}
      <option value='2'>Kimmel Financial Advisors</option>
   </select>
));
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

// Fixtures are built the way the contract builds effort: every breakdown
// partitions the same slices of work, so each adds up to the summary. Hours are
// chosen in exact hundredths so no apportioning is needed. An unknown-cost
// slice contributes no known cost.
const r2 = n => Math.round(n * 100) / 100;
const measuresOf = (slices, totalHours) => {
   const add = (list, f) => r2(list.reduce((a, s) => a + (s[f] || 0), 0));
   const unknown = slices.filter(s => s.cost_status === 'unknown');
   const estimated = slices.filter(s => s.cost_status === 'estimated');
   const billable = add(slices, 'billable');
   const nonbillable = add(slices, 'nonbillable');
   const unposted = add(slices, 'unposted');
   const hours = r2(billable + nonbillable + unposted);
   const known = add(slices, 'cost');
   return {
      hours,
      billable_hours: billable,
      nonbillable_hours: nonbillable,
      unposted_hours: unposted,
      share_of_hours_pct: totalHours > 0 ? r2((hours / totalHours) * 100) : null,
      labor_cost: unknown.length ? null : known,
      known_labor_cost: known,
      cost_status: unknown.length ? 'unknown' : estimated.length ? 'estimated' : 'recorded',
      estimated_cost_count: estimated.length,
      estimated_labor_cost: add(estimated, 'cost'),
      unknown_cost_count: unknown.length,
      unknown_cost_standard_value: 0,
      standard_work_value: 0,
      entries: slices.length
   };
};
const breakdown = (slices, total, keyOf, identify, nameField) => {
   const groups = new Map();
   for (const s of slices) {
      const key = keyOf(s);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
   }
   return [...groups.values()]
      .map(members => ({ ...identify(members[0]), ...measuresOf(members, total) }))
      .sort((a, b) => (nameField ? b.hours - a.hours || String(a[nameField]).localeCompare(String(b[nameField])) : a.year - b.year || a.month - b.month));
};
const report = slices => {
   const summary = measuresOf(slices, 0);
   const total = summary.hours;
   summary.share_of_hours_pct = total > 0 ? 100 : null;
   const byWorkType = breakdown(slices, total, s => s.work_type, s => ({ work_type: s.work_type }), 'work_type');
   const byClient = breakdown(slices, total, s => s.customer_id, s => ({ customer_id: s.customer_id, customer: s.customer }), 'customer');
   return {
      definitions: { scope: 'All tracked time.', hours: 'Hours = billable + non-billable + unposted.', labor_cost: 'Actual hours at the captured cost rate.', unposted: 'Unposted tracker work.' },
      availableYears: [2025],
      summary,
      byWorkType,
      byStaff: breakdown(slices, total, s => (s.user_id == null ? `name:${s.staff}` : `id:${s.user_id}`), s => ({ user_id: s.user_id, staff: s.staff, is_active: s.is_active }), 'staff'),
      byClient,
      byMonth: breakdown(slices, total, s => `${s.year}-${s.month}`, s => ({ year: s.year, month: s.month })),
      topClientsByHours: byClient.filter(r => r.customer_id != null).slice(0, 10),
      topWorkTypesByCost: [...byWorkType].sort((a, b) => b.known_labor_cost - a.known_labor_cost).slice(0, 10)
   };
};

const ANN = { user_id: 1, staff: 'Ann Lee', is_active: true };
const BEN = { user_id: 2, staff: 'Ben Ortiz', is_active: false };
const ALPHA = { customer_id: 11, customer: 'Client Alpha' };
const BETA = { customer_id: 12, customer: 'Client Beta' };
const PLANNING = 'Planning meeting';
const RESEARCH = 'Unposted tracker work: Research';

// Kimmel Financial Advisors never bills by time: no billable hours, only
// non-billable and unposted time. Eighty minutes (70 non-billable, 10
// unposted) are 1.33 hours: 1.17 + 0.16. `overrides` patches slices by index.
const kfaEffort = (overrides = {}) =>
   report(
      [
         { ...ANN, ...ALPHA, work_type: PLANNING, year: 2025, month: 3, nonbillable: 0.9, cost: 22.5 },
         { ...BEN, ...BETA, work_type: PLANNING, year: 2025, month: 4, nonbillable: 0.27, cost: 6.75 },
         { ...ANN, ...ALPHA, work_type: RESEARCH, year: 2025, month: 3, unposted: 0.1, cost: 2.5 },
         { ...BEN, ...BETA, work_type: RESEARCH, year: 2025, month: 4, unposted: 0.06, cost: 1.5 }
      ].map((s, i) => ({ cost_status: 'recorded', ...s, ...overrides[i] }))
   );
// A separate, consistent report for sorting: Ann has 10 unposted hours, Ben 2,
// which sort differently as numbers and as text.
const sortingEffort = () =>
   report([
      { ...ANN, ...ALPHA, work_type: PLANNING, year: 2025, month: 3, nonbillable: 2, cost: 50, cost_status: 'recorded' },
      { ...ANN, ...ALPHA, work_type: RESEARCH, year: 2025, month: 3, unposted: 10, cost: 250, cost_status: 'recorded' },
      { ...BEN, ...BETA, work_type: PLANNING, year: 2025, month: 4, nonbillable: 2, cost: 50, cost_status: 'recorded' },
      { ...BEN, ...BETA, work_type: RESEARCH, year: 2025, month: 4, unposted: 2, cost: 50, cost_status: 'recorded' }
   ]);
const legacy = () => ({
   availableYears: [2025],
   summary: { entries: 3, total_hours: 1.17, billable_hours: 0, nonbillable_hours: 1.17, billable_pct: 0, work_entered_value: 0, billed_amount: 0 },
   byWorkDescription: [{ work_description: 'Planning meeting', hours: 1.17, billed_amount: 0 }],
   byCustomer: [],
   monthly: [{ month: 3, billable_hours: 0, nonbillable_hours: 1.17 }],
   trackerByCategory: []
});
const respond = (effort, older = legacy()) => fetchTimeAllocation.mockResolvedValue({ timeAllocation: effort ? { ...older, effort } : older });

// JKA bills by time: every older billing figure is nonzero and distinct, so a
// value taken from the wrong field (or from effort) cannot pass unnoticed.
const GAMMA = { customer_id: 21, customer: 'Client Gamma' };
const DELTA = { customer_id: 22, customer: 'Client Delta' };
const jkaLegacy = () => ({
   availableYears: [2025],
   summary: { entries: 7, total_hours: 52.5, billable_hours: 40.5, nonbillable_hours: 12, billable_pct: 77.1, work_entered_value: 8100, billed_amount: 6450 },
   byWorkDescription: [
      { work_description: 'Tax return preparation', hours: 30.5, billed_amount: 4900 },
      { work_description: 'Bookkeeping', hours: 22, billed_amount: 1550 }
   ],
   byCustomer: [
      { ...GAMMA, hours: 33.5, billed_amount: 5200 },
      { ...DELTA, hours: 19, billed_amount: 1250 }
   ],
   monthly: [
      { month: 1, billable_hours: 25.5, nonbillable_hours: 4 },
      { month: 2, billable_hours: 15, nonbillable_hours: 8 }
   ],
   trackerByCategory: [
      { category: 'Client work', hours: 46.5 },
      { category: 'Administrative', hours: 9.25 }
   ]
});
// Labor cost $1,672.50 matches no older billing amount; unposted time also makes
// effort's total hours (55.75) differ from the older total (52.5).
const jkaEffort = () =>
   report(
      [
         { ...ANN, ...GAMMA, work_type: PLANNING, year: 2025, month: 1, billable: 25.5, cost: 765 },
         { ...BEN, ...DELTA, work_type: PLANNING, year: 2025, month: 2, billable: 15, cost: 450 },
         { ...ANN, ...GAMMA, work_type: PLANNING, year: 2025, month: 1, nonbillable: 4, cost: 120 },
         { ...BEN, ...DELTA, work_type: PLANNING, year: 2025, month: 2, nonbillable: 8, cost: 240 },
         { ...BEN, ...DELTA, work_type: RESEARCH, year: 2025, month: 2, unposted: 3.25, cost: 97.5 }
      ].map(s => ({ cost_status: 'recorded', ...s }))
   );

const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <TimeAllocationPage />
         </context.Provider>
      </MemoryRouter>
   );
const summary = () => screen.findByRole('region', { name: 'Effort summary' });
const cardValue = (region, label) => within(within(region).getByRole('group', { name: label })).getByText(/^(?:Unknown|[\d$,.]+)$/).textContent;
// Body rows of a breakdown grid once they have rendered.
const gridRows = async (name, count) => {
   const region = await screen.findByRole('region', { name });
   return waitFor(() => {
      const rows = within(region).getAllByRole('row').slice(1);
      expect(rows).toHaveLength(count);
      return rows;
   });
};
const cellText = (row, field) => row.querySelector(`[data-field="${field}"]:not([role="columnheader"])`).textContent;

beforeEach(() => {
   jest.clearAllMocks();
   respond(kfaEffort());
});

test('the KFA summary shows zero billable hours and reconciles to the total and the staff breakdown', async () => {
   mount();
   const region = await summary();
   expect(screen.getByRole('heading', { level: 1, name: 'Time allocation' })).toBeVisible();
   const hours = within(region).getByRole('group', { name: 'Total hours' });
   fireEvent.mouseOver(hours);
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Hours = billable + non-billable + unposted.');
   expect(cardValue(region, 'Billable hours')).toBe('0.00');
   expect(cardValue(region, 'Non-billable hours')).toBe('1.17');
   expect(cardValue(region, 'Unposted hours')).toBe('0.16');
   expect(cardValue(region, 'Total hours')).toBe('1.33');
   const parts = ['Billable hours', 'Non-billable hours', 'Unposted hours'].map(label => Number(cardValue(region, label)));
   expect(Math.round(parts.reduce((a, b) => a + b, 0) * 100)).toBe(Math.round(Number(cardValue(region, 'Total hours')) * 100));
   expect(within(region).getByText('Billable 0.00 + non-billable 1.17 + unposted 0.16 = 1.33 total hours')).toBeInTheDocument();
   expect(cardValue(region, 'Labor cost')).toBe('$33.25');

   // Each hour category of the staff breakdown adds up to the summary card.
   const rows = await gridRows('Effort by staff', 2);
   for (const [field, label] of [
      ['hours', 'Total hours'],
      ['billable_hours', 'Billable hours'],
      ['nonbillable_hours', 'Non-billable hours'],
      ['unposted_hours', 'Unposted hours']
   ]) {
      const total = rows.reduce((a, row) => a + Math.round(Number(cellText(row, field)) * 100), 0);
      expect(total).toBe(Math.round(Number(cardValue(region, label)) * 100));
   }
});

test('cost is labelled Estimated only when the contract flags estimated cost', async () => {
   respond(kfaEffort({ 1: { cost_status: 'estimated' } }));
   const { unmount } = mount();
   const cost = within(await summary()).getByRole('group', { name: 'Labor cost' });
   expect(within(cost).getByText('$33.25')).toBeInTheDocument();
   expect(within(cost).getByText('Estimated')).toBeInTheDocument();
   expect(within(cost).getByText(/1 estimated entry \(\$6\.75\)/)).toBeInTheDocument();
   unmount();

   respond(kfaEffort());
   mount();
   const recorded = within(await summary()).getByRole('group', { name: 'Labor cost' });
   expect(within(recorded).getByText('$33.25')).toBeInTheDocument();
   expect(within(recorded).queryByText('Estimated')).not.toBeInTheDocument();
});

test('unknown cost shows Unknown with the known part instead of a total', async () => {
   respond(kfaEffort({ 1: { cost_status: 'unknown', cost: 0 } }));
   mount();
   const region = await summary();
   expect(cardValue(region, 'Labor cost')).toBe('Unknown');
   expect(within(region).getByText(/the rest total \$26\.50/)).toBeInTheDocument();
});

test('sorting a numeric breakdown column reorders its rows', async () => {
   respond(sortingEffort());
   mount();
   expect((await gridRows('Effort by staff', 2)).map(r => cellText(r, 'staff_label'))).toEqual(['Ann Lee', 'Ben Ortiz']);
   const staff = screen.getByRole('region', { name: 'Effort by staff' });
   const names = () =>
      within(staff)
         .getAllByRole('row')
         .slice(1)
         .map(r => cellText(r, 'staff_label'));
   // Ascending numeric order puts 2 before 10; a text sort would keep "10" first.
   fireEvent.click(within(staff).getByRole('columnheader', { name: /Unposted hours/ }));
   await waitFor(() => expect(names()).toEqual(['Ben Ortiz', 'Ann Lee']));
});

test('a row mixing priced and unpriced work shows its known cost apart from the unknown total, marked estimated', async () => {
   respond(kfaEffort({ 0: { cost_status: 'estimated' }, 1: { cost_status: 'unknown', cost: 0 } }));
   mount();

   const rows = await gridRows('Effort by work type', 2);
   const gridRow = rows.find(r => r.textContent.includes(PLANNING));
   expect(within(gridRow).getByText('Unknown')).toBeInTheDocument();
   expect(within(gridRow).getByText('$22.50 (incl. estimated)')).toBeInTheDocument();

   const topWork = screen.getByRole('region', { name: 'Top work types by labor cost' });
   const topRow = within(topWork).getByText(PLANNING).closest('tr');
   expect(within(topRow).getByText('Unknown')).toBeInTheDocument();
   expect(within(topRow).getByText('$22.50 (incl. estimated)')).toBeInTheDocument();

   // A fully priced row in the same grid carries no estimated mark.
   const pricedRow = rows.find(r => r.textContent.includes(RESEARCH));
   expect(within(pricedRow).getAllByText('$4.00')).toHaveLength(2);
});

test('staff and clients that share a name are told apart by ID, and unmatched tracker names are labelled', async () => {
   const ann2 = { user_id: 3, staff: 'Ann Lee', is_active: true };
   const unmatched = { user_id: null, staff: 'Ann Lee', is_active: null };
   const alpha2 = { customer_id: 13, customer: 'Client Alpha' };
   respond(
      report([
         { ...ANN, ...ALPHA, work_type: PLANNING, year: 2025, month: 3, nonbillable: 3, cost: 75, cost_status: 'recorded' },
         { ...ann2, ...alpha2, work_type: PLANNING, year: 2025, month: 3, nonbillable: 2, cost: 50, cost_status: 'recorded' },
         { ...unmatched, ...alpha2, work_type: RESEARCH, year: 2025, month: 3, unposted: 0.5, cost: 12.5, cost_status: 'recorded' }
      ])
   );
   mount();

   const staff = (await gridRows('Effort by staff', 3)).map(r => cellText(r, 'staff_label'));
   expect(staff).toEqual(['Ann Lee (#1)', 'Ann Lee (#3)', 'Ann Lee (unmatched tracker name)']);
   const clients = (await gridRows('Effort by client', 2)).map(r => cellText(r, 'customer_label'));
   expect(clients).toEqual(['Client Alpha (#11)', 'Client Alpha (#13)']);
   const topClients = screen.getByRole('region', { name: 'Top clients by hours' });
   expect(within(topClients).getByText('Client Alpha (#11)')).toBeInTheDocument();
   expect(within(topClients).getByText('Client Alpha (#13)')).toBeInTheDocument();
});

test('monthly effort, breakdowns and top lists come from the effort payload', async () => {
   mount();
   const months = await gridRows('Effort by month (includes unposted time)', 2);
   const month = screen.getByRole('region', { name: 'Effort by month (includes unposted time)' });
   expect(within(month).getByRole('columnheader', { name: /Unposted hours/ })).toBeInTheDocument();
   expect(cellText(months[0], 'period')).toBe('Mar 2025');
   expect(cellText(months[0], 'unposted_hours')).toBe('0.10');
   const topClients = screen.getByRole('region', { name: 'Top clients by hours' });
   expect(within(topClients).getByText('Client Alpha')).toBeInTheDocument();
   const topWork = screen.getByRole('region', { name: 'Top work types by labor cost' });
   expect(within(topWork).getByText(RESEARCH)).toBeInTheDocument();
   // The posted-work and billing sections stay alongside effort.
   const posted = screen.getByRole('region', { name: 'Posted work and billing' });
   expect(within(posted).getByRole('group', { name: 'Total hours' })).toBeInTheDocument();
   // The region label alone is not enough: the tile's visible caption must be there too.
   expect(within(posted).getByText('Total hours', { exact: true })).toBeVisible();
   // The posted top-clients table has its own region, separate from the effort list of the same title.
   const postedTopClients = screen.getByRole('region', { name: 'Posted top clients by hours' });
   expect(within(postedTopClients).getByText('Top clients by hours', { exact: true })).toBeVisible();
   expect(screen.getByText('By work description')).toBeInTheDocument();
});

// Cell text of every row in the older (non-effort) table under a heading.
// "Top clients by hours" is also an effort heading, so the older table is found by its own region name.
const legacyRows = heading => {
   let scope;
   if (heading === 'Top clients by hours') {
      scope = within(screen.getByRole('region', { name: 'Posted top clients by hours' }));
      // The region label only separates the two tables; the visible title must still be exact.
      expect(scope.getByText('Top clients by hours', { exact: true })).toBeVisible();
   } else {
      scope = within(screen.getByText(heading).closest('.MuiPaper-root'));
   }
   return scope.getAllByRole('row').map(row => Array.from(row.querySelectorAll('th, td'), cell => cell.textContent));
};
// The posted tiles sit in their own region beside effort, and directly on the page without it.
const postedScope = () => screen.queryByRole('region', { name: 'Posted work and billing' }) || document.body;
const expectJkaLegacyFigures = () => {
   const posted = postedScope();
   for (const [label, value] of [
      ['Total hours', '52.50'],
      ['Billable hours', '40.50'],
      ['Non-billable hours', '12.00'],
      ['Work entered value', '$8,100.00'],
      ['Net issued', '$6,450.00']
   ]) {
      expect(cardValue(posted, label)).toBe(value);
   }
   expect(within(within(posted).getByRole('group', { name: 'Total hours' })).getByText('7 entries')).toBeInTheDocument();
   expect(within(within(posted).getByRole('group', { name: 'Billable hours' })).getByText('77.1% of total')).toBeInTheDocument();
   // The empty cells hold the hours bars.
   expect(legacyRows('By work description')).toEqual([
      ['Work', 'Hours', '', 'Net issued'],
      ['Tax return preparation', '30.50', '', '$4,900.00'],
      ['Bookkeeping', '22.00', '', '$1,550.00']
   ]);
   expect(legacyRows('By month')).toEqual([
      ['Jan', '', '29.50'],
      ['Feb', '', '23.00']
   ]);
   expect(legacyRows('Top clients by hours')).toEqual([
      ['Client Gamma (#21)', '33.50', '$5,200.00'],
      ['Client Delta (#22)', '19.00', '$1,250.00']
   ]);
   expect(legacyRows('Raw tracker by category')).toEqual([
      ['Client work', '46.50', ''],
      ['Administrative', '9.25', '']
   ]);
};

test('older billing figures are unchanged by effort and still show without it', async () => {
   respond(jkaEffort(), jkaLegacy());
   const { unmount } = mount();
   const region = await summary();
   expect(cardValue(region, 'Labor cost')).toBe('$1,672.50');
   expect(cardValue(region, 'Total hours')).toBe('55.75');
   expectJkaLegacyFigures();
   unmount();

   respond(null, jkaLegacy());
   mount();
   await screen.findByRole('group', { name: 'Work entered value' });
   expectJkaLegacyFigures();
   expect(screen.queryByRole('region', { name: 'Effort summary' })).not.toBeInTheDocument();
   expect(screen.queryByRole('region', { name: /^(Effort by|Top clients by hours|Top work types)/ })).not.toBeInTheDocument();
   expect(screen.queryByText('Posted work and billing')).not.toBeInTheDocument();
   expect(screen.queryByText('$1,672.50')).not.toBeInTheDocument();
   // Two full renders with role queries over four grids can outlast the 5s default.
}, 20000);

test('the all-businesses selection is passed through', async () => {
   mount();
   await summary();
   // The mock offers this option only when the page passes `all`.
   expect(screen.getByRole('option', { name: 'All businesses' })).toBeInTheDocument();
   expect(fetchTimeAllocation).toHaveBeenLastCalledWith(9001, 90013, expect.objectContaining({ entityId: null }));
   fireEvent.change(screen.getByLabelText('Billing business'), { target: { value: '2' } });
   await waitFor(() => expect(fetchTimeAllocation).toHaveBeenLastCalledWith(9001, 90013, expect.objectContaining({ entityId: 2 })));
   await summary();
   fireEvent.change(screen.getByLabelText('Billing business'), { target: { value: '' } });
   await waitFor(() => expect(fetchTimeAllocation).toHaveBeenLastCalledWith(9001, 90013, expect.objectContaining({ entityId: null })));
   expect(await summary()).toBeInTheDocument();
});

// Each element appears after the one before it in document order.
const expectInOrder = elements =>
   elements.reduce((before, after) => {
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return after;
   });

test('page order is header, page summary, filters, then the report, with and without effort', async () => {
   const { unmount } = mount();
   const effortSummary = await summary();
   expectInOrder([
      screen.getByRole('heading', { level: 1, name: 'Time allocation' }),
      effortSummary,
      screen.getByRole('button', { name: 'Year-end packet' }),
      await screen.findByRole('region', { name: 'Effort by work type' }),
      screen.getByText('Posted work and billing'),
      within(screen.getByRole('region', { name: 'Posted work and billing' })).getByRole('group', { name: 'Total hours' }),
      screen.getByText('By work description')
   ]);
   unmount();

   respond(null);
   mount();
   const postedTiles = await screen.findByRole('group', { name: 'Total hours' });
   expect(screen.queryByText('Posted work and billing')).not.toBeInTheDocument();
   expectInOrder([
      screen.getByRole('heading', { level: 1, name: 'Time allocation' }),
      postedTiles,
      screen.getByRole('button', { name: 'Year-end packet' }),
      screen.getByText('By work description')
   ]);
}, 20000);

test('a response without effort still renders the older sections', async () => {
   respond(null);
   mount();
   expect(await screen.findByText('Billable hours')).toBeInTheDocument();
   expect(screen.getByText('By work description')).toBeInTheDocument();
   expect(screen.queryByRole('region', { name: 'Effort summary' })).not.toBeInTheDocument();
});
