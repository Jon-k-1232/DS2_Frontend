/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TransactionsGrid from './TransactionsGrid';
import WriteOffsGrid from './WriteOffsGrid';
import InvoicesGrid from '../../Invoices/InvoiceGrids/InvoicesGrid';
import CustomerProfileInvoices from '../../Customer/CustomerProfile/CustomerProfileInvoices';
import { context } from '../../../App';
import { gridFor } from '../../../Services/listViews';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({
   fetchTransactions: jest.fn(() => Promise.resolve(undefined)),
   exportAllTransactions: jest.fn(),
   fetchInvoices: jest.fn(() => Promise.resolve(undefined)),
   fetchWriteOffs: jest.fn(() => Promise.resolve(undefined))
}));
jest.mock('../../../Services/ApiCalls/AnalyticsCalls', () => ({ downloadCustomerStatement: jest.fn() }));
jest.mock('../TransactionForms/AddTransaction/Charge', () => () => null);
jest.mock('../TransactionForms/AddTransaction/Time', () => () => null);
jest.mock('../TransactionForms/AddTransaction/WriteOff', () => () => null);
jest.mock('../../../Components/BillingEntities/EntityPicker', () => () => null);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

// A calendar date as the server stores it, and an instant that is still the previous evening in Phoenix.
const DAY = '2026-11-20T00:00:00.000Z';
const CREATED = '2026-11-20T02:30:00.000Z';

beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   window.URL.createObjectURL = jest.fn(() => 'blob:dates');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const mount = async page => {
   await act(async () => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'admin' } }}>{page}</context.Provider>
         </MemoryRouter>
      );
   });
};
const block = rows => ({ grid: gridFor(rows), pagination: { page: 1, limit: 20, totalItems: rows.length }, searchTerm: '' });
const cell = (id, field) => document.querySelector(`[role="row"][data-id="${id}"] [data-field="${field}"]`);
const rowIds = () => screen.getAllByRole('row').map(row => row.getAttribute('data-id')).filter(Boolean);
const exportCsv = async item => {
   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: item }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalled());
   const blob = window.URL.createObjectURL.mock.calls.at(-1)[0];
   return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
   });
};
const filterColumn = async (field, value) => {
   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: field } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value } });
};

test('runs west of UTC', () => {
   expect(new Date(DAY).getTimezoneOffset()).toBe(420);
});

const transaction = (id, transaction_date) => ({ transaction_id: id, customer_id: 3, customer_name: 'Sample client', transaction_date, created_at: CREATED });
const workEntries = () => (
   <TransactionsGrid
      customerData={{ transactionsList: { activeTransactionsData: block([transaction(11, DAY), transaction(12, '2026-10-01T00:00:00.000Z')]) } }}
      setCustomerData={() => {}}
   />
);

test('Work entries shows the transaction day as saved, and the creation time in local time', async () => {
   await mount(workEntries());
   expect(cell(11, 'transaction_date')).toHaveTextContent(/^Nov 20, 2026$/);
   expect(cell(11, 'created_at')).toHaveTextContent(/^Nov 19, 2026$/);
   const csv = await exportCsv('Export Available');
   expect(csv).toContain('Nov 20, 2026');
   expect(csv).toContain('November 19, 2026 07:30 PM');
});

test('Work entries filters the transaction date by the day shown', async () => {
   await mount(workEntries());
   await filterColumn('transaction_date', 'Nov 20');
   await waitFor(() => expect(rowIds()).toEqual(['11']));
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'Nov 19' } });
   await waitFor(() => expect(rowIds()).toEqual([]));
});

test('Write-offs shows the write-off day as saved', async () => {
   const writeOff = { writeoff_id: 13, customer_id: 3, customer_name: 'Sample client', writeoff_date: DAY, created_at: CREATED };
   await mount(<WriteOffsGrid customerData={{ writeOffsList: { activeWriteOffsData: block([writeOff]) } }} setCustomerData={() => {}} />);
   expect(cell(13, 'writeoff_date')).toHaveTextContent(/^Nov 20, 2026$/);
   expect(cell(13, 'created_at')).toHaveTextContent(/^Nov 19, 2026$/);
});

// 2:45 in the afternoon in Phoenix: a value in a day column that has a time of its own.
const TIMED = '2026-11-20T21:45:00.000Z';

test.each([
   ['Work entries', TransactionsGrid, 'transactionsList', 'activeTransactionsData', 'transaction_id', 'transaction_date', 'Export Available'],
   ['Write-offs', WriteOffsGrid, 'writeOffsList', 'activeWriteOffsData', 'writeoff_id', 'writeoff_date', 'Download as CSV']
])('%s shows only the day, and exports a time that is not midnight', async (_, Grid, list, active, idField, dateField, item) => {
   const rows = [[51, DAY], [52, TIMED]].map(([id, day]) => ({ [idField]: id, customer_id: 3, customer_name: 'Sample client', [dateField]: day }));
   await mount(<Grid customerData={{ [list]: { [active]: block(rows) } }} setCustomerData={() => {}} />);
   for (const id of [51, 52]) expect(cell(id, dateField)).toHaveTextContent(/^Nov 20, 2026$/);
   const csv = await exportCsv(item);
   expect(csv).toContain('Nov 20, 2026');
   expect(csv).toContain('November 20, 2026 02:45 PM');
   // Midnight UTC is 5 in the afternoon in Phoenix. It is a day without a time, so none is written.
   expect(csv).not.toContain('05:00 PM');
});

