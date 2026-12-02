import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../../App';
import { postEditRetainer } from '../../../../Services/ApiCalls/PutCalls';
import EditRetainer from './EditRetainer';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PutCalls', () => ({ postEditRetainer: jest.fn() }));
jest.mock('../AddTransaction/FormSubComponents/InitialSelectionOptions', () => () => null);
jest.mock('../AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

const customerData = { customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 1 }] } }, teamMembersList: { activeUserData: { activeUsers: [] } } };
const retainerData = {
   retainer_id: 3,
   customer_id: 1,
   starting_amount: '-250.00',
   current_amount: '-100.00',
   created_at: '2026-08-01',
   form_of_payment: 'Check',
   payment_reference_number: '1001',
   type_of_hold: 'Retainer',
   display_name: 'Spring retainer',
   note: ''
};

const mount = () =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
            <EditRetainer customerData={customerData} setCustomerData={() => {}} retainerData={retainerData} />
         </context.Provider>
      </MemoryRouter>
   );

const submit = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save retainer' })));

beforeEach(() => {
   postEditRetainer.mockReset();
   postEditRetainer.mockResolvedValue({ status: 409, message: 'Held for test.' });
});

test('saved negative credits load as positive amounts and post as magnitudes', async () => {
   mount();
   expect(screen.getByLabelText('Starting Amount').value).toBe('250.00');
   expect(screen.getByLabelText('Remaining Amount').value).toBe('100.00');

   await submit();
   expect(postEditRetainer.mock.calls[0][0]).toEqual(expect.objectContaining({ unitCost: 250, currentAmount: 100 }));
});

test.each([
   ['Starting Amount', 'Enter a starting amount greater than $0.00.'],
   ['Remaining Amount', 'Enter a remaining amount.']
])('a cleared %s shows an alert and sends nothing to the billing API', async (label, message) => {
   mount();
   fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });

   await submit();
   expect(screen.getByText(message)).toBeInTheDocument();
   expect(postEditRetainer).not.toHaveBeenCalled();
});

test.each(['0', '0.00', '0.004'])('a starting amount of %s shows an alert and sends nothing to the billing API', async zero => {
   mount();
   fireEvent.change(screen.getByLabelText('Starting Amount'), { target: { value: zero } });

   await submit();
   expect(screen.getByText('Enter a starting amount greater than $0.00.')).toBeInTheDocument();
   expect(postEditRetainer).not.toHaveBeenCalled();
});

test('an explicit zero remaining balance is accepted and posted as 0', async () => {
   mount();
   fireEvent.change(screen.getByLabelText('Remaining Amount'), { target: { value: '0' } });

   await submit();
   expect(postEditRetainer).toHaveBeenCalledTimes(1);
   expect(postEditRetainer.mock.calls[0][0]).toEqual(expect.objectContaining({ unitCost: 250, currentAmount: 0 }));
});
