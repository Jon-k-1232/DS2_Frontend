import { render, screen, within } from '@testing-library/react';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import InvoiceTransactions from './InvoiceTransactions';
import InvoicePayments from './InvoicePayments';
import InvoiceWriteOffs from './InvoiceWriteOffs';
import InvoiceOutstandingInvoices from './InvoiceOutstandingInvoices';
import InvoiceRetainers from './InvoiceRetainers';
jest.mock('../../../Components/DataGrids/DataGrid', () => jest.fn(() => null));
jest.mock('../../../Components/DataGrids/ExpandableGrid', () => () => <div data-testid='grid' />);

test.each([
   ['Loading work entries', InvoiceTransactions],
   ['Loading payments', InvoicePayments],
   ['Loading write offs', InvoiceWriteOffs],
   ['Loading outstanding invoices', InvoiceOutstandingInvoices],
   ['Loading retainers', InvoiceRetainers]
])('%s shows a skeleton until its data arrives', (label, Tab) => {
   render(<Tab />);
   expect(screen.getByRole('status', { name: label })).toBeInTheDocument();
});

test.each([
   ['invoiceTransactionsData', InvoiceTransactions],
   ['invoicePaymentsData', InvoicePayments],
   ['invoiceWriteoffsData', InvoiceWriteOffs]
])('%s omits the business from the visible columns', (key, Tab) => {
   const grid = { columns: [{ field: 'customer_name' }, { field: 'billing_entity_name' }], rows: [] };
   render(<Tab invoiceData={{ [key]: { grid } }} />);
   const { tableData } = DataGridTable.mock.calls.at(-1)[0];
   expect(tableData.columns.filter(column => !column.defaultHidden).map(column => column.field)).toEqual(['customer_name']);
});

test('retainer events show every recorded field with formatted money and dates', () => {
   const event = { event_id: 1, event_date: '2026-09-25T00:00:00.000Z', kind: 'adjustment', direction: 'increase', amount: '1234.5',
      available_after: 2000, reason: 'Opening correction', method: 'check', reference: 'RF-10' };
   render(<InvoiceRetainers invoiceData={{ invoiceRetainersData: { events: [event] } }} />);
   const table = screen.getByRole('table', { name: 'Retainer events' });
   expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent))
      .toEqual(['Date', 'Event', 'Amount', 'Available after', 'Reason', 'Method / reference']);
   expect(within(table).getAllByRole('cell').map(cell => cell.textContent))
      .toEqual(['Sep 25, 2026', 'adjustment increase', '$1,234.50', '$2,000.00', 'Opening correction', 'check RF-10']);
   expect(screen.getByTestId('grid')).toBeInTheDocument();
});

// The last value has a real day and an impossible time: cutting it to the day would show Nov 20, 2026.
test.each(['2026-02-30', '2026-02-30T00:00:00.000Z', '2026-11-20T25:00:00Z'])('a retainer event dated %s shows a dash, never a rolled-over or truncated day', event_date => {
   render(<InvoiceRetainers invoiceData={{ invoiceRetainersData: { events: [{ event_id: 1, event_date }] } }} />);
   expect(within(screen.getByRole('table', { name: 'Retainer events' })).getAllByRole('cell')[0]).toHaveTextContent(/^—$/);
});

test('an invoice without retainer events shows only the retainer grid', () => {
   render(<InvoiceRetainers invoiceData={{ invoiceRetainersData: { events: [] } }} />);
   expect(screen.queryByRole('table')).not.toBeInTheDocument();
   expect(screen.getByTestId('grid')).toBeInTheDocument();
});
