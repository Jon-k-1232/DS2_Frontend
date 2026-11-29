import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { context } from '../../../../../App';
import RetainerSelection from './RetainerSelection';

jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('../../../../../App', () => ({ context: require('react').createContext({}) }));

const client = { customer_id: 4, display_name: 'Client One' };
const funds = { activeRetainerData: { activeRetainers: [{ retainer_id: 5, display_name: 'Tax retainer', current_amount: -250 }] } };
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <RetainerSelection selectedItems={{ selectedCustomer: client, selectedRetainer: null }} setSelectedItems={() => {}} />
      </context.Provider>
   );

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

test.each([
   ['a rejected request', () => Promise.reject(new Error('Network Error'))],
   ['an error status in the body', () => Promise.resolve({ data: { status: 500, message: 'Network Error' } })]
])('after %s the clerk is told funds were not checked, and Retry shows them', async (_name, failure) => {
   axios.get.mockImplementationOnce(failure).mockResolvedValue({ data: funds });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Retainers and prepayments for Client One could not be checked. Network Error');
   expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Apply Retainer or Pre-Payment' }));
   expect(await screen.findByText('Tax retainer')).toBeInTheDocument();
   expect(screen.getByText('Remaining: $250.00')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(axios.get).toHaveBeenCalledTimes(2);
   expect(axios.get.mock.calls[1][0]).toContain('/retainers/getActiveRetainers/4/9001/90013');
});

test('a client with no funds shows neither the picker nor an error', async () => {
   axios.get.mockResolvedValue({ data: { activeRetainerData: { activeRetainers: [] } } });
   mount();
   await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});
