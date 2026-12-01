import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { context } from '../../../App';
import InvoiceRoutes from './InvoiceSubRoutes';
import { fetchCustomerInvoiceInformation } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerInvoiceInformation: jest.fn(), fetchFileDownload: jest.fn() }));
jest.mock('../../../Pages/Corrections/InvoiceCorrections', () => () => null);
jest.mock('../../../Pages/Invoices/InvoiceDetails/InvoiceHistory', () => () => null);
jest.mock('../../../Pages/Invoices/InvoiceDetails/InvoiceTransactions', () => () => null);
jest.mock('../../../Pages/Invoices/InvoiceDetails/InvoicePayments', () => () => null);
jest.mock('../../../Pages/Invoices/InvoiceDetails/InvoiceWriteOffs', () => () => null);
jest.mock('../../../Pages/Invoices/InvoiceDetails/InvoiceOutstandingInvoices', () => () => null);
jest.mock('../../../Pages/Invoices/InvoiceDetails/InvoiceRetainers', () => () => null);

test('a skeleton holds the page, then the summary and both balances sit above the tabs', async () => {
   fetchCustomerInvoiceInformation.mockResolvedValue({ status: 200, invoiceDetails: { customer_invoice_id: 1, invoice_number: 'INV-1',
      total_amount_due: 120, remaining_balance_on_invoice: 120, current_remaining_balance: 45 } });
   render(
      <MemoryRouter initialEntries={['/billing/invoices/1/work']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <Routes><Route path='/billing/invoices/:invoiceId/*' element={<InvoiceRoutes />} /></Routes>
         </context.Provider>
      </MemoryRouter>
   );
   expect(screen.getByRole('status', { name: 'Loading invoice' })).toBeInTheDocument();
   const summary = await screen.findByRole('region', { name: 'Invoice summary' });
   expect(within(within(summary).getByRole('group', { name: 'Amount remaining' })).getByText('$120.00')).toBeVisible();
   expect(within(within(summary).getByRole('group', { name: 'Current balance' })).getByText('$45.00')).toBeVisible();
   const tabs = screen.getByRole('tablist', { name: 'Page sections' });
   expect(summary.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(screen.queryByRole('status', { name: 'Loading invoice' })).not.toBeInTheDocument();
});
