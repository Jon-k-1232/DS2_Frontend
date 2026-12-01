import React from 'react';
import { render, screen, within } from '@testing-library/react';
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
   const tile = await screen.findByRole('group', { name: 'Payments Since Last Bill' });
   expect(within(tile).getByText('$80.00')).toBeVisible();
   expect(tile).toHaveTextContent('Received · Includes $20.00 retainer');
   expect(screen.getByText('$290.00')).toBeVisible();
});
