import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CustomerProfile from './CustomerProfile';
import scopeProfile from './scopeProfile';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { recurringCall } from '../../../Services/ApiCalls/RecurringCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));

const client = { customer_id: 900101, customer_name: 'Fixture', business_name: 'Fixture LLC', is_billable: true, is_customer_active: true, is_commercial_customer: true };
const preview = (outstandingInvoiceRecords = []) => ({
   status: 200,
   invoicesWithDetail: [{ outstandingInvoices: { outstandingInvoiceRecords, outstandingInvoiceTotal: 0 }, invoiceTotal: 290 }]
});
const statement = (id, invoice_date, due_date, total_amount_due, more = {}) => ({ customer_invoice_id: id, parent_invoice_id: null, invoice_date, due_date, total_amount_due, ...more });

// The header gets its profile already limited to the selected business, as the profile route does it.
const profile = (entityId, customerData = client, customerInvoiceData = { customerInvoices: [] }, { isDefault = false } = {}) => (
   <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
      <CustomerProfile entityId={entityId} isDefaultBusiness={isDefault} businessName='Tax'
         profileData={scopeProfile({ customerData: { customerData }, customerInvoiceData }, entityId, isDefault)} />
   </context.Provider>
);
const renderProfile = (...args) => render(profile(...args));
const detail = label => screen.getByRole('definition', { name: label }).textContent;
const expectBilling = (billed, due, balance) => {
   expect(detail('Last billed / Due')).toBe(`${billed} / ${due}`);
   expect(detail('Last statement balance')).toBe(balance);
};

beforeEach(() => {
   sessionStorage.clear();
   postInvoiceCreation.mockResolvedValue(preview());
});

describe('the summary card', () => {
   it('identifies the client and keeps all detail fields available across hide, remount and show', async () => {
      const view = renderProfile(2);
      await screen.findByText('$290.00');
      const card = within(screen.getByRole('region', { name: 'Client summary' }));
      expect(card.getByRole('heading', { name: 'Fixture LLC' })).toBeVisible();
      expect(card.getByText('Active')).toBeVisible();
      expect(card.getByText('Commercial')).toBeVisible();
      expect(card.getByText('Client #900101')).toBeVisible();
      expect(card.getByRole('heading', { name: 'Billing & balances (Tax)' })).toBeVisible();
      for (const label of ['Company', 'Contact name', 'Cell / Email', 'Billing address', 'Billing address active', 'Mailing address', 'Mailing address active',
         'Billable', 'Last billed / Due', 'Last statement balance', 'Multiple outstanding', 'Outstanding total', 'Starting retainers',
         'Recurring client', 'Recurring frequency', 'Billing day', 'Recurring amount', 'Recurring start', 'Recurring end']) {
         expect(card.getByText(label, { selector: 'dt' })).toBeVisible();
      }
      expect(detail('Billing address')).toBe('—');
      expect(detail('Mailing address')).toBe('—');
      expect(card.queryByLabelText('Statement from')).not.toBeInTheDocument();
      expect(postInvoiceCreation.mock.calls[0][0].invoiceCreationSettings.entityId).toBe(2);

      const hide = card.getByRole('button', { name: 'Hide details' });
      expect(document.getElementById(hide.getAttribute('aria-controls'))).toHaveTextContent('Contact name');
      fireEvent.click(hide);
      await waitFor(() => expect(screen.queryByText('Contact name')).not.toBeInTheDocument());
      // The details are gone, so nothing points at them.
      expect(card.getByRole('button', { name: 'Show details' })).not.toHaveAttribute('aria-controls');
      expect(card.getByText('$290.00')).toBeVisible();
      view.unmount();
      renderProfile(2);
      await screen.findByText('$290.00');
      const show = screen.getByRole('button', { name: 'Show details', expanded: false });
      expect(show).not.toHaveAttribute('aria-controls');
      fireEvent.click(show);
      expect(await screen.findByText('Contact name')).toBeVisible();
      expect(document.getElementById(show.getAttribute('aria-controls'))).toHaveTextContent('Contact name');
   });

   it('keeps a partly filled address', async () => {
      renderProfile(2, { ...client, customer_city: 'Phoenix', customer_state: 'AZ' });
      await screen.findByText('$290.00');
      expect(detail('Billing address')).toBe('Phoenix, AZ');
   });

   it('shows skeleton tiles until the preview resolves', async () => {
      let finish;
      postInvoiceCreation.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      renderProfile(2);
      expect(screen.getByRole('status', { name: 'Loading balances' })).toBeVisible();
      expect(screen.queryByRole('group', { name: 'Current Balance' })).not.toBeInTheDocument();
      expect(screen.getByRole('status', { name: 'Loading billing and balances' })).toBeVisible();
      expect(detail('Company')).toBe('Fixture LLC');
      await act(async () => finish(preview()));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.getByText('$290.00')).toBeVisible();
   });
});

