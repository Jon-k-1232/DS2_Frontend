import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import CustomerProfileInvoices from './CustomerProfileInvoices';

const profileData = { customerInvoiceData: { treeGrid: {
   columns: [
      { field: 'invoice_number', headerName: 'Invoice number' },
      { field: 'customer_invoice_id', headerName: 'Customer invoice id' },
      { field: 'parent_invoice_id', headerName: 'Parent invoice id' }
   ],
   rows: [{ customer_invoice_id: 7, parent_invoice_id: null, invoice_number: 'INV-7', children: [
      { customer_invoice_id: 19, parent_invoice_id: 7, invoice_number: 'Snapshot' }
   ] }]
} } };

function Invoice() {
   return <output>{useLocation().pathname}</output>;
}
function mount() {
   render(<MemoryRouter initialEntries={['/clients/3/statements']}>
      <Routes>
         <Route path='/clients/:id/statements' element={<CustomerProfileInvoices profileData={profileData} />} />
         <Route path='/billing/invoices/:id/work' element={<Invoice />} />
      </Routes>
   </MemoryRouter>);
}
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

test('shows both invoice IDs after the names, with the expand control on the invoice number', () => {
   mount();
   // The first header is the checkbox column and has no text.
   const headers = screen.getAllByRole('columnheader').map(header => header.textContent).filter(Boolean);
   expect(headers).toEqual(['Invoice number', 'Customer invoice id', 'Parent invoice id']);
   const cell = screen.getByRole('button', { name: 'Expand row' }).closest('[data-field]');
   expect(cell).toHaveAttribute('data-field', 'invoice_number');
   fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   expect(screen.getByRole('cell', { name: '19' })).toBeInTheDocument();
});

test('an unlisted ID column is offered in the Columns menu and starts hidden', async () => {
   const { treeGrid } = profileData.customerInvoiceData;
   const withEntity = { customerInvoiceData: { treeGrid: {
      columns: [...treeGrid.columns, { field: 'billing_entity_id', headerName: 'Billing entity id' }],
      rows: treeGrid.rows.map(row => ({ ...row, billing_entity_id: 900101 }))
   } } };
   render(<MemoryRouter><CustomerProfileInvoices profileData={withEntity} /></MemoryRouter>);
   expect(screen.queryByRole('columnheader', { name: 'Billing entity id' })).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name: 'Billing entity id' });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(await screen.findByRole('columnheader', { name: 'Billing entity id' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '900101' })).toBeInTheDocument();
});

test.each(['INV-7', 'Snapshot'])('opening statement row %s shows the original invoice', name => {
   mount();
   if (name === 'Snapshot') fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   fireEvent.click(within(screen.getByRole('grid')).getByText(name));
   expect(screen.getByRole('status')).toHaveTextContent('/billing/invoices/7/work');
});
