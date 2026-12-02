import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { context } from '../../../../App';
import EditTransaction from './EditTransaction';
import { putEditTransaction } from '../../../../Services/ApiCalls/PutCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchSingleTransaction: jest.fn() }));
jest.mock('../../../../Components/BillingEntities/ReclassifyWork', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/RetainerSelection', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/TimeOptions', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/ChargeOptions', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/InitialSelectionOptions', () => ({ selectedItems, setSelectedItems }) => (
   <>
      <button onClick={() => setSelectedItems({ ...selectedItems, detailedJobDescription: 'Changed after save' })}>Edit notes</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, detailedJobDescription: 'Original notes' })}>Undo notes</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, isTransactionBillable: !selectedItems.isTransactionBillable })}>Toggle billable</button>
      <span>{selectedItems.isTransactionBillable ? 'Form says billable' : 'Form says not billable'}</span>
   </>
));

const data = {
   customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 10 }] } },
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 1 }] } },
   accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 20 }] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 30 }] } },
   accountRetainersList: { activeRetainerData: { activeRetainers: [] } }
};
const row = { transaction_id: 40, billing_entity_id: 2, customer_id: 10, customer_job_id: 20, general_work_description_id: 30, logged_for_user_id: 1, retainer_id: null, transaction_type: 'Time', quantity: 1, unit_cost: 100, transaction_date: '2026-11-02', is_transaction_billable: true, is_excess_to_subscription: false, detailed_work_description: 'Original notes' };
// The server returns the complete persisted row; "Bill anyway" re-sends it.
const blockedUpdate = {
   status: 200,
   message: 'Transaction updated.',
   billableBlockedBy: [{ kind: 'job_category', id: 3, label: 'Admin' }],
   changed: { transactions: [{ ...row, is_transaction_billable: false }] }
};

const mount = role =>
   render(
      <MemoryRouter initialEntries={['/work/entries/10/40/edit']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: role } }}>
            <Routes>
               <Route path='/work/entries/:customerId/:recordId/:action' element={<EditTransaction customerData={data} setCustomerData={jest.fn()} transactionData={row} />} />
               <Route path='/work/entries' element={<div>Work entries list</div>} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );

test('a blocked edit stays on the form with the saved billable state; Bill anyway waits for unsaved edits and bills the saved version once', async () => {
   putEditTransaction.mockResolvedValueOnce(blockedUpdate).mockResolvedValueOnce({ status: 200, message: 'Transaction updated.', changed: { transactions: [{ transaction_id: 40, is_transaction_billable: true }] } });
   mount('admin');
   expect(screen.getByText('Form says billable')).toBeInTheDocument();
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));

   expect(screen.queryByText('Work entries list')).not.toBeInTheDocument();
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeVisible();
   expect(screen.getByText('Form says not billable')).toBeInTheDocument();
   const billAnyway = screen.getByRole('button', { name: 'Bill anyway…' });
   expect(billAnyway).toBeEnabled();

   fireEvent.click(screen.getByText('Edit notes'));
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeDisabled();
   expect(screen.getByText(/You have unsaved changes/)).toBeVisible();

   fireEvent.click(screen.getByText('Undo notes'));
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();

   fireEvent.click(screen.getByRole('button', { name: 'Bill anyway…' }));
   const dialog = screen.getByRole('dialog', { name: 'Bill this line anyway' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: 'Client approved' } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Bill anyway' })));

   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(
      expect.objectContaining({ transactionID: 40, entityId: 2, detailedJobDescription: 'Original notes', isTransactionBillable: true, billableOverrideReason: 'Client approved' }),
      9001,
      90013
   );
   expect(putEditTransaction.mock.calls[0][0].billableOverrideReason).toBeUndefined();
   expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
   expect(screen.getByText('Form says billable')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
});

