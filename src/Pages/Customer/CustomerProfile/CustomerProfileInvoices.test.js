import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import dayjs from 'dayjs';
import CustomerProfileInvoices from './CustomerProfileInvoices';
import { context } from '../../../App';
import { downloadCustomerStatement } from '../../../Services/ApiCalls/AnalyticsCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/AnalyticsCalls', () => ({ downloadCustomerStatement: jest.fn() }));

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

test('offers both hidden invoice IDs, with the expand control on the invoice number', () => {
   const statements = data => <MemoryRouter><CustomerProfileInvoices profileData={data} /></MemoryRouter>;
   const { rerender } = render(statements(profileData));
   // The first header is the checkbox column and has no text.
   const headers = screen.getAllByRole('columnheader').map(header => header.textContent).filter(Boolean);
   expect(headers).toEqual(['Invoice number']);
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const ids = ['Client invoice ID', 'Parent invoice ID'];
   for (const name of ids) {
      const toggle = screen.getByRole('checkbox', { name });
      expect(toggle).not.toBeChecked();
      fireEvent.click(toggle);
      expect(screen.getByRole('checkbox', { name })).toBeChecked();
      expect(screen.getByRole('columnheader', { name })).toBeVisible();
   }
   fireEvent.keyDown(screen.getByRole('checkbox', { name: 'Parent invoice ID' }), { key: 'Escape' });
   rerender(statements({ ...profileData, customerInvoiceData: { ...profileData.customerInvoiceData } }));
   for (const name of ids) expect(screen.getByRole('columnheader', { name })).toBeVisible();
   const cell = screen.getByRole('cell', { name: /INV-7/ });
   expect(cell).toHaveAttribute('data-field', 'invoice_number');
   fireEvent.click(within(cell).getByRole('button', { name: 'Expand row' }));
   expect(screen.getByRole('cell', { name: '19' })).toBeInTheDocument();
});

test('an unlisted ID column is offered in the Columns menu and starts hidden', async () => {
   const { treeGrid } = profileData.customerInvoiceData;
   const withEntity = { customerInvoiceData: { treeGrid: {
      columns: [...treeGrid.columns, { field: 'billing_entity_id', headerName: 'Billing entity id' }],
      rows: treeGrid.rows.map(row => ({ ...row, billing_entity_id: 900101 }))
   } } };
   render(<MemoryRouter><CustomerProfileInvoices profileData={withEntity} /></MemoryRouter>);
   expect(screen.queryByRole('columnheader', { name: 'Billing business ID' })).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name: 'Billing business ID' });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(await screen.findByRole('columnheader', { name: 'Billing business ID' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: '900101' })).toBeInTheDocument();
});

const mountStatements = () => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <CustomerProfileInvoices entityId={5} profileData={{ ...profileData, customerData: { customerData: { customer_id: 3 } } }} />
      </context.Provider>
   </MemoryRouter>
);

test('the statement date range sits above the statements and downloads the selected business as a PDF', async () => {
   downloadCustomerStatement.mockResolvedValue();
   mountStatements();
   const from = screen.getByLabelText('Statement from');
   const to = screen.getByLabelText('To');
   expect(from).toHaveValue(dayjs().startOf('year').format('YYYY-MM-DD'));
   expect(to).toHaveValue(dayjs().format('YYYY-MM-DD'));
   expect(from.compareDocumentPosition(screen.getByRole('grid')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

   fireEvent.change(from, { target: { value: '2026-02-01' } });
   fireEvent.change(to, { target: { value: '2026-03-31' } });
   fireEvent.click(screen.getByRole('button', { name: 'Download statement (PDF)' }));

   expect(downloadCustomerStatement).toHaveBeenCalledWith(9001, 90013, 3, { start: '2026-02-01', end: '2026-03-31', entityId: 5 });
   await waitFor(() => expect(screen.getByRole('button', { name: 'Download statement (PDF)' })).toBeEnabled());
});

test('a failed statement download says why', async () => {
   downloadCustomerStatement.mockRejectedValue(new Error('Statement service unavailable'));
   mountStatements();
   fireEvent.click(screen.getByRole('button', { name: 'Download statement (PDF)' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Statement service unavailable');
   expect(screen.getByRole('button', { name: 'Download statement (PDF)' })).toBeEnabled();
});

test('statement amounts are right-aligned dollars and dates are short', () => {
   const treeGrid = {
      columns: ['invoice_number', 'invoice_date', 'total_amount_due', 'customer_invoice_id'].map(field => ({ field, headerName: field })),
      rows: [{ customer_invoice_id: 7, invoice_number: 'INV-7', invoice_date: '2026-09-15', total_amount_due: '1234.56' }]
   };
   render(<MemoryRouter><CustomerProfileInvoices profileData={{ customerInvoiceData: { treeGrid } }} /></MemoryRouter>);
   expect(screen.getByRole('cell', { name: '$1,234.56' })).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
   expect(screen.getByRole('cell', { name: 'Sep 15, 2026' })).toBeInTheDocument();
});

test('the statement search still matches part of an amount', async () => {
   const treeGrid = {
      columns: ['invoice_number', 'total_amount_due', 'customer_invoice_id'].map(field => ({ field, headerName: field })),
      rows: [
         { customer_invoice_id: 7, invoice_number: 'INV-7', total_amount_due: '1234.56' },
         { customer_invoice_id: 8, invoice_number: 'INV-8', total_amount_due: '25.00' }
      ]
   };
   render(<MemoryRouter><CustomerProfileInvoices profileData={{ customerInvoiceData: { treeGrid } }} /></MemoryRouter>);
   fireEvent.change(screen.getByPlaceholderText('Search…'), { target: { value: '1234' } });
   await waitFor(() => expect(screen.queryByText('INV-8')).not.toBeInTheDocument());
   expect(screen.getByText('INV-7')).toBeInTheDocument();
});

test('a profile that is still loading holds its place with a skeleton', () => {
   render(<CustomerProfileInvoices />);
   expect(screen.getByRole('status', { name: 'Loading statements' })).toBeInTheDocument();
   expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
});

test.each(['INV-7', 'Snapshot'])('opening statement row %s shows the original invoice', name => {
   mount();
   if (name === 'Snapshot') fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
   fireEvent.click(within(screen.getByRole('grid')).getByText(name));
   expect(screen.getByRole('status')).toHaveTextContent('/billing/invoices/7/work');
});
