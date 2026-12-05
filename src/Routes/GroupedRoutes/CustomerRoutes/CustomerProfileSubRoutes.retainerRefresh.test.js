import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CustomerProfileSubRoutes from './CustomerProfileSubRoutes';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { fetchCustomerProfileInformation } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfile', () => () => null);
// A stand-in for the refund form: it keeps its own selection and message in state and reports a saved event.
const mounts = jest.fn();
jest.mock('../../../Pages/Customer/CustomerProfile/RetainerEvents', () => ({ onChanged }) => {
   const { useEffect, useState } = require('react');
   const [selected, setSelected] = useState('retainer 7');
   const [message, setMessage] = useState('');
   useEffect(() => { mounts(); }, []);
   return (
      <div>
         <span>Selected: {selected}</span>
         <span>{message}</span>
         <button onClick={() => setSelected('retainer 8')}>Select 8</button>
         <button onClick={() => { setMessage('Recorded'); onChanged(); }}>Record refund</button>
      </div>
   );
});
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const profileWith = amount => ({
   status: 200,
   customerData: { customerData: { customer_id: 7, customer_name: 'Client 7' } },
   customerRetainerData: {
      customerRetainers: [{ retainer_id: 7, display_name: 'Funds', current_amount: amount }],
      treeGrid: {
         columns: ['retainer_id', 'display_name', 'current_amount'].map(field => ({ field, headerName: field })),
         rows: [{ retainer_id: 7, display_name: 'Funds', current_amount: amount }]
      }
   }
});

test('a recorded retainer event refreshes the retainer grid without remounting the tab', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   entitiesCall.mockImplementation(async path => (path ? { balances: [] } : { entities: [{ billing_entity_id: 3, name: 'Books', active: true, is_default: true }] }));
   fetchCustomerProfileInformation.mockResolvedValueOnce(profileWith(25)).mockResolvedValue(profileWith(20));
   render(
      <MemoryRouter initialEntries={['/clients/7/credits?entityId=3']}>
         <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, token: 't', accessLevel: 'Admin' } }}>
            <Routes>
               <Route path='/clients/:customerId/*' element={<CustomerProfileSubRoutes customerData={{}} setCustomerData={() => {}} />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
   const grid = await screen.findByRole('grid');
   expect(await within(grid).findByText('$25.00')).toBeVisible();

   fireEvent.click(screen.getByText('Select 8'));
   fireEvent.click(screen.getByText('Record refund'));

   await waitFor(() => expect(within(screen.getByRole('grid')).getByText('$20.00')).toBeVisible());
   expect(within(screen.getByRole('grid')).queryByText('$25.00')).not.toBeInTheDocument();
   expect(screen.getByText('Selected: retainer 8')).toBeVisible();
   expect(screen.getByText('Recorded')).toBeVisible();
   expect(mounts).toHaveBeenCalledTimes(1);
});
