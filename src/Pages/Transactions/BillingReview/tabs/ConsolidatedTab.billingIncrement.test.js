import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { context } from '../../../../App';
import ConsolidatedTab from './ConsolidatedTab';
import useJobChoices from '../../../../Components/Lookups/useJobChoices';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { fetchConsolidatedTransactions, fetchDistinctEntities, updateFinalizedTransaction } from '../../../../Services/ApiCalls/BillingReviewCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ fetchConsolidatedTransactions: jest.fn(), fetchDistinctEntities: jest.fn(), fetchEarliestUnbilledMonth: jest.fn(), updateFinalizedTransaction: jest.fn() }));
jest.mock('../../../Jobs/JobForms/AddJob/NewJob', () => () => null);
jest.mock('../../../../Components/Lookups/useJobChoices', () => jest.fn());
jest.mock('../../../../Components/Lookups/CustomerPicker', () => () => null);
// Role queries over the wide table are slow in a full parallel run.
jest.setTimeout(15000);

// A saved quarter hour on a five-minute business.
const line = { transaction_id: 10, transaction_type: 'Time', billing_entity_id: 9, customer_id: 1, customer_display_name: 'Synthetic customer', customer_job_id: 77, transaction_date: '2026-09-25', quantity: 0.25, unit_cost: 50, total_transaction: 12.5 };
const fiveMinutes = { entities: [{ billing_entity_id: 9, billing_increment_minutes: 5 }] };

beforeEach(() => {
   useJobChoices.mockReturnValue({ rows: [], loading: false, error: '' });
   fetchDistinctEntities.mockResolvedValue([]);
   updateFinalizedTransaction.mockResolvedValue({ sideEffects: [] });
   entitiesCall.mockResolvedValue(fiveMinutes);
});

const edit = async (row = line) => {
   fetchConsolidatedTransactions.mockResolvedValue({ transactions: [row], totalCount: 1, totalSum: row.total_transaction });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <ConsolidatedTab period='month' customerData={{}} setCustomerData={() => {}} />
      </context.Provider>
   );
   const button = await screen.findByRole('button', { name: 'Edit' });
   await act(async () => fireEvent.click(button));
};
const typeHours = value => fireEvent.change(screen.getByLabelText('Hours'), { target: { value } });
const save = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
const expectSaved = updates =>
   expect(updateFinalizedTransaction).toHaveBeenCalledWith(9001, 90013, 10, { updates: expect.objectContaining(updates), confirmCustomerChange: false }, 'local');

// Typed hours are taken literally: 0.1667 h is 10.002 minutes, which is past
// ten and bills a quarter hour at five minutes; 0.1167 h (7.002) bills 0.1667.
test.each([
   ['0.1667', 10.002, 0.25, 12.5],
   ['0.1167', 7.002, 0.1667, 8.34]
])('typing %s hours saves %s actual minutes billed as %s h and $%s at $50', async (typed, minutes, quantity, total) => {
   await edit();
   await act(async () => {});
   typeHours(typed);
   expect(screen.getByDisplayValue(String(total))).toBeInTheDocument();
   expect(screen.getByLabelText('Hours')).toHaveValue(Number(typed));
   await save();
   expectSaved({ quantity, minutes, total_transaction: total });
});

const savedUpdates = (call = 0) => updateFinalizedTransaction.mock.calls[call][3].updates;

// 12 actual minutes billed as 0.25 h with a hand-adjusted $11.00 total.
const twelveMinutes = { ...line, actual_duration_minutes: '12.0000', total_transaction: 11 };

// The box opens at the actual 12 minutes (0.2 h), not the billed 0.25 h, so
// typing 0.25 h is a change to 15 minutes, though it bills the saved hours.
test('changing 12 actual minutes to 15 sends the minutes and prices the billed hours', async () => {
   await edit(twelveMinutes);
   await act(async () => {});
   expect(screen.getByLabelText('Hours')).toHaveValue(0.2);
   expect(screen.getByText('Billed 0.25 h')).toBeInTheDocument();
   expect(screen.getByDisplayValue('11')).toBeInTheDocument();
   typeHours('0.25');
   expect(screen.getByDisplayValue('12.5')).toBeInTheDocument();
   await save();
   expectSaved({ quantity: 0.25, minutes: 15, total_transaction: 12.5 });
});

test('changing 12 actual minutes and back to 12 keeps the adjusted total and sends no minutes', async () => {
   await edit(twelveMinutes);
   await act(async () => {});
   expect(screen.getByLabelText('Hours')).toHaveValue(0.2);
   typeHours('0.25');
   expect(screen.getByDisplayValue('12.5')).toBeInTheDocument();
   typeHours('0.2');
   expect(screen.getByDisplayValue('11')).toBeInTheDocument();
   expect(screen.getByLabelText('Hours')).toHaveValue(0.2);
   await save();
   expectSaved({ quantity: 0.25, total_transaction: 11 });
   expect(savedUpdates()).not.toHaveProperty('minutes');
});

