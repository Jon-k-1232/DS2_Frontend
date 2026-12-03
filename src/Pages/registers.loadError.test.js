import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../App';
import Customers from './Customer/CustomerGrids/CustomerGrid';
import InvoicesGrid from './Invoices/InvoiceGrids/InvoicesGrid';
import TransactionsGrid from './Transactions/TransactionGrids/TransactionsGrid';
import PaymentsGrid from './Transactions/TransactionGrids/PaymentsGrid';
import WriteOffsGrid from './Transactions/TransactionGrids/WriteOffsGrid';
import { fetchCustomers, fetchInvoices, fetchTransactions, fetchPayments, fetchWriteOffs } from '../Services/ApiCalls/FetchCalls';

jest.mock('../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../Services/ApiCalls/FetchCalls', () => ({
   fetchCustomers: jest.fn(),
   fetchInvoices: jest.fn(),
   fetchTransactions: jest.fn(),
   exportAllTransactions: jest.fn(),
   fetchPayments: jest.fn(),
   fetchWriteOffs: jest.fn()
}));
jest.mock('./Customer/CustomerForms/AddCustomer/NewCustomer', () => () => null);
jest.mock('./Transactions/TransactionForms/AddTransaction/Payment', () => () => null);
jest.mock('./Transactions/TransactionForms/AddTransaction/WriteOff', () => () => null);
jest.mock('./Transactions/TransactionForms/AddTransaction/Time', () => () => null);
jest.mock('./Transactions/TransactionForms/AddTransaction/Charge', () => () => null);
jest.mock('../Components/BillingEntities/EntityPicker', () => () => null);
jest.mock('../Components/DataGrids/PaginationGrid', () => props => (
   <div>
      {props.renderToolbarContent?.()}
      <p data-testid='empty-label'>{props.emptyLabel || 'No records to show for this selection.'}</p>
      {props.tableData.rows.map((row, index) => (
         <div key={index}>{row.customer_name}</div>
      ))}
   </div>
));

const page = (list, active, rows, status) => ({
   ...(status ? { status } : {}),
   [list]: { [active]: { grid: { rows, columns: [{ field: 'customer_name' }] }, pagination: { page: 1, limit: 20, totalItems: rows.length } } }
});

const registers = [
   ['Clients', Customers, fetchCustomers, 'customersList', 'activeCustomerData', 'Clients could not be loaded.'],
   ['Invoices', InvoicesGrid, fetchInvoices, 'invoicesList', 'activeInvoiceData', 'Invoices could not be loaded.'],
   ['Work entries', TransactionsGrid, fetchTransactions, 'transactionsList', 'activeTransactionsData', 'Charges and time could not be loaded.'],
   ['Payments', PaymentsGrid, fetchPayments, 'paymentsList', 'activePaymentsData', 'Payments could not be loaded.'],
   ['Write-offs', WriteOffsGrid, fetchWriteOffs, 'writeOffsList', 'activeWriteOffsData', 'Write-offs could not be loaded.']
];

function renderRegister(Register) {
   return render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'admin' } }}>
            <Register customerData={{}} setCustomerData={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );
}

test.each(registers)('%s: a failed load is an error, not an empty list, and Retry refetches', async (_, Register, fetch, list, active, message) => {
   fetch.mockResolvedValue(page(list, active, [], 500));
   renderRegister(Register);
   expect(await screen.findByRole('alert')).toHaveTextContent(message);
   expect(screen.getByTestId('empty-label')).toHaveTextContent(message);
   const calls = fetch.mock.calls.length;

   fetch.mockResolvedValue(page(list, active, [{ id: 1, customer_name: 'Acme' }]));
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Acme')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetch).toHaveBeenCalledTimes(calls + 1);
});

test.each(registers)('%s: typing and erasing before debounce preserves the current load error and Retry', async (_, Register, fetch, list, active, message) => {
   jest.useFakeTimers();
   try {
      let finish;
      const pending = new Promise(resolve => { finish = resolve; });
      fetch.mockReturnValue(pending);
      renderRegister(Register);
      const calls = fetch.mock.calls.length;
      const search = screen.getByRole('textbox');

      fireEvent.change(search, { target: { value: 'a' } });
      await act(async () => finish(page(list, active, [], 500)));
      fireEvent.change(search, { target: { value: '' } });
      act(() => jest.advanceTimersByTime(300));

      expect(fetch).toHaveBeenCalledTimes(calls);
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
   } finally {
      jest.useRealTimers();
   }
});

test('the payments register shows the server message for a failed page', async () => {
   fetchPayments.mockResolvedValue({ status: 500, message: 'Payment history is unavailable.' });
   renderRegister(PaymentsGrid);
   expect(await screen.findByRole('alert')).toHaveTextContent('Payment history is unavailable.');
});
