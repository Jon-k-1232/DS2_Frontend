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
beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

test('IDs are hidden initially and can be restored from the column picker', () => {
   mount();
   expect(screen.queryByRole('columnheader', { name: 'Customer invoice id' })).toBeNull();
   expect(screen.queryByRole('columnheader', { name: 'Parent invoice id' })).toBeNull();
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   for (const name of ['Customer invoice id', 'Parent invoice id']) {
      const toggle = screen.getByRole('checkbox', { name });
      expect(toggle).not.toBeChecked();
      fireEvent.click(toggle);
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument();
   }
});

test.each(['INV-7', 'Snapshot'])('opening statement row %s shows the original invoice', name => {
   mount();
   if (name === 'Snapshot') fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   fireEvent.click(within(screen.getByRole('grid')).getByText(name));
   expect(screen.getByRole('status')).toHaveTextContent('/billing/invoices/7/work');
});
