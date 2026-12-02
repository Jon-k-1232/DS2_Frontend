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
      <button onClick={() => setSelectedItems({ ...selectedItems, detailedJobDescription: 'Changed notes' })}>Edit notes</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 2, billing_rate: 200 } })}>Switch employee</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 3 } })}>Switch to unrated employee</button>
      <button onClick={() => setSelectedItems({ ...selectedItems, selectedTeamMember: { user_id: 4, billing_rate: 0 } })}>Switch to zero-rate employee</button>
   </>
));

const data = {
   customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 10 }] } },
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 1, billing_rate: 150 }, { user_id: 2, billing_rate: 200 }] } },
   accountJobsList: { activeJobData: { activeJobs: [{ customer_job_id: 20 }] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 30, general_work_description: 'Tax' }] } },
   accountRetainersList: { activeRetainerData: { activeRetainers: [] } }
};
const row = { transaction_id: 40, billing_entity_id: 2, customer_id: 10, customer_job_id: 20, general_work_description_id: 30, logged_for_user_id: 1, transaction_type: 'Time', quantity: 0.3, unit_cost: 100, transaction_date: '2026-11-02', is_transaction_billable: true };
const fiveMinutes = { entities: [{ billing_entity_id: 2, billing_increment_minutes: 5 }] };

// A refusal keeps the form open.
beforeEach(() => putEditTransaction.mockResolvedValue({ status: 409, message: 'Stale edit' }));

const mount = (record = row, accessLevel) =>
   act(async () => {
      render(
         <MemoryRouter>
            <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel } }}>
               <EditTransaction customerData={data} setCustomerData={jest.fn()} transactionData={record} />
            </context.Provider>
         </MemoryRouter>
      );
   });
const submit = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save time entry' })));
const typeHours = value => fireEvent.change(screen.getByLabelText('Time (hours)'), { target: { value } });

test.each([
   ['still loading', () => new Promise(() => {})],
   ['unavailable', () => Promise.reject(new Error('Businesses unavailable'))]
])('an unrelated edit to a saved line saves its hours while the increment is %s', async (_name, lookup) => {
   entitiesCall.mockImplementation(lookup);
   await mount();
   fireEvent.click(screen.getByText('Edit notes'));
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 0.3, unitCost: 100, totalTransaction: '30.00', detailedJobDescription: 'Changed notes' }), 9001, 90013);
});

// The saved rate (100) differs from the employee's current one (150).
test('changing the hours and putting them back saves the historical hours, rate and total, with no duration', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount({ ...row, total_transaction: '28.50' });
   typeHours('0.5');
   expect(screen.getByText(/Total:\s*\$75\.00/)).toBeInTheDocument();
   typeHours('0.3');
   expect(screen.getByText(/Total:\s*\$28\.50/)).toBeInTheDocument();
   expect(screen.getByLabelText('Time (hours)')).toHaveValue(0.3);
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 0.3, unitCost: 100, totalTransaction: '28.50', minutes: null }), 9001, 90013);
});

test('a note-only edit keeps a saved total that differs from hours times rate', async () => {
   await mount({ ...row, total_transaction: '28.50' });
   expect(screen.getByText(/Total:\s*\$28\.50/)).toBeInTheDocument();
   fireEvent.click(screen.getByText('Edit notes'));
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 0.3, unitCost: 100, totalTransaction: '28.50', minutes: null, detailedJobDescription: 'Changed notes' }), 9001, 90013);
});

test('a saved 0.50 h line opens with its 30 min quick choice and saves the same hours until edited', async () => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 2, billing_increment_minutes: 6 }] });
   await mount({ ...row, quantity: 0.5, total_transaction: '50.00' });
   expect(screen.getByLabelText(/Minutes \(quick choice\)/)).toHaveTextContent('30 min (0.5 h)');
   expect(screen.getByLabelText('Time (hours)')).toHaveValue(0.5);
   fireEvent.click(screen.getByText('Edit notes'));
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 0.5, unitCost: 100, totalTransaction: '50.00', minutes: null }), 9001, 90013);
});

test('an entry that is not billable shows its value as not billed', async () => {
   await mount({ ...row, is_transaction_billable: false, total_transaction: '28.50' });
   expect(screen.getByText('Value: $28.50 (not billed)')).toBeInTheDocument();
   expect(screen.queryByText(/^Total:/)).not.toBeInTheDocument();
});

test('cleared hours stay cleared and are not saved', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount();
   typeHours('');
   expect(screen.getByLabelText('Time (hours)')).toHaveValue(null);
   await submit();
   expect(screen.getByText('Enter a positive time duration.')).toBeInTheDocument();
   expect(putEditTransaction).not.toHaveBeenCalled();
});