describe('without an outstanding invoice', () => {
   const rows = [
      statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2 }),
      statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: '2' }),
      // A newer statement of another business, and a later snapshot of this business's statement.
      statement(3, '2026-10-31', '2026-11-15', 999, { billing_entity_id: 3 }),
      statement(4, '2026-11-20', '2026-12-05', 0, { billing_entity_id: 2, parent_invoice_id: 2 })
   ];

   it.each([
      ['flat list', { customerInvoices: rows }],
      ['statement tree', { customerInvoices: [], treeGrid: { rows } }]
   ])('uses the newest original statement of the selected business from the %s', async (_, customerInvoiceData) => {
      renderProfile(2, client, customerInvoiceData);
      await screen.findByText('$290.00');
      expectBilling('Sep 30, 2026', 'Oct 15, 2026', '$125.00');
      expect(screen.getByRole('group', { name: 'Current Balance' })).not.toHaveTextContent('Due');
   });

   it.each([
      ['is missing', undefined],
      ['is empty', []],
      ['has no dated original', [{ customer_invoice_id: 9, parent_invoice_id: 7, invoice_date: '2026-11-25', due_date: '2026-12-10' }]]
   ])('takes the statement from the newest parent in the tree when the flat list %s', async (_, customerInvoices) => {
      const tree = [
         statement(5, '2026-08-31', '2026-09-15', 40),
         statement(7, '2026-09-30', '2026-10-15', 60, { children: [statement(19, '2026-11-20', '2026-12-05', 0, { parent_invoice_id: 7 })] })
      ];
      renderProfile(2, client, { customerInvoices, treeGrid: { rows: tree } }, { isDefault: true });
      await screen.findByText('$290.00');
      expectBilling('Sep 30, 2026', 'Oct 15, 2026', '$60.00');
   });

   it('uses a newer original from the tree when the flat list has an older matching original', async () => {
      const october = statement(5, '2026-10-31', '2026-11-15', 160, { billing_entity_id: 2 });
      renderProfile(2, client, { customerInvoices: [rows[1]], treeGrid: { rows: [{ children: [october] }] } });
      await screen.findByText('$290.00');
      expectBilling('Oct 31, 2026', 'Nov 15, 2026', '$160.00');
   });

   it('shows dashes when only a nested snapshot names a business', async () => {
      const snapshot = statement(3, '2026-11-20', '2026-12-05', 50, { parent_invoice_id: 2, billing_entity_id: 3 });
      const original = statement(2, '2026-10-31', '2026-11-15', 125, { children: [snapshot] });
      renderProfile(2, client, { treeGrid: { rows: [original] } });
      await screen.findByText('$290.00');
      expectBilling('—', '—', '—');
   });

   it('uses the newest untagged original for the default business, breaking date ties by invoice ID', async () => {
      renderProfile(2, client, { customerInvoices: [
         statement(11, '2026-09-30', '2026-10-15', 125),
         statement('9', '2026-10-31', '2026-11-12', 90),
         statement('10', '2026-10-31', '2026-11-15', 0)
      ] }, { isDefault: true });
      await screen.findByText('$290.00');
      expectBilling('Oct 31, 2026', 'Nov 15, 2026', '$0.00');
   });

   it('shows dashes when the selected business has no statement', async () => {
      renderProfile(5, client, { customerInvoices: rows });
      await screen.findByText('$290.00');
      expectBilling('—', '—', '—');
   });

   const matching = statement(1, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2 });
   const newerUntagged = statement(2, '2026-10-31', '2026-11-15', 999);

   it.each([
      ['in the flat list', { customerInvoices: [matching, newerUntagged] }],
      ['in the statement tree', { customerInvoices: [], treeGrid: { rows: [matching, newerUntagged] } }],
      ['in the flat list, with the business statement only in the tree', { customerInvoices: [newerUntagged], treeGrid: { rows: [matching] } }]
   ])('counts a statement that names no business %s only for the default business', async (_, customerInvoiceData) => {
      const view = renderProfile(2, client, customerInvoiceData);
      await screen.findByText('$290.00');
      expectBilling('Sep 30, 2026', 'Oct 15, 2026', '$125.00');
      view.unmount();

      renderProfile(2, client, customerInvoiceData, { isDefault: true });
      await screen.findByText('$290.00');
      expectBilling('Oct 31, 2026', 'Nov 15, 2026', '$999.00');
   });

   it('keeps the outstanding invoice ahead of a newer statement', async () => {
      postInvoiceCreation.mockResolvedValue(preview([{ invoice_date: '2026-08-31', due_date: '2026-09-15', total_amount_due: 80 }]));
      renderProfile(2, client, { customerInvoices: rows });
      await screen.findByText('$290.00');
      expectBilling('Aug 31, 2026', 'Sep 15, 2026', '$80.00');
   });

   it.each([
      ['empty', ''],
      ['blank', '   '],
      ['null', null]
   ])('shows a dash for a statement balance that is %s', async (_, amount) => {
      renderProfile(2, client, { customerInvoices: [statement(2, '2026-10-31', '2026-11-15', amount)] }, { isDefault: true });
      await screen.findByText('$290.00');
      expectBilling('Oct 31, 2026', 'Nov 15, 2026', '—');
   });

   it('does not fall back when the invoice preview fails', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 500, message: 'Preview failed.' });
      renderProfile(2, client, { customerInvoices: rows });
      await screen.findByText('Preview failed.');
      expectBilling('—', '—', '—');
   });

   it.each([
      ['a network failure', new Error('Network Error'), 'Network Error'],
      ['an HTTP failure', Object.assign(new Error('Request failed'), { response: { data: { message: 'Preview failed.' } } }), 'Preview failed.']
   ])('shows the error and dashes when the invoice preview rejects with %s, until another business is selected', async (_, error, message) => {
      postInvoiceCreation.mockRejectedValueOnce(error);
      const { rerender } = renderProfile(2, client, { customerInvoices: rows });
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expectBilling('—', '—', '—');

      rerender(profile(3, client, { customerInvoices: rows }));
      await screen.findByText('$290.00');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   });

   it('ignores a rejected preview of a business that is no longer selected', async () => {
      let rejectFirst;
      postInvoiceCreation.mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }));
      const { rerender } = renderProfile(3, client, { customerInvoices: rows });
      rerender(profile(2, client, { customerInvoices: rows }));
      await screen.findByText('$290.00');
      await act(async () => rejectFirst(new Error('Network Error')));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expectBilling('Sep 30, 2026', 'Oct 15, 2026', '$125.00');
   });
});

