import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation, useParams } from 'react-router-dom';
import { defaultWorkThrough, longDate } from '../../Invoices/CreateNewInvoice/billingPeriod';
import { context } from '../../../App';
import CustomerProfileExplain from './CustomerProfileExplain';
import { canExplainAccount, groupIssues, resolveFix } from './explainText';
import { fetchMenuOptions } from '../../../Routes/GroupedRoutes/CustomerRoutes/CustomerProfileSubRoutes';
import { acknowledgeIntegrityFlag, fetchAccountExplanation, fetchIntegrityFlags } from '../../../Services/ApiCalls/FetchCalls';
import InvoiceCorrections from '../../Corrections/InvoiceCorrections';
import { correctionCall } from '../../../Services/ApiCalls/CorrectionCalls';
import AccountAuditPage from '../../AccountAudit/AccountAuditPage';
import { fetchAuditableCustomers } from '../../../Services/ApiCalls/AccountAuditCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchAccountExplanation: jest.fn(), fetchIntegrityFlags: jest.fn(), acknowledgeIntegrityFlag: jest.fn() }));
jest.mock('../../../Services/ApiCalls/CorrectionCalls', () => ({ correctionCall: jest.fn(), correctionPdf: jest.fn(), correctionError: e => e.message }));
jest.mock('../../../Services/ApiCalls/AccountAuditCalls', () => ({ fetchAuditableCustomers: jest.fn(), runAccountAudits: jest.fn(), pollAuditJob: jest.fn() }));
jest.mock('../../AccountAudit/AuditDetailDialog', () => () => null);
jest.mock('../../../Components/BillingEntities/EntityPicker', () => ({ value, onChange }) => (
   <button type='button' onClick={() => onChange(5)}>Business picker: {value || 'all'}</button>
));

// Dummy data only. Shapes are exactly what explain-service assemble() and explain-logic buildTimeline/buildNowEntry/build return.
const statementApril = { invoiceId: 11, number: 'INV-11', date: '2026-04-07', workThrough: '2026-03-31', entityId: 1, entityName: 'Main Firm', carriedIn: 0,
   newCharges: { lines: 3, hours: 2, amount: 400, late: { lines: 0, amount: 0 } }, payments: [], writeOffs: [], credits: [], balanceAfter: 400, reconciles: true, source: 'issue' };
const statementMay = { invoiceId: 12, number: 'INV-12', date: '2026-05-07', workThrough: '2026-04-30', entityId: 1, entityName: 'Main Firm', carriedIn: 400,
   newCharges: { lines: 6, hours: 4, amount: 442.75, late: { lines: 1, amount: 42.75 } }, payments: [{ paymentId: 31, date: '2026-05-01', amount: 100 }],
   writeOffs: [{ id: 41, date: '2026-05-02', amount: 25 }], credits: [], balanceAfter: 717.75, reconciles: true, source: 'issue' };
const now = { kind: 'now', unbilled: { lines: 2, hours: 1.5, amount: 120 }, heldCredit: 50, balance: 787.75, balanceSource: 'engine', preCreditBalance: 837.75,
   auditBalance: 837.75, agrees: true, byEntity: [{ entityId: 1, entityName: 'Main Firm', balance: 787.75, auditBalance: 837.75 }] };
const issue = (code, severity, title, amount, suggestedFix, refs = []) => ({ code, severity, title, explanation: `${title}: explanation.`, amount, refs, refCount: refs.length,
   suggestedFix, customerId: 7, entityId: 1, affectsNextStatement: false, entityName: 'Main Firm' });
const tx = id => ({ kind: 'transaction', id });
const creditMemoIssue = issue('billed_not_billable_type', 'money', '2 billed line(s) are not billable under the current rules', 80,
   { action: 'credit_memo', label: 'Issue a credit memo for these lines (admin only)', route: '/invoices/corrections?customerId=7&entityId=1' }, [tx(801), tx(802)]);
