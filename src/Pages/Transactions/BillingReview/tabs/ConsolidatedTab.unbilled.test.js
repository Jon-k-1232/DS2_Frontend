import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import { context } from '../../../../App';
import ConsolidatedTab from './ConsolidatedTab';
import useJobChoices from '../../../../Components/Lookups/useJobChoices';

// The real BillingReviewCalls run here, so a failed request travels the production path.
jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Jobs/JobForms/AddJob/NewJob', () => () => null);
jest.mock('../../../../Components/Lookups/useJobChoices', () => jest.fn());
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);

const older = { transaction_id: 31, customer_id: 1, customer_display_name: 'Older unbilled client', transaction_date: '2025-02-14', quantity: 2, unit_cost: 100, total_transaction: 200, general_work_description_id: 5 };
const requests = path => axios.get.mock.calls.filter(([url]) => url.includes(path));
const transactions = { transactions: [older], totalSum: 200, totalCount: 1 };
const serve = ({ weekly = () => transactions, start = () => ({ start: '2025-02-01' }), entities = () => ({ entities: [] }) } = {}) =>
   axios.get.mockImplementation(async url => {
      if (url.includes('/earliest-unbilled-month/')) return { data: start() };
      if (url.includes('/distinct-entities/')) return { data: entities() };
      return { status: 200, data: weekly() };
   });
const queryTotals = () => screen.queryByRole('group', { name: 'Matching work entries' });
const expectTotals = () => {
   expect(within(screen.getByRole('group', { name: 'Matching work entries' })).getByText('1')).toBeInTheDocument();
   expect(within(screen.getByRole('group', { name: 'Total amount' })).getByText('$200.00')).toBeInTheDocument();
};
const offline = () => {
   throw new Error('Network Error');
};
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <ConsolidatedTab period='unbilled' customerData={{}} setCustomerData={() => {}} />
      </context.Provider>
   );