describe('the recurring plan section', () => {
   const plan = (recurring_customer_id, billing_entity_id, recurring_bill_amount, more = {}) => ({
      recurring_customer_id, billing_entity_id, recurring_bill_amount, customer_id: client.customer_id,
      subscription_frequency: 'monthly', bill_on_date: 1, start_date: '2026-01-01', end_date: null, is_recurring_customer_active: true, ...more
   });

   it('shows each active plan of the selected business, and plans naming no business only under the default', async () => {
      recurringCall.mockResolvedValue({ plans: [plan(1, 2, '125.00'), plan(2, '2', '40.00', { end_date: '2026-12-31' }), plan(3, null, '75.00'), plan(4, 3, '999.00')] });
      const view = renderProfile(2);
      await screen.findByText('$125.00');
      expect(detail('Recurring client')).toBe('Yes');
      expect(screen.getByText('$40.00')).toBeVisible();
      expect(screen.getAllByRole('definition', { name: 'Recurring end' }).map(end => end.textContent)).toEqual(['N/A', 'Dec 31, 2026']);
      view.unmount();

      renderProfile(5, client, undefined, { isDefault: true });
      await screen.findByText('$75.00');
      expect(detail('Recurring amount')).toBe('$75.00');
   });

   const deferred = () => {
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      return { promise, resolve };
   };
   const recurringSkeleton = () => screen.queryByRole('status', { name: 'Loading recurring plan' });

   it('shows plans that have loaded while the invoice preview is still pending', async () => {
      const preparing = deferred();
      const reading = deferred();
      postInvoiceCreation.mockReturnValueOnce(preparing.promise);
      recurringCall.mockReturnValueOnce(reading.promise);
      renderProfile(2);
      expect(recurringSkeleton()).toBeVisible();

      await act(async () => reading.resolve({ plans: [plan(1, 2, '125.00')] }));
      expect(recurringSkeleton()).not.toBeInTheDocument();
      expect(detail('Recurring amount')).toBe('$125.00');
      expect(screen.getByRole('status', { name: 'Loading balances' })).toBeVisible();
      expect(screen.getByRole('status', { name: 'Loading billing and balances' })).toBeVisible();

      await act(async () => preparing.resolve(preview()));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(detail('Recurring amount')).toBe('$125.00');
   });

   it('keeps the recurring skeleton, without placeholder dashes, when the preview arrives before the plans', async () => {
      const preparing = deferred();
      const reading = deferred();
      postInvoiceCreation.mockReturnValueOnce(preparing.promise);
      recurringCall.mockReturnValueOnce(reading.promise);
      renderProfile(2);

      await act(async () => preparing.resolve(preview()));
      expect(screen.getByText('$290.00')).toBeVisible();
      expect(recurringSkeleton()).toBeVisible();
      expect(screen.queryByRole('definition', { name: 'Recurring client' })).not.toBeInTheDocument();
      expect(screen.queryByRole('definition', { name: 'Recurring amount' })).not.toBeInTheDocument();

      await act(async () => reading.resolve({ plans: [plan(1, 2, '125.00')] }));
      expect(recurringSkeleton()).not.toBeInTheDocument();
      expect(detail('Recurring amount')).toBe('$125.00');
   });

   it('keeps the recurring skeleton until the selected profile arrives, even with the plans already read', async () => {
      const reading = deferred();
      postInvoiceCreation.mockReturnValueOnce(new Promise(() => {}));
      recurringCall.mockReturnValueOnce(reading.promise);
      // Another business of the same client is loading: only the held contact is known.
      const { rerender } = render(
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <CustomerProfile entityId={2} isDefaultBusiness={false} businessName='Tax' heldContact={client} />
         </context.Provider>
      );

      await act(async () => reading.resolve({ plans: [plan(1, 2, '125.00')] }));
      expect(recurringSkeleton()).toBeVisible();
      expect(screen.queryByRole('definition', { name: 'Recurring amount' })).not.toBeInTheDocument();

      rerender(profile(2));
      expect(recurringSkeleton()).not.toBeInTheDocument();
      expect(detail('Recurring amount')).toBe('$125.00');
   });

   it('shows dashes and a retry, not "No", when the plans cannot be read', async () => {
      recurringCall.mockRejectedValueOnce(new Error('Plans unavailable.')).mockResolvedValue({ plans: [plan(1, 2, '125.00')] });
      renderProfile(2, { ...client, is_recurring: true, recurring_bill_amount: 999 });
      expect(await screen.findByRole('alert')).toHaveTextContent('Recurring plans could not be loaded. Plans unavailable.');
      expect(detail('Recurring client')).toBe('—');
      expect(detail('Recurring amount')).toBe('—');

      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

      await screen.findByText('$125.00');
      expect(detail('Recurring client')).toBe('Yes');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   });
});

