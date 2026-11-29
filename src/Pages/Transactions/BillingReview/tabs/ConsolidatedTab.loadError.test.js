import { fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../../App';
import ConsolidatedTab from './ConsolidatedTab';
import { fetchConsolidatedTransactions, fetchDistinctEntities } from '../../../../Services/ApiCalls/BillingReviewCalls';
import useJobChoices from '../../../../Components/Lookups/useJobChoices';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchConsolidatedTransactions: jest.fn(), fetchDistinctEntities: jest.fn(), fetchEarliestUnbilledMonth: jest.fn(), updateFinalizedTransaction: jest.fn() }));
jest.mock('../../../Jobs/JobForms/AddJob/NewJob', () => () => null);
jest.mock('../../../../Components/Lookups/useJobChoices', () => jest.fn());

test('a failed load shows no totals, and Retry restores the transactions', async () => {
   useJobChoices.mockReturnValue({ rows: [], loading: false, error: '' });
   fetchDistinctEntities.mockResolvedValue([]);
   fetchConsolidatedTransactions.mockResolvedValue({ transactions: [], totalSum: 0, totalCount: 0, error: 'Network Error' });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <ConsolidatedTab period='month' customerData={{}} setCustomerData={() => {}} />
      </context.Provider>
   );
   expect(await screen.findByRole('alert')).toHaveTextContent('Transactions could not be loaded. Network Error');
   expect(screen.queryByText(/matching transaction/)).not.toBeInTheDocument();
   expect(screen.queryByText(/\$0\.00/)).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   fetchConsolidatedTransactions.mockResolvedValue({
      transactions: [{ transaction_id: 21, customer_id: 1, customer_display_name: 'Recovered client', transaction_date: '2026-09-25', quantity: 1, unit_cost: 100, total_transaction: 100, general_work_description_id: 5 }],
      totalCount: 1,
      totalSum: 100
   });
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Recovered client')).toBeInTheDocument();
   expect(screen.getByText(/1 matching transaction · \$100\.00 total/)).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});
