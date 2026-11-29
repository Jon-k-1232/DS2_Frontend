import { render, screen, fireEvent, act } from '@testing-library/react';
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
const paymentData = { payment_id: 7, customer_id: 1, payment_amount: '-100.00', payment_date: '2026-08-31', form_of_payment: 'Check', payment_reference_number: '1001' };

beforeEach(() => {
   putEditPayment.mockReset();
   putEditPayment.mockResolvedValue({ status: 409, message: 'Held for test.' });
});

const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <EditPayment customerData={customerData} setCustomerData={() => {}} paymentData={paymentData} customerProfileData={customerProfileData} />
         </context.Provider>
      </MemoryRouter>
   );

test('a cleared payment amount shows an alert and sends nothing to the billing API', async () => {
   mount();
   const amount = screen.getByLabelText('Payment Amount');
   fireEvent.change(amount, { target: { value: '' } });
   expect(amount.value).toBe('');

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
   expect(screen.getByText('Enter a payment amount.')).toBeInTheDocument();
   expect(putEditPayment).not.toHaveBeenCalled();
});

test.each(['0', '0.00', '0.004'])('a payment amount of %s shows an alert and sends nothing to the billing API', async zero => {
   mount();
   fireEvent.change(screen.getByLabelText('Payment Amount'), { target: { value: zero } });

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
   expect(screen.getByText('Enter a payment amount.')).toBeInTheDocument();
   expect(putEditPayment).not.toHaveBeenCalled();
});

test('a saved credit keeps the same sign in the total and the post before and after retyping the same amount (Trello #13)', async () => {
   mount();

   const amount = screen.getByLabelText('Payment Amount');
   expect(amount.value).toBe('100.00');
   expect(screen.getByText('Total: 100.00')).toBeInTheDocument();

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
   expect(putEditPayment.mock.calls[0][0].unitCost).toBe(100);

   fireEvent.change(amount, { target: { value: '' } });
   fireEvent.change(amount, { target: { value: '100.00' } });
   expect(amount.value).toBe('100.00');
   expect(screen.getByText('Total: 100.00')).toBeInTheDocument();

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
   expect(putEditPayment.mock.calls[1][0].unitCost).toBe(100);
});