test('changed time waits for a delayed lookup, then saves five-minute hours', async () => {
   const pending = [];
   entitiesCall.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
   await mount();
   typeHours('0.1167');
   await submit();
   expect(screen.getByText(/billing increment is still loading/)).toBeInTheDocument();
   expect(putEditTransaction).not.toHaveBeenCalled();

   await act(async () => pending.forEach(resolve => resolve(fiveMinutes)));
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: 7.002, quantity: 0.1667, totalTransaction: '25.01' }), 9001, 90013);
});

test('changed time is refused after a failed lookup and saved after Retry', async () => {
   entitiesCall.mockRejectedValue(new Error('Businesses unavailable'));
   await mount();
   typeHours('0.1167');
   await submit();
   expect(screen.getByText(/not saved because.*Businesses unavailable/)).toBeInTheDocument();
   expect(putEditTransaction).not.toHaveBeenCalled();

   entitiesCall.mockResolvedValue(fiveMinutes);
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry' })));
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: 7.002, quantity: 0.1667 }), 9001, 90013);
});

// 0.09 h is 5.4 minutes, billed as 10 minutes at a five-minute business.
test('typed 0.09 hours submit 5.4 actual minutes billed as 0.1667 h', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount();
   await screen.findByText(/5-minute increments/);
   typeHours('0.09');
   expect(screen.getByText(/Total:\s*\$25\.01/)).toBeInTheDocument();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: 5.4, quantity: 0.1667, unitCost: 150, totalTransaction: '25.01' }), 9001, 90013);
});

describe('a saved 7-minute line billed as 0.1667 h with a hand-adjusted total', () => {
   const sevenMinutes = { ...row, quantity: 0.1667, unit_cost: 150, total_transaction: '20.00', actual_duration_minutes: '7.0000' };
   const mountLoaded = async () => {
      entitiesCall.mockResolvedValue(fiveMinutes);
      await mount(sevenMinutes);
      await screen.findByText(/5-minute increments/);
   };
   const chooseMinutes = async name => {
      fireEvent.mouseDown(screen.getByLabelText(/Minutes \(quick choice\)/));
      await act(async () => fireEvent.click(screen.getByRole('option', { name })));
   };

   // The baseline used to be rebuilt from the billed hours (10 minutes), so
   // choosing 10 minutes counted as a revert and sent minutes: null.
   test('choosing 10 minutes is a correction: it sends the minutes and prices the billed hours', async () => {
      await mountLoaded();
      await chooseMinutes('10 min (0.1667 h)');
      expect(screen.getByText(/Total:\s*\$25\.01/)).toBeInTheDocument();
      await submit();
      expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: 10, quantity: 0.1667, unitCost: 150, totalTransaction: '25.01' }), 9001, 90013);
   });

   test('putting the saved 7 minutes back is a revert: the saved total stands and no minutes are sent', async () => {
      await mountLoaded();
      await chooseMinutes('15 min (0.25 h)');
      expect(screen.getByText(/Total:\s*\$37\.50/)).toBeInTheDocument();
      typeHours(String(7 / 60));
      expect(screen.getByText(/Total:\s*\$20\.00/)).toBeInTheDocument();
      await submit();
      expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: null, quantity: 0.1667, unitCost: 150, totalTransaction: '20.00' }), 9001, 90013);
   });

   // 8 minutes bill the same 0.1667 h at the same rate, but the duration changed,
   // so the hand-adjusted 20.00 must give way to 0.1667 h x 150 = 25.01.
   test('changing 7 minutes to 8 within the same increment reprices the total', async () => {
      await mountLoaded();
      expect(screen.getByText(/Total:\s*\$20\.00/)).toBeInTheDocument();
      typeHours(String(8 / 60));
      expect(screen.getByText(/Total:\s*\$25\.01/)).toBeInTheDocument();
      await submit();
      expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: 8, quantity: 0.1667, unitCost: 150, totalTransaction: '25.01' }), 9001, 90013);
   });

   test('a note-only edit keeps the saved total and sends no minutes', async () => {
      await mountLoaded();
      fireEvent.click(screen.getByText('Edit notes'));
      await submit();
      expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: null, quantity: 0.1667, unitCost: 150, totalTransaction: '20.00', detailedJobDescription: 'Changed notes' }), 9001, 90013);
   });
});

// The box opened at the billed 0.25 h, so typing 0.25 fired no change and the
// save kept 12 actual minutes and the hand-adjusted total.
test('a saved 12-minute line billed as 0.25 h opens at 0.20, and entering 0.25 saves 15 minutes repriced', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount({ ...row, quantity: 0.25, unit_cost: 150, total_transaction: '30.00', actual_duration_minutes: '12.0000' });
   await screen.findByText(/5-minute increments/);
   expect(screen.getByLabelText('Time (hours)')).toHaveValue(0.2);
   expect(screen.getByText(/Total:\s*\$30\.00/)).toBeInTheDocument();
   typeHours('0.25');
   expect(screen.getByText(/Total:\s*\$37\.50/)).toBeInTheDocument();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ minutes: 15, quantity: 0.25, unitCost: 150, totalTransaction: '37.50' }), 9001, 90013);
});

