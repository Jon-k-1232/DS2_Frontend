import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
   expect(await screen.findByRole('alert')).toHaveTextContent('The earliest unbilled month could not be loaded, so no transactions are shown yet. Network Error');
   expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled();
   // A filter change must not slip a query in with the provisional start.
   fireEvent.click(screen.getByRole('checkbox', { name: /AI auto-inserted only/ }));
   expect(requests('/billing-review/weekly/')).toHaveLength(0);
   expect(screen.queryByText(/matching transaction/)).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   serve();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Older unbilled client')).toBeInTheDocument();
   expect(screen.getByText(/1 matching transaction · \$200\.00 total/)).toBeInTheDocument();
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

test('a failed entity lookup has its own Retry and leaves the loaded work visible', async () => {
   serve({ entities: offline });
   mount();
   expect(await screen.findByText('Older unbilled client')).toBeInTheDocument();
   expect(await screen.findByRole('alert')).toHaveTextContent('Entity choices could not be loaded. Network Error');

   serve({ entities: () => ({ entities: ['Recovered entity'] }) });
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
   expect(screen.getByText('Older unbilled client')).toBeInTheDocument();
   expect(requests('/billing-review/weekly/')).toHaveLength(1);
   fireEvent.mouseDown(screen.getByText('Entity', { selector: 'label' }).parentElement.querySelector('[aria-haspopup="listbox"]'));
   expect(await screen.findByRole('option', { name: 'Recovered entity' })).toBeInTheDocument();
});

test('a failure status in the unbilled list hides totals until Retry restores the rows', async () => {
   serve({ weekly: () => ({ status: 500, message: 'Unavailable' }) });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Transactions could not be loaded. Unavailable');
   expect(screen.queryByText(/matching transaction/)).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   serve();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Older unbilled client')).toBeInTheDocument();
   expect(screen.getByText(/1 matching transaction · \$200\.00 total/)).toBeInTheDocument();
   expect(requests('/billing-review/weekly/')).toHaveLength(2);
});
