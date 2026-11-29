import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EditCustomerProfile from './EditCustomerProfile';
import { context } from '../../../App';
import { deleteCustomer } from '../../../Services/ApiCalls/DeleteCalls';

jest.mock('axios', () => ({}));
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PutCalls', () => ({ putEditCustomer: jest.fn() }));
jest.mock('../../../Services/ApiCalls/DeleteCalls', () => ({ deleteCustomer: jest.fn() }));

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
   ...jest.requireActual('react-router-dom'),
   useNavigate: () => mockNavigate
}));

const profileData = {
   status: 200,
   customerData: {
      customerData: {
         customer_id: 42,
         account_id: 9001,
         customer_name: 'Jane Doe',
         display_name: 'Jane Doe',
         is_customer_active: true,
         is_billable: true,
         is_commercial_customer: false
      }
   }
};

const openConfirmation = () => {
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'Admin' } }}>
            <EditCustomerProfile profileData={profileData} customerData={{}} setCustomerData={() => {}} setCallProfileData={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.click(screen.getByRole('button', { name: 'Delete Customer' }));
   return screen.getByRole('dialog', { name: 'Delete client?' });
};

beforeEach(() => mockNavigate.mockClear());

test('Delete Customer asks first, and Cancel deletes nothing', () => {
   const dialog = openConfirmation();
   expect(within(dialog).getByText('Delete Jane Doe? This cannot be undone.')).toBeInTheDocument();
   expect(deleteCustomer).not.toHaveBeenCalled();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(deleteCustomer).not.toHaveBeenCalled();
});

test('confirming deletes the client and returns to the list', async () => {
   deleteCustomer.mockResolvedValue({ status: 200, message: 'Deleted.' });
   const dialog = openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete client' }));

   await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/clients'));
   expect(deleteCustomer).toHaveBeenCalledTimes(1);
   expect(deleteCustomer).toHaveBeenCalledWith(42, 9001, 90013);
});

test('a refused delete shows the server reason and stays on the client', async () => {
   deleteCustomer.mockResolvedValue({ status: 409, message: 'This client is on a sent invoice.' });
   const dialog = openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete client' }));

   expect(await screen.findByRole('alert')).toHaveTextContent('This client is on a sent invoice.');
   expect(mockNavigate).not.toHaveBeenCalled();
});
