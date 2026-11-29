/**
 * ReviewPaymentDialog — approval is ONE atomic POST, and only one.
 *
 * The old dialog fell back to a two-step flow (create payment, then PUT
 * /pending-payments/approve/:paymentID) when the atomic route answered with a
 * non-JSON 404; the first step had already posted the receipt, so a retry
 * could post it twice. The backend now answers that PUT with 410 and the
 * fallback is gone: a missing route is a hard stop with no second request, and
 * a successful approval disables Submit until the dialog closes itself.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ReviewPaymentDialog from './ReviewPaymentDialog';
import { context } from '../../../../App';
import axios from 'axios';
import { fetchCustomers, fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn(), put: jest.fn(), get: jest.fn() } }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('./PaymentPdfPreview', () => () => null);
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomers: jest.fn(), fetchCustomerProfileInformation: jest.fn() }));

const pending = { payment_id: 555,billing_entity_id:900101, matched_customer_id: 20, payment_amount: 10, customer_invoice_id: 88, payment_date: '2026-09-22', form_of_payment: 'Check' };

const mount = async (payment = pending) => {
   fetchCustomers.mockResolvedValue({ customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 20, display_name: 'Acme' }] } } });
   fetchCustomerProfileInformation.mockResolvedValue({
      customerInvoiceData: { customerInvoices: [{ customer_invoice_id: 88,billing_entity_id:900101, invoice_number: 'INV-88', parent_invoice_id: null, remaining_balance_on_invoice: 100, notes: '' }] }
   });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
         <ReviewPaymentDialog customerData={{customersList:{activeCustomerData:{activeCustomers:[{customer_id:20,display_name:'Acme'}]}}}} open pendingPayment={payment} onClose={jest.fn()} onApproved={jest.fn()} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   await waitFor(() => expect(screen.getByRole('combobox', { name: /Billing business/ })).toBeEnabled());
   if (payment.billing_entity_id) {
      await waitFor(() => expect(screen.getByRole('combobox', { name: /^Invoice/ })).toHaveValue('INV-88 — $100.00 remaining'));
   }
};

beforeEach(() => {
   jest.clearAllMocks();
   window.matchMedia = () => ({ matches: false, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {} });
});

test('a failed invoice lookup is an error with Retry, and the recovered invoice becomes selectable', async () => {
   jest.spyOn(console, 'error').mockImplementation(() => {});
   const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 20, display_name: 'Acme' }] } } };
   fetchCustomerProfileInformation.mockResolvedValue({ status: 500, message: 'Unable to load customer.' });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
         <ReviewPaymentDialog customerData={customerData} open pendingPayment={{ ...pending, customer_invoice_id: null }} onClose={jest.fn()} onApproved={jest.fn()} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByText('Invoices for Acme could not be loaded.')).toBeInTheDocument();
   const invoice = screen.getByRole('combobox', { name: /^Invoice/ });
   fireEvent.keyDown(invoice, { key: 'ArrowDown' });
   expect(screen.getByText('Invoices could not be loaded')).toBeInTheDocument();
   expect(screen.queryByText('No unpaid invoices')).not.toBeInTheDocument();
   fireEvent.keyDown(invoice, { key: 'Escape' });

   fetchCustomerProfileInformation.mockClear();
   fetchCustomerProfileInformation.mockResolvedValue({
      status: 200,
      customerInvoiceData: { customerInvoices: [{ customer_invoice_id: 88, billing_entity_id: 900101, invoice_number: 'INV-88', parent_invoice_id: null, remaining_balance_on_invoice: 100, notes: '' }] }
   });
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   await waitFor(() => expect(screen.queryByText('Invoices for Acme could not be loaded.')).not.toBeInTheDocument());
   expect(fetchCustomerProfileInformation).toHaveBeenCalledWith(9001, 90013, 20, 'session', 900101, 'invoices');

   fireEvent.keyDown(invoice, { key: 'ArrowDown' });
   fireEvent.click(await screen.findByRole('option', { name: 'INV-88 — $100.00 remaining' }));
   expect(invoice).toHaveValue('INV-88 — $100.00 remaining');
});

test('approval explains a missing business and can proceed once one is chosen', async () => {
   entitiesCall.mockResolvedValue({ entities: [
      { billing_entity_id: 900101, name: 'Tax', active: true },
      { billing_entity_id: 900102, name: 'Advisory', active: true }
   ] });
   axios.post.mockResolvedValue({ data: { status: 200 } });
   await mount({ ...pending, billing_entity_id: null });
   const approve = screen.getByRole('button', { name: 'Approve & Submit Payment' });
   fireEvent.click(approve);
   expect(screen.getByRole('alert')).toHaveTextContent('Pick a business');
   expect(axios.post).not.toHaveBeenCalled();

   fireEvent.change(screen.getByRole('combobox', { name: /Billing business/ }), { target: { value: '900101' } });
   expect(screen.queryByText(/Pick a business/)).not.toBeInTheDocument();
   await waitFor(() => expect(screen.getByRole('combobox', { name: /^Invoice/ })).toHaveValue('INV-88 — $100.00 remaining'));
   fireEvent.click(approve);
   expect(await screen.findByText('Payment approved and created successfully.')).toBeVisible();
});

test('a missing atomic route (non-JSON 404) makes exactly one POST, no fallback request, and a hard-stop message', async () => {
   axios.post.mockRejectedValue({ response: { status: 404, data: '<html>Cannot POST</html>' } });
   await mount();
   fireEvent.click(screen.getByRole('button', { name: 'Approve & Submit Payment' }));

   expect(await screen.findByText(/do not retry/)).toBeVisible();
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.post.mock.calls[0][0]).toMatch(/pending-payments\/approve\/9001\/90013$/);
   expect(axios.put).not.toHaveBeenCalled();
   // The dialog stays open for the accountant to read the message; Submit is usable again only for a genuine retry.
   expect(screen.getByRole('button', { name: 'Approve & Submit Payment' })).toBeInTheDocument();
});

test("the API's own JSON 404 is shown as an error, not treated as a missing route", async () => {
   axios.post.mockRejectedValue({ response: { status: 404, data: { status: 404, message: 'Pending payment record not found.' } } });
   await mount();
   fireEvent.click(screen.getByRole('button', { name: 'Approve & Submit Payment' }));

   expect(await screen.findByText('Pending payment record not found.')).toBeVisible();
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.put).not.toHaveBeenCalled();
});

test('after a successful approval Submit is disabled and another click sends no second POST', async () => {
   axios.post.mockResolvedValue({ data: { status: 200 } });
   await mount();
   const submit = screen.getByRole('button', { name: 'Approve & Submit Payment' });
   fireEvent.click(submit);

   expect(await screen.findByText('Payment approved and created successfully.')).toBeVisible();
   // The approval body carries the payment in postNewPayment's shape: a positive magnitude (the backend negates it).
   expect(axios.post.mock.calls[0][1]).toEqual(expect.objectContaining({ pendingPaymentId: 555, payment: expect.objectContaining({ unitCost: 10, quantity: 1 }) }));
   expect(submit).toBeDisabled();
   fireEvent.click(submit);
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.put).not.toHaveBeenCalled();
});