const issues = [
   issue('open_draft', 'info', 'A statement draft is waiting', 0, { action: 'send_or_discard_draft', label: 'Send or discard the statement waiting for approval', route: '/invoices/drafts?customerId=7&entityId=1' }, [{ kind: 'draft', id: 3 }]),
   issue('truncated_legacy_lines', 'record', 'INV-11: its lines do not add up to its charges', 0.5, { action: 'none', label: 'No fix needed for the money; this explains the gap', route: null }, [{ kind: 'invoice', id: 11 }]),
   issue('late_work', 'money', '1 entry dated before the last statement\'s work-through date', 42.75, { action: 'include_or_write_off', label: 'Include these entries on the next statement or write them off', route: '/work-entries?customerId=7&entityId=1&late=true' }, [tx(701)]),
   creditMemoIssue
];
const explained = (overrides = {}) => ({ status: 200, customerId: 7, customerName: 'Dummy Client LLC', entityId: null, timeline: [statementApril, statementMay, now],
   issues, summary: { issues: issues.length, money: 2 }, generatedAt: '2026-11-29T12:00:00Z', ...overrides });
// The contract's compound fix: readable entries, and an admin-only acknowledgement POST.
const flagIssue = { ...issue('integrity_flag', 'money', 'Billing is blocked: tracker work lost the link to the tracker entry it came from', 0,
   { action: 'review_and_acknowledge', label: 'Check these entries against the time logged in the tracker (the tracker link cannot be re-attached); then an admin acknowledges the flag with a reason (admin only)',
      route: '/work-entries?customerId=7&entityId=1&transactionIds=901', acknowledge: { method: 'POST', route: '/accountAudit/flags/55/acknowledge/9001/90013', adminOnly: true } },
   [{ kind: 'integrity_flag', id: 55 }, tx(901)]),
   flag: { flagId: 55, code: 'tracker_source_lost', detectedAt: '2026-11-28T08:00:00Z', detectedRefs: [] } };
const routeFlag = { flagId: 55, customerId: 7, entityId: 1, code: 'tracker_source_lost', detail: {}, detectedAt: '2026-11-28T08:00:00Z' };

const profileData = { customerData: { customerData: { customer_id: 7 } } };
function Where() {
   const location = useLocation();
   return <div data-testid='where'>{location.pathname + location.search}</div>;
}
function WorkLinePage() {
   const { customerId, recordId, action } = useParams();
   return <div data-testid='work-line'>{`client ${customerId}, line ${recordId}, ${action}`}</div>;
}
function InvoicePage() {
   const { invoiceId } = useParams();
   return <InvoiceCorrections invoiceID={Number(invoiceId)} />;
}
function renderExplain({ accessLevel = 'Manager', url = '/clients/7/explain', element = <CustomerProfileExplain profileData={profileData} /> } = {}) {
   return render(
      <MemoryRouter initialEntries={[url]}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel, displayName: 'Dummy User' } }}>
            <Routes>
               <Route path='/clients/:customerId/explain' element={element} />
               <Route path='/work/entries/:customerId/:recordId/:action' element={<WorkLinePage />} />
               <Route path='/billing/invoices/:invoiceId' element={<InvoicePage />} />
               <Route path='/reports/account-audit' element={<AccountAuditPage />} />
               <Route path='*' element={<Where />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
}

beforeEach(() => {
   jest.clearAllMocks();
   fetchAccountExplanation.mockResolvedValue(explained());
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [] });
   acknowledgeIntegrityFlag.mockResolvedValue({ status: 200, flag: { flagId: 55, resolvedAt: '2026-11-29T12:01:00Z' } });
   correctionCall.mockResolvedValue({ entityId: 1, customerId: 7, finalized: true, originalNetCharges: '442.75', remainingCreditMemoAmount: '442.75', openAmount: '717.75', ledgerFingerprint: 'fp', memos: [] });
   fetchAuditableCustomers.mockResolvedValue({ customers: [], pagination: { totalCount: 0, totalPages: 1 } });
});

