import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
   return screen.getByRole('dialog', { name: 'Delete imported payment?' });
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

test('confirming deletes that payment and refreshes the list', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete payment' }));

   expect(await screen.findByText('Payment deleted.')).toBeInTheDocument();
   expect(softDeletePendingPayment).toHaveBeenCalledTimes(1);
   expect(softDeletePendingPayment).toHaveBeenCalledWith(7, 9001, 90013, 'local');
   await waitFor(() => expect(fetchPendingPayments).toHaveBeenCalledTimes(2));
   expect(onCountsChanged).toHaveBeenCalled();
});
