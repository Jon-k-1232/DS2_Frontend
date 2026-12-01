import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import InvoicesGrid from './InvoicesGrid';
import { context } from '../../../App';
import { gridFor } from '../../../Services/listViews';

jest.mock('axios', () => ({}));
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchInvoices: jest.fn(() => Promise.resolve(undefined)) }));
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ label }) => <button>{label}</button>);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) }));
afterEach(() => jest.restoreAllMocks());

const invoice = { customer_invoice_id: 7001, parent_invoice_id: null, customer_id: 33, billing_entity_id: 900101, billing_entity_name: 'Named business', customer_name: 'Named client', invoice_number: 'INV-7001' };
const readBlob = blob =>
   new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
   });

test('the page header holds the business picker, and amounts and dates are formatted', async () => {
   const row = { ...invoice, total_amount_due: '1234.56', invoice_date: '2026-09-15', fully_paid_date: null };
   const activeInvoiceData = { grid: gridFor([row]), pagination: { page: 1, limit: 20, totalItems: 1 }, searchTerm: '' };
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <InvoicesGrid customerData={{ invoicesList: { activeInvoiceData } }} />
         </context.Provider>
      </MemoryRouter>
   );
   const header = screen.getByRole('heading', { level: 1, name: 'Invoices' }).parentElement.parentElement;
   expect(within(header).getByRole('button', { name: 'Billing business' })).toBeInTheDocument();
   expect(document.querySelector('.MuiDataGrid-toolbarContainer')).toContainElement(screen.getByPlaceholderText('Search invoices'));

   const amount = await screen.findByRole('cell', { name: '$1,234.56' });
   expect(amount).toHaveClass('MuiDataGrid-cell--textRight', 'ds2-tabular-nums');
   expect(screen.getByRole('cell', { name: 'Sep 15, 2026' })).toBeInTheDocument();
});

test('the invoice register offers billing entity ID in the column picker and exports it once shown', async () => {
   window.URL.createObjectURL = jest.fn(() => 'blob:invoices');
   window.URL.revokeObjectURL = jest.fn();
   jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
   const activeInvoiceData = { grid: gridFor([invoice]), pagination: { page: 1, limit: 20, totalItems: 1 }, searchTerm: '' };
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
            <InvoicesGrid customerData={{ invoicesList: { activeInvoiceData } }} />
         </context.Provider>
      </MemoryRouter>
   );
   expect(await screen.findByRole('columnheader', { name: 'Client invoice ID' })).toBeInTheDocument();
   expect(screen.queryByRole('columnheader', { name: 'Billing entity ID' })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Select columns' }));
   const toggle = screen.getByRole('checkbox', { name: 'Billing entity ID' });
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   expect(await screen.findByRole('columnheader', { name: 'Billing entity ID' })).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Export' }));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Download as CSV' }));
   await waitFor(() => expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1));
   const [headings, values] = (await readBlob(window.URL.createObjectURL.mock.calls[0][0])).split(/\r?\n/).map(line => line.split(','));
   expect(headings).toContain('Billing entity ID');
   expect(values[headings.indexOf('Billing entity ID')]).toBe('900101');
   // The other unlisted ID is still hidden, so it is not in the file.
   expect(headings).not.toContain('Client ID');
});
