import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import CustomerProfile from './CustomerProfile';
import { context } from '../../../App';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/AnalyticsCalls', () => ({ downloadCustomerStatement: jest.fn() }));

const client = { customer_id: 900101, customer_name: 'Fixture', is_billable: true };
const balances = {
   balances: [
      { billing_entity_id: 2, name: 'Tax', billed: 100, nextStatement: 500, heldFunds: 80, heldReceiptCredit: 350, proposedStatement: 150 },
      { billing_entity_id: 3, name: 'Books', billed: 25.5, nextStatement: 40, heldFunds: 5 }
   ],
   totals: { billed: 125.5, nextStatement: 540 }
};
const invoices = [
   { customer_invoice_id: 1, parent_invoice_id: null, invoice_date: '2026-09-30', due_date: '2026-10-15' },
   { customer_invoice_id: 2, parent_invoice_id: null, invoice_date: '2026-10-31', due_date: '2026-11-15' },
   // A later balance snapshot of a statement is not a new statement.
   { customer_invoice_id: 3, parent_invoice_id: 2, invoice_date: '2026-11-20', due_date: '2026-12-05' }
];
const recurringLabels = ['Recurring Client:', 'Frequency:', 'Billing Day:', 'Recurring Bill Amount:', 'Recurring Start Date:', 'Recurring End Date:'];

const profile = (entityId, customerData = client, customerInvoiceData = { customerInvoices: invoices }) => (
   <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
      <CustomerProfile entityId={entityId} profileData={{ customerData: { customerData }, customerInvoiceData }} />
   </context.Provider>
);
const renderProfile = (...args) => render(profile(...args));
const rowText = label => screen.getByText(label).closest('tr').textContent;
const cells = row => Array.from(row.children, cell => cell.textContent);

