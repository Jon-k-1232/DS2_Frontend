import { fireEvent, render, screen, within } from '@testing-library/react';
import CreateInvoiceGridTable, { invoiceTotalExplanation } from './CreateInvoiceGrid';

// jsdom has no layout: render every column. The columns handed to the grid are kept for inspection.
let mockColumns;
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => { mockColumns = props.columns; return <actual.DataGrid {...props} disableVirtualization />; } };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const fields = ['display_name', 'outstanding_invoice_total', 'billable_transactions_total', 'held_credit_applied', 'invoice_total'];
const columns = fields.map(field => ({ field, headerName: field }));
const rows = [
   { customer_id: 1, display_name: 'Debit client', outstanding_invoice_total: 1000, billable_transactions_total: '284.56', held_credit_applied: 50, invoice_total: 1234.56 },
   { customer_id: 2, display_name: 'Credit client', outstanding_invoice_total: -25, billable_transactions_total: 0, held_credit_applied: null, invoice_total: -25 }
];
const mount = () => render(<CreateInvoiceGridTable gridData={{ columns, rows }} setSelectedRowsToInvoice={jest.fn()} />);
const row = name => within(screen.getByRole('row', { name }));

test('Manage columns can show an internal ID while row selection keeps the client ID', async () => {
   const gridData = {
      columns: [...columns, { field: 'customer_id', headerName: 'Client ID' }, { field: 'billing_entity_id', headerName: 'Business ID' }],
      rows: rows.map(client => ({ ...client, billing_entity_id: 42 }))
   };
   const onSelect = jest.fn();
   const { rerender } = render(<CreateInvoiceGridTable gridData={gridData} setSelectedRowsToInvoice={onSelect} />);
   expect(screen.queryByRole('columnheader', { name: 'Client ID' })).not.toBeInTheDocument();
   expect(screen.queryByRole('columnheader', { name: 'Business ID' })).not.toBeInTheDocument();
   const header = screen.getByRole('columnheader', { name: 'display_name' });
   fireEvent.click(within(header).getByLabelText('Menu'));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Manage columns' }));
   const toggle = await screen.findByRole('checkbox', { name: 'Business ID' });
   expect(screen.queryByRole('checkbox', { name: 'Client ID' })).not.toBeInTheDocument();
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(screen.getByRole('columnheader', { name: 'Business ID' })).toBeVisible();
   expect(row(/Debit client/).getByRole('cell', { name: '42' })).toBeInTheDocument();
   fireEvent.keyDown(toggle, { key: 'Escape' });
   rerender(<CreateInvoiceGridTable gridData={{ ...gridData, columns: [...gridData.columns] }} setSelectedRowsToInvoice={onSelect} />);
   expect(screen.getByRole('columnheader', { name: 'Business ID' })).toBeVisible();
   fireEvent.click(row(/Debit client/).getByRole('checkbox', { name: 'Select row' }));
   expect(onSelect.mock.calls.at(-1)[0].map(client => client.customer_id)).toEqual([1]);
});

test('money columns are formatted and right-aligned; a missing amount shows a dash', () => {
   mount();
   for (const text of ['$1,000.00', '$284.56', '$50.00', '$1,234.56']) {
      expect(row(/Debit client/).getByRole('cell', { name: text })).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
   }
   expect(row(/Credit client/).getAllByText('-$25.00')).toHaveLength(2);
   expect(row(/Credit client/).getByText('—')).toBeInTheDocument();
});

test('money columns are numeric, sort by amount even when given as text, and export the raw decimal', () => {
   const stringRows = [
      { customer_id: 1, display_name: 'A', outstanding_invoice_total: '1,200.00', billable_transactions_total: '1200.00', held_credit_applied: '0', invoice_total: '1200.00' },
      { customer_id: 2, display_name: 'B', outstanding_invoice_total: '250.00', billable_transactions_total: '250.00', held_credit_applied: '0', invoice_total: '250.00' }
   ];
   render(<CreateInvoiceGridTable gridData={{ columns, rows: stringRows }} setSelectedRowsToInvoice={jest.fn()} />);
   const column = field => mockColumns.find(c => c.field === field);
   for (const field of ['outstanding_invoice_total', 'billable_transactions_total', 'held_credit_applied', 'invoice_total']) {
      expect(column(field).type).toBe('number');
   }
   const { sortComparator, valueFormatter } = column('invoice_total');
   expect(sortComparator('250.00', '1200.00')).toBeLessThan(0);
   expect(sortComparator('1200.00', '250.00')).toBeGreaterThan(0);
   expect(valueFormatter({ value: '1200.00' })).toBe('1200.00');
});

test('hovering Invoice Total explains it from the row\'s own amounts', async () => {
   mount();
   fireEvent.mouseOver(row(/Debit client/).getByText('$1,234.56'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Outstanding balance $1,000.00 + New work total $284.56 − Receipt credit applied $50.00 = Invoice total $1,234.56'
   );
});

test('amounts that do not add up to the total are listed without claiming a sum', () => {
   const text = invoiceTotalExplanation({ outstanding_invoice_total: 100, billable_transactions_total: 50, invoice_total: 120 });
   expect(text).toBe('Calculated by the server and can include amounts not listed here. This row has: Outstanding balance $100.00; New work total $50.00.');
   expect(text).not.toContain('=');
   expect(invoiceTotalExplanation({ invoice_total: 120 })).toBe('Invoice total as calculated by the server for this statement.');
});

test.each([undefined, null, '', '  ', 'n/a'])('a total of %p is never stated as a sum, even over zero amounts', invoice_total => {
   const text = invoiceTotalExplanation({ outstanding_invoice_total: 0, billable_transactions_total: '0.00', held_credit_applied: 0, invoice_total });
   expect(text).toBe('Calculated by the server and can include amounts not listed here. This row has: Outstanding balance $0.00; New work total $0.00; Receipt credit applied $0.00.');
});