test('Invoices shows the invoice and due days as saved, and a dash when there is no paid date', async () => {
   const invoice = { customer_invoice_id: 7001, customer_name: 'Sample client', invoice_date: DAY, due_date: '2026-12-05T00:00:00.000Z', fully_paid_date: null, created_at: CREATED };
   await mount(<InvoicesGrid customerData={{ invoicesList: { activeInvoiceData: block([invoice]) } }} />);
   expect(cell(7001, 'invoice_date')).toHaveTextContent(/^Nov 20, 2026$/);
   expect(cell(7001, 'due_date')).toHaveTextContent(/^Dec 5, 2026$/);
   expect(cell(7001, 'fully_paid_date')).toHaveTextContent(/^—$/);
   expect(cell(7001, 'created_at')).toHaveTextContent(/^Nov 19, 2026$/);
});

const statement = (id, invoice_date, more = {}) => ({ customer_invoice_id: id, parent_invoice_id: null, invoice_number: `INV-${id}`, invoice_date, created_at: CREATED, ...more });
const statements = () => (
   <CustomerProfileInvoices
      profileData={{
         customerInvoiceData: {
            treeGrid: {
               columns: ['invoice_number', 'invoice_date', 'created_at', 'customer_invoice_id', 'parent_invoice_id'].map(field => ({ field, headerName: field })),
               rows: [
                  statement(7, DAY, { children: [statement(19, '2026-11-25T00:00:00.000Z', { parent_invoice_id: 7 })] }),
                  statement(8, '2026-10-01T00:00:00.000Z')
               ]
            }
         }
      }}
   />
);

test('Statements shows the saved day on an invoice and on its history row', async () => {
   await mount(statements());
   expect(cell(7, 'invoice_date')).toHaveTextContent(/^Nov 20, 2026$/);
   expect(cell(7, 'created_at')).toHaveTextContent(/^Nov 19, 2026$/);
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   expect(cell(19, 'invoice_date')).toHaveTextContent(/^Nov 25, 2026$/);
});

// 9:15 in the morning of the same Phoenix day as CREATED, which is 7:30 in the evening there.
const CREATED_EARLIER = '2026-11-19T16:15:00.000Z';
const twoTimes = row => [row(41, CREATED), row(42, CREATED_EARLIER)];
const register = (Grid, list, active, idField) => () => (
   <Grid
      customerData={{ [list]: { [active]: block(twoTimes((id, created_at) => ({ [idField]: id, customer_id: 3, customer_name: 'Sample client', created_at }))) } }}
      setCustomerData={() => {}}
   />
);
const twoStatements = () => (
   <CustomerProfileInvoices
      profileData={{
         customerInvoiceData: {
            treeGrid: {
               columns: ['invoice_number', 'created_at', 'customer_invoice_id'].map(field => ({ field, headerName: field })),
               rows: twoTimes((id, created_at) => ({ customer_invoice_id: id, parent_invoice_id: null, invoice_number: `INV-${id}`, created_at }))
            }
         }
      }}
   />
);

test.each([
   ['Work entries', register(TransactionsGrid, 'transactionsList', 'activeTransactionsData', 'transaction_id')],
   ['Invoices', register(InvoicesGrid, 'invoicesList', 'activeInvoiceData', 'customer_invoice_id')],
   ['Write-offs', register(WriteOffsGrid, 'writeOffsList', 'activeWriteOffsData', 'writeoff_id')],
   ['Statements', twoStatements]
])('%s filters the creation time by the full local time and by the day shown', async (_, page) => {
   await mount(page());
   await filterColumn('created_at', '07:30 PM');
   await waitFor(() => expect(rowIds()).toEqual(['41']));
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'Nov 19, 2026' } });
   await waitFor(() => expect(rowIds()).toEqual(['41', '42']));
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: 'Nov 20' } });
   await waitFor(() => expect(rowIds()).toEqual([]));
});

// Work entries, Invoices and Write-offs receive a list whose `grid` is rebuilt on every read.
test.each([
   ['Work entries', TransactionsGrid, 'transactionsList', 'activeTransactionsData', 'transaction_id'],
   ['Invoices', InvoicesGrid, 'invoicesList', 'activeInvoiceData', 'customer_invoice_id'],
   ['Write-offs', WriteOffsGrid, 'writeOffsList', 'activeWriteOffsData', 'writeoff_id']
])('%s builds the source grid once for a whole page of rows', async (_, Grid, list, active, idField) => {
   const rows = twoTimes((id, created_at) => ({ [idField]: id, created_at }));
   const read = jest.fn(() => gridFor(rows));
   const data = { pagination: { page: 1, limit: 20, totalItems: rows.length }, searchTerm: '' };
   Object.defineProperty(data, 'grid', { get: read });
   await mount(<Grid customerData={{ [list]: { [active]: data } }} setCustomerData={() => {}} />);
   expect(rowIds()).toEqual(['41', '42']);
   expect(read).toHaveBeenCalledTimes(1);
});

test('the Statements search matches the day shown', async () => {
   await mount(statements());
   const search = screen.getByPlaceholderText('Search…');
   fireEvent.change(search, { target: { value: 'Nov 20' } });
   await waitFor(() => expect(rowIds()).toEqual(['7']));
   fireEvent.change(search, { target: { value: 'Oct 1' } });
   await waitFor(() => expect(rowIds()).toEqual(['8']));
});
