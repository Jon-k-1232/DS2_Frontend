import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { putEditPayment } from '../../../../Services/ApiCalls/PutCalls';
import EditPayment from './EditPayment';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ putEditPayment: jest.fn() }));
jest.mock('../AddTransaction/FormSubComponents/InitialSelectionOptions', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/InvoiceConfirmation', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 1 }] } }, teamMembersList: { activeUserData: { activeUsers: [] } } };
const customerProfileData = { customerRetainerData: { customerRetainers: [] }, customerJobData: { customerJobs: [] }, customerInvoiceData: { customerInvoices: [] } };
const paymentData = { payment_id: 7, customer_id: 1, payment_amount: '-100.00', payment_date: '2026-08-31', form_of_payment: 'Check', payment_reference_number: '1001', note: 'Saved note' };

beforeEach(() => {
   putEditPayment.mockReset();
   putEditPayment.mockResolvedValue({ status: 409, message: 'Held for test.' });
});

const mount = (saved = paymentData) =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <EditPayment customerData={customerData} setCustomerData={() => {}} paymentData={saved} customerProfileData={customerProfileData} />
         </context.Provider>
      </MemoryRouter>
   );

test.each(['2026-02-30', '2026-02-30T00:00:00.000Z', null, undefined])('a saved payment date of %p is never replaced by another day', async payment_date => {
   mount({ ...paymentData, payment_date });
   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByText('Select a valid transaction date.')).toBeInTheDocument();
   expect(putEditPayment).not.toHaveBeenCalled();
});

test('the note field displays and submits the revised note', async () => {
   mount();
   const note = screen.getByLabelText('Optional note');
   expect(note).toHaveValue('Saved note');
   fireEvent.change(note, { target: { value: 'Revised note' } });
   expect(note).toHaveValue('Revised note');
   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByText('Held for test.')).toBeVisible();
   expect(putEditPayment.mock.calls[0][0].note).toBe('Revised note');
});

test('a cleared payment amount shows an alert and sends nothing to the billing API', async () => {
   mount();
   const amount = screen.getByLabelText('Payment amount');
   fireEvent.change(amount, { target: { value: '' } });
   expect(amount.value).toBe('');

   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Enter a positive amount with at most two decimal places.');
   expect(putEditPayment).not.toHaveBeenCalled();
});

test.each(['0', '0.00', '0.004'])('a payment amount of %s shows an alert and sends nothing to the billing API', async zero => {
   mount();
   fireEvent.change(screen.getByLabelText('Payment amount'), { target: { value: zero } });

   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Enter a positive amount with at most two decimal places.');
   expect(putEditPayment).not.toHaveBeenCalled();
});

test('a saved credit keeps the same sign in the total and the post before and after retyping the same amount (Trello #13)', async () => {
   mount();

   const amount = screen.getByLabelText('Payment amount');
   expect(amount.value).toBe('100.00');
   expect(screen.getByText('Total: $100.00')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByText('Held for test.')).toBeVisible();
   expect(putEditPayment.mock.calls[0][0].unitCost).toBe(100);

   fireEvent.change(amount, { target: { value: '' } });
   fireEvent.change(amount, { target: { value: '100.00' } });
   expect(amount.value).toBe('100.00');
   expect(screen.getByText('Total: $100.00')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByText('Held for test.')).toBeVisible();
   expect(putEditPayment.mock.calls[1][0].unitCost).toBe(100);
});

test('a 500 on save shows the server message and permits retrying the payment', async () => {
   putEditPayment.mockRejectedValueOnce({ message: 'Request failed with status code 500', response: { status: 500, data: { message: 'Payment could not be recorded.' } } });
   mount();
   const save = screen.getByRole('button', { name: 'Save payment' });
   fireEvent.click(save);
   expect(await screen.findByRole('alert')).toHaveTextContent('Payment could not be recorded.');
   expect(screen.getByLabelText('Optional note')).toHaveValue('Saved note');
   expect(save).toBeEnabled();
});
