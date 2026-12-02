import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import ClientRatesPage from './ClientRatesPage';
import TimeAllocationPage from './TimeAllocationPage';
import WipAgingPage from './WipAgingPage';
import JobBudgetsPage from './JobBudgetsPage';
import TaxSeasonCapacityPage from './TaxSeasonCapacityPage';
import BillingPerformancePage from './BillingPerformancePage';
import * as api from '../../Services/ApiCalls/AnalyticsCalls';

// The real exclusions hook is used here: these tests cover what each report does when it fails.
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () =>
   Object.fromEntries(
      [
         'fetchExclusions',
         'fetchClientRates',
         'fetchTimeAllocation',
         'fetchWipAging',
         'fetchJobBudgets',
         'fetchTaxSeasonCapacity',
         'fetchBillingPerformance',
         'downloadClientRatesCsv',
         'downloadTimeAllocationCsv',
         'downloadYearEndPacket',
         'downloadBillingPerformance',
         'saveRateAgreement'
      ].map(name => [name, jest.fn()])
   )
);
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => null);
jest.mock('../../Components/DataGrids/PaginationGrid', () => () => null);
jest.mock('@mui/x-data-grid', () => ({
   ...jest.requireActual('@mui/x-data-grid'),
   DataGrid: ({ rows }) => (
      <div>
         {rows.map(row => (
            <div key={row.id}>{row.display_name || row.customer_name}</div>
         ))}
      </div>
   )
}));

const noDefaults = "Couldn't load the client filter list; showing all clients.";
const exclusions = { exclusions: { customers: [{ customer_id: 7, display_name: 'Firm entity' }], defaultExcludedIds: [7] } };
const billing = {
   period: { asOf: '2026-09-26', recordedThrough: '2026-09-26T17:00:00Z' },
   totals: { cost_status: 'estimated', estimated_cost_count: 0, unknown_cost_count: 0, entries: 1 },
   definitions: {},
   byEntity: [],
   cohorts: [],
   attribution: [],
   work: [],
   unattributed_legacy_work: { value: 0, hours: 0 }
};

// [name, page, fetch, successful response, text that only a loaded report shows]
const reports = [
   ['Client rates', ClientRatesPage, 'fetchClientRates', { clientRates: { years: [2025], clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, years: {} }], firm: { years: {}, last_full_year: 2025 } } }, 'Acme'],
   ['Time allocation', TimeAllocationPage, 'fetchTimeAllocation', { timeAllocation: { summary: { entries: 0, total_hours: 0, billable_hours: 0, nonbillable_hours: 0, work_entered_value: 0, billed_amount: 0 }, byWorkDescription: [], byCustomer: [], monthly: [], trackerByCategory: [] } }, 'Billable Hours'],
   ['WIP aging', WipAgingPage, 'fetchWipAging', { wipAging: [{ customer_id: 3, display_name: 'Acme', is_active: true }] }, 'Total Unbilled'],
   ['Job budgets', JobBudgetsPage, 'fetchJobBudgets', { jobBudgets: [{ customer_job_id: 1, customer_name: 'Acme', job_description: 'Return', budget: 100, actual: 20, consumed_pct: 20, is_complete: false }] }, 'Total Budget'],
   ['Tax season capacity', TaxSeasonCapacityPage, 'fetchTaxSeasonCapacity', { taxSeasonCapacity: { current: [], prior: [] } }, 'Peak Week'],
   ['Billing performance', BillingPerformancePage, 'fetchBillingPerformance', { billingPerformance: billing }, 'Cost basis: estimated']
];

const mount = Page =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <Page />
         </context.Provider>
      </MemoryRouter>
   );

beforeEach(() => {
   window.sessionStorage.clear();
   jest.spyOn(console, 'error').mockImplementation(() => {});
   api.fetchExclusions.mockResolvedValue(exclusions);
   reports.forEach(([, , fetch, response]) => api[fetch].mockResolvedValue(response));
});
afterEach(() => jest.restoreAllMocks());

test.each(reports)('%s: a failed first visit shows all clients, and Retry restores the firm defaults', async (_, Page, fetch, __, loaded) => {
   api.fetchExclusions.mockRejectedValueOnce(new Error('Offline'));
   mount(Page);
   expect((await screen.findByText(noDefaults)).closest('[role="alert"]')).toBeVisible();
   expect(await screen.findByText(loaded)).toBeVisible();
   expect(api[fetch]).toHaveBeenCalledWith(9001, 90013, expect.objectContaining({ exclude: [] }));

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText(loaded)).toBeInTheDocument();
   await waitFor(() => expect(api[fetch]).toHaveBeenLastCalledWith(9001, 90013, expect.objectContaining({ exclude: [7] })));
   expect(screen.queryByText(noDefaults)).not.toBeInTheDocument();
});

// Every failed report can repeat the same read.
test.each(reports)('%s: a failed report shows no figures, and Retry loads it', async (_, Page, fetch, __, loaded) => {
   api[fetch].mockRejectedValueOnce(new Error('Report unavailable'));
   mount(Page);
   expect(await screen.findByText('Report unavailable')).toBeInTheDocument();
   expect(screen.queryByText(loaded)).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText(loaded)).toBeInTheDocument();
   expect(screen.queryByText('Report unavailable')).not.toBeInTheDocument();
   expect(api[fetch]).toHaveBeenCalledTimes(2);
});

test('a selection saved in this session still applies when the exclusion list fails', async () => {
   window.sessionStorage.setItem('ds2_analytics_exclude_9001', '[9]');
   api.fetchExclusions.mockRejectedValue(new Error('Offline'));
   mount(ClientRatesPage);
   expect(await screen.findByText('Acme')).toBeInTheDocument();
   expect(screen.getByText('The exclusion list could not be loaded. Your saved exclusions still apply.')).toBeInTheDocument();
   await waitFor(() => expect(api.fetchClientRates).toHaveBeenCalledWith(9001, 90013, expect.objectContaining({ exclude: [9] })));
});

test.each(reports)('%s uses a section skeleton until the first report arrives', async (_, Page, fetch, response, loaded) => {
   let finish;
   api[fetch].mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
   mount(Page);
   await waitFor(() => expect(finish).toBeDefined());
   expect(screen.getByRole('status', { name: /^Loading / })).toBeVisible();
   finish(response);
   expect(await screen.findByText(loaded)).toBeVisible();
});
