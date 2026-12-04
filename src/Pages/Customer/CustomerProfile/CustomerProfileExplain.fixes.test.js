import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useSearchParams } from 'react-router-dom';
import { context } from '../../../App';
import CustomerProfileExplain from './CustomerProfileExplain';
import { defaultWorkThrough, longDate } from '../../Invoices/CreateNewInvoice/billingPeriod';
import { createInvoicesBusinessKey, nowSentence, resolveFix } from './explainText';
import { fetchMenuOptions } from '../../../Routes/GroupedRoutes/CustomerRoutes/CustomerProfileSubRoutes';
import SentInvoiceNotice from '../../../Components/SentInvoiceNotice';
import { acknowledgeIntegrityFlag, fetchAccountExplanation, fetchIntegrityFlags } from '../../../Services/ApiCalls/FetchCalls';
import { openStatementDraftPdf } from '../../../Services/ApiCalls/StatementDraftCalls';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchAccountExplanation: jest.fn(), fetchIntegrityFlags: jest.fn(), acknowledgeIntegrityFlag: jest.fn() }));
jest.mock('../../../Services/ApiCalls/StatementDraftCalls', () => ({ openStatementDraftPdf: jest.fn() }));
jest.mock('../../../Services/ApiCalls/BillingEntitiesCalls', () => ({ entitiesCall: jest.fn(), entityError: e => e.message }));

// The real business picker, as Create invoices renders it (no `all`, no customerId).
const EntityPicker = jest.requireActual('../../../Components/BillingEntities/EntityPicker').default;
function CreateInvoicesPicker() {
   const [value, setValue] = useState(null);
   return (
      <div>
         <EntityPicker allowInactive value={value} onChange={setValue} />
         <div data-testid='create-business'>{value == null ? 'none' : String(value)}</div>
      </div>
   );
}
function Where() {
   const location = useLocation();
   return <div data-testid='where'>{location.pathname + location.search}</div>;
}

// Dummy data only, in the shapes explain-service assemble() and explain-logic build() return.
const now = { kind: 'now', unbilled: { lines: 1, hours: 1, amount: 75 }, heldCredit: 0, balance: 400, balanceSource: 'engine', preCreditBalance: 400,
   auditBalance: 400, agrees: true, byEntity: [{ entityId: 1, entityName: 'Main Firm', balance: 300, auditBalance: 300 }, { entityId: 2, entityName: 'Second Firm', balance: 100, auditBalance: 100 }] };
const issue = (code, severity, title, amount, suggestedFix, refs = [], extra = {}) => ({ code, severity, title, explanation: `${title}: explanation.`, amount, refs, refCount: refs.length,
   suggestedFix, customerId: 7, entityId: 1, affectsNextStatement: false, entityName: 'Main Firm', ...extra });
const explained = issues => ({ status: 200, customerId: 7, customerName: 'Dummy Client LLC', entityId: null, timeline: [now], issues, summary: { issues: issues.length, money: 0 }, generatedAt: '2026-11-29T12:00:00Z' });
const profileData = { customerData: { customerData: { customer_id: 7 } } };
const entities = [{ billing_entity_id: 1, name: 'Main Firm', active: true, is_default: true }, { billing_entity_id: 2, name: 'Second Firm', active: true, is_default: false }];

function renderExplain({ accessLevel = 'Admin', explain = <CustomerProfileExplain profileData={profileData} entityId={null} /> } = {}) {
   return render(
      <MemoryRouter initialEntries={['/clients/7/explain']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel } }}>
            <Routes>
               <Route path='/clients/:customerId/explain' element={explain} />
               <Route path='/billing/create' element={<CreateInvoicesPicker />} />
               {/* What the work-line record page shows for a line on a sent statement (RecordPage: sent_locked). */}
               <Route path='/work/entries/:customerId/:recordId/:action' element={<SentInvoiceNotice row={{ locked_invoice_number: 'INV-12', locked_invoice_id: 12 }} />} />
               <Route path='*' element={<Where />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
}

beforeEach(() => {
   jest.clearAllMocks();
   sessionStorage.clear();
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [] });
   acknowledgeIntegrityFlag.mockResolvedValue({ status: 200, flag: { flagId: 62, resolvedAt: '2026-11-29T12:01:00Z' } });
   openStatementDraftPdf.mockResolvedValue(undefined);
   entitiesCall.mockResolvedValue({ entities });
});

