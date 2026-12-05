import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CustomerProfileSubRoutes from './CustomerProfileSubRoutes';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { fetchCustomerProfileInformation } from '../../../Services/ApiCalls/FetchCalls';
import { retainerEventsCall } from '../../../Services/ApiCalls/LedgerReviewCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/LedgerReviewCalls', () => ({ retainerEventsCall: jest.fn() }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfile', () => () => null);
// A stand-in for the refund form: it keeps its own selection and message in state and reports a saved event.
const mockMounts = jest.fn();
jest.mock('../../../Pages/Customer/CustomerProfile/RetainerEvents', () => ({ onChanged }) => {
   const { useEffect, useState } = require('react');
   const [selected, setSelected] = useState('retainer 7');
   const [message, setMessage] = useState('');
   useEffect(() => { mockMounts(); }, []);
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

// The deposit and current_amount never change; refunds only change the available balance from the events API.
const retainerRow = { retainer_id: 7, display_name: 'Funds', starting_amount: 25, current_amount: 25 };
const profile = () => ({
   status: 200,
   customerData: { customerData: { customer_id: 7, customer_name: 'Client 7' } },
   customerRetainerData: {
      customerRetainers: [retainerRow],
      treeGrid: {
         columns: ['retainer_id', 'display_name', 'starting_amount', 'current_amount'].map(field => ({ field, headerName: field })),
         rows: [retainerRow]
      }
   }
});
const cell = (grid, field) => within(grid).getAllByRole('cell').find(item => item.getAttribute('data-field') === field);

test('a recorded retainer event refreshes the retainer grid without remounting the tab', async () => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
   entitiesCall.mockImplementation(async path => (path ? { balances: [] } : { entities: [{ billing_entity_id: 3, name: 'Books', active: true, is_default: true }] }));
   fetchCustomerProfileInformation.mockImplementation(async () => profile());
   // The events endpoint answers by state, not by call number: the profile may read it more than once before the refund.
   let refunded = false;
   retainerEventsCall.mockImplementation(async () => ({ status: 200, available: refunded ? 20 : 25, events: [] }));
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
   await waitFor(() => expect(cell(grid, 'available_credit')).toHaveTextContent('$25.00'));
   expect(cell(grid, 'starting_amount')).toHaveTextContent('$25.00');

   fireEvent.click(screen.getByText('Select 8'));
   refunded = true;
   fireEvent.click(screen.getByText('Record refund'));

   await waitFor(() => expect(cell(screen.getByRole('grid'), 'available_credit')).toHaveTextContent('$20.00'));
   // Only Available changed: the deposit stays what was received.
   expect(cell(screen.getByRole('grid'), 'starting_amount')).toHaveTextContent('$25.00');
   expect(screen.getByText('Selected: retainer 8')).toBeVisible();
   expect(screen.getByText('Recorded')).toBeVisible();
   expect(mockMounts).toHaveBeenCalledTimes(1);
});
