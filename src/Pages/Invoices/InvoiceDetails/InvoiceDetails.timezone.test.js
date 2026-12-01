/**
 * @jest-environment ./src/Pages/Invoices/InvoiceDetails/phoenixEnvironment.js
 */
import { render, screen } from '@testing-library/react';
import InvoiceDetails from './InvoiceDetails';
import { context } from '../../../App';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Corrections/InvoiceCorrections', () => () => null);
jest.mock('./InvoiceHistory', () => () => null);
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchFileDownload: jest.fn() }));

const value = label => screen.getByText(label, { selector: 'dt' }).nextElementSibling.textContent;

it('runs west of UTC', () => {
   expect(new Date('2026-10-15T00:00:00Z').getTimezoneOffset()).toBe(420);
});

it('keeps the recorded calendar day of every statement date', () => {
   sessionStorage.clear();
   render(
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 1 } }}>
         <InvoiceDetails invoiceData={{ invoiceDetails: {
            customer_invoice_id: 1, total_amount_due: -25, invoice_date: '2026-09-15T00:00:00Z', due_date: '2026-10-15T00:00:00Z',
            start_date: '2026-08-01T00:00:00.000Z', end_date: '2026-08-31T00:00:00.000Z', fully_paid_date: '2026-09-20T00:00:00.000Z'
         } }} />
      </context.Provider>
   );
   expect(value('Due date')).toBe('Oct 15, 2026 (No payment due)');
   expect(value('Invoice date')).toBe('Sep 15, 2026');
   expect(value('Data start date')).toBe('Aug 1, 2026');
   expect(value('Data end date')).toBe('Aug 31, 2026');
   expect(value('Fully paid date')).toBe('Sep 20, 2026');
});
