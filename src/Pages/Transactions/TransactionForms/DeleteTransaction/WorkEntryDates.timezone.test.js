/**
 * @jest-environment ./src/Pages/Transactions/TransactionForms/DeleteTransaction/phoenixEnvironment.js
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import DeleteTimeOrCharge from './DeleteTimeOrCharge';
import DeletePayment from './DeletePayment';
import DeleteWriteOff from './DeleteWriteOff';
import EditTransaction from '../EditTransaction/EditTransaction';
import EditWriteOff from '../EditTransaction/EditWriteOff';
import { deleteChargeOrTimeTransaction, deletePayment, deleteWriteOff } from '../../../../Services/ApiCalls/DeleteCalls';

jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn() }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/DeleteCalls', () => ({ deleteChargeOrTimeTransaction: jest.fn(), deletePayment: jest.fn(), deleteWriteOff: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditTransaction: jest.fn(), postEditWriteOff: jest.fn() }));

const lock = { sent_locked: true, locked_invoice_number: 'INV-7', locked_invoice_id: 7 };
const mount = (Page, props) => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <Page customerData={{}} setCustomerData={jest.fn()} {...props} />
      </context.Provider>
   </MemoryRouter>
);
const expectDate = (label, shown) => expect(screen.getByRole('definition', { name: label }).textContent).toBe(shown);

test('runs west of UTC', () => {
   expect(new Date('2026-11-20T00:00:00.000Z').getTimezoneOffset()).toBe(420);
});

describe.each([
   ['delete screen', DeleteTimeOrCharge, {}],
   ['locked delete screen', DeleteTimeOrCharge, lock],
   ['locked edit screen', EditTransaction, lock]
])('the work entry %s', (_, Page, extra) => {
   test.each(['2026-11-20', '2026-11-20T00:00:00.000Z'])('shows the calendar day of %s', transaction_date => {
      mount(Page, { transactionData: { transaction_id: 42, customer_id: 17, transaction_type: 'Charge', total_transaction: 75, transaction_date, ...extra } });
      expectDate('Selected Date:', 'Nov 20, 2026');
   });
});

const savedDates = ['2026-06-08', '2026-06-08T00:00:00.000Z'];

describe.each([
   ['delete screen', DeletePayment, {}],
   ['locked delete screen', DeletePayment, lock],
   ['read-only screen', DeletePayment, { readOnly: true }]
])('the payment %s', (_, Page, { readOnly, ...extra }) => {
   test.each(savedDates)('shows the calendar day of %s', payment_date => {
      mount(Page, { readOnly, paymentData: { payment_id: 2, customer_id: 17, payment_amount: -5, payment_date, ...extra } });
      expectDate('Payment Date:', 'Jun 8, 2026');
   });
});

describe.each([
   ['delete screen', DeleteWriteOff, {}],
   ['locked delete screen', DeleteWriteOff, lock],
   ['locked edit screen', EditWriteOff, lock]
])('the write-off %s', (_, Page, extra) => {
   test.each(savedDates)('shows the calendar day of %s', writeoff_date => {
      mount(Page, { writeOffData: { writeoff_id: 3, customer_id: 17, writeoff_amount: -2, writeoff_date, ...extra } });
      expectDate('Date:', 'Jun 8, 2026');
   });
});

describe('deleting a work entry', () => {
   test.each(['2026-11-20', '2026-11-20T00:00:00.000Z'])('saved as %s posts the day the card confirms', async transaction_date => {
      deleteChargeOrTimeTransaction.mockResolvedValue({ status: 500, message: 'Unable to delete this record.' });
      mount(DeleteTimeOrCharge, { transactionData: { transaction_id: 42, customer_id: 17, transaction_type: 'Charge', quantity: 1, unit_cost: 75, total_transaction: 75, transaction_date } });
      expectDate('Selected Date:', 'Nov 20, 2026');
      fireEvent.click(screen.getByRole('button', { name: 'Delete charge' }));
      expect(screen.getByRole('dialog', { name: 'Delete charge' })).toHaveTextContent('Delete charge #42 for client #17, $75.00, dated Nov 20, 2026?');
      await act(async () => {
         fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete charge' }));
      });
      expect(deleteChargeOrTimeTransaction).toHaveBeenCalledTimes(1);
      expect(deleteChargeOrTimeTransaction.mock.calls[0][0].transactionDate).toBe('2026-11-20');
   });
});

// On these two screens only the label reads the saved value as a calendar date. The request still carries the date
// as parsed locally.
describe.each([
   ['payment', DeletePayment, 'paymentData', { payment_id: 2, payment_amount: -5 }, 'payment_date', 'paymentDate', deletePayment, 'Delete payment'],
   ['write-off', DeleteWriteOff, 'writeOffData', { writeoff_id: 3, writeoff_amount: -2 }, 'writeoff_date', 'writeoffDate', deleteWriteOff, 'Delete write-off']
])('deleting a %s', (_, Page, prop, row, savedKey, postedKey, remove, label) => {
   test.each([
      ['2026-06-08', '2026-06-08T07:00:00.000Z'],
      ['2026-06-08T00:00:00.000Z', '2026-06-08T00:00:00.000Z']
   ])('saved as %s posts the same date as before', async (saved, posted) => {
      remove.mockResolvedValue({ status: 500, message: 'Unable to delete this record.' });
      mount(Page, { [prop]: { ...row, customer_id: 17, [savedKey]: saved } });
      fireEvent.click(screen.getByRole('button', { name: label }));
      // The confirmation names the same calendar day the card shows.
      expect(screen.getByRole('dialog', { name: label })).toHaveTextContent('dated Jun 8, 2026?');
      await act(async () => {
         fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: label }));
      });
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove.mock.calls[0][0][postedKey].toISOString()).toBe(posted);
   });
});