test('timeline reads one plain sentence per statement, oldest first, then the now line', async () => {
   renderExplain();
   const may = await screen.findByText('May 7, 2026 statement INV-12: carried $400.00, new work $442.75 (6 lines, 1 late line worth $42.75), paid $100.00, written off $25.00, balance $717.75.');
   const april = screen.getByText('Apr 7, 2026 statement INV-11: carried $0.00, new work $400.00 (3 lines), paid $0.00, balance $400.00.');
   const nowLine = screen.getByText(/^Now: unbilled work \$120\.00 \(2 lines\), held credit \$50\.00, current balance \$787\.75\./);
   const items = screen.getAllByRole('listitem');
   expect(items.indexOf(april)).toBeLessThan(items.indexOf(may));
   expect(items.indexOf(may)).toBeLessThan(items.indexOf(nowLine));
   expect(nowLine).toHaveTextContent(`Create invoices shows this balance after held credit for work through ${longDate(defaultWorkThrough())}`);
   expect(fetchAccountExplanation).toHaveBeenCalledWith(9001, 90013, 7, 'local', { entityId: null, workThroughDate: defaultWorkThrough() });
});

test('the default cutoff excludes work after month-end and an explicit later cutoff includes it', async () => {
   jest.useFakeTimers().setSystemTime(new Date('2026-11-15T12:00:00Z'));
   try {
      const work = [{ date: '2026-10-31', amount: 75 }, { date: '2026-11-01', amount: 20 }];
      fetchAccountExplanation.mockImplementation((_account, _user, _customer, _token, { workThroughDate }) => {
         const priced = work.filter(line => line.date <= (workThroughDate || '2026-11-15'));
         const amount = priced.reduce((sum, line) => sum + line.amount, 0);
         return Promise.resolve(explained({ issues: [], timeline: [{ kind: 'now', balanceSource: 'engine', balance: amount,
            heldCredit: 0, unbilled: { lines: priced.length, amount } }] }));
      });
      const view = renderExplain();
      const defaultLine = await screen.findByText(/^Now:/);
      expect(defaultLine).toHaveTextContent('unbilled work $75.00 (1 line)');
      expect(defaultLine).toHaveTextContent('work through Oct 31, 2026');
      view.unmount();
      renderExplain({ url: '/clients/7/explain?workThroughDate=2026-11-01' });
      const explicitLine = await screen.findByText(/^Now:/);
      expect(explicitLine).toHaveTextContent('unbilled work $95.00 (2 lines)');
      expect(explicitLine).toHaveTextContent('work through Nov 1, 2026');
   } finally { jest.useRealTimers(); }
});

test.each(['2025-02-30', '9999-12-31'])('an invalid URL cutoff %s uses and displays the Create invoices default', async date => {
   renderExplain({ url: `/clients/7/explain?workThroughDate=${date}` });
   const line = await screen.findByText(/^Now:/);
   expect(fetchAccountExplanation).toHaveBeenCalledWith(9001, 90013, 7, 'local', { entityId: null, workThroughDate: defaultWorkThrough() });
   expect(line).toHaveTextContent(`work through ${longDate(defaultWorkThrough())}`);
});