describe('All businesses', () => {
   beforeEach(() => entitiesCall.mockResolvedValue(balances));

   it('shows Billable, the statement dates, the recurring plan and a balance table with a Total row', async () => {
      const { container } = renderProfile(null);
      const table = await screen.findByRole('table', { name: 'Balances by business' });

      expect(within(table).getAllByRole('row').map(cells)).toEqual([
         ['Business', 'Billed', 'Next statement', 'Retainers', 'Receipt credit', 'Proposed payable'],
         ['Tax', '$100.00', '$500.00', '$80.00', '$350.00', '$150.00'],
         ['Books', '$25.50', '$40.00', '$5.00', '$0.00', '$40.00'],
         ['Total', '$125.50', '$540.00', '$85.00', '$350.00', '$190.00']
      ]);
      expect(rowText('Billable:')).toBe('Billable:Yes');
      expect(rowText('Last Billed:')).toBe('Last Billed:October 31, 2026');
      expect(rowText('Invoice Due Date:')).toBe('Invoice Due Date:November 15, 2026');
      recurringLabels.forEach(label => expect(screen.getByText(label)).toBeInTheDocument());
      expect(screen.queryByText('Current Balance:')).not.toBeInTheDocument();
      expect(screen.queryByText('Last Statement Balance:')).not.toBeInTheDocument();
      expect(container).not.toHaveTextContent(/billed \$/i);
      expect(container).not.toHaveTextContent('·');
      // The table sits below the client name, not above it.
      expect(screen.getByRole('heading', { name: 'Fixture' }).compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(entitiesCall).toHaveBeenCalledWith('/balances?customerId=900101');
      expect(postInvoiceCreation).not.toHaveBeenCalled();
   });

   it('explains each column header on hover', async () => {
      renderProfile(null);
      const table = await screen.findByRole('table', { name: 'Balances by business' });
      const explanations = {
         Business: /billing business that each row/,
         Billed: /statements that have already been issued/,
         'Next statement': /calculated for the next statement/,
         Retainers: /retainer and prepayment funds/,
         'Receipt credit': /unused receipt money/,
         'Proposed payable': /proposed for payment/
      };
      for (const [label, explanation] of Object.entries(explanations)) {
         fireEvent.mouseOver(within(table).getByText(label));
         expect(await screen.findByText(explanation)).toBeInTheDocument();
      }
   });

   it.each([
      ['is missing', undefined],
      ['is empty', []],
      ['has no dated original', [{ customer_invoice_id: 9, parent_invoice_id: 7, invoice_date: '2026-11-25', due_date: '2026-12-10' }]]
   ])('takes the statement dates from the newest parent in the tree when the flat list %s', async (_, customerInvoices) => {
      const rows = [
         { customer_invoice_id: 5, parent_invoice_id: null, invoice_date: '2026-08-31', due_date: '2026-09-15' },
         { customer_invoice_id: 7, parent_invoice_id: null, invoice_date: '2026-09-30', due_date: '2026-10-15', children: [
            { customer_invoice_id: 19, parent_invoice_id: 7, invoice_date: '2026-11-20', due_date: '2026-12-05' }
         ] }
      ];
      renderProfile(null, client, { customerInvoices, treeGrid: { rows } });
      await screen.findByRole('table', { name: 'Balances by business' });
      expect(rowText('Last Billed:')).toBe('Last Billed:September 30, 2026');
      expect(rowText('Invoice Due Date:')).toBe('Invoice Due Date:October 15, 2026');
   });

   it('leaves out the statement dates when the client has no statements', async () => {
      renderProfile(null, client, { customerInvoices: [], treeGrid: { rows: [] } });
      await screen.findByRole('table', { name: 'Balances by business' });
      expect(screen.getByText('Billable:')).toBeInTheDocument();
      expect(screen.queryByText('Last Billed:')).not.toBeInTheDocument();
      expect(screen.queryByText('Invoice Due Date:')).not.toBeInTheDocument();
   });

   it('shows a dash for an empty address', async () => {
      renderProfile(null);
      await screen.findByRole('table', { name: 'Balances by business' });
      expect(rowText('Billing Address:')).toBe('Billing Address:—');
      expect(rowText('Mailing Address:')).toBe('Mailing Address:—');
   });

   it('keeps a partly filled address', async () => {
      renderProfile(null, { ...client, customer_city: 'Phoenix', customer_state: 'AZ' });
      await screen.findByRole('table', { name: 'Balances by business' });
      expect(rowText('Billing Address:')).toContain('Phoenix, AZ');
   });
});

describe('one business without an outstanding invoice', () => {
   const preview = (outstandingInvoiceRecords = []) => ({
      status: 200,
      invoicesWithDetail: [{ outstandingInvoices: { outstandingInvoiceRecords, outstandingInvoiceTotal: 0 }, invoiceTotal: 290 }]
   });
   const statement = (id, invoice_date, due_date, total_amount_due, more = {}) => ({ customer_invoice_id: id, parent_invoice_id: null, invoice_date, due_date, total_amount_due, ...more });
   const rows = [
      statement(1, '2026-08-31', '2026-09-15', 80, { billing_entity_id: 2 }),
      statement(2, '2026-09-30', '2026-10-15', 125, { billing_entity_id: '2' }),
      // A newer statement of another business, and a later snapshot of this business's statement.
      statement(3, '2026-10-31', '2026-11-15', 999, { billing_entity_id: 3 }),
      statement(4, '2026-11-20', '2026-12-05', 0, { billing_entity_id: 2, parent_invoice_id: 2 })
   ];
   const expectBilling = (billed, due, balance) => {
      expect(rowText('Last Billed:')).toBe(`Last Billed:${billed}`);
      expect(rowText('Invoice Due Date:')).toBe(`Invoice Due Date:${due}`);
      expect(rowText('Last Statement Balance:')).toBe(`Last Statement Balance:${balance}`);
   };

   it.each([
      ['flat list', { customerInvoices: rows }],
      ['statement tree', { customerInvoices: [], treeGrid: { rows } }]
   ])('uses the newest original statement of the selected business from the %s', async (_, customerInvoiceData) => {
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(2, client, customerInvoiceData);
      await screen.findByText('290');
      expectBilling('September 30, 2026', 'October 15, 2026', '125');
   });

   it('uses a newer original from the tree when the flat list has an older matching original', async () => {
      const october = statement(5, '2026-10-31', '2026-11-15', 160, { billing_entity_id: 2 });
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(2, client, { customerInvoices: [rows[1]], treeGrid: { rows: [{ children: [october] }] } });
      await screen.findByText('290');
      expectBilling('October 31, 2026', 'November 15, 2026', '160');
   });

   it('shows dashes when only a nested snapshot names a business', async () => {
      const snapshot = statement(3, '2026-11-20', '2026-12-05', 50, { parent_invoice_id: 2, billing_entity_id: 3 });
      const original = statement(2, '2026-10-31', '2026-11-15', 125, { children: [snapshot] });
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(2, client, { treeGrid: { rows: [original] } });
      await screen.findByText('290');
      expectBilling('—', '—', '—');
   });

   it('uses the newest untagged original, breaking date ties by invoice ID', async () => {
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(2, client, { customerInvoices: [
         statement(11, '2026-09-30', '2026-10-15', 125),
         statement('9', '2026-10-31', '2026-11-12', 90),
         statement('10', '2026-10-31', '2026-11-15', 0)
      ] });
      await screen.findByText('290');
      expectBilling('October 31, 2026', 'November 15, 2026', '0');
   });

   it('shows dashes when the selected business has no statement', async () => {
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(5, client, { customerInvoices: rows });
      await screen.findByText('290');
      expectBilling('—', '—', '—');
   });

   const matching = statement(1, '2026-09-30', '2026-10-15', 125, { billing_entity_id: 2 });
   const newerUntagged = statement(2, '2026-10-31', '2026-11-15', 999);

   it.each([
      ['in the flat list', { customerInvoices: [matching, newerUntagged] }],
      ['in the statement tree', { customerInvoices: [], treeGrid: { rows: [matching, newerUntagged] } }],
      ['in the flat list, with the business statement only in the tree', { customerInvoices: [newerUntagged], treeGrid: { rows: [matching] } }]
   ])('ignores a newer statement that names no business %s when other statements name one', async (_, customerInvoiceData) => {
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(2, client, customerInvoiceData);
      await screen.findByText('290');
      expectBilling('September 30, 2026', 'October 15, 2026', '125');
   });

   it('keeps the outstanding invoice ahead of a newer statement', async () => {
      postInvoiceCreation.mockResolvedValue(preview([{ invoice_date: '2026-08-31', due_date: '2026-09-15', total_amount_due: 80 }]));
      renderProfile(2, client, { customerInvoices: rows });
      await screen.findByText('290');
      expectBilling('August 31, 2026', 'September 15, 2026', '80');
   });

   it.each([
      ['empty', ''],
      ['blank', '   '],
      ['null', null]
   ])('shows a dash for a statement balance that is %s', async (_, amount) => {
      postInvoiceCreation.mockResolvedValue(preview());
      renderProfile(2, client, { customerInvoices: [statement(2, '2026-10-31', '2026-11-15', amount)] });
      await screen.findByText('290');
      expectBilling('October 31, 2026', 'November 15, 2026', '—');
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
      postInvoiceCreation.mockRejectedValueOnce(error).mockResolvedValue(preview());
      const { rerender } = renderProfile(2, client, { customerInvoices: rows });
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expectBilling('—', '—', '—');

      rerender(profile(3, client, { customerInvoices: rows }));
      await screen.findByText('290');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   });

   it('ignores a rejected preview of a business that is no longer selected', async () => {
      let rejectFirst;
      postInvoiceCreation
         .mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }))
         .mockResolvedValue(preview());
      const { rerender } = renderProfile(3, client, { customerInvoices: rows });
      rerender(profile(2, client, { customerInvoices: rows }));
      await screen.findByText('290');
      await act(async () => rejectFirst(new Error('Network Error')));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expectBilling('September 30, 2026', 'October 15, 2026', '125');
   });
});