it.each([
   ['a midnight-UTC date', '2026-11-20T00:00:00.000Z', 'Nov 20, 2026'],
   ['an impossible date', '2026-02-30', '—'],
   ['an impossible midnight-UTC date', '2026-02-30T00:00:00.000Z', '—']
])('shows %s on the statement and the recurring plan as the shared calendar formatter does', async (_, value, shown) => {
   postInvoiceCreation.mockResolvedValue(preview([{ invoice_date: value, due_date: value, total_amount_due: 80 }]));
   recurringCall.mockResolvedValue({ plans: [{ recurring_customer_id: 1, billing_entity_id: 2, customer_id: client.customer_id,
      subscription_frequency: 'monthly', bill_on_date: 1, recurring_bill_amount: '125.00', start_date: value, end_date: value, is_recurring_customer_active: true }] });
   renderProfile(2);
   await screen.findByText('$290.00');
   await screen.findByText('$125.00');
   expectBilling(shown, shown, '$80.00');
   expect(detail('Recurring start')).toBe(shown);
   expect(detail('Recurring end')).toBe(shown);
   expect(screen.getByRole('group', { name: 'Current Balance' })).toHaveTextContent(`Due ${shown}`);
   expect(screen.getByRole('group', { name: 'Charges This Cycle' })).toHaveTextContent(`Last billed ${shown}`);
});

