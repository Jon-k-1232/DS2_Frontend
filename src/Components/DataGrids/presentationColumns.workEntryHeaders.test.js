import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TransactionsGrid from '../../Pages/Transactions/TransactionGrids/TransactionsGrid';
import InvoiceWriteOffs from '../../Pages/Invoices/InvoiceDetails/InvoiceWriteOffs';
import { context } from '../../App';
import { fetchTransactions } from '../../Services/ApiCalls/FetchCalls';
import { gridFor } from '../../Services/listViews';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/FetchCalls', () => ({ fetchTransactions: jest.fn(), exportAllTransactions: jest.fn() }));
jest.mock('../../Pages/Transactions/TransactionForms/AddTransaction/Charge', () => () => <div>Charge form</div>);
jest.mock('../../Pages/Transactions/TransactionForms/AddTransaction/Time', () => () => <div>Time form</div>);
jest.mock('../BillingEntities/EntityPicker', () => ({ label }) => <button>{label}</button>);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: text => ({ width: String(text).length * 7 }) });
   fetchTransactions.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

const headers = () => screen.getAllByRole('columnheader').map(h => h.textContent);

test('the work entries register labels the date and type columns as work entries', async () => {
   const rows = [{ transaction_id: 11, customer_id: 3, customer_name: 'Sample client', transaction_type: 'Time', transaction_date: '2026-09-15' }];
   const customerData = { transactionsList: { activeTransactionsData: { grid: gridFor(rows), pagination: { page: 1, limit: 20, totalItems: 1 }, searchTerm: '' } } };
   await act(async () => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
               <TransactionsGrid customerData={customerData} setCustomerData={() => {}} />
            </context.Provider>
         </MemoryRouter>
      );
   });
   expect(screen.getByRole('columnheader', { name: 'Work entry date' })).toBeInTheDocument();
   expect(screen.getByRole('columnheader', { name: 'Work entry type' })).toBeInTheDocument();
   expect(headers()).not.toContain('Transaction date');
});

test('the invoice write-offs grid labels the transaction_type column Type', async () => {
   const grid = {
      columns: [{ field: 'writeoff_id' }, { field: 'writeoff_amount' }, { field: 'transaction_type' }],
      rows: [{ id: 1, writeoff_id: 1, writeoff_amount: 25, transaction_type: 'Charge' }]
   };
   render(
      <MemoryRouter>
         <InvoiceWriteOffs invoiceData={{ invoiceWriteoffsData: { grid } }} />
      </MemoryRouter>
   );
   expect(await screen.findByText('Charge')).toBeInTheDocument();
   const shown = headers();
   expect(shown).toContain('Type');
   expect(shown).not.toContain('Work entry type');
});
