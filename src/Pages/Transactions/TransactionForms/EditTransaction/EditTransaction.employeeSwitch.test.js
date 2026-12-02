import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import EditTransaction from './EditTransaction';
import { putEditTransaction } from '../../../../Services/ApiCalls/PutCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn() }));
jest.mock('../../../../Components/BillingEntities/ReclassifyWork', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/RetainerSelection', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/InitialSelectionOptions', () => ({ selectedItems, setSelectedItems }) => (
   <>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 1, billing_rate: 150 } })}>Switch to employee A</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 2, billing_rate: 200 } })}>Switch to employee B</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 3 } })}>Switch to unrated employee</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 4, billing_rate: 100 } })}>Switch to employee C</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: null })}>Clear employee</button>
   </>
));

const data = {
   customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 10 }] } },
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 1, billing_rate: 150 }, { user_id: 2, billing_rate: 200 }] } },
   accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 20 }] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 30, general_work_description: 'Tax' }] } },
   accountRetainersList: { activeRetainerData: { activeRetainers: [] } }
};
// A saved 0.25 h line for employee A (1).
const row = { transaction_id: 40, billing_entity_id: 2, customer_id: 10, customer_job_id: 20, general_work_description_id: 30, logged_for_user_id: 1, transaction_type: 'Time', quantity: 0.25, unit_cost: 100, total_transaction: '25.00', actual_duration_minutes: '15.0000', transaction_date: '2026-11-02', is_transaction_billable: true };

beforeEach(() => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 2, billing_increment_minutes: 5 }] });
   putEditTransaction.mockResolvedValue({ status: 409, message: 'Stale edit' });
});

const mount = () =>
   act(async () => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
               <EditTransaction customerData={data} setCustomerData={jest.fn()} transactionData={row} />
            </context.Provider>
         </MemoryRouter>
      );
   });
const submit = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry' })));
const reasonField = () => screen.queryByLabelText(/Reason for employee change/);

// Hours typed while an unrated employee was selected used to be dropped from
// the draft: the box kept 0.50 but the PUT sent the saved 0.25 h for 50.00.
test('hours typed for an unrated employee are repriced when a rated employee is chosen', async () => {
   await mount();
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch to unrated employee'));
   fireEvent.change(reasonField(), { target: { value: 'Reassigned' } });
   fireEvent.change(screen.getByLabelText('Time (hours)'), { target: { value: '0.50' } });
   await submit();
   expect(putEditTransaction).not.toHaveBeenCalled();

   fireEvent.click(screen.getByText('Switch to employee B'));
   fireEvent.change(reasonField(), { target: { value: 'Reassigned to B' } });
   expect(screen.getByLabelText('Time (hours)')).toHaveValue(0.5);
   expect(screen.getByLabelText(/Minutes \(quick choice\)/)).toHaveTextContent('30 min (0.5 h)');
   expect(screen.getByText(/Total:\s*\$100\.00/)).toBeInTheDocument();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ loggedForUserID: 2, minutes: 30, quantity: 0.5, unitCost: 200, totalTransaction: '100.00', costChangeReason: 'Reassigned to B' }), 9001, 90013);
});

// After a rule-blocked save moved the line A to B, switching back to A was
// compared with the originally loaded A: no reason field and no reason check.
const blockedAtoB = {
   status: 200,
   message: 'Transaction updated.',
   billableBlockedBy: [{ kind: 'job_category', id: 3, label: 'Admin' }],
   changed: { transactions: [{ ...row, logged_for_user_id: 2, unit_cost: 200, total_transaction: '50.00', is_transaction_billable: false }] }
};
const billAnyway = () => screen.getByRole('button', { name: 'Bill anyway…' });

