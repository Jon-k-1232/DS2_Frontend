import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccountsReceivablePage from './AccountsReceivablePage';
import { context } from '../../App';
import { fetchARAging } from '../../Services/ApiCalls/AccountsReceivableCalls';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AccountsReceivableCalls', () => ({ fetchARAging: jest.fn(), downloadARAgingCsv: jest.fn() }));

const answer = name => ({ arAging: { customers: [{ customer_id: 2, display_name: name, total_outstanding: 40, bucket_0_30: 40 }], pagination: { totalPages: 3, totalItems: 120 } } });
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <AccountsReceivablePage />
      </context.Provider>
   );
const expectNoResults = () => {
   expect(screen.queryByRole('table')).not.toBeInTheDocument();
   expect(screen.queryByText(/No balances match/)).not.toBeInTheDocument();
   expect(screen.queryByText('Page totals')).not.toBeInTheDocument();
   expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
   expect(screen.queryByText(/with outstanding balance/)).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
};

test.each([
   ['a rejected request', () => Promise.reject(new Error('Network Error'))],
   ['an error status in the body', () => Promise.resolve({ status: 500, message: 'Network Error' })]
])('a failed first load after %s is not an empty result, and Retry shows the balances', async (_name, failure) => {
   fetchARAging.mockImplementationOnce(failure).mockResolvedValue(answer('Recovered client'));
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Accounts receivable could not be loaded. Network Error');
   expectNoResults();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Recovered client')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a failed business change removes the earlier balances, and Retry uses the selected business and date', async () => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 1, name: 'Tax', active: true }, { billing_entity_id: 2, name: 'Advisory', active: true }] });
   let offline = true;
   fetchARAging.mockImplementation(async (_a, _u, filters) => {
      if (filters.entityId !== 2) return answer('Earlier client');
      if (offline) throw new Error('Network Error');
      return answer('Advisory client');
   });
   mount();
   await screen.findByText('Earlier client');
   fireEvent.change(screen.getByLabelText('Aging as of'), { target: { value: '2026-08-31' } });
   await screen.findByText('Earlier client');
   await screen.findByRole('option', { name: 'Advisory' });

   fireEvent.change(screen.getByLabelText('Billing business'), { target: { value: '2' } });

   expect(await screen.findByRole('alert')).toHaveTextContent('Network Error');
   expect(screen.queryByText('Earlier client')).not.toBeInTheDocument();
   expectNoResults();

   offline = false;
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Advisory client')).toBeInTheDocument();
   await waitFor(() => expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled());
   expect(fetchARAging).toHaveBeenLastCalledWith(9001, 90013, expect.objectContaining({ entityId: 2, asOf: '2026-08-31' }), 'local');
});