test('notes edited while a blocked save is pending are kept, and Bill anyway waits for them', async () => {
   putEditTransaction.mockReset();
   let resolvePut;
   putEditTransaction
      .mockImplementationOnce(() => new Promise(resolve => { resolvePut = resolve; }))
      .mockResolvedValueOnce({ status: 200, message: 'Transaction updated.', changed: { transactions: [{ transaction_id: 40, is_transaction_billable: true }] } });
   mount('admin');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(putEditTransaction).toHaveBeenCalledTimes(1);
   expect(putEditTransaction.mock.calls[0][0].detailedJobDescription).toBe('Original notes');

   // The admin keeps typing while the save is in flight.
   fireEvent.click(screen.getByText('Edit notes'));
   await act(async () => resolvePut(blockedUpdate));

   expect(screen.getByText('Not billable: job category “Admin”.')).toBeVisible();
   expect(screen.getByText('Form says not billable')).toBeInTheDocument();
   // The newer notes survived the response, so the form is dirty relative to the saved version.
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeDisabled();
   expect(screen.getByText(/You have unsaved changes/)).toBeVisible();

   // Reverting to what was saved makes Bill anyway available, and it bills the saved version.
   fireEvent.click(screen.getByText('Undo notes'));
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
   fireEvent.click(screen.getByRole('button', { name: 'Bill anyway…' }));
   const dialog = screen.getByRole('dialog', { name: 'Bill this line anyway' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: 'Client approved' } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Bill anyway' })));
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(
      expect.objectContaining({ transactionID: 40, detailedJobDescription: 'Original notes', isTransactionBillable: true, billableOverrideReason: 'Client approved' }),
      9001,
      90013
   );
});

test('a resubmit and Bill anyway never overlap: each disables the other while its PUT is pending', async () => {
   putEditTransaction.mockReset();
   let resolveResubmit;
   let resolveOverride;
   putEditTransaction
      .mockResolvedValueOnce(blockedUpdate)
      .mockImplementationOnce(() => new Promise(resolve => { resolveResubmit = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { resolveOverride = resolve; }));
   mount('admin');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();

   // An ordinary resubmit of the clean, blocked line is pending: Bill anyway waits.
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction.mock.calls[1][0].billableOverrideReason).toBeUndefined();
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeDisabled();
   expect(screen.getByText(/Bill anyway is available once the save finishes/)).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Bill anyway…' }));
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

   await act(async () => resolveResubmit(blockedUpdate));
   const billAnyway = screen.getByRole('button', { name: 'Bill anyway…' });
   expect(billAnyway).toBeEnabled();

   // The override is pending: Save time entry waits.
   fireEvent.click(billAnyway);
   const dialog = screen.getByRole('dialog', { name: 'Bill this line anyway' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: 'Client approved' } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Bill anyway' })));
   expect(putEditTransaction).toHaveBeenCalledTimes(3);
   expect(putEditTransaction.mock.calls[2][0]).toEqual(expect.objectContaining({ transactionID: 40, isTransactionBillable: true, billableOverrideReason: 'Client approved' }));
   const submit = screen.getByRole('button', { name: 'Save time entry', exact: true, hidden: true });
   expect(submit).toBeDisabled();
   fireEvent.click(submit);
   expect(putEditTransaction).toHaveBeenCalledTimes(3);

   await act(async () => resolveOverride({ status: 200, message: 'Transaction updated.', changed: { transactions: [{ transaction_id: 40, is_transaction_billable: true }] } }));
   expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Save time entry', exact: true })).toBeEnabled();
   expect(putEditTransaction).toHaveBeenCalledTimes(3);
});

test('a blocked edit and its override update only the lists the server returned; unrelated workspace jobs survive', async () => {
   putEditTransaction.mockReset();
   putEditTransaction
      .mockResolvedValueOnce(blockedUpdate)
      .mockResolvedValueOnce({ status: 200, message: 'Transaction updated.', changed: { transactions: [{ transaction_id: 40, is_transaction_billable: true }] } });
   function Workspace() {
      const [workspace, setWorkspace] = React.useState({
         ...data,
         accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 20 }, { customer_job_id: 99 }] } }
      });
      // Like RecordPage: the form gets a copy whose job list is scoped to this record.
      const recordData = { ...workspace, accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 20 }] } } };
      return (
         <>
            <span data-testid='workspace-jobs'>{workspace.accountJobsList.activeJobData.activeJobs.map(j => j.customer_job_id).join(',')}</span>
            <EditTransaction customerData={recordData} setCustomerData={setWorkspace} transactionData={row} />
         </>
      );
   }
   render(
      <MemoryRouter initialEntries={['/work/entries/10/40/edit']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
            <Routes>
               <Route path='/work/entries/:customerId/:recordId/:action' element={<Workspace />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeVisible();
   expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('20,99');

   fireEvent.click(screen.getByRole('button', { name: 'Bill anyway…' }));
   const dialog = screen.getByRole('dialog', { name: 'Bill this line anyway' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for billing anyway/), { target: { value: 'Client approved' } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Bill anyway' })));
   expect(screen.getByText('Billed anyway. This line is now billable.')).toBeVisible();
   expect(screen.getByTestId('workspace-jobs')).toHaveTextContent('20,99');
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
});

const refusal = { message: 'Not saved.', billableBlockedBy: [{ kind: 'job', id: 9, label: 'Pro bono audit' }] };

test.each([
   ['thrown', () => putEditTransaction.mockRejectedValueOnce({ response: { status: 409, data: refusal } })],
   ['returned', () => putEditTransaction.mockResolvedValueOnce({ status: 409, ...refusal })]
])('a %s rejected edit names the job and offers no Bill anyway', async (_, reject) => {
   putEditTransaction.mockReset();
   reject();
   mount('admin');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(screen.queryByText('Work entries list')).not.toBeInTheDocument();
   expect(screen.getByText('Not saved.')).toBeVisible();
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.queryByText('The line was saved as not billable.')).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
});

test.each([
   ['no changed object', {}],
   ['an empty transaction list', { changed: { transactions: [] } }]
])('a successful edit blocked by a job, with %s, unchecks Billable and keeps edits made while saving', async (_, extra) => {
   putEditTransaction.mockReset();
   let resolvePut;
   putEditTransaction
      .mockImplementationOnce(() => new Promise(resolve => { resolvePut = resolve; }))
      .mockResolvedValueOnce({ status: 409, ...refusal });
   mount('admin');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   fireEvent.click(screen.getByText('Edit notes'));
   expect(screen.getByText('Form says billable')).toBeInTheDocument();

   await act(async () => resolvePut({ status: 200, message: 'Transaction updated.', billableBlockedBy: refusal.billableBlockedBy, ...extra }));
   expect(screen.queryByText('Work entries list')).not.toBeInTheDocument();
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.getByText('Form says not billable')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();

   // The next save carries the newer notes and the reconciled billable state.
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(putEditTransaction.mock.calls[1][0]).toEqual(expect.objectContaining({ detailedJobDescription: 'Changed after save', isTransactionBillable: false }));
});

test.each([
   ['no transaction row', { changed: { transactions: [] } }],
   ['the saved row', { changed: blockedUpdate.changed }]
])('Billable toggled twice while a blocked save with %s is pending keeps the latest choice', async (_, extra) => {
   putEditTransaction.mockReset();
   let resolvePut;
   putEditTransaction.mockImplementationOnce(() => new Promise(resolve => { resolvePut = resolve; }));
   mount('admin');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));

   fireEvent.click(screen.getByText('Toggle billable'));
   expect(screen.getByText('Form says not billable')).toBeInTheDocument();
   fireEvent.click(screen.getByText('Toggle billable'));
   expect(screen.getByText('Form says billable')).toBeInTheDocument();

   await act(async () => resolvePut({ status: 200, message: 'Transaction updated.', billableBlockedBy: refusal.billableBlockedBy, ...extra }));
   expect(screen.getByText(/Pro bono audit/)).toBeVisible();
   expect(screen.getByText('Form says billable')).toBeInTheDocument();
});

test('an edit that was not blocked keeps the existing save-and-return behavior', async () => {
   putEditTransaction.mockResolvedValueOnce({ status: 200, message: 'Transaction updated.', changed: { transactions: [{ transaction_id: 40, is_transaction_billable: true }] } });
   mount('admin');
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry', exact: true })));
   expect(screen.getByText('Work entries list')).toBeInTheDocument();
});
