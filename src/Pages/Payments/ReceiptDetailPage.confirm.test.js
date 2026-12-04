import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import ReceiptDetailPage from './ReceiptDetailPage';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';
import { receiptCall } from '../../Services/ApiCalls/ReceiptCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/ReceiptCalls', () => ({ receiptCall: jest.fn(), receiptError: e => e.message }));
// A client missing from the directory is looked up by ID.
jest.mock('axios', () => ({ get: jest.fn() }));

const receipt = { receipt_id: 9, source_kind: 'manual', amount: 1000, method: 'check', customer_id: 7, billing_entity_id: 1 };
const flagged = { event_id: 1, kind: 'exception_flagged', reason: 'Returned check' };
const reversed = { event_id: 2, kind: 'reversed', reason: 'Returned check' };
const clients = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 7, display_name: 'Client One' }] } } };
const posts = () => receiptCall.mock.calls.filter(call => call[1] === 'post');
const serve = ({ detail = {}, obligations = [] } = {}) => receiptCall.mockImplementation(async (url, method) => {
   if (method === 'post') return { message: 'Correction saved.' };
   return url.includes('open-obligations') ? { obligations } : { receipt, applications: [], credits: [], events: [], ledgerFingerprint: 'v', ...detail };
});
const mount = (props, navigation) => render(
   <MemoryRouter initialEntries={['/payments/receipts/9']}>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         {navigation}
         <Routes>
            <Route path='/payments/receipts/:receiptId' element={<ReceiptDetailPage {...props} />} />
         </Routes>
      </context.Provider>
   </MemoryRouter>
);

test.each([
   ['Flag complete receipt as bounced', [], 'Flag receipt as bounced', 'Flag receipt', 'exceptions', { condition: 'bounced_check' }, 'Cancel'],
   // 'Cancel' beside 'Yes, cancel receipt' read as either choice.
   ['Cancel unissued receipt entered in error', [], 'Cancel unissued receipt', 'Yes, cancel receipt', 'cancellations', {}, 'Keep receipt'],
   ['Reverse complete receipt', [flagged], 'Reverse complete receipt', 'Reverse receipt', 'reversals', {}, 'Cancel'],
   ['Roll correction into next statement', [flagged, reversed], 'Roll correction into next statement', 'Roll forward', 'resolve', { action: 'roll_forward' }, 'Cancel'],
   ['Create statement revisions', [flagged, reversed], 'Create statement revisions', 'Create revisions', 'resolve', { action: 'revision' }, 'Cancel']
])('"%s" asks first; dismissing posts nothing and Confirm posts once', async (button, events, title, confirmLabel, path, body, dismissLabel) => {
   serve({ detail: { events } });
   mount({ customerData: clients });
   await screen.findByText('Receipt history');
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Returned by bank' } });

   fireEvent.click(screen.getByRole('button', { name: button }));
   let dialog = screen.getByRole('dialog', { name: title });
   expect(within(dialog).getAllByRole('button').map(b => b.textContent)).toEqual([dismissLabel, confirmLabel]);
   fireEvent.click(within(dialog).getByRole('button', { name: dismissLabel }));
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(posts()).toHaveLength(0);

   fireEvent.click(screen.getByRole('button', { name: button }));
   dialog = screen.getByRole('dialog', { name: title });
   fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));

   expect(await screen.findByText('Correction saved.')).toBeInTheDocument();
   await screen.findByText('Receipt history');
   expect(posts()).toHaveLength(1);
   expect(posts()[0][0]).toBe(`/receipts/9/${path}`);
   expect(posts()[0][2]).toEqual({ ...body, reason: 'Returned by bank', ledgerFingerprint: 'v' });
});

test.each([
   ['Flag complete receipt as bounced', [], 'Flag receipt as bounced', 'Flag the complete receipt #9 from Client One for $1,000.00 received Sep 1, 2026 as bounced.'],
   ['Reverse complete receipt', [flagged], 'Reverse complete receipt', 'Reverse the complete receipt #9 from Client One for $1,000.00 received Sep 1, 2026. This restores every invoice application and cancels its remaining credit.'],
   ['Roll correction into next statement', [flagged, reversed], 'Roll correction into next statement', 'Resolve the reversed receipt #9 from Client One for $1,000.00 received Sep 1, 2026 by carrying the correction into the next statement.'],
   ['Create statement revisions', [flagged, reversed], 'Create statement revisions', 'Resolve the reversed receipt #9 from Client One for $1,000.00 received Sep 1, 2026 by creating statement revisions.']
])('"%s" confirmation names the receipt number, client, amount and date', async (button, events, title, description) => {
   serve({ detail: { events, receipt: { ...receipt, receipt_date: '2026-09-01' } } });
   mount({ customerData: clients });
   await screen.findByText('Receipt history');
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Returned by bank' } });
   fireEvent.click(screen.getByRole('button', { name: button }));
   expect(screen.getByRole('dialog', { name: title })).toHaveTextContent(description);
   expect(posts()).toHaveLength(0);
});

