import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../App';
import { fetchCustomers, fetchInvoices, fetchPayments, fetchTransactions, fetchWriteOffs } from '../../../Services/ApiCalls/FetchCalls';
import CustomerGrid from '../../Customer/CustomerGrids/CustomerGrid';
import InvoicesGrid from '../../Invoices/InvoiceGrids/InvoicesGrid';
import PaymentsGrid from './PaymentsGrid';
import TransactionsGrid from './TransactionsGrid';
import WriteOffsGrid from './WriteOffsGrid';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({
   fetchCustomers: jest.fn(), fetchInvoices: jest.fn(), fetchPayments: jest.fn(),
   fetchTransactions: jest.fn(), fetchWriteOffs: jest.fn()
}));
jest.mock('../../../Components/DataGrids/PaginationGrid', () => props => (
   <div role='grid'>
      {props.showQuickFilter !== false && <input type='search' aria-label='Search' />}
      {props.renderToolbarContent?.()}
      <button onClick={() => props.onPaginationModelChange({ page: 1, pageSize: 20 })}>Next page</button>
   </div>
));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test.each([
   ['Search clients', CustomerGrid, fetchCustomers],
   ['Search invoices', InvoicesGrid, fetchInvoices],
   ['Search payments', PaymentsGrid, fetchPayments],
   ['Search transactions', TransactionsGrid, fetchTransactions],
   ['Search write-offs', WriteOffsGrid, fetchWriteOffs]
])('%s counts and clears the debounced search in the current business', async (label, Register, fetchPage) => {
   fetchPage.mockResolvedValue(undefined);
   render(<MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, token: 'local' } }}>
         <Register customerData={{}} setCustomerData={jest.fn()} />
      </context.Provider>
   </MemoryRouter>);
   const filters = screen.getByRole('group', { name: 'Filters' });
   const search = within(filters).getByRole('textbox', { name: label });
   const clear = within(filters).getByRole('button', { name: 'Clear filters' });
   const grid = screen.getByRole('grid');
   expect(filters.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(within(grid).queryByRole('searchbox')).not.toBeInTheDocument();
   expect(clear).toBeDisabled();

   const business = screen.queryByRole('combobox', { name: 'Billing business' });
   if (Register !== CustomerGrid) {
      await screen.findByRole('option', { name: 'Fixture Tax' });
      fireEvent.change(business, { target: { value: '900101' } });
   }
   const scope = Register === CustomerGrid ? [] : [900101];
   fireEvent.click(within(grid).getByRole('button', { name: 'Next page' }));
   expect(fetchPage).toHaveBeenLastCalledWith(1, 2, 'local', 2, 20, '', ...scope);

   fetchPage.mockClear();
   fireEvent.change(search, { target: { value: 'Mary Ann ' } });
   expect(within(filters).getByText('1 active')).toBeVisible();
   await act(async () => { jest.advanceTimersByTime(299); });
   expect(fetchPage).not.toHaveBeenCalled();
   await act(async () => { jest.advanceTimersByTime(1); });
   expect(fetchPage.mock.calls).toEqual([[1, 2, 'local', 1, 20, 'Mary Ann ', ...scope]]);

   fireEvent.click(clear);
   expect(search).toHaveValue('');
   expect(clear).toBeDisabled();
   expect(within(filters).queryByText(/active/)).not.toBeInTheDocument();
   await act(async () => { jest.advanceTimersByTime(300); });
   expect(fetchPage).toHaveBeenLastCalledWith(1, 2, 'local', 1, 20, '', ...scope);
   expect(business?.value).toBe(Register === CustomerGrid ? undefined : '900101');
});