describe('a slow integrity flags read', () => {
   test('the explanation and issue cards render without waiting for the flags; only the flags part shows a skeleton', async () => {
      let resolveFlags;
      fetchIntegrityFlags.mockReturnValue(new Promise(resolve => { resolveFlags = resolve; }));
      fetchAccountExplanation.mockResolvedValue(explained([issue('open_draft', 'info', 'A statement draft is waiting', 0, {}, [])]));
      renderExplain();
      expect(await screen.findByRole('article', { name: 'A statement draft is waiting' })).toBeVisible();
      expect(screen.getByText('How the balance came about')).toBeVisible();
      expect(screen.queryByLabelText('Explaining this account')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Checking integrity flags')).toBeInTheDocument();
      resolveFlags({ status: 200, flags: [] });
      await waitFor(() => expect(screen.queryByLabelText('Checking integrity flags')).not.toBeInTheDocument());
      expect(screen.getByRole('article', { name: 'A statement draft is waiting' })).toBeVisible();
   });
});

describe('flags known from one response before the other arrives', () => {
   const flagIssue = issue('integrity_flag', 'money', 'Integrity flag', 0, {}, [], { flag: { flagId: 70, code: 'three_view_drift' } });
   const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
   const blocked = 'Billing is blocked by an open integrity flag';

   test('Explain first: its flag shows with Acknowledge while the flags read is pending, and nothing is called all-clear', async () => {
      const flags = deferred();
      fetchIntegrityFlags.mockReturnValue(flags.promise);
      fetchAccountExplanation.mockResolvedValue(explained([flagIssue]));
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeVisible();
      expect(screen.getByLabelText('Checking integrity flags')).toBeInTheDocument();
      flags.resolve({ status: 200, flags: [] });
      await waitFor(() => expect(screen.queryByLabelText('Checking integrity flags')).not.toBeInTheDocument());
      expect(screen.getByText(blocked)).toBeVisible();
   });

   test('Explain first with no flag: the all-clear waits for the flags read', async () => {
      const flags = deferred();
      fetchIntegrityFlags.mockReturnValue(flags.promise);
      fetchAccountExplanation.mockResolvedValue(explained([]));
      renderExplain();
      await screen.findByText('How the balance came about');
      expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
      flags.resolve({ status: 200, flags: [] });
      expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
   });

   test('flags first: the listed flag shows with Acknowledge while Explain is still loading, and stays when Explain finds no issue', async () => {
      const explanation = deferred();
      fetchAccountExplanation.mockReturnValue(explanation.promise);
      fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [{ flagId: 71, customerId: 7, entityId: 1, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T08:00:00Z' }] });
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeVisible();
      expect(screen.getByLabelText('Explaining this account')).toBeInTheDocument();
      explanation.resolve(explained([]));
      await screen.findByText('How the balance came about');
      expect(screen.getByText(blocked)).toBeVisible();
      expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   });

   test('a just-acknowledged flag leaves the blocking panel at once, while both refresh reads are still pending', async () => {
      const explanation = deferred();
      const flags = deferred();
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValueOnce(explanation.promise);
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70)).mockReturnValueOnce(flags.promise);
      // onRender runs synchronously in each commit, so every committed DOM state is sampled before the next render can start.
      const commits = [];
      const sample = () => commits.push({
         notice: !!screen.queryByText(/Flag acknowledged/), blocked: !!screen.queryByText(blocked), allClear: !!screen.queryByText(/Nothing to fix/)
      });
      renderExplain({ explain: (
         <React.Profiler id='explain' onRender={sample}>
            <CustomerProfileExplain profileData={profileData} entityId={null} />
         </React.Profiler>
      ) });
      expect(await screen.findByText(blocked)).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
      await waitFor(() => expect(acknowledgeIntegrityFlag).toHaveBeenCalledWith(9001, 90013, 70, 'Checked the three screens for the client', 'local'));

      expect(await screen.findByText(/Flag acknowledged/)).toBeVisible();
      const firstNotice = commits.findIndex(commit => commit.notice);
      expect(firstNotice).toBeGreaterThanOrEqual(0);
      expect(commits[firstNotice].blocked).toBe(false);
      expect(commits[firstNotice].allClear).toBe(false);
      expect(commits.some(commit => commit.allClear)).toBe(false);
      expect(fetchAccountExplanation).toHaveBeenCalledTimes(2);
      expect(fetchIntegrityFlags).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(blocked)).not.toBeInTheDocument();
      // Not a screen-wide button query: the closing confirmation dialog has an Acknowledge button of its own.
      expect(screen.queryByLabelText('Open integrity flags')).not.toBeInTheDocument();

      explanation.resolve(explained([]));
      flags.resolve({ status: 200, flags: [] });
      expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
      expect(screen.queryByText(blocked)).not.toBeInTheDocument();
   });

   const listed = (...ids) => ({ status: 200, flags: ids.map(flagId => ({ flagId, customerId: 7, entityId: 1, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T08:00:00Z' })) });
   // Waits only for the acknowledgement request: the notice depends on the reads that follow (it turns into the reopened warning), so each test asserts its own.
   const acknowledgeFirst = async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Acknowledge' })[0]);
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
      await waitFor(() => expect(acknowledgeIntegrityFlag).toHaveBeenCalled());
   };
   const reopenedNotice = /Flag #70 was acknowledged, but the latest check reports it open again, so it still blocks billing/;
   const acknowledgedNotice = /Flag acknowledged\. Billing for this client is no longer blocked by it\./;
   // Acknowledges the listed flag with this id; the previous dialog must have finished closing so it cannot be picked up again.
   const acknowledgeFlag = async flagId => {
      await waitFor(() => expect(screen.queryByText('Acknowledge integrity flag')).not.toBeInTheDocument());
      const row = within(screen.getByLabelText('Open integrity flags')).getByText(`flag #${flagId}`, { exact: false }).closest('li');
      fireEvent.click(await within(row).findByRole('button', { name: 'Acknowledge' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
      await waitFor(() => expect(acknowledgeIntegrityFlag).toHaveBeenCalledWith(9001, 90013, flagId, 'Checked the three screens for the client', 'local'));
   };

   // The panel holds exactly the surviving flag; its button is awaited because the closing dialog can still hide the page from role queries.
   const expectOnlySurvivor = async (survivor, gone) => {
      expect(screen.getByText(blocked)).toBeVisible();
      const panel = screen.getByLabelText('Open integrity flags');
      expect(panel).toHaveTextContent(survivor);
      expect(panel).not.toHaveTextContent(gone);
      const row = within(panel).getByText(survivor, { exact: false }).closest('li');
      expect(await within(row).findByRole('button', { name: 'Acknowledge' })).toBeVisible();
      expect(within(panel).getAllByRole('listitem')).toHaveLength(1);
   };

   test('acknowledging one of two flags keeps the other actionable while both refresh reads are pending', async () => {
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValueOnce(new Promise(() => {}));
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70, 71)).mockReturnValueOnce(new Promise(() => {}));
      renderExplain();
      expect(await screen.findByText('Billing is blocked by 2 open integrity flags')).toBeVisible();
      await acknowledgeFirst();
      expect(acknowledgeIntegrityFlag).toHaveBeenCalledWith(9001, 90013, 70, expect.any(String), 'local');
      expect(await screen.findByText(acknowledgedNotice)).toBeVisible();
      await expectOnlySurvivor('flag #71', 'flag #70');
   });

   test('a previous read settling right after the acknowledgement does not bring the flag back while both new reads are pending', async () => {
      const ack = deferred();
      const oldFlags = deferred();
      fetchAccountExplanation.mockResolvedValueOnce(explained([flagIssue])).mockReturnValueOnce(new Promise(() => {}));
      fetchIntegrityFlags.mockReturnValueOnce(oldFlags.promise).mockReturnValueOnce(new Promise(() => {}));
      acknowledgeIntegrityFlag.mockReturnValueOnce(ack.promise);
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();

      fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
      await waitFor(() => expect(acknowledgeIntegrityFlag).toHaveBeenCalledTimes(1));

      await act(async () => {
         ack.resolve({ status: 200, flag: { flagId: 70 } });
         oldFlags.resolve({ status: 200, flags: [] });
      });
      expect(await screen.findByText(/Flag acknowledged/)).toBeVisible();
      expect(fetchIntegrityFlags).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(blocked)).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Open integrity flags')).not.toBeInTheDocument();
   });

   test('a fresh response that reports the acknowledged flag open again restores the panel', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([]));
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70)).mockResolvedValue(listed(70));
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();
      await acknowledgeFirst();
      await waitFor(() => expect(fetchIntegrityFlags).toHaveBeenCalledTimes(2));
      expect(await screen.findByText(reopenedNotice)).toBeVisible();
      expect(screen.getByText(blocked)).toBeVisible();
      expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   });

   test('a fresh flags response that reports the acknowledged flag open shows it at once, while Explain is still pending', async () => {
      fetchAccountExplanation.mockResolvedValueOnce(explained([flagIssue])).mockReturnValueOnce(new Promise(() => {}));
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70)).mockResolvedValueOnce(listed(70));
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();
      await acknowledgeFirst();
      // acknowledgeFirst only waits for the request; the panel never left the screen, so wait for the reopened notice
      // (the fresh flags response) before asserting that Explain's refresh is still in progress.
      expect(await screen.findByText(reopenedNotice)).toBeVisible();
      expect(screen.getByLabelText('Refreshing explanation')).toBeInTheDocument();
      expect(screen.getByText(blocked)).toBeVisible();
      expect(screen.getByLabelText('Open integrity flags')).toHaveTextContent('flag #70');
      expect(screen.queryByText(/no longer blocked/)).not.toBeInTheDocument();
   });

   test('a fresh Explain response that reports the acknowledged flag open shows it at once, while the flags read is still pending', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([flagIssue]));
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70)).mockReturnValueOnce(new Promise(() => {}));
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();
      await acknowledgeFirst();
      await waitFor(() => expect(fetchAccountExplanation).toHaveBeenCalledTimes(2));
      expect(await screen.findByText(reopenedNotice)).toBeVisible();
      expect(screen.getByText(blocked)).toBeVisible();
      expect(screen.getByLabelText('Checking integrity flags')).toBeInTheDocument();
   });

   test('changing the work-through date after the flag reopened drops the notice instead of turning it back into "no longer blocked" while both new reads are pending', async () => {
      function DateSwitch() {
         const [, setSearchParams] = useSearchParams();
         return (
            <>
               <button onClick={() => setSearchParams({ workThroughDate: '2026-10-31' })}>Change work-through date</button>
               <CustomerProfileExplain profileData={profileData} entityId={null} />
            </>
         );
      }
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValue(new Promise(() => {}));
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70)).mockResolvedValueOnce(listed(70)).mockReturnValue(new Promise(() => {}));
      renderExplain({ explain: <DateSwitch /> });
      expect(await screen.findByText(blocked)).toBeVisible();
      await acknowledgeFirst();
      expect(await screen.findByText(reopenedNotice)).toBeVisible();

      // By text: the closing acknowledge dialog can still hide the page from role queries.
      fireEvent.click(screen.getByText('Change work-through date'));
      await waitFor(() => expect(fetchIntegrityFlags).toHaveBeenCalledTimes(3));
      expect(fetchAccountExplanation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', expect.objectContaining({ workThroughDate: '2026-10-31' }));
      expect(screen.getByLabelText('Explaining this account')).toBeInTheDocument();
      expect(screen.queryByText(reopenedNotice)).not.toBeInTheDocument();
      expect(screen.queryByText(acknowledgedNotice)).not.toBeInTheDocument();
      expect(screen.queryByText(/no longer blocked/)).not.toBeInTheDocument();
   });

   test('acknowledging a large string id does not hide the distinct id next to it', async () => {
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValueOnce(new Promise(() => {}));
      fetchIntegrityFlags.mockResolvedValueOnce(listed('9007199254740992', '9007199254740993')).mockReturnValueOnce(new Promise(() => {}));
      renderExplain();
      expect(await screen.findByText('Billing is blocked by 2 open integrity flags')).toBeVisible();
      await acknowledgeFirst();
      expect(await screen.findByText(acknowledgedNotice)).toBeVisible();
      await expectOnlySurvivor('flag #9007199254740993', 'flag #9007199254740992');
   });

   test('acknowledging a second flag keeps the first one visible when a fresh flags response reopened it', async () => {
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValue(new Promise(() => {}));
      fetchIntegrityFlags.mockResolvedValueOnce(listed(70, 71)).mockResolvedValueOnce(listed(70, 71)).mockReturnValue(new Promise(() => {}));
      renderExplain();
      expect(await screen.findByText('Billing is blocked by 2 open integrity flags')).toBeVisible();

      await acknowledgeFlag(70);
      // The fresh flags response lists 70 open again while Explain is still pending.
      expect(await screen.findByText(reopenedNotice)).toBeVisible();
      expect(screen.getByLabelText('Open integrity flags')).toHaveTextContent('flag #70');
      expect(screen.getByLabelText('Open integrity flags')).toHaveTextContent('flag #71');

      await acknowledgeFlag(71);
      expect(await screen.findByText(acknowledgedNotice)).toBeVisible();
      expect(acknowledgeIntegrityFlag).toHaveBeenCalledTimes(2);
      expect(fetchIntegrityFlags).toHaveBeenCalledTimes(3);
      await expectOnlySurvivor('flag #70', 'flag #71');
   });

   test('a null entry in a retained flags list does not break the refresh after an acknowledgement', async () => {
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValueOnce(new Promise(() => {}));
      fetchIntegrityFlags.mockResolvedValueOnce({ status: 200, flags: [null, ...listed(70, 71).flags] }).mockReturnValueOnce(new Promise(() => {}));
      renderExplain();
      expect(await screen.findByText('Billing is blocked by 2 open integrity flags')).toBeVisible();
      await acknowledgeFirst();
      expect(await screen.findByText(acknowledgedNotice)).toBeVisible();
      await expectOnlySurvivor('flag #71', 'flag #70');
   });

   test('a refresh with fresh flags first never says "Nothing to fix" before the pending explanation, which then reports an issue', async () => {
      const explanation = deferred();
      fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockReturnValueOnce(explanation.promise);
      fetchIntegrityFlags
         .mockResolvedValueOnce({ status: 200, flags: [{ flagId: 72, customerId: 7, entityId: 1, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T08:00:00Z' }] })
         .mockResolvedValueOnce({ status: 200, flags: [] });
      renderExplain();
      expect(await screen.findByText(blocked)).toBeVisible();
      await screen.findByText('How the balance came about');

      fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
      expect(await screen.findByText(/Flag acknowledged/)).toBeVisible();
      // The fresh flags read has returned empty; the cached, issue-free explanation must not stand in for the fresh one.
      await waitFor(() => expect(screen.queryByLabelText('Checking integrity flags')).not.toBeInTheDocument());
      expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();

      explanation.resolve(explained([issue('open_draft', 'info', 'A statement draft is waiting', 0, {}, [])]));
      expect(await screen.findByRole('article', { name: 'A statement draft is waiting' })).toBeVisible();
      expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   });
});

test('a failed refresh withdraws the figure the parent was given, so it is not kept as the current balance', async () => {
   const onExplained = jest.fn();
   fetchAccountExplanation.mockResolvedValueOnce(explained([])).mockResolvedValueOnce({ status: 500, message: 'Unable to explain this account. Please retry.' });
   fetchIntegrityFlags.mockResolvedValueOnce({ status: 200, flags: [{ flagId: 70, customerId: 7, entityId: 1, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T08:00:00Z' }] })
      .mockResolvedValue({ status: 200, flags: [] });
   renderExplain({ explain: <CustomerProfileExplain profileData={profileData} entityId={null} onExplained={onExplained} /> });
   await screen.findByText('Billing is blocked by an open integrity flag');
   expect(onExplained).toHaveBeenLastCalledWith(expect.objectContaining({ customerId: 7, now: expect.objectContaining({ balance: 400 }) }));

   fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
   const dialog = await screen.findByRole('dialog');
   fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for the client' } });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
   expect(await screen.findByText('Unable to explain this account. Please retry.')).toBeVisible();
   expect(onExplained).toHaveBeenLastCalledWith(null);
});

describe('a waiting draft in another business', () => {
   const draftIssue = issue('open_draft', 'info', 'A statement draft is waiting', 0,
      { action: 'send_or_discard_draft', label: 'Send or discard the statement waiting for approval', route: '/invoices/drafts?customerId=7&entityId=2' },
      [{ kind: 'draft', id: 3 }], { entityId: 2, entityName: 'Second Firm', stage: 'unbilled', affectsNextStatement: true });

   test('Create invoices starts on the default business when nothing selects another', async () => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'Admin' } }}>
               <CreateInvoicesPicker />
            </context.Provider>
         </MemoryRouter>
      );
      await waitFor(() => expect(screen.getByTestId('create-business')).toHaveTextContent('1'));
   });

   test('the fix opens Create invoices on the draft\'s business, and the draft itself can be viewed', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([draftIssue]));
      renderExplain({ accessLevel: 'Manager' });
      const card = await screen.findByRole('article', { name: 'A statement draft is waiting' });
      expect(within(card).getByText(/select Second Firm and review draft #3 under Statements waiting for approval/)).toBeVisible();
      fireEvent.click(within(card).getByRole('button', { name: 'View draft #3 (PDF)' }));
      await waitFor(() => expect(openStatementDraftPdf).toHaveBeenCalledWith(9001, 90013, 3));
      fireEvent.click(within(card).getByRole('button', { name: 'Review the waiting draft' }));
      expect(sessionStorage.getItem(createInvoicesBusinessKey(9001))).toBe('2');
      await waitFor(() => expect(screen.getByTestId('create-business')).toHaveTextContent('2'));
   });

   test('an inactive draft business can be selected manually after Create invoices restores the active default', async () => {
      entitiesCall.mockResolvedValue({ entities: [entities[0], { ...entities[1], active: false }] });
      fetchAccountExplanation.mockResolvedValue(explained([draftIssue]));
      renderExplain();
      const card = await screen.findByRole('article');
      expect(within(card).getByText(/select Second Firm and review draft #3/)).toBeVisible();
      fireEvent.click(within(card).getByRole('button', { name: 'Review the waiting draft' }));
      await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('1'));
      expect(screen.getByRole('option', { name: 'Second Firm (inactive)' })).toBeEnabled();
      fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
      expect(screen.getByTestId('create-business')).toHaveTextContent('2');
   });

   test('resolveFix carries the draft, its client and its business', () => {
      expect(resolveFix(draftIssue)).toEqual(expect.objectContaining({ to: '/billing/create', draft: { id: 3, entityId: 2, customerId: 7 } }));
   });
});

test('when Explain fails, two same-code flags show their businesses and the chosen flag is the one acknowledged', async () => {
   fetchAccountExplanation.mockResolvedValue({ status: 500, message: 'Unable to explain this account. Please retry.' });
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [
      { flagId: 61, customerId: 7, entityId: 1, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T08:00:00Z' },
      { flagId: 62, customerId: 7, entityId: 2, code: 'three_view_drift', detail: {}, detectedAt: '2026-11-28T09:00:00Z' }
   ] });
   renderExplain({ accessLevel: 'Admin' });
   expect(await screen.findByText('Billing is blocked by 2 open integrity flags')).toBeVisible();
   const first = screen.getByRole('listitem', { name: /Business #1/ });
   const second = screen.getByRole('listitem', { name: /Business #2/ });
   expect(within(first).getByText('Business #1')).toBeVisible();
   expect(within(first).getByText(/flag #61/)).toBeVisible();
   expect(within(second).getByText('Business #2')).toBeVisible();
   expect(within(second).getByText(/flag #62/)).toBeVisible();

   fireEvent.click(within(second).getByRole('button', { name: 'Acknowledge' }));
   const dialog = await screen.findByRole('dialog');
   expect(dialog).toHaveTextContent('Create invoices, Account audit and AR show different balances in Business #2 (flag #62)');
   fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Checked the three screens for business 2' } });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Acknowledge' }));
   await waitFor(() => expect(acknowledgeIntegrityFlag).toHaveBeenCalledWith(9001, 90013, 62, 'Checked the three screens for business 2', 'local'));
   expect(acknowledgeIntegrityFlag).toHaveBeenCalledTimes(1);
});

describe('two statements on the same day', () => {
   const dedupe = refs => issue('duplicate_same_day_parent_invoices', 'money', 'Two statements were issued on the same day', 442.75,
      { action: 'delete_duplicate_statement', label: 'Review the same-day statements and delete the duplicate (admin only)', route: '/invoices?customerId=7&entityId=1' }, refs);

   test('with no refs the card still opens this client\'s Statements tab and describes only corrections that exist', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([dedupe([])]));
      renderExplain({ accessLevel: 'Admin' });
      const card = await screen.findByRole('article', { name: 'Two statements were issued on the same day' });
      expect(within(card).getByText(/Compare the carried balances, new charges and prior corrections on both statements before choosing a correction/)).toBeVisible();
      expect(within(card).queryByText(/is deleted from its own page/)).not.toBeInTheDocument();
      fireEvent.click(within(card).getByRole('button', { name: 'Review the same-day statements (admin only)' }));
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/statements\?entityId=1$/);
      // That destination is the client profile's real Statements tab.
      expect(fetchMenuOptions(jest.fn(), false, '/clients/7', false, true).map(tab => tab.route)).toContain('/clients/7/statements');
   });

   test.each([[], [{ kind: 'invoice', id: 11 }]].map(refs => [refs]))('links the matching same-day pair from the timeline with refs %j', async refs => {
      const statement = { entityId: 1, entityName: 'Main Firm', date: '2026-05-07', carriedIn: 500, newCharges: { lines: 0, amount: 0 },
         payments: [], writeOffs: [], credits: [], balanceAfter: 500 };
      fetchAccountExplanation.mockResolvedValue({ ...explained([dedupe(refs)]), timeline: [
         { ...statement, invoiceId: 11, number: 'INV-11' }, { ...statement, invoiceId: 12, number: 'INV-12' },
         { ...statement, entityId: 2, invoiceId: 13, number: 'INV-13' }, now
      ] });
      renderExplain();
      const card = await screen.findByRole('article');
      expect(within(card).getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/billing/invoices/11', '/billing/invoices/12']);
   });

   test('with no invoice ref and several same-day groups, links the candidates by date only in the affected business', async () => {
      const statement = (invoiceId, date, entityId = 1) => ({
         invoiceId, number: `INV-${invoiceId}`, date, entityId, carriedIn: 500, newCharges: { lines: 0, amount: 0 }, balanceAfter: 500
      });
      fetchAccountExplanation.mockResolvedValue({ ...explained([dedupe([])]), timeline: [
         statement(11, '2026-05-07'), statement(12, '2026-05-07'), statement(13, '2026-05-08'),
         statement(14, '2026-05-09'), statement(15, '2026-05-09'),
         statement(16, '2026-05-07', 2), statement(17, '2026-05-07', 2), now
      ] });
      renderExplain();
      const card = await screen.findByRole('article');
      expect(card).toHaveTextContent('Several statements could match this finding.');
      expect(within(card).getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')])).toEqual([
         ['Statement INV-11 (May 7, 2026)', '/billing/invoices/11'], ['Statement INV-12 (May 7, 2026)', '/billing/invoices/12'],
         ['Statement INV-14 (May 9, 2026)', '/billing/invoices/14'], ['Statement INV-15 (May 9, 2026)', '/billing/invoices/15']
      ]);
   });

   test('with refs, the statements are listed beside the button; a manager cannot use the admin-only fix', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([dedupe([{ kind: 'invoice', id: 11 }, { kind: 'invoice', id: 12 }])]));
      const view = renderExplain({ accessLevel: 'Admin' });
      const card = await screen.findByRole('article', { name: 'Two statements were issued on the same day' });
      const links = within(within(card).getByRole('list', { name: 'Records to fix' })).getAllByRole('link');
      expect(links.map(l => l.getAttribute('href'))).toEqual(['/billing/invoices/11', '/billing/invoices/12']);
      view.unmount();
      renderExplain({ accessLevel: 'Manager' });
      const managerCard = await screen.findByRole('article', { name: 'Two statements were issued on the same day' });
      expect(within(managerCard).getByRole('button', { name: 'Review the same-day statements (admin only)' })).toBeDisabled();
   });
});

test('a pending bill-day write-off with only write-off refs opens billing in the affected business', async () => {
   const pending = issue('billday_writeoff_double_credit', 'money', 'A bill-day write-off of $50.00 is already inside the latest statement', 50,
      { action: 'accountant_review', label: 'Check the next draft before sending (accountant)', route: '/invoices/corrections?customerId=7&entityId=2' },
      [{ kind: 'writeoff', id: 41 }], { stage: 'pending', affectsNextStatement: true, entityId: 2, entityName: 'Second Firm' });
   fetchAccountExplanation.mockResolvedValue(explained([pending]));
   renderExplain();
   const card = await screen.findByRole('article');
   expect(within(card).getByText(/select Second Firm and review this client’s next draft or billing preview/)).toBeVisible();
   fireEvent.click(within(card).getByRole('button', { name: pending.suggestedFix.label }));
   await waitFor(() => expect(screen.getByRole('combobox')).toHaveValue('2'));
});

test('unapplied payments: the client receipts button and each referenced payment are both reachable', async () => {
   const unlinked = issue('unlinked_payments', 'money', 'Payments are not applied to any statement', 150,
      { action: 'link_payments', label: 'Apply these payments to a statement', route: '/payments?customerId=7&entityId=1' },
      [{ kind: 'payment', id: 31 }, { kind: 'payment', id: 32 }]);
   fetchAccountExplanation.mockResolvedValue(explained([unlinked]));
   renderExplain({ accessLevel: 'Manager' });
   const card = await screen.findByRole('article', { name: 'Payments are not applied to any statement' });
   const links = within(within(card).getByRole('list', { name: 'Records to fix' })).getAllByRole('link');
   expect(links.map(l => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Payment #31', '/payments/receipts/legacy/31/view'],
      ['Payment #32', '/payments/receipts/legacy/32/view']
   ]);
   fireEvent.click(links[1]);
   expect(screen.getByTestId('where')).toHaveTextContent('/payments/receipts/legacy/32/view');
});

test('unapplied payments: the button opens this client\'s receipts in the business', async () => {
   const unlinked = issue('unlinked_payments', 'money', 'Payments are not applied to any statement', 150,
      { action: 'link_payments', label: 'Apply these payments to a statement', route: '/payments?customerId=7&entityId=1' },
      [{ kind: 'payment', id: 31 }, { kind: 'payment', id: 32 }]);
   fetchAccountExplanation.mockResolvedValue(explained([unlinked]));
   renderExplain({ accessLevel: 'Manager' });
   fireEvent.click(await screen.findByRole('button', { name: 'Apply these payments to a statement' }));
   expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/receipts\?entityId=1$/);
});