test('receipt history shows event names in sentence case', async () => {
   serve({ detail: { events: [flagged, reversed, { event_id: 3, kind: 'application_corrected', reason: 'Other invoice' }, { event_id: 4, kind: 'resolved_roll_forward', reason: 'Next statement' }] } });
   mount({ customerData: clients });
   const history = within(await screen.findByRole('table', { name: 'Receipt history' }));
   for (const name of ['Exception flagged', 'Reversed', 'Application corrected', 'Resolved roll forward']) expect(history.getByRole('cell', { name })).toBeInTheDocument();
   expect(history.queryByRole('cell', { name: 'reversed' })).not.toBeInTheDocument();
});

test('cancelling an unissued receipt still needs a reason, and the confirmation names the receipt, client and amount', async () => {
   serve();
   mount({ customerData: clients });
   await screen.findByText('Receipt history');
   expect(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' })).toBeDisabled();
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Entered twice' } });
   fireEvent.click(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' }));
   expect(screen.getByRole('dialog', { name: 'Cancel unissued receipt' })).toHaveTextContent('Cancel receipt #9 from Client One for $1,000.00. This reverses every application.');
   expect(posts()).toHaveLength(0);
});

test('correcting an application asks first, naming the amount and both invoices', async () => {
   serve({
      detail: { applications: [{ application_id: 2, obligation_id: 1, invoice_number: 'INV-ONE', direction: 1, amount: '10.00' }] },
      obligations: [{ obligation_id: 5, invoice_number: 'INV-TWO', openCents: 45000 }]
   });
   mount();
   await screen.findByText('Receipt history');
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Client named the other invoice' } });
   fireEvent.change(screen.getByLabelText('Application to correct'), { target: { value: '2' } });
   fireEvent.change(screen.getByLabelText('Correct open invoice'), { target: { value: '5' } });

   fireEvent.click(screen.getByRole('button', { name: 'Correct application' }));
   let dialog = screen.getByRole('dialog', { name: 'Move application' });
   expect(dialog).toHaveTextContent('Move $10.00 from INV-ONE to INV-TWO. The received amount stays the same.');
   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   expect(posts()).toHaveLength(0);

   fireEvent.click(screen.getByRole('button', { name: 'Correct application' }));
   dialog = screen.getByRole('dialog', { name: 'Move application' });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Move application' }));
   expect(await screen.findByText('Correction saved.')).toBeInTheDocument();
   expect(posts()).toHaveLength(1);
   expect(posts()[0][0]).toBe('/receipts/9/applications/2/correct');
   expect(posts()[0][2]).toEqual({ obligationId: '5', amount: '10.00', reason: 'Client named the other invoice', ledgerFingerprint: 'v' });
});

test('the header names the client, billing business and payment date, and the method shows its name', async () => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 1, name: 'Tax', active: true }, { billing_entity_id: 2, name: 'Advisory', active: true }] });
   serve({ detail: { receipt: { ...receipt, method: 'credit_card', receipt_date: '2026-09-01' } } });
   mount({ customerData: clients });
   expect(await screen.findByText('Client One · Tax · Sep 1, 2026')).toBeVisible();
   expect(screen.getByRole('heading', { level: 1, name: 'Receipt #9' })).toBeVisible();
   expect(screen.getByText('Credit card')).toBeVisible();
   expect(screen.queryByText('credit_card')).not.toBeInTheDocument();
});

test('a past client absent from the directory is named once looked up, and cancelling waits for the name', async () => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 1, name: 'Tax', active: true }] });
   let answer;
   axios.get.mockReturnValue(new Promise(resolve => { answer = resolve; }));
   serve({ detail: { receipt: { ...receipt, customer_id: 70, receipt_date: '2026-09-01' } } });
   mount({ customerData: clients });
   await screen.findByText('Receipt history');
   expect(await screen.findByText('Tax · Sep 1, 2026')).toBeVisible();
   expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/customer\/lookup\/9001\/90013$/),expect.objectContaining({ params: { customerId: 70 } }));
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Entered twice' } });
   expect(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' })).toBeDisabled();

   await act(async () => answer({ data: { customers: [{ customer_id: 70, display_name: 'Former Client' }] } }));
   expect(await screen.findByText('Former Client · Tax · Sep 1, 2026')).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' }));
   expect(screen.getByRole('dialog', { name: 'Cancel unissued receipt' })).toHaveTextContent('Cancel receipt #9 from Former Client for $1,000.00. This reverses every application.');
   expect(posts()).toHaveLength(0);
});