test('issues are grouped money, then record, then info, and every card shows its amount, including $0.00', async () => {
   renderExplain();
   await screen.findByText(/^Now:/);
   const cards = screen.getAllByRole('article').map(card => card.getAttribute('aria-label'));
   expect(cards).toEqual([
      '2 billed line(s) are not billable under the current rules',
      '1 entry dated before the last statement\'s work-through date',
      'INV-11: its lines do not add up to its charges',
      'A statement draft is waiting'
   ]);
   const groups = ['money', 'record', 'info'].map(s => screen.getByTestId(`issues-${s}`));
   expect(groups[0].compareDocumentPosition(groups[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(groups[1].compareDocumentPosition(groups[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
   expect(within(screen.getByRole('article', { name: /1 entry dated/ })).getByText('Amount: $42.75')).toBeVisible();
   expect(within(screen.getByRole('article', { name: 'A statement draft is waiting' })).getByText('Amount: $0.00')).toBeVisible();
   // A fix without a route is described, not offered as a button.
   expect(within(screen.getByRole('article', { name: /INV-11/ })).queryByRole('button')).not.toBeInTheDocument();
});

test('the card keeps the sign of a negative amount', async () => {
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [{ ...creditMemoIssue, amount: -12.50 }] }));
   renderExplain();
   expect(await screen.findByText('Amount: -$12.50')).toBeVisible();
});

test('a late-work fix opens the one referenced line of this client', async () => {
   renderExplain();
   fireEvent.click(await screen.findByRole('button', { name: 'Include these entries on the next statement or write them off' }));
   expect(screen.getByTestId('work-line')).toHaveTextContent('client 7, line 701, edit');
});

test('an admin-only fix is disabled for a manager and says so', async () => {
   renderExplain({ accessLevel: 'Manager' });
   const card = await screen.findByRole('article', { name: /billed line\(s\) are not billable/ });
   expect(within(card).getByRole('button', { name: 'Issue a credit memo for these lines (admin only)' })).toBeDisabled();
   expect(within(card).getByText('Admin only: ask an admin to make this fix.')).toBeVisible();
});

test('an admin choosing the credit memo fix picks one of this client\'s lines, never the register', async () => {
   renderExplain({ accessLevel: 'Admin' });
   fireEvent.click(await screen.findByRole('button', { name: 'Issue a credit memo for these lines (admin only)' }));
   const list = screen.getByRole('list', { name: 'Records to fix' });
   const links = within(list).getAllByRole('link');
   expect(links.map(l => l.getAttribute('href'))).toEqual(['/work/entries/7/801/edit', '/work/entries/7/802/edit']);
   expect(screen.getByText(/Open invoice history there, then Credit memo under Invoice corrections/)).toBeVisible();
   fireEvent.click(links[1]);
   expect(screen.getByTestId('work-line')).toHaveTextContent('client 7, line 802, edit');
});

test('a fix naming one statement opens that invoice, where an admin can issue a credit memo or void and rebill', async () => {
   const mismatch = issue('statement_lines_mismatch', 'money', 'INV-12: lines plus write-offs do not equal its charges', 12.5,
      { action: 'accountant_review', label: 'Review this statement and correct it with a credit memo or rebill (accountant)', route: '/invoices/corrections?customerId=7&entityId=1' }, [{ kind: 'invoice', id: 12 }]);
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [mismatch] }));
   renderExplain({ accessLevel: 'Admin' });
   fireEvent.click(await screen.findByRole('button', { name: /Review this statement and correct it/ }));
   expect(await screen.findByRole('button', { name: 'Credit memo', exact: true })).toBeEnabled();
   expect(screen.getByRole('button', { name: 'Void and rebill' })).toBeEnabled();
   expect(correctionCall).toHaveBeenCalledWith('/invoices/12/corrections');
});

test('a billing-rule fix lists only this client\'s lines and never opens the business-wide re-check', async () => {
   const recheck = issue('unbilled_not_billable_type', 'money', '2 unbilled line(s) are marked billable but the rules say they are not', 60,
      { action: 'recheck_not_billable', label: 'Re-check against the billing rules (admin only); it sets these lines not billable', route: '/billing-rules/recheck?customerId=7&entityId=1' }, [tx(901), tx(902)]);
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [recheck] }));
   renderExplain({ accessLevel: 'Admin' });
   const card = await screen.findByRole('article', { name: /unbilled line\(s\) are marked billable/ });
   expect(within(card).getByText(/changes the unbilled lines of every client in this business/)).toBeVisible();
   fireEvent.click(within(card).getByRole('button', { name: /Re-check against the billing rules/ }));
   const links = within(within(card).getByRole('list', { name: 'Records to fix' })).getAllByRole('link');
   expect(links.map(l => l.getAttribute('href'))).toEqual(['/work/entries/7/901/edit', '/work/entries/7/902/edit']);
   expect(links.some(l => l.getAttribute('href').startsWith('/settings'))).toBe(false);
});

test('a manager can open the entries behind a tracker-link flag; only the acknowledgement is admin only', async () => {
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [flagIssue] }));
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [routeFlag] });
   renderExplain({ accessLevel: 'Manager' });
   const card = await screen.findByRole('article', { name: /Billing is blocked: tracker work/ });
   expect(within(card).getByText('Amount: $0.00')).toBeVisible();
   expect(within(card).getByText('Acknowledging the flag afterwards is admin only: ask an admin.')).toBeVisible();
   expect(within(card).queryByText(/Admin only: ask an admin to make this fix/)).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
   const review = within(card).getByRole('button', { name: /Check these entries against the time logged/ });
   expect(review).toBeEnabled();
   fireEvent.click(review);
   expect(screen.getByTestId('work-line')).toHaveTextContent('client 7, line 901, edit');
});

