import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EditCustomerProfile from './EditCustomerProfile';
import { context } from '../../../App';
import { putEditCustomer } from '../../../Services/ApiCalls/PutCalls';

jest.mock('axios', () => ({}));
jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/PutCalls', () => ({ putEditCustomer: jest.fn() }));

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
   ...jest.requireActual('react-router-dom'),
   useNavigate: () => mockNavigate
}));

const loggedInUser = { accountID: 9001, userID: 90013, accessLevel: 'Admin' };

const renderWith = profileData =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser }}>
            <EditCustomerProfile entityId={3} profileData={profileData} customerData={{}} setCustomerData={() => {}} setCallProfileData={() => {}} />
         </context.Provider>
      </MemoryRouter>
   );

// E6 — EditCustomerProfile must not throw when profileData is a body-shaped
// 404/error object ({status: 404, message: '...'}, no customerData at all).
// It used to reach setInitialState()'s unguarded
// `profileData.customerData.customerData` destructure and throw a TypeError;
// it must instead take the same "nothing to edit" path as a missing/empty
// profileData already did — navigate back to the customer list.
describe('EditCustomerProfile — body-status 404 profileData', () => {
   beforeEach(() => mockNavigate.mockClear());

   it('does not throw on a body-status {status: 404} profileData, and navigates away instead', () => {
      const silence = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
         expect(() => renderWith({ status: 404, message: 'Customer not found.' })).not.toThrow();
      } finally {
         silence.mockRestore();
      }
      expect(mockNavigate).toHaveBeenCalledWith('/clients');
   });

   it('navigates away for a missing profileData too (pre-existing "nothing loaded yet" path)', () => {
      expect(() => renderWith(null)).not.toThrow();
      expect(mockNavigate).toHaveBeenCalledWith('/clients');
   });

   it('renders the edit form (does not navigate away) for a genuine successful profile load', () => {
      renderWith({
         status: 200,
         customerData: {
            customerData: {
               customer_id: 42,
               customer_name: 'Jane Doe',
               account_id: 9001,
               is_customer_active: true,
               is_billable: true,
               is_commercial_customer: false
            }
         }
      });
      expect(mockNavigate).not.toHaveBeenCalled();
   });
});

// E6 — setInitialState used to split customer_name on the FIRST space only
// (names[0] -> First Name, names.slice(1).join(' ') -> Last Name), so a
// multi-word first name lost everything after its first word. Fixed to
// split on the LAST space instead (mirroring the multi-word-last-name case
// this already handled), and to prefer separately-stored first/last name
// fields over any split at all when the profile ever provides them.
const successfulProfile = customerData => ({
   status: 200,
   customerData: {
      customerData: {
         customer_id: 42,
         account_id: 9001,
         is_customer_active: true,
         is_billable: true,
         is_commercial_customer: false,
         ...customerData
      }
   }
});

describe('EditCustomerProfile — first/last name split', () => {
   beforeEach(() => mockNavigate.mockClear());

   it('splits a multi-word first name on the LAST space, not the first', () => {
      renderWith(successfulProfile({ customer_name: 'Mary Ann Smith' }));
      expect(screen.getByLabelText('First name')).toHaveValue('Mary Ann');
      expect(screen.getByLabelText('Last name')).toHaveValue('Smith');
   });

   it('still splits a single-word first / single-word last name correctly', () => {
      renderWith(successfulProfile({ customer_name: 'Jane Doe' }));
      expect(screen.getByLabelText('First name')).toHaveValue('Jane');
      expect(screen.getByLabelText('Last name')).toHaveValue('Doe');
   });

   it('handles a name with no space at all (First Name gets everything, Last Name empty)', () => {
      renderWith(successfulProfile({ customer_name: 'Cher' }));
      expect(screen.getByLabelText('First name')).toHaveValue('Cher');
      expect(screen.getByLabelText('Last name')).toHaveValue('');
   });

   it('prefers separately-stored customer_first_name/customer_last_name over splitting customer_name when the profile provides them', () => {
      renderWith(
         successfulProfile({
            customer_name: 'Ignored Combined Name',
            customer_first_name: 'Explicit',
            customer_last_name: 'Fields'
         })
      );
      expect(screen.getByLabelText('First name')).toHaveValue('Explicit');
      expect(screen.getByLabelText('Last name')).toHaveValue('Fields');
   });

   // Documents a known, unavoidable limitation rather than hiding it: a name
   // that is multi-word on BOTH sides ("Mary Jane Smith" meant as first
   // "Mary Jane" / last "Smith", or first "Mary" / last "Jane Smith") cannot
   // be split back unambiguously from the single combined customer_name
   // string alone — there is no delimiter marking where first ends and last
   // begins. Splitting on the last space (this fix) recovers a multi-word
   // FIRST name correctly; it necessarily does not also recover a genuinely
   // multi-word LAST name paired with a single-word first name. Only a
   // stored first/last field (branch above) resolves that case exactly.
   it('a name that is multi-word on both sides cannot be split back exactly (documented limitation)', () => {
      renderWith(successfulProfile({ customer_name: 'Mary Jane Smith' }));
      expect(screen.getByLabelText('First name')).toHaveValue('Mary Jane');
      expect(screen.getByLabelText('Last name')).toHaveValue('Smith');
   });
});

