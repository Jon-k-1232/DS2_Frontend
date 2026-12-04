import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import CustomerProfile from './CustomerProfile';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));

it('F13 shows cash, retainer and invoice-tagged receipts once without changing amount due', async () => {
   postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [{
      payments: { paymentTotal: -50, paymentsReceivedTotal: -80, retainerPaymentTotal: -20 },
      outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 200 },
      retainerAppliedToInvoice: -20, invoiceTotal: 290
   }] });
   render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
      <CustomerProfile entityId={900101} profileData={{ customerData: { customerData: { customer_id: 900101, customer_name: 'Fixture' } } }} />
   </context.Provider>);
   const tile = await screen.findByRole('group', { name: 'Payments since last bill' });
   expect(await within(tile).findByText('$80.00')).toBeVisible();
   expect(tile).toHaveTextContent('Received · Includes $20.00 retainer draws not linked to an invoice');
   expect(screen.getByText('$290.00')).toBeVisible();
});

it('counts an invoice-linked retainer draw in receipts but not among the draws not linked to an invoice', async () => {
   postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [{
      payments: { paymentTotal: 0, paymentsReceivedTotal: -50, retainerPaymentTotal: 0 },
      outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 200 },
      retainerAppliedToInvoice: 0, invoiceTotal: 200
   }] });
   render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
      <CustomerProfile entityId={900101} profileData={{ customerData: { customerData: { customer_id: 900101, customer_name: 'Fixture' } } }} />
   </context.Provider>);
   const tile = await screen.findByRole('group', { name: 'Payments since last bill' });
   expect(await within(tile).findByText('$50.00')).toBeVisible();
   expect(tile).toHaveTextContent('Received');
   expect(tile).not.toHaveTextContent('Includes');
   fireEvent.mouseOver(tile);
   const tip = await screen.findByRole('tooltip');
   expect(tip).toHaveTextContent('Receipts total$50.00Retainer draws not linked to an invoice$0.00');
   expect(tip).toHaveTextContent('Net payments posted since the last statement, including invoice-applied payments, applied receipt credit, retainer draws and reversals, but not unapplied receipt money or new retainer deposits.');
   // A draw for unbilled work follows the work date, not its posting date.
   expect(tip).toHaveTextContent('A retainer draw linked to unbilled work is instead counted when that work enters the billing period, whether the draw was posted before or after the last statement.');
});

it('retries an empty preview, identifies credit balances and labels a missing received total', async () => {
   postInvoiceCreation.mockResolvedValueOnce({ status: 200, invoicesWithDetail: [] })
      .mockResolvedValue({ status: 200, invoicesWithDetail: [{ invoiceTotal: '-250', outstandingInvoices: { outstandingInvoiceTotal: -250 }, payments: {} }] });
   render(<context.Provider value={{ loggedInUser: {} }}>
      <CustomerProfile entityId={1} profileData={{ customerData: { customerData: { customer_id: 5, customer_name: 'Fixture' } } }} />
   </context.Provider>);
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the invoice preview.');
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText('unavailable')).toBeVisible();
   for (const title of ['Current balance', 'Outstanding total']) {
      expect(screen.getByRole('group', { name: title })).toHaveTextContent('$250.00 credit');
   }
   expect(postInvoiceCreation).toHaveBeenCalledTimes(2);
});
