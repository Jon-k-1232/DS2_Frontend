import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CustomerProfile from './CustomerProfile';
import scopeProfile from './scopeProfile';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { phoenixToday } from '../../Invoices/CreateNewInvoice/billingPeriod';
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
   expect(detail('Last billed / due')).toBe(`${billed} / ${due}`);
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
      // The client name is the page's only h1, still styled as the h4 it was.
      const title = card.getByRole('heading', { level: 1, name: 'Fixture LLC' });
      expect(title).toBeVisible();
      expect(title).toHaveClass('MuiTypography-h4');
      expect(screen.getAllByRole('heading', { level: 1 })).toEqual([title]);
      expect(card.getByText('Active')).toBeVisible();
      expect(card.getByText('Commercial')).toBeVisible();
      expect(card.getByText('Client #900101')).toBeVisible();
      expect(card.getByRole('heading', { name: 'Billing & balances (Tax)' })).toBeVisible();
      for (const label of ['Company', 'Contact name', 'Cell / email', 'Billing address', 'Billing address active', 'Mailing address', 'Mailing address active',
         'Billable', 'Last billed / due', 'Last statement balance', 'Multiple outstanding', 'Outstanding total', 'Starting retainers',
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
      // The tile is there with a pending value, not hidden.
      const tile = screen.getByRole('group', { name: 'Current balance' });
      expect(tile).toBeVisible();
      expect(tile).not.toHaveTextContent('$');
      expect(screen.getByRole('status', { name: 'Loading billing and balances' })).toBeVisible();
      expect(detail('Company')).toBe('Fixture LLC');
      await act(async () => finish(preview()));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.getByText('$290.00')).toBeVisible();
   });

   describe('with Explain’s balance while the preview is pending', () => {
      const explainedFor = (changes = {}) => ({
         customerId: client.customer_id, entityId: 2, workThroughDate: phoenixToday(),
         now: { kind: 'now', balanceSource: 'engine', balance: 555.5 }, ...changes
      });
      const renderHeld = explained => {
         postInvoiceCreation.mockImplementationOnce(() => new Promise(() => {}));
         render(
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
               <CustomerProfile entityId={2} isDefaultBusiness={false} businessName='Tax' explained={explained}
                  profileData={scopeProfile({ customerData: { customerData: client }, customerInvoiceData: { customerInvoices: [] } }, 2, false)} />
            </context.Provider>
         );
      };

      it('fills Current balance and keeps the other amounts as skeletons', () => {
         renderHeld(explainedFor());
         expect(screen.getByRole('group', { name: 'Current balance' })).toHaveTextContent('$555.50');
         expect(screen.getByRole('group', { name: 'Outstanding total' })).not.toHaveTextContent('$');
         expect(screen.getByRole('group', { name: 'Charges this cycle' })).not.toHaveTextContent('$');
         expect(screen.getByRole('status', { name: 'Loading balances' })).toBeVisible();
      });

      it('shows a matching balance of an earlier date, labeled with that date', () => {
         renderHeld(explainedFor({ workThroughDate: '2020-01-31' }));
         const tile = screen.getByRole('group', { name: 'Current balance' });
         expect(tile).toHaveTextContent('$555.50');
         expect(within(tile).getByText('Estimated balance for work through Jan 31, 2020')).toBeVisible();
      });

      it.each([
         ['another business', { entityId: 3 }],
         ['another client', { customerId: 1 }],
         ['a balance from Account audit', { now: { kind: 'now', balanceSource: 'audit', balance: 555.5 } }]
      ])('ignores a balance for %s', (_, changes) => {
         renderHeld(explainedFor(changes));
         expect(screen.getByRole('group', { name: 'Current balance' })).not.toHaveTextContent('$');
      });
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
      expect(screen.getByRole('group', { name: 'Current balance' })).not.toHaveTextContent('Due');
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

   it('takes the outstanding statement over a newer one paid to zero', async () => {
      postInvoiceCreation.mockResolvedValue(preview([statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2 })]));
      renderProfile(2, client, { customerInvoices: rows });
      await screen.findByText('$290.00');
      expectBilling('Aug 31, 2026', 'Sep 15, 2026', '$80.00');
      expect(screen.getByRole('group', { name: 'Charges this cycle' })).toHaveTextContent('Last billed Aug 31, 2026');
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

describe('the summary tiles while the invoice preview is pending', () => {
   it('shows the figures already on the profile and skeletons only for those waiting on the preview', async () => {
      let finish;
      postInvoiceCreation.mockReturnValueOnce(new Promise(done => { finish = done; }));
      renderProfile(2, client, { customerInvoices: [statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: -50 })] });
      const tile = title => within(screen.getByRole('group', { name: title }));
      // The retainer tile's starting figure comes from the profile's statements, which may lack a newer one.
      expect(tile('Current retainer').getByText('Starting cycle: $50.00 (latest loaded statement)')).toBeVisible();
      for (const title of ['Current balance', 'Outstanding total', 'Charges this cycle', 'Payments since last bill', 'Current retainer']) {
         expect(screen.getByRole('group', { name: title }).querySelector('.MuiSkeleton-root')).not.toBeNull();
      }
      expect(screen.queryByText('$290.00')).not.toBeInTheDocument();

      await act(async () => finish(preview()));
      expect(await screen.findByText('$290.00')).toBeVisible();
      expect(document.querySelector('.MuiSkeleton-root')).toBeNull();
      expect(tile('Current retainer').getByText('Starting cycle: $50.00')).toBeVisible();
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
      expect(screen.getAllByRole('definition', { name: 'Recurring end' }).map(end => end.textContent)).toEqual(['—', 'Dec 31, 2026']);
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
   postInvoiceCreation.mockResolvedValue(preview([{ invoice_date: value, due_date: value, total_amount_due: 80, billing_entity_id: 2 }]));
   recurringCall.mockResolvedValue({ plans: [{ recurring_customer_id: 1, billing_entity_id: 2, customer_id: client.customer_id,
      subscription_frequency: 'monthly', bill_on_date: 1, recurring_bill_amount: '125.00', start_date: value, end_date: value, is_recurring_customer_active: true }] });
   renderProfile(2);
   await screen.findByText('$290.00');
   await screen.findByText('$125.00');
   expectBilling(shown, shown, '$80.00');
   expect(detail('Recurring start')).toBe(shown);
   expect(detail('Recurring end')).toBe(shown);
   expect(screen.getByRole('group', { name: 'Current balance' })).toHaveTextContent(`Due ${shown}`);
   expect(screen.getByRole('group', { name: 'Charges this cycle' })).toHaveTextContent(`Last billed ${shown}`);
});

describe('the starting retainer', () => {
   const onFile = 'Unused retainer and prepayment funds on file when the last statement was issued.';
   const none = 'No statement yet for this business.';
   // The current retainer is $40.00 throughout.
   const held = (records = []) => ({ status: 200, invoicesWithDetail: [{
      outstandingInvoices: { outstandingInvoiceRecords: records, outstandingInvoiceTotal: 0 },
      retainers: { retainerTotal: -40 }, remainingRetainer: -40, invoiceTotal: 290
   }] });
   const retainerTile = () => screen.getByRole('group', { name: 'Current retainer' });
   const expectRetainers = async (starting, explanation) => {
      await screen.findByText('$290.00');
      expect(within(retainerTile()).getByText('$40.00')).toBeVisible();
      expect(retainerTile()).toHaveTextContent(`Starting cycle: ${starting}`);
      expect(detail('Starting retainers')).toBe(starting);
      for (const [target, text] of [
         [screen.getByRole('definition', { name: 'Starting retainers' }).firstChild, explanation],
         [retainerTile(), `Starting cycle: ${explanation}`]
      ]) {
         fireEvent.mouseOver(target);
         expect(await screen.findByRole('tooltip')).toHaveTextContent(text);
         fireEvent.mouseLeave(target);
         await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
      }
   };

   it('is the funds on file on the outstanding statement, beside the different current retainer', async () => {
      postInvoiceCreation.mockResolvedValue(held([statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: '-75.00' })]));
      renderProfile(2);
      await expectRetainers('$75.00', onFile);
   });

   it('comes from the newest statement of the selected business when none is outstanding', async () => {
      postInvoiceCreation.mockResolvedValue(held());
      renderProfile(2, client, { customerInvoices: [
         statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2, total_retainers: '-500.00' }),
         statement(2, '2026-09-30', '2026-10-15', 0, { billing_entity_id: 2, total_retainers: '-30.00' }),
         statement(3, '2026-10-31', '2026-11-15', 999, { billing_entity_id: 3, total_retainers: '-999.00' })
      ] });
      await expectRetainers('$30.00', onFile);
   });

   it('shows a recorded zero as an amount', async () => {
      postInvoiceCreation.mockResolvedValue(held([statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: '0.00' })]));
      renderProfile(2);
      await expectRetainers('$0.00', onFile);
   });

   it.each([
      ['there is no statement', []],
      ['the statement does not record it', [statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2 })]],
      ['the statement belongs to another business', [statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 3, total_retainers: '-75.00' })]]
   ])('is a dash when %s', async (_, records) => {
      postInvoiceCreation.mockResolvedValue(held(records));
      renderProfile(2);
      await expectRetainers('—', none);
   });

   it.each([
      ['a preview row carrying -75', undefined, '-75.00', '$75.00'],
      ['a preview row carrying a recorded zero', undefined, '0.00', '$0.00'],
      ['a recorded zero, ahead of a preview row carrying -75', 0, '-75.00', '$0.00']
   ])('reads the starting retainer of one statement from another copy of it: a history row without the figure and %s', async (_, history, open, starting) => {
      postInvoiceCreation.mockResolvedValue(held([statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: open })]));
      renderProfile(2, client, { customerInvoices: [statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: history })] });
      await expectRetainers(starting, onFile);
   });

   it('does not take the figure of another statement or business when the statement itself lacks it', async () => {
      postInvoiceCreation.mockResolvedValue(held([statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2 })]));
      renderProfile(2, client, { customerInvoices: [statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2, total_retainers: '-30.00' })] });
      await expectRetainers('—', none);
   });

   it('labels the interim figure as the latest loaded statement until a newer preview statement replaces it', async () => {
      let finish;
      postInvoiceCreation.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      renderProfile(2, client, { customerInvoices: [statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2, total_retainers: '-30.00' })] });
      expect(retainerTile()).toHaveTextContent('Starting cycle: $30.00 (latest loaded statement)');
      // The newer statement records no starting amount.
      await act(async () => finish(held([statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2 })])));
      await expectRetainers('—', none);
      expect(retainerTile()).not.toHaveTextContent('latest loaded statement');
   });

   const untagged = statement(2, '2026-09-30', '2026-10-15', 125, { total_retainers: '-75.00' });

   it('takes an outstanding statement that names no business for the default business', async () => {
      postInvoiceCreation.mockResolvedValue(held([untagged]));
      renderProfile(2, client, { customerInvoices: [] }, { isDefault: true });
      await expectRetainers('$75.00', onFile);
   });

   it.each([
      ['a dash without a statement of its own', [], '—', none],
      ['its own newest statement', [statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2, total_retainers: '-30.00' })], '$30.00', onFile]
   ])('passes over an outstanding statement that names no business for another business, showing %s', async (_, customerInvoices, starting, explanation) => {
      postInvoiceCreation.mockResolvedValue(held([untagged]));
      renderProfile(2, client, { customerInvoices });
      await expectRetainers(starting, explanation);
   });

   // The outstanding record is a later snapshot: its own row ID is high, its original's is 2.
   const snapshot = statement(99, '2026-09-30', '2026-10-15', 125, { parent_invoice_id: 2, billing_entity_id: 2, total_retainers: '-75.00' });
   const paidOff = (id, invoice_date) => statement(id, invoice_date, '2026-10-15', 0, { billing_entity_id: 2, total_retainers: '-30.00' });

   it.each([
      ['a later original of the same day, paid to zero', paidOff(3, '2026-09-30'), '$30.00'],
      ['a statement of a newer day, paid to zero', paidOff(1, '2026-10-31'), '$30.00'],
      ['an earlier original of the same day', paidOff(1, '2026-09-30'), '$75.00'],
      ['an older statement with a higher ID', paidOff(50, '2026-08-31'), '$75.00']
   ])('compares the outstanding statement by issue date and original ID with %s', async (_, other, starting) => {
      postInvoiceCreation.mockResolvedValue(held([snapshot]));
      renderProfile(2, client, { customerInvoices: [other] });
      await expectRetainers(starting, onFile);
   });

   it.each([
      ['whose parent is itself', 4],
      ['whose parent is itself, with the ID as text', '4']
   ])('counts a statement paid to zero %s as an original', async (_, parent_invoice_id) => {
      postInvoiceCreation.mockResolvedValue(held());
      renderProfile(2, client, { customerInvoices: [
         statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: '-30.00' }),
         statement(4, '2026-10-31', '2026-11-15', 160, { parent_invoice_id, billing_entity_id: 2, total_retainers: '-45.00', remaining_balance_on_invoice: 0 })
      ] });
      await expectRetainers('$45.00', onFile);
      expectBilling('Oct 31, 2026', 'Nov 15, 2026', '$160.00');
   });

   // Two originals of one day: ID 2 and ID 3.
   const sameDay = (id, created_at, total_amount_due, total_retainers) =>
      statement(id, '2026-09-30', '2026-10-15', total_amount_due, { billing_entity_id: 2, created_at, total_retainers });
   const second = created_at => sameDay(2, created_at, 125, '-75.00');
   const third = created_at => sameDay(3, created_at, 80, '-30.00');
   const morning = '2026-09-30T09:00:00.000Z';
   const noon = '2026-09-30T12:00:00.000Z';
   // A snapshot of statement 2, written days after both originals.
   const laterSnapshot = { ...second('2026-10-05T08:00:00.000Z'), customer_invoice_id: 99, parent_invoice_id: 2 };

   it.each([
      ['the lower ID was created later', [second(noon), third(morning)], [], '$75.00', '$125.00'],
      ['the higher ID was created later', [second(morning), third(noon)], [], '$30.00', '$80.00'],
      ['the creation times tie', [second(noon), third(noon)], [], '$30.00', '$80.00'],
      ['one has no creation time', [second(null), third(noon)], [], '$75.00', '$125.00'],
      // The last bill is the outstanding snapshot itself, whichever original the starting retainer is read from.
      ['an open snapshot belongs to the original created later', [second(noon), third(morning)], [laterSnapshot], '$75.00', '$125.00'],
      ['an open snapshot belongs to the original created earlier', [second(morning), third(noon)], [laterSnapshot], '$30.00', '$125.00']
   ])('orders same-day originals by their creation time, then ID, when %s', async (_, customerInvoices, open, starting, balance) => {
      postInvoiceCreation.mockResolvedValue(held(open));
      renderProfile(2, client, { customerInvoices });
      await expectRetainers(starting, onFile);
      expectBilling('Sep 30, 2026', 'Oct 15, 2026', balance);
   });

   const failed = { status: 500, message: 'Preview failed.' };
   const startingHover = async () => {
      fireEvent.mouseOver(screen.getByRole('definition', { name: 'Starting retainers' }).firstChild);
      return screen.findByRole('tooltip');
   };

   it('comes from the statement history when the balances cannot be read', async () => {
      postInvoiceCreation.mockResolvedValue(failed);
      renderProfile(2, client, { customerInvoices: [
         statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2, total_retainers: '-75.00' }),
         statement(3, '2026-10-31', '2026-11-15', 999, { billing_entity_id: 3, total_retainers: '-999.00' })
      ] });
      await screen.findByText('Preview failed.');
      expect(detail('Starting retainers')).toBe('$75.00');
      expect(retainerTile()).toHaveTextContent('Starting cycle: $75.00');
      expect(within(retainerTile()).getByText('—')).toBeVisible();
      expect(within(screen.getByRole('group', { name: 'Current balance' })).getByText('—')).toBeVisible();
      expect(await startingHover()).toHaveTextContent(onFile);
   });

   it('says there is no statement when the history holds none and the balances cannot be read', async () => {
      postInvoiceCreation.mockResolvedValue(failed);
      renderProfile(2, client, { customerInvoices: [] });
      await screen.findByText('Preview failed.');
      expect(detail('Starting retainers')).toBe('—');
      expect(await startingHover()).toHaveTextContent(none);
   });

   it('does not claim there is no statement when neither the balances nor the history can be read', async () => {
      postInvoiceCreation.mockResolvedValue(failed);
      renderProfile(2, client, {});
      await screen.findByText('Preview failed.');
      expect(detail('Starting retainers')).toBe('—');
      const tip = await startingHover();
      expect(tip).toHaveTextContent(onFile);
      expect(tip).not.toHaveTextContent(none);
   });
});

