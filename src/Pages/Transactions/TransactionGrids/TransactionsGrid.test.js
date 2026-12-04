import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TransactionsGrid from './TransactionsGrid';
import { context } from '../../../App';
import { fetchTransactions } from '../../../Services/ApiCalls/FetchCalls';
import { gridFor } from '../../../Services/listViews';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchTransactions: jest.fn(), exportAllTransactions: jest.fn() }));
jest.mock('../TransactionForms/AddTransaction/Charge', () => () => <div>Charge form</div>);
jest.mock('../TransactionForms/AddTransaction/Time', () => () => <div>Time form</div>);
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ label }) => <button>{label}</button>);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const row = {
   transaction_id: 11, customer_id: 3, customer_name: 'Sample client', transaction_type: 'Time', quantity: '0.1667',
   unit_cost: '7406.99', total_transaction: '1234.56', transaction_date: '2026-09-15', created_at: '2026-09-16T12:00:00.000Z'
};
const references = {
   customersList: { activeCustomerData: { activeCustomers: [] } },
   teamMembersList: { activeUserData: { activeUsers: [] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [] } }
};
const data = (rows = [row]) => ({ ...references, transactionsList: { activeTransactionsData: { grid: gridFor(rows), pagination: { page: 1, limit: 20, totalItems: rows.length }, searchTerm: '' } } });
const view = customerData => (
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <TransactionsGrid customerData={customerData} setCustomerData={() => {}} />
      </context.Provider>
   </MemoryRouter>
);
const mount = async rows => {
   let result;
   await act(async () => {
      result = render(view(data(rows)));
   });
   return result;
};
const cell = field => document.querySelector(`[role="row"][data-id="11"] [data-field="${field}"]`);
const rowIds = () => [...document.querySelectorAll('[role="row"][data-id]')].map(each => each.getAttribute('data-id'));
const header = () => screen.getByRole('heading', { level: 1, name: 'Work entries' }).parentElement.parentElement;

beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   fetchTransactions.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

test('the page header holds the business picker and both add actions', async () => {
   await mount();
   for (const name of ['Billing business', 'Add charge', 'Add time']) {
      expect(within(header()).getByRole('button', { name })).toBeInTheDocument();
   }
});

test('search sits in a filter toolbar between the page header and the grid', async () => {
   await mount();
   const search = screen.getByPlaceholderText('Search work entries');
   const grid = screen.getByRole('grid');
   expect(header()).not.toContainElement(search);
   expect(grid).not.toContainElement(search);
   expect(document.querySelector('.MuiDataGrid-toolbarContainer')).not.toContainElement(search);
   expect(header().compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(search.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('a search waits for typing to pause, then reads the first page for that term', async () => {
   await mount();
   fetchTransactions.mockClear();
   fireEvent.change(screen.getByPlaceholderText('Search work entries'), { target: { value: 'Sam' } });
   expect(fetchTransactions).not.toHaveBeenCalled();
   await waitFor(() => expect(fetchTransactions).toHaveBeenCalledWith(9001, 90013, 'local', 1, 20, 'Sam', null));
});

test.each([
   ['total_transaction', '1234'],
   ['unit_cost', '406.9'],
   ['quantity', '.16']
])('the %s column filter matches part of the stored value', async (field, part) => {
   await mount();
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: field } });
   expect(screen.getByRole('combobox', { name: /^Operators?$/ })).toHaveValue('contains');
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'no such amount' } });
   await waitFor(() => expect(cell(field)).not.toBeInTheDocument());
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: part } });
   await waitFor(() => expect(cell(field)).toBeInTheDocument());
});

// Compared as text, 999.00 would be greater than 1000 and 99.00 greater than 100.
const smaller = { ...row, transaction_id: 12, quantity: '2', unit_cost: '99.00', total_transaction: '999.00' };

test.each([
   ['total_transaction', '1000', ['11']],
   ['unit_cost', '100', ['11']],
   ['quantity', '1', ['12']]
])('the %s column filter compares numbers with greater than', async (field, bound, expected) => {
   await mount([row, smaller]);
   expect(rowIds()).toEqual(['11', '12']);
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: field } });
   fireEvent.change(screen.getByRole('combobox', { name: /^Operators?$/ }), { target: { value: '>' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: bound } });
   await waitFor(() => expect(rowIds()).toEqual(expected));
});

test('amounts, quantity and dates are formatted, keeping a fraction of an hour', async () => {
   await mount();
   expect(cell('total_transaction')).toHaveTextContent('$1,234.56');
   expect(cell('unit_cost')).toHaveTextContent('$7,406.99');
   expect(cell('quantity')).toHaveTextContent('0.1667');
   for (const field of ['total_transaction', 'unit_cost', 'quantity']) {
      expect(cell(field)).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
   }
   expect(cell('transaction_date')).toHaveTextContent(/^Sep 15, 2026$/);
   expect(cell('created_at')).toHaveTextContent(/^Sep 16, 2026$/);
});

test.each([
   ['Add charge', 'Add charge', 'Charge form'],
   ['Add time', 'Add time', 'Time form']
])('%s opens its form, which stays open when the workspace data changes', async (button, title, form) => {
   const { rerender } = await mount();
   fireEvent.click(screen.getByRole('button', { name: button }));
   expect(screen.getByRole('dialog', { name: title })).toHaveTextContent(form);
   await act(async () => rerender(view(data())));
   expect(screen.getByRole('dialog', { name: title })).toHaveTextContent(form);
});

test('waits for the last reference list before opening an entry form', async () => {
   const { rerender } = render(view({ ...data(), workDescriptionsList: undefined }));
   expect(screen.getByRole('status')).toHaveTextContent('Loading…');
   for (const name of ['Add charge', 'Add time']) {
      const button = screen.getByRole('button', { name });
      expect(button).toBeDisabled();
      fireEvent.click(button);
   }
   expect(screen.queryByRole('dialog')).toBeNull();
   await act(async () => rerender(view(data())));
   expect(screen.getByRole('button', { name: 'Add time' })).toBeEnabled();
});
