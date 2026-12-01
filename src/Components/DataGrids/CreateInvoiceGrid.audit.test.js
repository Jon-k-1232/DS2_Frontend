import { render, screen, within } from '@testing-library/react';
import CreateInvoiceGridTable from './CreateInvoiceGrid';

// jsdom has no layout: render every column.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const row = (customer_id, display_name, billed_today, last_audit_at) => ({ customer_id, display_name, invoice_total: 100, billed_today, last_audit_at });

test('a row billed today shows the warning chip and its audit status; others show the audit status alone', () => {
   const gridData = {
      columns: [{ field: 'display_name', headerName: 'Customer' }],
      rows: [
         row(1, 'Rebill earlier', true, '2026-01-15T12:00:00'),
         row(2, 'Rebill today', true, new Date().toISOString()),
         row(3, 'Rebill unaudited', true, null),
         row(4, 'Fresh audited', false, '2026-01-15T12:00:00')
      ]
   };
   render(<CreateInvoiceGridTable gridData={gridData} setSelectedRowsToInvoice={jest.fn()} />);
   const inRow = name => within(screen.getByRole('row', { name: new RegExp(name) }));

   expect(inRow('Rebill earlier').getByText('Billed today')).toBeInTheDocument();
   expect(inRow('Rebill earlier').getByText('Passed Audit Jan 15, 2026')).toBeInTheDocument();
   expect(inRow('Rebill today').getByText('Billed today')).toBeInTheDocument();
   expect(inRow('Rebill today').getByText('Passed Audit Today')).toBeInTheDocument();
   expect(inRow('Rebill unaudited').getByText('Billed today')).toBeInTheDocument();
   expect(inRow('Rebill unaudited').queryByText(/Passed Audit/)).not.toBeInTheDocument();
   expect(inRow('Fresh audited').getByText('Passed Audit Jan 15, 2026')).toBeInTheDocument();
   expect(inRow('Fresh audited').queryByText('Billed today')).not.toBeInTheDocument();
});
