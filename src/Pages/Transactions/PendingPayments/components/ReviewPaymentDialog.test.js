/**
 * ReviewPaymentDialog — approval is ONE atomic POST, and only one.
 *
 * The old dialog fell back to a two-step flow (create payment, then PUT
 * /pending-payments/approve/:paymentID) when the atomic route answered with a
 * non-JSON 404; the first step had already posted the receipt, so a retry
 * could post it twice. The backend now answers that PUT with 410 and the
 * fallback is gone: a missing route is a hard stop with no second request, and
 * a successful approval disables Approve payment until the dialog closes itself.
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
   sessionStorage.clear();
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

const twoBusinesses = defaultId => ({ entities: [
   { billing_entity_id: 900101, name: 'Tax', active: true, is_default: defaultId === 900101 },
   { billing_entity_id: 900102, name: 'Advisory', active: true, is_default: defaultId === 900102 }
] });
const openInvoice = (id, business) => ({ customer_invoice_id: id, billing_entity_id: business, invoice_number: `INV-${id}`, parent_invoice_id: null, remaining_balance_on_invoice: 100, notes: '' });
const show = (payment, invoices) => {
   fetchCustomerProfileInformation.mockResolvedValue({ customerInvoiceData: { customerInvoices: invoices } });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
         <ReviewPaymentDialog customerData={{ customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 20, display_name: 'Acme' }] } } }} open pendingPayment={payment} onClose={jest.fn()} onApproved={jest.fn()} setCustomerData={jest.fn()} />
      </context.Provider>
   );
};
const businessPicker = () => screen.getByRole('combobox', { name: /Billing business/ });

test("the matched invoice's business is selected without asking, and its invoice is filled in", async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   show({ ...pending, billing_entity_id: null }, [openInvoice(77, 900101), openInvoice(88, 900102)]);
   await waitFor(() => expect(screen.getByRole('combobox', { name: /^Invoice/ })).toHaveValue('INV-88 — $100.00 remaining'));
   expect(businessPicker()).toHaveValue('900102');
});

test('without a referenced invoice, the one business with open invoices is selected', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   show({ ...pending, billing_entity_id: null, customer_invoice_id: null }, [openInvoice(88, 900102)]);
   await waitFor(() => expect(businessPicker()).toHaveValue('900102'));
});

test('a business remembered from earlier work does not beat the account default, and a manual choice stays', async () => {
   sessionStorage.setItem('ds2.business.9001.20', '900102');
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   show({ ...pending, billing_entity_id: null, customer_invoice_id: null }, [openInvoice(88, 900101), openInvoice(99, 900102)]);
   await waitFor(() => expect(businessPicker()).toHaveValue('900101'));

   fireEvent.change(businessPicker(), { target: { value: '900102' } });
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, 20, 'session', 900102, 'invoices'));
   expect(businessPicker()).toHaveValue('900102');
});

test('reopening the same client looks its business up again', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(null));
   const payment = { ...pending, billing_entity_id: null, customer_invoice_id: null };
   const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 20, display_name: 'Acme' }] } } };
   const loggedInUser = { accountID: 9001, userID: 90013, token: 'session' };
   const dialog = open => (
      <context.Provider value={{ loggedInUser }}>
         <ReviewPaymentDialog customerData={customerData} open={open} pendingPayment={payment} onClose={jest.fn()} onApproved={jest.fn()} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   fetchCustomerProfileInformation.mockResolvedValue({ customerInvoiceData: { customerInvoices: [openInvoice(88, 900101)] } });
   const view = render(dialog(true));
   await waitFor(() => expect(businessPicker()).toHaveValue('900101'));

   view.rerender(dialog(false));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   // The only open invoice has moved to the other business.
   fetchCustomerProfileInformation.mockResolvedValue({ customerInvoiceData: { customerInvoices: [openInvoice(99, 900102)] } });
   view.rerender(dialog(true));
   await waitFor(() => expect(businessPicker()).toHaveValue('900102'));
});

test('a failed business lookup selects nothing, not even the default, until the user chooses', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   fetchCustomerProfileInformation
      .mockResolvedValueOnce({ status: 500, message: 'Unavailable' })
      .mockResolvedValue({ customerInvoiceData: { customerInvoices: [openInvoice(88, 900102)] } });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
         <ReviewPaymentDialog customerData={{ customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 20, display_name: 'Acme' }] } } }} open pendingPayment={{ ...pending, billing_entity_id: null, customer_invoice_id: null }} onClose={jest.fn()} onApproved={jest.fn()} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByText(/could not be worked out\. Unavailable/)).toBeInTheDocument();
   await waitFor(() => expect(businessPicker()).toBeEnabled());
   expect(businessPicker()).toHaveValue('');
   expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(1);

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   await waitFor(() => expect(businessPicker()).toHaveValue('900102'));
   expect(screen.queryByText(/could not be worked out/)).not.toBeInTheDocument();
});

const loggedInUser = { accountID: 9001, userID: 90013, token: 'session' };
const directory = (...names) => ({ customersList: { activeCustomerData: { activeCustomers: names.map(([customer_id, display_name]) => ({ customer_id, display_name })) } } });
const element = props => (
   <context.Provider value={{ loggedInUser }}>
      <ReviewPaymentDialog open onClose={jest.fn()} onApproved={jest.fn()} setCustomerData={jest.fn()} {...props} />
   </context.Provider>
);
const invoiceBox = () => screen.getByRole('combobox', { name: /^Invoice/ });
const invoiceAnswer = (...rows) => ({ customerInvoiceData: { customerInvoices: rows } });

test('prefills the matched client when only the ID lookup finds it', async () => {
   const customerData = { customersList: { activeCustomerData: { remote: true, activeCustomers: [] } } };
   axios.get.mockImplementation(async (_url, { params }) => ({
      data: { customers: params.customerId === 20 ? [{ customer_id: 20, display_name: 'Matched client' }] : [] }
   }));
   fetchCustomerProfileInformation.mockResolvedValue(invoiceAnswer(openInvoice(88, 900101)));
   render(element({ customerData, pendingPayment: { ...pending, customer_name: 'Unknown OCR name', customer_id: 12 } }));
   expect(await screen.findByDisplayValue('Matched client')).toHaveAccessibleName(/^Client/);
   expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/customer/lookup/'), expect.objectContaining({ params: { customerId: 20 } }));
   await waitFor(() => expect(invoiceBox()).toHaveValue('INV-88 — $100.00 remaining'));
});

test('reopening a payment reads its invoices again and shows the new balance', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   const customerData = directory([20, 'Acme']);
   fetchCustomerProfileInformation.mockResolvedValue(invoiceAnswer(openInvoice(88, 900101)));
   const view = render(element({ customerData, pendingPayment: pending }));
   await waitFor(() => expect(invoiceBox()).toHaveValue('INV-88 — $100.00 remaining'));

   view.rerender(element({ customerData, pendingPayment: pending, open: false }));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   fetchCustomerProfileInformation.mockResolvedValue(invoiceAnswer({ ...openInvoice(88, 900101), remaining_balance_on_invoice: 40 }));
   view.rerender(element({ customerData, pendingPayment: pending }));
   await waitFor(() => expect(invoiceBox()).toHaveValue('INV-88 — $40.00 remaining'));
});

test('a second payment for the same client and business gets its own invoice', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   const customerData = directory([20, 'Acme']);
   fetchCustomerProfileInformation.mockResolvedValue(invoiceAnswer(openInvoice(88, 900101), openInvoice(99, 900101)));
   const view = render(element({ customerData, pendingPayment: pending }));
   await waitFor(() => expect(invoiceBox()).toHaveValue('INV-88 — $100.00 remaining'));

   view.rerender(element({ customerData, pendingPayment: pending, open: false }));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   view.rerender(element({ customerData, pendingPayment: { ...pending, payment_id: 556, customer_invoice_id: 99 } }));
   await waitFor(() => expect(invoiceBox()).toHaveValue('INV-99 — $100.00 remaining'));
});

test('a refreshed client directory keeps the corrected client, business, invoice and amount', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(900101));
   fetchCustomerProfileInformation.mockImplementation(async (_account, _user, customerId) =>
      invoiceAnswer(customerId === 21 ? openInvoice(99, 900102) : openInvoice(88, 900101))
   );
   // The directory has not answered when the dialog opens.
   const view = render(element({ customerData: directory(), pendingPayment: pending }));
   const client = () => screen.getByRole('combobox', { name: /^Client/ });
   view.rerender(element({ customerData: directory([20, 'Acme'], [21, 'Bravo']), pendingPayment: pending }));
   await waitFor(() => expect(client()).toHaveValue('Acme'));

   fireEvent.keyDown(client(), { key: 'ArrowDown' });
   fireEvent.click(await screen.findByRole('option', { name: /Bravo/ }));
   await waitFor(() => expect(businessPicker()).toBeEnabled());
   fireEvent.change(businessPicker(), { target: { value: '900102' } });
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, 21, 'session', 900102, 'invoices'));
   fireEvent.keyDown(invoiceBox(), { key: 'ArrowDown' });
   fireEvent.click(await screen.findByRole('option', { name: 'INV-99 — $100.00 remaining' }));
   fireEvent.change(screen.getByLabelText(/Payment amount/), { target: { value: '25' } });

   view.rerender(element({ customerData: directory([20, 'Acme'], [21, 'Bravo'], [22, 'Cobalt']), pendingPayment: { ...pending } }));
   expect(client()).toHaveValue('Bravo');
   expect(businessPicker()).toHaveValue('900102');
   expect(invoiceBox()).toHaveValue('INV-99 — $100.00 remaining');
   expect(screen.getByLabelText(/Payment amount/)).toHaveValue(25);
});

test('approval explains a missing business and can proceed once one is chosen', async () => {
   entitiesCall.mockResolvedValue(twoBusinesses(null));
   axios.post.mockResolvedValue({ data: { status: 200 } });
   // Open invoices at both businesses and no default: the choice is the user's.
   show({ ...pending, billing_entity_id: null, customer_invoice_id: null }, [openInvoice(88, 900101), openInvoice(99, 900102)]);
   await waitFor(() => expect(businessPicker()).toBeEnabled());
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenCalledWith(9001, 90013, 20, 'session', null, 'invoices'));
   expect(businessPicker()).toHaveValue('');
   const approve = screen.getByRole('button', { name: 'Approve payment' });
   fireEvent.click(approve);
   expect(screen.getByRole('alert')).toHaveTextContent('Pick a business');
   expect(axios.post).not.toHaveBeenCalled();

   fireEvent.change(businessPicker(), { target: { value: '900101' } });
   expect(screen.queryByText(/Pick a business/)).not.toBeInTheDocument();
   const invoice = screen.getByRole('combobox', { name: /^Invoice/ });
   fireEvent.keyDown(invoice, { key: 'ArrowDown' });
   fireEvent.click(await screen.findByRole('option', { name: 'INV-88 — $100.00 remaining' }));
   fireEvent.click(approve);
   expect(await screen.findByText('Payment approved and created successfully.')).toBeVisible();
});

test.each(['2026-02-30', '2026-02-30T00:00:00.000Z', 'not a date'])('a saved payment date of %s is not rolled over, and blocks approval', async payment_date => {
   await mount({ ...pending, payment_date });
   expect(screen.queryByDisplayValue(/03\/02\/2026/)).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Approve payment' }));
   expect(await screen.findByText('Please select a valid payment date.')).toBeVisible();
   expect(axios.post).not.toHaveBeenCalled();
});

test('a missing atomic route (non-JSON 404) makes exactly one POST, no fallback request, and a hard-stop message', async () => {
   axios.post.mockRejectedValue({ response: { status: 404, data: '<html>Cannot POST</html>' } });
   await mount();
   fireEvent.click(screen.getByRole('button', { name: 'Approve payment' }));

   expect(await screen.findByText(/do not retry/)).toBeVisible();
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.post.mock.calls[0][0]).toMatch(/pending-payments\/approve\/9001\/90013$/);
   expect(axios.put).not.toHaveBeenCalled();
   // The dialog stays open for the accountant to read the message; Submit is usable again only for a genuine retry.
   expect(screen.getByRole('button', { name: 'Approve payment' })).toBeInTheDocument();
});

test("the API's own JSON 404 is shown as an error, not treated as a missing route", async () => {
   axios.post.mockRejectedValue({ response: { status: 404, data: { status: 404, message: 'Pending payment record not found.' } } });
   await mount();
   fireEvent.click(screen.getByRole('button', { name: 'Approve payment' }));

   expect(await screen.findByText('Pending payment record not found.')).toBeVisible();
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.put).not.toHaveBeenCalled();
});

test('after a successful approval Submit is disabled and another click sends no second POST', async () => {
   axios.post.mockResolvedValue({ data: { status: 200 } });
   await mount();
   const submit = screen.getByRole('button', { name: 'Approve payment' });
   fireEvent.click(submit);

   expect(await screen.findByText('Payment approved and created successfully.')).toBeVisible();
   // The approval body carries the payment in postNewPayment's shape: a positive magnitude (the backend negates it).
   expect(axios.post.mock.calls[0][1]).toEqual(expect.objectContaining({ pendingPaymentId: 555, payment: expect.objectContaining({ unitCost: 10, quantity: 1 }) }));
   expect(submit).toBeDisabled();
   fireEvent.click(submit);
   expect(axios.post).toHaveBeenCalledTimes(1);
   expect(axios.put).not.toHaveBeenCalled();
});

test('an invoice provided only in a grid is matched in the review dialog', async () => {
   fetchCustomerProfileInformation.mockResolvedValue({ customerInvoiceData: { grid: { rows: [openInvoice(88, 900101)] } } });
   render(element({ customerData: directory([20, 'Acme']), pendingPayment: pending }));
   await waitFor(() => expect(invoiceBox()).toHaveValue('INV-88 — $100.00 remaining'));
});