test('the Account audit fix is for super admins and opens that client in that business', async () => {
   const drift = { ...issue('integrity_flag', 'money', 'Billing is blocked: the three screens disagree', 3,
      { action: 'open_account_audit', label: 'Open Account audit for this client', route: '/account-audit?customerId=7&entityId=1' },
      [{ kind: 'integrity_flag', id: 56 }]), flag: { flagId: 56, code: 'three_view_drift', detectedRefs: [] } };
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [drift] }));
   const view = renderExplain({ accessLevel: 'Admin' });
   expect(await screen.findByRole('button', { name: 'Open Account audit for this client' })).toBeDisabled();
   expect(screen.getByText('Account audit is for super admins only: ask a super admin.')).toBeVisible();
   view.unmount();
   renderExplain({ accessLevel: 'Super Admin' });
   fireEvent.click(await screen.findByRole('button', { name: 'Open Account audit for this client' }));
   await waitFor(() => expect(fetchAuditableCustomers).toHaveBeenCalled());
   expect(fetchAuditableCustomers.mock.calls[0][2]).toEqual(expect.objectContaining({ search: '7', entityId: 1 }));
});

test('resolveFix uses the contract shapes', () => {
   expect(resolveFix(creditMemoIssue)).toEqual(expect.objectContaining({ adminOnly: true, to: null }));
   expect(resolveFix(flagIssue)).toEqual(expect.objectContaining({ adminOnly: false, acknowledgeAdminOnly: true, records: [expect.objectContaining({ to: '/work/entries/7/901/edit' })] }));
   expect(resolveFix(issue('mistagged_payment', 'money', 'x', 5, { action: 'repair_script', label: 'Accountant: run the documented repair script', route: null }))).toEqual(expect.objectContaining({ to: null, records: [] }));
   expect(groupIssues([{ severity: 'info', amount: 1 }, { severity: 'money', amount: 1 }, { severity: 'money', amount: 9 }]).map(g => g.severity)).toEqual(['money', 'info']);
});

test('no issues and no open flags reads "Nothing to fix"', async () => {
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [], summary: { issues: 0, money: 0 } }));
   renderExplain();
   expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
   expect(screen.queryByRole('article')).not.toBeInTheDocument();
});

test('only Manager, Admin and Super Admin get the tab; Employee and Owner make no request', () => {
   for (const accessLevel of ['employee', 'Owner']) {
      expect(fetchMenuOptions(jest.fn(), false, '/clients/7', false, canExplainAccount({ accessLevel })).map(t => t.value)).not.toContain('explain');
   }
   for (const accessLevel of ['Manager', 'Admin', 'Super Admin']) {
      expect(fetchMenuOptions(jest.fn(), false, '/clients/7', false, canExplainAccount({ accessLevel })).map(t => t.value)).toContain('explain');
   }
   for (const accessLevel of ['employee', 'Owner']) {
      const view = renderExplain({ accessLevel });
      expect(screen.getByRole('alert')).toHaveTextContent('Only managers, admins and super admins can explain an account.');
      expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/time-tracking/upload');
      view.unmount();
   }
   expect(fetchAccountExplanation).not.toHaveBeenCalled();
   expect(fetchIntegrityFlags).not.toHaveBeenCalled();
});

test('an admin acknowledges an open flag only with a 3-500 character reason, then the page reloads', async () => {
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [flagIssue] }));
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [routeFlag] });
   renderExplain({ accessLevel: 'Admin' });
   expect(await screen.findByText('Billing is blocked by an open integrity flag')).toBeVisible();
   expect(screen.getByText('Tracker work lost the link to the tracker entry it came from')).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
   const dialog = await screen.findByRole('dialog');
   const reason = within(dialog).getByRole('textbox');
   const confirm = within(dialog).getByRole('button', { name: 'Acknowledge' });
   userEvent.type(reason, '  ab  ');
   expect(confirm).toBeDisabled();
   fireEvent.click(confirm);
   expect(acknowledgeIntegrityFlag).not.toHaveBeenCalled();
   userEvent.clear(reason);
   userEvent.type(reason, 'Checked against the tracker');
   expect(confirm).toBeEnabled();
   fireEvent.click(confirm);
   await waitFor(() => expect(acknowledgeIntegrityFlag).toHaveBeenCalledWith(9001, 90013, 55, 'Checked against the tracker', 'local'));
   await waitFor(() => expect(fetchAccountExplanation).toHaveBeenCalledTimes(2));
   expect(fetchIntegrityFlags).toHaveBeenCalledTimes(2);
   // Both mocked reads return flag 55 open again, so the final notice is the reopened warning, not the transient success text.
   expect(await screen.findByText('Flag #55 was acknowledged, but the latest check reports it open again, so it still blocks billing for this client.')).toBeVisible();
   expect(screen.queryByText(/no longer blocked/)).not.toBeInTheDocument();
});

