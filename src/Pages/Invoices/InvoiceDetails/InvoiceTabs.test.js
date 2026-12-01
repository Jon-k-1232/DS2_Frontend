import { render, screen, within } from '@testing-library/react';
import InvoiceTransactions from './InvoiceTransactions';
import InvoicePayments from './InvoicePayments';
import InvoiceWriteOffs from './InvoiceWriteOffs';
import InvoiceOutstandingInvoices from './InvoiceOutstandingInvoices';
import InvoiceRetainers from './InvoiceRetainers';
jest.mock('../../../Components/DataGrids/DataGrid', () => () => null);
jest.mock('../../../Components/DataGrids/ExpandableGrid', () => () => <div data-testid='grid' />);

test.each([
   ['Loading transactions', InvoiceTransactions],
   ['Loading payments', InvoicePayments],
   ['Loading write offs', InvoiceWriteOffs],
   ['Loading outstanding invoices', InvoiceOutstandingInvoices],
   ['Loading retainers', InvoiceRetainers]
])('%s shows a skeleton until its data arrives', (label, Tab) => {
   render(<Tab />);
   expect(screen.getByRole('status', { name: label })).toBeInTheDocument();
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

test('an invoice without retainer events shows only the retainer grid', () => {
   render(<InvoiceRetainers invoiceData={{ invoiceRetainersData: { events: [] } }} />);
   expect(screen.queryByRole('table')).not.toBeInTheDocument();
   expect(screen.getByTestId('grid')).toBeInTheDocument();
});
