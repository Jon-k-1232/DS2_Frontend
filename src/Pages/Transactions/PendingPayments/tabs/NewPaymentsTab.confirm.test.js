import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import NewPaymentsTab from './NewPaymentsTab';
import { context } from '../../../../App';
import { fetchPendingPayments, softDeletePendingPayment } from '../../../../Services/ApiCalls/PendingPaymentsCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PendingPaymentsCalls', () => ({ fetchPendingPayments: jest.fn(), softDeletePendingPayment: jest.fn() }));
jest.mock('../components/ReviewPaymentDialog', () => () => null);
// jsdom has no layout, so the real grid would not render the later action column.
jest.mock('@mui/x-data-grid', () => ({
   ...jest.requireActual('@mui/x-data-grid'),
   DataGrid: ({ rows, columns }) => (
      <div>
         {rows.map((row, index) => (
            <div key={index}>
               {columns.map(column => (
                  <div key={column.field}>{column.renderCell ? column.renderCell({ row }) : String(row[column.field] ?? '')}</div>
               ))}
            </div>
         ))}
      </div>
   )
}));

const onCountsChanged = jest.fn();
const openConfirmation = async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <NewPaymentsTab customerData={{}} setCustomerData={() => {}} onCountsChanged={onCountsChanged} />
      </context.Provider>
   );
   fireEvent.click(await screen.findByRole('button', { name: 'Delete payment' }));
   return screen.getByRole('dialog', { name: 'Delete imported payment' });
};

beforeEach(() => {
   fetchPendingPayments.mockResolvedValue({ status: 200, payments: [{ payment_id: 7, customer_name: 'Acme', payment_amount: '125.5' }], pagination: { totalItems: 1 } });
   softDeletePendingPayment.mockResolvedValue({ status: 200 });
});

test('deleting an imported payment asks first, and Cancel deletes nothing', async () => {
   const dialog = await openConfirmation();
   expect(within(dialog).getByText(/from Acme for \$125\.50/)).toBeInTheDocument();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(softDeletePendingPayment).not.toHaveBeenCalled();
});

test('the confirmation names the client, amount and date', async () => {
   fetchPendingPayments.mockResolvedValue({ status: 200, payments: [{ payment_id: 7, customer_name: 'Acme', payment_amount: '125.5', payment_date: '2026-11-03' }], pagination: { totalItems: 1 } });
   const dialog = await openConfirmation();
   expect(dialog).toHaveTextContent('Delete the imported payment from Acme for $125.50, dated Nov 3, 2026?');
});

test('a row with only a file name and ID is named by its file', async () => {
   fetchPendingPayments.mockResolvedValue({ status: 200, payments: [{ payment_id: 7, source_file: 'scan.pdf' }], pagination: { totalItems: 1 } });
   const dialog = await openConfirmation();
   expect(dialog).toHaveTextContent('Delete the imported payment read from scan.pdf? It will be removed from the payments waiting for review.');
});

test('a row with only an ID is named by its ID', async () => {
   fetchPendingPayments.mockResolvedValue({ status: 200, payments: [{ payment_id: 7 }], pagination: { totalItems: 1 } });
   const dialog = await openConfirmation();
   expect(dialog).toHaveTextContent('Delete the imported payment #7? It will be removed from the payments waiting for review.');
});

test('the confirmation stays open and busy until the delete settles, and a double click deletes once', async () => {
   let finish;
   softDeletePendingPayment.mockReturnValue(new Promise(resolve => (finish = resolve)));
   const dialog = await openConfirmation();
   const confirm = within(dialog).getByRole('button', { name: 'Delete payment' });

   fireEvent.click(confirm);
   fireEvent.click(confirm);

   expect(softDeletePendingPayment).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('dialog', { name: 'Delete imported payment' })).toBe(dialog);
   expect(confirm).toBeDisabled();
   expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

   await act(async () => finish({ status: 200 }));

   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByText('Payment deleted.')).toBeInTheDocument();
   expect(softDeletePendingPayment).toHaveBeenCalledTimes(1);
});

test('a failed delete shows the error and closes the confirmation', async () => {
   softDeletePendingPayment.mockRejectedValue(new Error('Network Error'));
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete payment' }));

   expect(await screen.findByRole('alert')).toHaveTextContent('Network Error');
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(onCountsChanged).not.toHaveBeenCalled();
});

test('confirming deletes that payment and refreshes the list', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete payment' }));

   expect(await screen.findByText('Payment deleted.')).toBeInTheDocument();
   expect(softDeletePendingPayment).toHaveBeenCalledTimes(1);
   expect(softDeletePendingPayment).toHaveBeenCalledWith(7, 9001, 90013, 'local');
   await waitFor(() => expect(fetchPendingPayments).toHaveBeenCalledTimes(2));
   expect(onCountsChanged).toHaveBeenCalled();
});