test('a manager sees open flags but cannot acknowledge them, and the flag is not an all-clear', async () => {
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [] }));
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [{ flagId: 56, customerId: 7, entityId: 1, code: 'three_view_drift', detail: {}, detectedAt: null }] });
   renderExplain({ accessLevel: 'Manager' });
   expect(await screen.findByText('Create invoices, Account audit and AR show different balances')).toBeVisible();
   expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
   expect(screen.getByText('Only an admin can acknowledge a flag.')).toBeVisible();
   expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   expect(screen.getByText(/billing stays blocked by the open flag above/)).toBeVisible();
});

test('a load error shows Retry, not an empty explanation, and Retry loads it', async () => {
   fetchAccountExplanation.mockResolvedValueOnce({ status: 500, message: 'Unable to explain this account. Please retry.' });
   renderExplain();
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to explain this account. Please retry.');
   expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   expect(screen.queryByText(/No statements have been issued/)).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText(/^Now:/)).toBeVisible();
   expect(fetchAccountExplanation).toHaveBeenCalledTimes(2);
   expect(screen.queryByText('Unable to explain this account. Please retry.')).not.toBeInTheDocument();
});

test('when Explain fails, the open flags from the flags route stay listed beside Retry', async () => {
   fetchAccountExplanation.mockResolvedValue({ status: 500, message: 'Unable to explain this account. Please retry.' });
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [routeFlag] });
   renderExplain({ accessLevel: 'Admin' });
   expect(await screen.findByText('Billing is blocked by an open integrity flag')).toBeVisible();
   expect(screen.getByText('Unable to explain this account. Please retry.')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
   expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeVisible();
   expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
});

test('when the flags route fails and Explain has no issues, it is not an all-clear', async () => {
   fetchAccountExplanation.mockResolvedValue(explained({ issues: [] }));
   fetchIntegrityFlags.mockResolvedValueOnce({ status: 500, message: 'Unable to list integrity flags. Please retry.' });
   renderExplain();
   expect(await screen.findByText(/Integrity flags could not be listed/)).toBeVisible();
   expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   expect(screen.getByText(/this is not an all-clear/)).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
   expect(fetchIntegrityFlags).toHaveBeenCalledTimes(2);
});

test('the business picker passes entityId to both requests', async () => {
   renderExplain();
   await screen.findByText(/^Now:/);
   fireEvent.click(screen.getByRole('button', { name: /Business picker/ }));
   await waitFor(() => expect(fetchAccountExplanation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 5, workThroughDate: defaultWorkThrough() }));
   expect(fetchIntegrityFlags).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 5 });
});

test('on the profile, the tab uses the profile\'s business and shows no picker of its own', async () => {
   renderExplain({ url: '/clients/7/explain?entityId=9', element: <CustomerProfileExplain profileData={profileData} entityId={3} /> });
   await screen.findByText(/^Now:/);
   expect(fetchAccountExplanation).toHaveBeenCalledTimes(1);
   expect(fetchAccountExplanation).toHaveBeenCalledWith(9001, 90013, 7, 'local', { entityId: 3, workThroughDate: defaultWorkThrough() });
   expect(screen.queryByRole('button', { name: /Business picker/ })).not.toBeInTheDocument();
});

test('Print calls window.print', async () => {
   const print = jest.spyOn(window, 'print').mockImplementation(() => {});
   renderExplain();
   await screen.findByText(/^Now:/);
   fireEvent.click(screen.getByRole('button', { name: 'Print' }));
   expect(print).toHaveBeenCalledTimes(1);
   print.mockRestore();
});