describe('the current balance breakdown', () => {
   const breakdown = async (balance, shown) => {
      postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [balance] });
      renderProfile(2);
      await screen.findByText(shown);
      fireEvent.mouseOver(screen.getByRole('group', { name: 'Current balance' }));
      const tip = await screen.findByRole('tooltip');
      return Array.from(tip.querySelectorAll('dt'), term => [term.textContent, term.nextElementSibling.textContent]);
   };
   const cents = text => Math.round(Number(text.replace(/[$,]/g, '')) * 100);
   const parts = { outstandingInvoices: { outstandingInvoiceRecords: [], outstandingInvoiceTotal: 1000.45 }, transactions: { transactionsTotal: 320.3 } };

   it('adds up to the current balance with retainer draws, a write-off and held credit, listing each once', async () => {
      const rows = await breakdown({ ...parts,
         payments: { paymentTotal: -180.1, paymentsReceivedTotal: -200, retainerPaymentTotal: -75.05 }, retainerAppliedToInvoice: -75.05,
         writeOffs: { writeOffTotal: -25.15 }, heldCreditApplied: 50.25, invoiceTotal: 1065.25
      }, '$1,065.25');
      expect(rows).toEqual([
         ['Outstanding statements', '$1,000.45'], ['Unbilled work', '$320.30'],
         ['Payments not yet on a statement (includes $75.05 retainer)', '-$180.10'],
         ['Less separately counted write-offs', '$25.15'], ['Held receipt credit applied', '-$50.25'],
         ['Current balance', '$1,065.25']
      ]);
      expect(rows.slice(0, -1).reduce((sum, [label, amount]) => label.startsWith('Less ') ? sum - cents(amount) : sum + cents(amount), 0)).toBe(cents(rows[rows.length - 1][1]));
      expect(screen.getByRole('tooltip')).toHaveTextContent('Current balance is the outstanding statement balance plus unbilled billable work through today (net of job write-offs), plus payments not yet on a statement (which already include retainer draws) less separately counted write-offs and held receipt credit applied.');
   });

   it('leaves out the write-off, retainer and held credit parts a balance does not have', async () => {
      const rows = await breakdown({ ...parts, payments: { paymentTotal: -20 }, writeOffs: { writeOffTotal: 0 }, retainerAppliedToInvoice: 0, invoiceTotal: 1300.75 }, '$1,300.75');
      expect(rows).toEqual([
         ['Outstanding statements', '$1,000.45'], ['Unbilled work', '$320.30'],
         ['Payments not yet on a statement', '-$20.00'], ['Current balance', '$1,300.75']
      ]);
   });
});

