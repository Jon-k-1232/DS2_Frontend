import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../App';
import TransactionsGrid from './TransactionsGrid';
import PaymentsGrid from './PaymentsGrid';
import WriteOffsGrid from './WriteOffsGrid';
import { fetchTransactions, fetchPayments, fetchWriteOffs } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../TransactionForms/AddTransaction/Payment', () => () => null);
jest.mock('../TransactionForms/AddTransaction/WriteOff', () => () => null);
jest.mock('../TransactionForms/AddTransaction/Time', () => () => null);
jest.mock('../TransactionForms/AddTransaction/Charge', () => () => null);
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchTransactions: jest.fn(), exportAllTransactions: jest.fn(), fetchPayments: jest.fn(), fetchWriteOffs: jest.fn() }));
// Stands in for the business picker: choose one business, or all of them again.
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ onChange }) => (
   <>
      <button onClick={() => onChange(9)}>One business</button>
      <button onClick={() => onChange(null)}>Every business</button>
   </>
));
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const businessHeader = () => document.querySelector('[role="columnheader"][data-field="billing_entity_name"]');

const customerHeader = () => document.querySelector('[role="columnheader"][data-field="customer_name"]');

const registers = [
   ['Work entries', TransactionsGrid, fetchTransactions, 'transactionsList', 'activeTransactionsData'],
   ['Payments', PaymentsGrid, fetchPayments, 'paymentsList', 'activePaymentsData'],
   ['Write-offs', WriteOffsGrid, fetchWriteOffs, 'writeOffsList', 'activeWriteOffsData']
];

const mountRegister = (Register, fetch, list, active) => {
   fetch.mockImplementation(async (_account, _user, _token, _page, _size, _search, business) => {
      const name = business ? 'Only client' : 'Any client';
      const grid = { columns: [{ field: 'customer_name' }, { field: 'billing_entity_name' }], rows: [{ id: 1, customer_name: name, billing_entity_name: 'Tax' }] };
      return { [list]: { [active]: { grid, pagination: { page: 1, limit: 20, totalItems: 1 } } } };
   });
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'admin' } }}>
            <Register customerData={{}} setCustomerData={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );
};

test.each(registers)('%s hides the business column while one business is listed', async (_, Register, fetch, list, active) => {
   mountRegister(Register, fetch, list, active);
   expect(await screen.findByText('Any client')).toBeInTheDocument();
   expect(businessHeader()).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'One business' }));
   expect(await screen.findByText('Only client')).toBeInTheDocument();
   await waitFor(() => expect(businessHeader()).not.toBeInTheDocument());

   fireEvent.click(screen.getByRole('button', { name: 'Every business' }));
   expect(await screen.findByText('Any client')).toBeInTheDocument();
   await waitFor(() => expect(businessHeader()).toBeInTheDocument());
});

test.each(registers)('%s restores the business column after another column is hidden under one business', async (_, Register, fetch, list, active) => {
   mountRegister(Register, fetch, list, active);
   await screen.findByText('Any client');
   fireEvent.click(screen.getByRole('button', { name: 'One business' }));
   await screen.findByText('Only client');
   await waitFor(() => expect(businessHeader()).not.toBeInTheDocument());

   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   fireEvent.click(await screen.findByRole('checkbox', { name: 'Client name' }));
   await waitFor(() => expect(customerHeader()).not.toBeInTheDocument());

   fireEvent.click(screen.getByRole('button', { name: 'Every business' }));
   await waitFor(() => expect(businessHeader()).toBeInTheDocument());
   // The user's own choice is kept.
   expect(customerHeader()).not.toBeInTheDocument();
});