// 0.09 h is 5.4 minutes: rounding to 5 whole minutes first billed 0.0833 h ($4.17).
test('typing 0.09 hours saves 5.4 actual minutes billed as 0.1667 h and $8.34', async () => {
   await edit();
   await act(async () => {});
   typeHours('0.09');
   expect(screen.getByDisplayValue('8.34')).toBeInTheDocument();
   await save();
   expectSaved({ quantity: 0.1667, minutes: 5.4, total_transaction: 8.34 });
});

// 7 and 10 minutes both bill 0.1667 h; only the actual minutes tell them apart.
test('a duration change sends its actual minutes with the billed quantity', async () => {
   await edit();
   await act(async () => {});
   typeHours(String(7 / 60));
   await save();
   await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Edit' })));
   typeHours(String(10 / 60));
   await save();
   expect(updateFinalizedTransaction).toHaveBeenCalledTimes(2);
   expect(savedUpdates(0)).toEqual(expect.objectContaining({ quantity: 0.1667, minutes: 7, total_transaction: 8.34 }));
   expect(savedUpdates(1)).toEqual(expect.objectContaining({ quantity: 0.1667, minutes: 10, total_transaction: 8.34 }));
});

test('an unrelated edit keeps the saved quantity and total, even without the increment', async () => {
   entitiesCall.mockRejectedValue(new Error('Businesses unavailable'));
   await edit();
   fireEvent.click(screen.getByRole('checkbox', { name: 'Billable' }));
   await save();
   expectSaved({ quantity: 0.25, total_transaction: 12.5, is_transaction_billable: false });
   expect(savedUpdates()).not.toHaveProperty('minutes');
});

test('typing the saved hours again restores the saved quantity and total', async () => {
   await edit();
   typeHours('0.5');
   expect(screen.getByDisplayValue('25')).toBeInTheDocument();
   typeHours('0.25');
   await save();
   expectSaved({ quantity: 0.25, total_transaction: 12.5 });
   expect(savedUpdates()).not.toHaveProperty('minutes');
});

test.each([
   ['cleared', ''],
   ['negative', '-1']
])('%s hours on a priced time line show an error and send no update', async (_name, typed) => {
   await edit();
   typeHours(typed);
   await save();
   expect(screen.getByText('Enter hours of zero or more before saving.')).toBeInTheDocument();
   expect(updateFinalizedTransaction).not.toHaveBeenCalled();
});

test('changed hours wait for a delayed lookup', async () => {
   const pending = [];
   entitiesCall.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
   await edit();
   typeHours('0.09');
   await save();
   expect(screen.getByText(/billing increment is still loading/)).toBeInTheDocument();
   expect(updateFinalizedTransaction).not.toHaveBeenCalled();

   await act(async () => pending.forEach(resolve => resolve(fiveMinutes)));
   expect(screen.getByDisplayValue('8.34')).toBeInTheDocument();
   await save();
   expectSaved({ quantity: 0.1667, minutes: 5.4, total_transaction: 8.34 });
});

test('changed hours are refused after a failed lookup and saved after Retry', async () => {
   entitiesCall.mockRejectedValue(new Error('Businesses unavailable'));
   await edit();
   typeHours('0.09');
   await save();
   expect(screen.getByText(/not saved because.*Businesses unavailable/)).toBeInTheDocument();
   expect(updateFinalizedTransaction).not.toHaveBeenCalled();

   entitiesCall.mockResolvedValue(fiveMinutes);
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry' })));
   await save();
   expectSaved({ quantity: 0.1667, minutes: 5.4, total_transaction: 8.34 });
});

test('a charge keeps its typed quantity and charge pricing', async () => {
   await edit({ ...line, transaction_type: 'Charge', quantity: 1, unit_cost: 100, total_transaction: 100 });
   typeHours('1.234');
   await save();
   expectSaved({ quantity: 1.234, total_transaction: 123.4 });
});

test('billed hours show up to four decimals', async () => {
   fetchConsolidatedTransactions.mockResolvedValue({ transactions: [{ ...line, quantity: 0.1667, total_transaction: 8.34 }], totalCount: 1, totalSum: 8.34 });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <ConsolidatedTab period='month' customerData={{}} setCustomerData={() => {}} />
      </context.Provider>
   );
   expect(await screen.findByText('0.1667')).toBeInTheDocument();
   expect(within(screen.getByRole('table')).getByText('$8.34')).toBeInTheDocument();
});

test('the totals tiles and the row total show money with thousands separators', async () => {
   fetchConsolidatedTransactions.mockResolvedValue({ transactions: [{ ...line, total_transaction: 1234.5 }], totalCount: 2, totalSum: 9876.5 });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <ConsolidatedTab period='month' customerData={{}} setCustomerData={() => {}} />
      </context.Provider>
   );
   const count = await screen.findByRole('group', { name: 'Matching work entries' });
   expect(within(count).getByText('2')).toBeInTheDocument();
   expect(count).toHaveTextContent('Showing 1 on this page');
   expect(within(screen.getByRole('group', { name: 'Total amount' })).getByText('$9,876.50')).toBeInTheDocument();
   expect(within(screen.getByRole('table')).getByText('$1,234.50')).toBeInTheDocument();
});