test('a failed client lookup offers a retry and keeps cancelling closed until the name arrives', async () => {
   axios.get.mockRejectedValueOnce(new Error('Client lookup failed.')).mockResolvedValueOnce({ data: { customers: [{ customer_id: 70, display_name: 'Former Client' }] } });
   serve({ detail: { receipt: { ...receipt, customer_id: 70, billing_entity_name: 'Tax' } } });
   mount({ customerData: clients });
   expect(await screen.findByText('Client lookup failed.')).toBeVisible();
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Entered twice' } });
   expect(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' })).toBeDisabled();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText('Former Client · Tax')).toBeVisible();
   expect(screen.queryByText('Client lookup failed.')).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' })).toBeEnabled();
});

test('while the client name is being looked up, confirmations name the client by ID and say the date is unavailable', async () => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 1, name: 'Tax', active: true }] });
   axios.get.mockReturnValue(new Promise(() => {}));
   serve({ detail: { receipt: { ...receipt, customer_id: 70 } } });
   mount({ customerData: clients });
   await screen.findByText('Receipt history');
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Returned by bank' } });
   expect(screen.getByRole('button', { name: 'Cancel unissued receipt entered in error' })).toBeDisabled();
   fireEvent.click(screen.getByRole('button', { name: 'Flag complete receipt as bounced' }));
   expect(screen.getByRole('dialog', { name: 'Flag receipt as bounced' })).toHaveTextContent('Flag the complete receipt #9 from Client #70 for $1,000.00 as bounced. Payment date unavailable.');
   expect(posts()).toHaveLength(0);
});

test.each([
   ['Reverse complete receipt', [flagged], 'Reverse complete receipt', 'Reverse the complete receipt #9 from Client #70 for $1,000.00. This restores every invoice application and cancels its remaining credit. Payment date unavailable.'],
   ['Roll correction into next statement', [flagged, reversed], 'Roll correction into next statement', 'Resolve the reversed receipt #9 from Client #70 for $1,000.00 by carrying the correction into the next statement. Payment date unavailable.'],
   ['Create statement revisions', [flagged, reversed], 'Create statement revisions', 'Resolve the reversed receipt #9 from Client #70 for $1,000.00 by creating statement revisions. Payment date unavailable.']
])('after a failed client lookup, "%s" still names the client by ID and says the date is unavailable', async (button, events, title, description) => {
   axios.get.mockRejectedValue(new Error('Client lookup failed.'));
   serve({ detail: { events, receipt: { ...receipt, customer_id: 70, billing_entity_name: 'Tax' } } });
   mount({ customerData: clients });
   expect(await screen.findByText('Client lookup failed.')).toBeVisible();
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Returned by bank' } });
   fireEvent.click(screen.getByRole('button', { name: button }));
   expect(screen.getByRole('dialog', { name: title })).toHaveTextContent(description);
   expect(posts()).toHaveLength(0);
});

test('a correction finishing after navigation cannot replace the next receipt', async () => {
   let finish;
   receiptCall.mockImplementation(async (url, method) => {
      if (method === 'post') return new Promise(resolve => { finish = resolve; });
      if (url.includes('open-obligations')) return { obligations: [] };
      return { receipt: { ...receipt, display_name: url === '/receipts/9' ? 'First client' : 'Second client', billing_entity_name: 'Tax' }, applications: [], credits: [], events: [] };
   });
   mount({}, <Link to='/payments/receipts/10'>Next receipt</Link>);
   await screen.findByText('Receipt history');
   fireEvent.change(screen.getByLabelText('Reason for correction'), { target: { value: 'Returned' } });
   fireEvent.click(screen.getByRole('button', { name: 'Flag complete receipt as bounced' }));
   fireEvent.click(screen.getByRole('button', { name: 'Flag receipt', exact: true }));
   fireEvent.click(screen.getByRole('link', { name: 'Next receipt' }));
   await screen.findByText('Second client · Tax');
   await act(async () => finish({ message: 'First correction saved.' }));
   expect(screen.getByText('Second client · Tax')).toBeVisible();
   expect(screen.queryByText('First correction saved.')).not.toBeInTheDocument();
});