describe('lines that name a different tax year than their job', () => {
   const yearJob = (stage, id) => issue('wrong_year_job', stage === 'issued' ? 'record' : 'money', `1 ${stage === 'issued' ? 'billed' : 'unbilled'} line(s) name a different tax year than their job`, 60,
      { action: 'move_to_year_job', label: 'Move to the right year\'s job, or create it', route: `/billing-review?customerId=7&entityId=1&transactionIds=${id}` },
      [{ kind: 'transaction', id }], { stage });

   test('issued lines go to statement review; the line itself opens locked to its statement', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([yearJob('issued', 951)]));
      renderExplain({ accessLevel: 'Manager' });
      const card = await screen.findByRole('article', { name: /billed line\(s\) name a different tax year/ });
      expect(within(card).queryByRole('button', { name: /Move to the right year/ })).not.toBeInTheDocument();
      expect(within(card).getByText(/their job cannot be changed/)).toBeVisible();
      expect(within(card).getByText(/Void and rebill under Invoice corrections/)).toBeVisible();
      const line = within(within(card).getByRole('list', { name: 'Records to fix' })).getByRole('link', { name: 'Work line #951' });
      expect(line).toHaveAttribute('href', '/work/entries/7/951/edit');
      fireEvent.click(line);
      expect(screen.getByText(/Sent — locked · INV-12/)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Open invoice history' })).toBeVisible();
   });

   test('the statement review button opens this client\'s statements in the business', async () => {
      fetchAccountExplanation.mockResolvedValue(explained([yearJob('issued', 951)]));
      renderExplain({ accessLevel: 'Manager' });
      fireEvent.click(await screen.findByRole('button', { name: 'Review the statements these lines are on' }));
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/statements\?entityId=1$/);
   });

   test('unbilled lines keep the move-job fix on their edit page', () => {
      const plan = resolveFix(yearJob('unbilled', 952));
      expect(plan.label).toBe('Move to the right year\'s job, or create it');
      expect(plan.to).toBeNull();
      expect(plan.records).toEqual([expect.objectContaining({ to: '/work/entries/7/952/edit' })]);
      expect(plan.note).toMatch(/not billed yet/);
   });
});