it('formats each balance tile and explains it on hover', async () => {
   postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [{
      outstandingInvoices: { outstandingInvoiceRecords: [{ invoice_date: '2026-08-31', due_date: '2026-09-15', total_amount_due: 210 }, {}], outstandingInvoiceTotal: 1200 },
      retainers: { retainerTotal: -60 }, remainingRetainer: -40, payments: { paymentsReceivedTotal: -80, paymentTotal: -50 },
      transactions: { transactionsTotal: 140 }, retainerAppliedToInvoice: -20, invoiceTotal: 1270
   }] });
   renderProfile(2);
   await screen.findByText('$1,270.00');
   expectBilling('Aug 31, 2026', 'Sep 15, 2026', '$210.00');
   expect(detail('Starting retainers')).toBe('$60.00');
   const tiles = [
      ['Current Balance', '$1,270.00', 'Due Sep 15, 2026', /Payments this cycle-\$50.00Retainers applied this cycle-\$20.00/],
      ['Outstanding Total', '$1,200.00', 'Multiple open: Yes (2)', /all outstanding invoices/],
      ['Charges This Cycle', '$140.00', 'Last billed Aug 31, 2026', 'All charges, and time transactions are reflected.'],
      ['Payments Since Last Bill', '$80.00', 'Includes $20.00 retainer', /Receipts total\$80.00Retainer payment total\$20.00/],
      ['Current Retainer', '$40.00', 'Starting cycle: $60.00', /retainers held for this client/]
   ];
   for (const [name, amount, note, explanation] of tiles) {
      const tile = screen.getByRole('group', { name });
      expect(within(tile).getByText(amount)).toBeVisible();
      expect(tile).toHaveTextContent(note);
      fireEvent.mouseOver(tile);
      expect(await screen.findByRole('tooltip')).toHaveTextContent(explanation);
      fireEvent.mouseLeave(tile);
      await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
   }
});