describe('one business', () => {
   it('shows the billing status and balance rows with their hover explanations', async () => {
      postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [{
         outstandingInvoices: { outstandingInvoiceRecords: [{ invoice_date: '2026-08-31', due_date: '2026-09-15', total_amount_due: 210 }], outstandingInvoiceTotal: 200 },
         retainers: { retainerTotal: -60 },
         remainingRetainer: -40,
         payments: { paymentsReceivedTotal: -80, paymentTotal: -50 },
         transactions: { transactionsTotal: 140 },
         retainerAppliedToInvoice: -20,
         invoiceTotal: 290
      }] });
      renderProfile(2);
      expect(await screen.findByText('290')).toBeInTheDocument();

      expect(rowText('Billable:')).toBe('Billable:Yes');
      // The dates come from the invoice preview, not the profile's statement list.
      expect(rowText('Last Billed:')).toBe('Last Billed:August 31, 2026');
      expect(rowText('Invoice Due Date:')).toBe('Invoice Due Date:September 15, 2026');
      expect(rowText('Last Statement Balance:')).toBe('Last Statement Balance:210');
      expect(rowText('Multiple Outstanding Invoices:')).toBe('Multiple Outstanding Invoices:No');
      recurringLabels.forEach(label => expect(screen.getByText(label)).toBeInTheDocument());
      expect(screen.queryByRole('table', { name: 'Balances by business' })).not.toBeInTheDocument();

      const tooltipRows = [
         ['Current Outstanding Invoices Total:', '200', /total amount of all outstanding invoices/],
         ['Starting Retainers/ Pre Payments:', '-60', /retainer at the start of the cycle/],
         ['Current Retainer/ Pre Payment:', '-40', /current total of all retainers/],
         ['Payments Since Last Bill:', '-80', /All receipts since the last statement/],
         ['Total Charges This Cycle:', '140', /All charges, and time transactions/],
         ['Current Balance:', '290', 'Retainers applied this cycle:']
      ];
      for (const [label, value, explanation] of tooltipRows) {
         const row = screen.getAllByText(label)[0].closest('tr');
         expect(row.textContent).toBe(label + value);
         fireEvent.mouseOver(row);
         expect(await screen.findByText(explanation)).toBeInTheDocument();
      }
   });
});