describe('the now line when Create invoices could not be read (balanceSource audit)', () => {
   const fallback = over => ({ ...now, balanceSource: 'audit', preCreditBalance: null, balance: 437.5, auditBalance: 437.5, agrees: false, ...over });

   test('held credit is unavailable and the balance keeps the Account audit label', async () => {
      fetchAccountExplanation.mockResolvedValue({ ...explained([]), timeline: [fallback({ heldCredit: 0 })] });
      renderExplain({ accessLevel: 'Manager' });
      const line = await screen.findByText(/^Now:/);
      expect(line).toHaveTextContent(`Now: unbilled work $75.00 (1 line) for work through ${longDate(defaultWorkThrough())}, held credit unavailable, current balance $437.50 (Account audit’s figure).`);
      expect(line).toHaveTextContent('before any held credit');
      expect(line).not.toHaveTextContent('held credit $0.00');
      expect(line).not.toHaveTextContent('the figure Create invoices shows');
   });

   test('one unreadable business makes both rows use the audit balances before held credit', async () => {
      fetchAccountExplanation.mockResolvedValue({ ...explained([]), timeline: [fallback({ heldCredit: 20, byEntity: [
         { entityId: 1, entityName: 'Main Firm', balance: 300, auditBalance: 320 },
         { entityId: 2, entityName: 'Second Firm', balance: 117.5, auditBalance: 117.5 }
      ] })] });
      renderExplain();
      expect(await screen.findByText(/^Now:/)).toHaveTextContent('current balance $437.50');
      expect(screen.getByText('Account audit balance by business (before held credit)')).toBeVisible();
      expect(screen.getByText('Main Firm: $320.00')).toBeVisible();
      expect(screen.getByText('Second Firm: $117.50')).toBeVisible();
   });

   test('a partial held credit is called incomplete, never a confirmed amount', () => {
      const text = nowSentence(fallback({ heldCredit: 20 }), '2026-10-15');
      expect(text).toContain('for work through Oct 15, 2026');
      expect(text).toMatch(/held credit incomplete \(at least \$20\.00 was found in the businesses Create invoices could read\)/);
      expect(text).not.toMatch(/held credit \$20\.00/);
      expect(text).toMatch(/Account audit’s figure/);
   });
});