// The Recurring plans page saves a lowercase frequency and any bill day 1-31. Editing only the client
// must show those saved values and send them back exactly as they were.
describe('EditCustomerProfile — saved recurring plan survives an untouched save', () => {
   beforeEach(() => {
      mockNavigate.mockClear();
      putEditCustomer.mockReset();
   });

   const plan = {
      customer_name: 'Jane Doe',
      is_recurring: true,
      recurring_customer_id: 11,
      recurring_bill_amount: 250,
      start_date: '2026-03-05',
      subscription_frequency: 'semiannual',
      bill_on_date: 5
   };

   it('shows the lowercase frequency and the odd bill day selected, and posts them unchanged', async () => {
      putEditCustomer.mockResolvedValue({ status: 200, message: 'Successfully updated customer.' });
      renderWith(successfulProfile(plan));
      expect(screen.getByLabelText('Subscription frequency')).toHaveValue('Semiannual');
      expect(screen.getByLabelText('Day 5 (current)')).toBeChecked();

      fireEvent.click(screen.getByRole('button', { name: 'Save client' }));

      await waitFor(() => expect(putEditCustomer).toHaveBeenCalled());
      expect(putEditCustomer.mock.calls[0][0]).toEqual(expect.objectContaining({ subscriptionFrequency: 'semiannual', billingCycle: 5, recurringAmount: 250, recurringCustomerID: 11 }));
   });
});

// A blank client name is refused in the browser, as the new-client form does, before any request.
describe('EditCustomerProfile — blank client name', () => {
   beforeEach(() => {
      mockNavigate.mockClear();
      putEditCustomer.mockReset();
   });

   const message = "Enter the client's name (first and last name, or company name).";
   const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save client' }));

   it('refuses a blank individual name with the field errors and the server message', () => {
      renderWith(successfulProfile({ customer_name: 'Jane Doe' }));
      fireEvent.change(screen.getByLabelText('First name'), { target: { value: ' ' } });
      fireEvent.change(screen.getByLabelText('Last name'), { target: { value: '' } });
      save();
      expect(putEditCustomer).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(screen.getByText('First name is required.')).toBeInTheDocument();
      expect(screen.getByText('Last name is required.')).toBeInTheDocument();
   });

   it('refuses a blank business name', () => {
      renderWith(successfulProfile({ customer_name: 'Acme', is_commercial_customer: true, business_name: 'Acme' }));
      fireEvent.change(screen.getByLabelText('Business name'), { target: { value: '' } });
      save();
      expect(putEditCustomer).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(screen.getByText('Business name is required.')).toBeInTheDocument();
   });

   it('saves once the name is entered', async () => {
      putEditCustomer.mockResolvedValue({ status: 200, message: 'Successfully updated customer.' });
      renderWith(successfulProfile({ customer_name: 'Jane Doe' }));
      fireEvent.change(screen.getByLabelText('Last name'), { target: { value: '' } });
      save();
      expect(putEditCustomer).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Doe' } });
      save();
      await waitFor(() => expect(putEditCustomer).toHaveBeenCalledTimes(1));
   });
});

// Stored flags must survive a load/save round trip, and a save must keep the
// user on the same client's pages.
describe('EditCustomerProfile — stored flags and save handling', () => {
   beforeEach(() => mockNavigate.mockClear());

   const nonBillable = () =>
      successfulProfile({
         customer_name: 'Jane Doe',
         customer_info_id: 7,
         is_billable: false,
         is_this_address_active: false
      });

   const renderAtEditRoute = profileData =>
      render(
         <MemoryRouter initialEntries={['/clients/42/edit?entityId=3&workThroughDate=2026-06-30']}>
            <context.Provider value={{ loggedInUser }}>
               <Routes>
                  <Route
                     path='/clients/:customerId/edit'
                     element={<EditCustomerProfile entityId={3} profileData={profileData} customerData={{}} setCustomerData={() => {}} setCallProfileData={() => {}} />}
                  />
               </Routes>
            </context.Provider>
         </MemoryRouter>
      );

   const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Save client' }));

   it('returns a direct-link visitor to the same client and business on Cancel', () => {
      renderAtEditRoute(nonBillable());
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(mockNavigate).toHaveBeenCalledWith('/clients/42?entityId=3&workThroughDate=2026-06-30');
      expect(putEditCustomer).not.toHaveBeenCalled();
   });

   it('loads a non-billable client unchecked, keeps stored flags in the PUT body, and opens the active client’s statements with the same search params', async () => {
      putEditCustomer.mockResolvedValue({ status: 200, message: 'Successfully updated customer.' });
      renderAtEditRoute(nonBillable());
      expect(screen.getByRole('checkbox', { name: 'Client billable' })).not.toBeChecked();

      submit();

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/clients/42/statements?entityId=3&workThroughDate=2026-06-30'));
      expect(putEditCustomer).toHaveBeenCalledWith(
         expect.objectContaining({ isCustomerBillable: false, isCustomerAddressActive: false }),
         loggedInUser.accountID,
         loggedInUser.userID
      );
   });

   it("shows the server's message and does not navigate when the save is rejected", async () => {
      putEditCustomer.mockRejectedValue({ response: { status: 400, data: { message: 'Customer email is invalid.' } } });
      renderAtEditRoute(nonBillable());

      submit();

      expect(await screen.findByRole('alert')).toHaveTextContent('Customer email is invalid.');
      expect(mockNavigate).not.toHaveBeenCalled();
   });

   it('ends the form with the footer row, after the save result and its warnings', async () => {
      putEditCustomer.mockResolvedValue({ status: 200, message: 'Successfully updated customer.', warnings: ['This client has an open balance.'] });
      renderAtEditRoute(nonBillable());

      submit();

      const result = await screen.findByText('Successfully updated customer.');
      const warning = screen.getByText('This client has an open balance.');
      const save = screen.getByRole('button', { name: 'Save client' });
      const remove = screen.getByRole('button', { name: 'Delete client' });
      for (const alert of [result, warning]) {
         expect(alert.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
         expect(alert.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
      expect(remove.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(save).toBeEnabled();
   });
});