// Putting the saved 15 minutes back used to restore employee 1's saved rate
// (100) and adjusted total (20.00) although employee 2 (rate 200) was chosen.
test('with another employee, putting the saved duration back keeps the new employee rate and total', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount({ ...row, quantity: 0.25, unit_cost: 100, total_transaction: '20.00', actual_duration_minutes: '15.0000' });
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch employee'));
   fireEvent.change(screen.getByLabelText(/Reason for employee change/), { target: { value: 'Reassigned' } });
   typeHours('0.5');
   expect(screen.getByText(/Total:\s*\$100\.00/)).toBeInTheDocument();
   typeHours('0.25');
   expect(screen.getByText(/Total:\s*\$50\.00/)).toBeInTheDocument();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ loggedForUserID: 2, minutes: 15, quantity: 0.25, unitCost: 200, totalTransaction: '50.00', costChangeReason: 'Reassigned' }), 9001, 90013);
});

// With the duration untouched, an employee switch used to save employee 2 at
// employee 1's saved rate (100) and adjusted total (20.00).
test('switching employee without touching the hours keeps the saved hours at the new employee rate and total', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount({ ...row, quantity: 0.25, unit_cost: 100, total_transaction: '20.00', actual_duration_minutes: '15.0000' });
   await screen.findByText(/5-minute increments/);
   expect(screen.getByText(/Total:\s*\$20\.00/)).toBeInTheDocument();
   fireEvent.click(screen.getByText('Switch employee'));
   fireEvent.change(screen.getByLabelText(/Reason for employee change/), { target: { value: 'Reassigned' } });
   expect(screen.getByText(/Total:\s*\$50\.00/)).toBeInTheDocument();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ loggedForUserID: 2, minutes: null, quantity: 0.25, unitCost: 200, totalTransaction: '50.00', costChangeReason: 'Reassigned' }), 9001, 90013);
});

// A rule-blocked save only moved the billable flag into the draft, which kept
// employee 1's rate (100): the preview showed 25.00 for the saved 50.00, Bill
// anyway reported unsaved changes and a second Submit sent the stale rate.
test('a rule-blocked save after an employee switch keeps the saved rate in the preview, Bill anyway and a second PUT', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   const saved = { ...row, quantity: 0.25, unit_cost: 100, total_transaction: '20.00', actual_duration_minutes: '15.0000' };
   putEditTransaction.mockResolvedValue({
      status: 200,
      message: 'Transaction updated.',
      billableBlockedBy: [{ kind: 'job_category', id: 3, label: 'Admin' }],
      changed: { transactions: [{ ...saved, logged_for_user_id: 2, unit_cost: 200, total_transaction: '50.00', is_transaction_billable: false }] }
   });
   await mount(saved, 'admin');
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch employee'));
   fireEvent.change(screen.getByLabelText(/Reason for employee change/), { target: { value: 'Reassigned' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(1);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 2, quantity: 0.25, unitCost: 200, totalTransaction: '50.00' }), 9001, 90013);
   expect(screen.getByText('Not billable: job category “Admin”.')).toBeInTheDocument();
   expect(screen.getByText('Value: $50.00 (not billed)')).toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeEnabled();
   expect(screen.queryByText(/You have unsaved changes/)).not.toBeInTheDocument();
   await submit();
   expect(putEditTransaction).toHaveBeenCalledTimes(2);
   expect(putEditTransaction).toHaveBeenLastCalledWith(expect.objectContaining({ loggedForUserID: 2, minutes: null, quantity: 0.25, unitCost: 200, totalTransaction: '50.00', costChangeReason: 'Reassigned' }), 9001, 90013);
});

// The saved employee's rate (100) used to be sent under employee 3's ID.
test('switching to an employee with no billing rate is refused before the PUT; a zero rate is accepted', async () => {
   entitiesCall.mockResolvedValue(fiveMinutes);
   await mount({ ...row, quantity: 0.25, unit_cost: 100, total_transaction: '20.00', actual_duration_minutes: '15.0000' });
   await screen.findByText(/5-minute increments/);
   fireEvent.click(screen.getByText('Switch to unrated employee'));
   fireEvent.change(screen.getByLabelText(/Reason for employee change/), { target: { value: 'Reassigned' } });
   await submit();
   expect(screen.getByText('The selected employee has no billing rate. Set their rate before moving this time to them.')).toBeInTheDocument();
   expect(putEditTransaction).not.toHaveBeenCalled();
   fireEvent.click(screen.getByText('Switch to zero-rate employee'));
   // Each selected employee needs its own reason.
   fireEvent.change(screen.getByLabelText(/Reason for employee change/), { target: { value: 'Reassigned' } });
   await submit();
   expect(putEditTransaction).toHaveBeenCalledWith(expect.objectContaining({ loggedForUserID: 4, quantity: 0.25, unitCost: 0, totalTransaction: '0.00', costChangeReason: 'Reassigned' }), 9001, 90013);
});