test('after a rule-blocked A-to-B save, switching back to A asks for a fresh reason', async () => {
   putEditTransaction.mockResolvedValue(blockedAtoB);
   await mount();
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch to employee B'));
   fireEvent.change(reasonField(), { target: { value: 'Moved to B' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeInTheDocument();
   expect(reasonField()).not.toBeInTheDocument();
   expect(billAnyway()).toBeEnabled();

   // A cleared employee has no reason to give (its keystrokes had no employee).
   fireEvent.click(screen.getByText('Clear employee'));
   expect(reasonField()).not.toBeInTheDocument();

   fireEvent.click(screen.getByText('Switch to employee A'));
   expect(reasonField()).toBeInTheDocument();
   expect(reasonField()).toHaveValue('');
   expect(billAnyway()).toBeDisabled();

   // Undoing the switch restores the saved version (and its saved reason):
   // "Bill anyway" is available again without another PUT.
   fireEvent.click(screen.getByText('Switch to employee B'));
   expect(reasonField()).not.toBeInTheDocument();
   expect(billAnyway()).toBeEnabled();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);

   // A reason typed for C does not carry over to the move back to A.
   fireEvent.click(screen.getByText('Switch to employee C'));
   fireEvent.change(reasonField(), { target: { value: 'Moved to C' } });
   fireEvent.click(screen.getByText('Switch to employee A'));
   expect(reasonField()).toHaveValue('');
   await submit();
   expect(screen.getByText('Enter a reason for changing the employee.')).toBeInTheDocument();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);

   fireEvent.change(reasonField(), { target: { value: 'Back to A' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 1, costChangeReason: 'Back to A' }), 9001, 90013);
});

// A rule-blocked A-to-B save whose response carried no saved row returned
// early: the saved employee stayed A, so switching back to A asked for no
// reason and the next PUT went out with an empty one.
test('after a rule-blocked A-to-B save with no row in the response, switching back to A asks for a fresh reason', async () => {
   putEditTransaction.mockResolvedValue({ ...blockedAtoB, changed: { transactions: [] } });
   await mount();
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch to employee B'));
   fireEvent.change(reasonField(), { target: { value: 'Moved to B' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeInTheDocument();
   // B is now the saved employee: no reason to give while it stays selected.
   expect(reasonField()).not.toBeInTheDocument();

   fireEvent.click(screen.getByText('Switch to employee A'));
   expect(reasonField()).toBeInTheDocument();
   expect(reasonField()).toHaveValue('');
   await submit();
   expect(screen.getByText('Enter a reason for changing the employee.')).toBeInTheDocument();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);

   fireEvent.change(reasonField(), { target: { value: 'Back to A' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 1, costChangeReason: 'Back to A' }), 9001, 90013);
});

// Selecting C while the A-to-B PUT was pending kept "Moved to B" as the reason,
// and it passed validation for the following B-to-C PUT. C's rate (100) equals
// the draft rate at submit, so the response used to replace it with B's 200.
// Back on B with untouched hours, the draft still held A's rate (100): the
// preview and the PUT priced 0.25 h at 25.00 instead of B's saved 50.00.
test('a reassignment made while a blocked A-to-B save is pending needs its own reason', async () => {
   let resolvePut;
   putEditTransaction.mockImplementationOnce(() => new Promise(resolve => { resolvePut = resolve; }));
   await mount();
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch to employee B'));
   fireEvent.change(reasonField(), { target: { value: 'Moved to B' } });
   act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save time entry' })); });
   expect(putEditTransaction).toHaveBeenCalledTimes(1);

   fireEvent.click(screen.getByText('Switch to employee C'));
   await act(async () => { resolvePut(blockedAtoB); });
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeInTheDocument();
   expect(reasonField()).toHaveValue('');

   // Return to the saved employee B with untouched hours: B's saved rate and total.
   putEditTransaction.mockResolvedValue({ status: 409, message: 'Stale edit' });
   fireEvent.click(screen.getByText('Switch to employee B'));
   expect(reasonField()).not.toBeInTheDocument();
   expect(screen.getByText('Value: $50.00 (not billed)')).toBeInTheDocument();
   expect(billAnyway()).toBeEnabled();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 2, quantity: 0.25, unitCost: 200, totalTransaction: '50.00' }), 9001, 90013);

   fireEvent.click(screen.getByText('Switch to employee C'));
   fireEvent.change(screen.getByLabelText('Time (hours)'), { target: { value: '0.50' } });
   expect(reasonField()).toHaveValue('');
   expect(screen.getByText('Value: $50.00 (not billed)')).toBeInTheDocument();

   await submit();
   expect(screen.getByText('Enter a reason for changing the employee.')).toBeInTheDocument();
   expect(putEditTransaction).toHaveBeenCalledTimes(2);

   fireEvent.change(reasonField(), { target: { value: 'Moved to C' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(3);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 4, minutes: 30, quantity: 0.5, unitCost: 100, totalTransaction: '50.00', costChangeReason: 'Moved to C' }), 9001, 90013);
});

// C's hours are entered BEFORE the pending A-to-B response arrives. The draft
// rate then equals the rate at submit (both 100), so only the employee check
// keeps the response from replacing C's rate with B's 200 (100.00 billed).
test('hours entered for C while a blocked A-to-B save is pending keep C’s rate after the response', async () => {
   let resolvePut;
   putEditTransaction.mockImplementationOnce(() => new Promise(resolve => { resolvePut = resolve; }));
   await mount();
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch to employee B'));
   fireEvent.change(reasonField(), { target: { value: 'Moved to B' } });
   act(() => { fireEvent.click(screen.getByRole('button', { name: 'Save time entry' })); });
   expect(putEditTransaction).toHaveBeenCalledTimes(1);

   fireEvent.click(screen.getByText('Switch to employee C'));
   fireEvent.change(screen.getByLabelText('Time (hours)'), { target: { value: '0.50' } });
   expect(screen.getByText(/Total:\s*\$50\.00/)).toBeInTheDocument();

   await act(async () => { resolvePut(blockedAtoB); });
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeInTheDocument();
   expect(screen.getByLabelText('Time (hours)')).toHaveValue(0.5);
   expect(screen.getByText('Value: $50.00 (not billed)')).toBeInTheDocument();
   expect(reasonField()).toHaveValue('');

   await submit();
   expect(screen.getByText('Enter a reason for changing the employee.')).toBeInTheDocument();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);

   fireEvent.change(reasonField(), { target: { value: 'Moved to C' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 4, minutes: 30, quantity: 0.5, unitCost: 100, totalTransaction: '50.00', costChangeReason: 'Moved to C' }), 9001, 90013);
});