beforeEach(() => {
   useJobChoices.mockReturnValue({ rows: [], loading: false, error: '' });
   jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test.each([
   ['a network failure', offline],
   ['an error status in the body', () => ({ status: 500, message: 'Network Error' })]
])('after %s in the earliest-month lookup nothing is queried until Retry finds the older start', async (_name, failure) => {
   serve({ start: failure });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('The earliest unbilled month could not be loaded, so no work entries are shown yet. Network Error');
   expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled();
   // A filter change must not slip a query in with the provisional start.
   fireEvent.click(screen.getByRole('checkbox', { name: /AI auto-inserted only/ }));
   expect(requests('/billing-review/weekly/')).toHaveLength(0);
   expect(queryTotals()).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   serve();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Older unbilled client')).toBeInTheDocument();
   expectTotals();
   expect(screen.getByLabelText('Start')).toHaveAttribute('type', 'date');
   expect(screen.getByLabelText('End')).toHaveAttribute('type', 'date');
   expect(screen.getByLabelText('Start')).toHaveValue('2025-02-01');
   expect(requests('/billing-review/weekly/').map(([, options]) => options.params.start)).toEqual(['2025-02-01']);
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a successful lookup with no unbilled month queries from the first of this month', async () => {
   serve({ start: () => ({ start: null }) });
   mount();
   await waitFor(() => expect(requests('/billing-review/weekly/')).toHaveLength(1));
   const first = new Date();
   first.setUTCDate(1);
   expect(requests('/billing-review/weekly/')[0][1].params.start).toBe(first.toISOString().slice(0, 10));
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

const requestedRanges = () => requests('/billing-review/weekly/').map(([, { params }]) => [params.start, params.end]);
// What a native date input emits while "2026" is typed into its year segment:
// the first three digits query nothing, and the last one queries once.
const typeYear = async (input, monthDay) => {
   const before = requests('/billing-review/weekly/').length;
   const typeDigit = (key, year) => {
      fireEvent.keyDown(input, { key });
      fireEvent.change(input, { target: { value: `${year}-${monthDay}` } });
      expect(input).toHaveValue(`${year}-${monthDay}`);
   };
   for (const [key, year] of [['2', '0002'], ['0', '0020'], ['2', '0202']]) {
      typeDigit(key, year);
      expect(requests('/billing-review/weekly/')).toHaveLength(before);
   }
   typeDigit('6', '2026');
   await waitFor(() => expect(requests('/billing-review/weekly/')).toHaveLength(before + 1));
};

test('a typed year queries once, on its final digit and before the field is left', async () => {
   serve();
   mount();
   await screen.findByText('Older unbilled client');
   const [[initialStart, initialEnd]] = requestedRanges();
   const start = screen.getByLabelText('Start');
   const end = screen.getByLabelText('End');

   await typeYear(start, '03-01');
   expect(requestedRanges()).toEqual([[initialStart, initialEnd], ['2026-03-01', initialEnd]]);
   fireEvent.blur(start);

   await typeYear(end, '04-30');
   expect(requestedRanges()).toEqual([[initialStart, initialEnd], ['2026-03-01', initialEnd], ['2026-03-01', '2026-04-30']]);
   fireEvent.keyDown(end, { key: 'Enter' });
   fireEvent.blur(end);
   expect(requests('/billing-review/weekly/')).toHaveLength(3);
});

test('typing a two-digit month or day requests only the completed segment', async () => {
   serve();
   mount();
   await screen.findByText('Older unbilled client');
   const start = screen.getByLabelText('Start');
   const [[initialStart, end]] = requestedRanges();
   const typeDigit = (key, value) => {
      fireEvent.keyDown(start, { key });
      fireEvent.change(start, { target: { value } });
      fireEvent.keyUp(start, { key });
      expect(start).toHaveValue(value);
   };

   typeDigit('1', '2025-01-01');
   expect(requestedRanges()).toEqual([[initialStart, end]]);
   typeDigit('2', '2025-12-01');
   expect(requestedRanges()).toEqual([[initialStart, end], ['2025-12-01', end]]);
   typeDigit('2', '2025-12-02');
   expect(requestedRanges()).toHaveLength(2);
   typeDigit('3', '2025-12-23');
   expect(requestedRanges()).toEqual([[initialStart, end], ['2025-12-01', end], ['2025-12-23', end]]);
   fireEvent.blur(start);
   await screen.findByText('Older unbilled client');
   expect(requestedRanges()).toHaveLength(3);
});

test('leaving a half-typed year restores the date in use, and a picked date applies at once', async () => {
   serve();
   mount();
   await screen.findByText('Older unbilled client');
   const start = screen.getByLabelText('Start');

   fireEvent.keyDown(start, { key: '2' });
   fireEvent.change(start, { target: { value: '0002-02-01' } });
   fireEvent.keyDown(start, { key: 'Enter' });
   fireEvent.blur(start);
   expect(start).toHaveValue('2025-02-01');
   expect(requests('/billing-review/weekly/')).toHaveLength(1);

   // The calendar picker: one change with no key pressed.
   fireEvent.change(start, { target: { value: '2025-01-15' } });
   await waitFor(() => expect(requests('/billing-review/weekly/')).toHaveLength(2));
   expect(requestedRanges()[1][0]).toBe('2025-01-15');
});

test('an explicit 01 or a calendar pick finishes the date without leaving the field', async () => {
   serve();
   mount();
   await screen.findByText('Older unbilled client');
   const start = screen.getByLabelText('Start');
   const [[initialStart, end]] = requestedRanges();
   fireEvent.keyDown(start, { key: '0' });
   fireEvent.keyDown(start, { key: '1' });
   fireEvent.change(start, { target: { value: '2025-01-01' } });
   expect(requestedRanges()).toEqual([[initialStart, end], ['2025-01-01', end]]);

   fireEvent.keyDown(start, { key: '2' });
   fireEvent.change(start, { target: { value: '2025-01-02' } });
   expect(requestedRanges()).toHaveLength(2);
   fireEvent.pointerDown(start);
   fireEvent.change(start, { target: { value: '2025-02-03' } });
   expect(requestedRanges()).toEqual([[initialStart, end], ['2025-01-01', end], ['2025-02-03', end]]);
   await screen.findByText('Older unbilled client');
});

test('a failed entity lookup has its own Retry and leaves the loaded work visible', async () => {
   serve({ entities: offline });
   mount();
   expect(await screen.findByText('Older unbilled client')).toBeInTheDocument();
   expect(await screen.findByRole('alert')).toHaveTextContent('Tracker business choices could not be loaded. Network Error');

   serve({ entities: () => ({ entities: ['Recovered entity'] }) });
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
   expect(screen.getByText('Older unbilled client')).toBeInTheDocument();
   expect(requests('/billing-review/weekly/')).toHaveLength(1);
   fireEvent.mouseDown(screen.getByText('Tracker business', { selector: 'label' }).parentElement.querySelector('[aria-haspopup="listbox"]'));
   expect(await screen.findByRole('option', { name: 'Recovered entity' })).toBeInTheDocument();
});

test('a failure status in the unbilled list hides totals until Retry restores the rows', async () => {
   serve({ weekly: () => ({ status: 500, message: 'Unavailable' }) });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Work entries could not be loaded. Unavailable');
   expect(queryTotals()).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   serve();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Older unbilled client')).toBeInTheDocument();
   expectTotals();
   expect(requests('/billing-review/weekly/')).toHaveLength(2);
});