it('formats each balance tile and explains it on hover', async () => {
   postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [{
      outstandingInvoices: { outstandingInvoiceRecords: [{ invoice_date: '2026-08-31', due_date: '2026-09-15', total_amount_due: 210, total_retainers: '-60.00', billing_entity_id: 2 }, {}], outstandingInvoiceTotal: 1200 },
      retainers: { retainerTotal: -40 }, remainingRetainer: -40, payments: { paymentsReceivedTotal: -80, paymentTotal: -50 },
      transactions: { transactionsTotal: 140 }, writeOffs: { writeOffTotal: -20 }, retainerAppliedToInvoice: -20, invoiceTotal: 1270
   }] });
   renderProfile(2);
   await screen.findByText('$1,270.00');
   expectBilling('Aug 31, 2026', 'Sep 15, 2026', '$210.00');
   expect(detail('Starting retainers')).toBe('$60.00');
   const tiles = [
      ['Current balance', '$1,270.00', 'Due Sep 15, 2026', /Payments not yet on a statement \(includes \$20.00 retainer\)-\$50.00Less separately counted write-offs\$20.00/],
      ['Outstanding total', '$1,200.00', 'Multiple open: Yes (2)', "The net balance on the client's latest statement(s) for this business, including carried-forward debt; credit balances reduce it and can make it negative."],
      ['Charges this cycle', '$140.00', 'Last billed Aug 31, 2026', 'Billable work and charges not yet on a statement and dated through today, net of pending job write-offs; non-billable and future-dated entries are excluded.'],
      ['Payments since last bill', '$80.00', 'Includes $20.00 retainer draws not linked to an invoice', /Net payments posted since the last statement, including invoice-applied payments, applied receipt credit, retainer draws and reversals, but not unapplied receipt money or new retainer deposits\..*Receipts total\$80.00Retainer draws not linked to an invoice\$20.00/],
      ['Current retainer', '$40.00', 'Starting cycle: $60.00', 'Current: Unused retainer and prepayment funds now held for this client in the selected business. Starting cycle: Unused retainer and prepayment funds on file when the last statement was issued.']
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
