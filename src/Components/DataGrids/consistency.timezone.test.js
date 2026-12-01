/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DataGrid from './DataGrid';
import { toCsv } from './exportCsv';
import { presentationColumns } from './presentationColumns';
import { DATE_ONLY_FIELDS, formatDate } from '../Design/gridFormatters';
import InvoiceDetails from '../../Pages/Invoices/InvoiceDetails/InvoiceDetails';
import WorkEntryDetails from '../../Pages/Transactions/TransactionForms/DeleteTransaction/WorkEntryDetails';
import ReversePayment from '../../Pages/Transactions/TransactionForms/ReversePayment/ReversePayment';
import { filterGridByColumnName } from '../../Services/SharedFunctions';
import { context } from '../../App';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Pages/Corrections/InvoiceCorrections', () => () => null);
jest.mock('../../Pages/Invoices/InvoiceDetails/InvoiceHistory', () => () => null);
jest.mock('../../Services/ApiCalls/FetchCalls', () => ({ fetchFileDownload: jest.fn() }));
jest.mock('../../Services/ApiCalls/PostCalls', () => ({ postReversePayment: jest.fn() }));
jest.mock('../../Pages/Transactions/TransactionForms/DeleteTransaction/DeletePayment', () => () => null);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

// A calendar date as the server sends it, and an instant that is still the previous evening in Phoenix.
const DAY = '2026-11-20T00:00:00.000Z';
const CREATED = '2026-11-20T02:30:00.000Z';
const row = { id: 1, invoice_date: DAY, transaction_date: DAY, created_at: CREATED };
const columns = ['invoice_date', 'transaction_date', 'created_at'].map(field => ({ field }));
const cell = field => document.querySelector(`[role="row"][data-id="1"] [data-field="${field}"]`);
const definition = name => screen.getByRole('definition', { name });
const signedIn = page => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>{page}</context.Provider>
   </MemoryRouter>
);

test('runs west of UTC', () => {
   expect(new Date(DAY).getTimezoneOffset()).toBe(420);
});

test.each([...DATE_ONLY_FIELDS])('the DATE field %s shows its UTC day', field => {
   const [column] = presentationColumns([{ field }]);
   expect(column.renderCell({ value: DAY, tabIndex: -1 })).toBe('Nov 20, 2026');
   expect(column.valueFormatter({ value: DAY })).toBe('Nov 20, 2026');
   expect(formatDate(DAY, { field })).toBe('Nov 20, 2026');
});

test.each([
   ['named columns', { rows: [row], columns }],
   ['columns chosen by name', filterGridByColumnName({ rows: [row], columns }, ['invoice_date', 'transaction_date', 'created_at'], { oneBusiness: true })]
])('a grid of %s shows the calendar days, with no tooltip, and the creation time in local time', async (_, tableData) => {
   render(<MemoryRouter><DataGrid tableData={tableData} /></MemoryRouter>);
   await waitFor(() => expect(cell('invoice_date')).toHaveTextContent(/^Nov 20, 2026$/));
   expect(cell('transaction_date')).toHaveTextContent(/^Nov 20, 2026$/);
   expect(cell('created_at')).toHaveTextContent(/^Nov 19, 2026$/);

   // Only the timestamp is wrapped in the element that carries a tooltip.
   for (const field of ['invoice_date', 'transaction_date']) expect(cell(field).querySelector('.ds2-date')).toBeNull();
   fireEvent.mouseOver(screen.getByText('Nov 19, 2026'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Nov 19, 2026 7:30 PM');

   const csv = toCsv(presentationColumns(tableData.columns), tableData.rows, line => line.id);
   expect(csv).toContain('"Nov 20, 2026","Nov 20, 2026"');
   expect(csv).toContain('November 19, 2026 07:30 PM');
   expect(csv).not.toContain('05:00 PM');
});

test('a timestamp in another _date field shows its local day, tooltip and time, and filters by that time', async () => {
   // 7:30 PM and 9:15 AM on Nov 19 in Phoenix.
   const rows = [{ id: 1, completed_date: CREATED }, { id: 2, completed_date: '2026-11-19T16:15:00.000Z' }];
   const tableData = { rows, columns: [{ field: 'completed_date' }] };
   render(<MemoryRouter><DataGrid tableData={tableData} /></MemoryRouter>);
   await waitFor(() => expect(cell('completed_date')).toHaveTextContent(/^Nov 19, 2026$/));
   fireEvent.mouseOver(cell('completed_date').querySelector('.ds2-date'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Nov 19, 2026 7:30 PM');
   expect(toCsv(presentationColumns(tableData.columns), rows, line => line.id)).toContain('November 19, 2026 07:30 PM');

   fireEvent.click(screen.getByRole('button', { name: 'Show filters' }));
   fireEvent.change(await screen.findByRole('combobox', { name: /^Columns?$/ }), { target: { value: 'completed_date' } });
   fireEvent.change(screen.getByPlaceholderText('Filter value'), { target: { value: '07:30 PM' } });
   await waitFor(() => expect(document.querySelector('[role="row"][data-id="2"]')).toBeNull());
   expect(cell('completed_date')).toHaveTextContent('Nov 19, 2026');
});

test('a statement card shows the invoice day', () => {
   sessionStorage.clear();
   signedIn(<InvoiceDetails invoiceData={{ invoiceDetails: { customer_invoice_id: 1, invoice_date: DAY } }} />);
   expect(definition('Invoice date')).toHaveTextContent(/^Nov 20, 2026$/);
});

test('a work entry card shows the transaction day', () => {
   render(<WorkEntryDetails transactionDate={DAY} />);
   expect(definition('Selected Date:')).toHaveTextContent(/^Nov 20, 2026$/);
});

test.each([
   [DAY, 'on Nov 20, 2026'],
   [undefined, 'on N/A'],
   [null, 'on N/A'],
   ['', 'on N/A']
])('reversing a payment dated %p says "%s", never today', (payment_date, said) => {
   signedIn(<ReversePayment paymentData={{ payment_id: 2, payment_amount: -5, payment_date }} />);
   expect(screen.getByText(/Payment #2/)).toHaveTextContent(said);
});
