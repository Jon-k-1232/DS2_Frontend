import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UpdateAccountAddress from '../AccountForms/EditAccount/UpdateAccountAddress';
import AccountSettings from './AccountSettings';
import { fetchAccountInformation } from '../../../Services/ApiCalls/FetchCalls';
import { putUpdateAccountAddress } from '../../../Services/ApiCalls/PutCalls';

jest.mock('../../../App', () => {
   const React = require('react');
   return { context: React.createContext({ loggedInUser: { accountID: 9001, userID: 90013, token: 't' } }) };
});
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchAccountInformation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PutCalls', () => ({ putUpdateAccount: jest.fn(), putUpdateAccountAddress: jest.fn() }));

test('the page is "Account settings" with Profile, Address and Logo cards', async () => {
   fetchAccountInformation.mockResolvedValue({
      status: 200,
      account: { accountData: { account_info_id: 1, account_name: 'TEST FIXTURE ACCOUNT', account_street: '1 Test Street', account_logo_base64: 'aGk=' } }
   });
   render(<AccountSettings />);

   expect(screen.queryByText('No logo uploaded')).not.toBeInTheDocument();
   expect(screen.getByRole('heading', { level: 1, name: 'Account settings' })).toBeInTheDocument();
   const profile = within(screen.getByRole('region', { name: 'Profile' }));
   expect(await profile.findByLabelText('Business name')).toHaveValue('TEST FIXTURE ACCOUNT');
   expect(profile.getByRole('button', { name: 'Save profile' })).toBeEnabled();
   const address = within(screen.getByRole('region', { name: 'Address' }));
   expect(await address.findByDisplayValue('1 Test Street')).toBeInTheDocument();
   expect(address.getByRole('button', { name: 'Save address' })).toBeEnabled();
   const logo = within(screen.getByRole('region', { name: 'Logo' }));
   await waitFor(() => expect(logo.getByRole('img', { name: 'Company Logo' })).toHaveAttribute('src', 'data:image/png;base64,aGk='));
});

test('an account without a logo shows the letterhead guidance and has no upload control', async () => {
   fetchAccountInformation.mockResolvedValue({ status: 200, account: { accountData: { account_name: 'TEST FIXTURE ACCOUNT' } } });
   render(<AccountSettings />);
   await screen.findByDisplayValue('TEST FIXTURE ACCOUNT');

   const logo = within(screen.getByRole('region', { name: 'Logo' }));
   expect(logo.getByText('No logo uploaded')).toBeInTheDocument();
   expect(logo.getByText('Letterhead logos are managed per business under Settings > Billing businesses.')).toBeInTheDocument();
   expect(logo.queryByRole('img')).not.toBeInTheDocument();
   expect(screen.queryByText('Upload Logo')).not.toBeInTheDocument();
});

test('a failed account request shows a logo error instead of an empty logo status', async () => {
   fetchAccountInformation.mockResolvedValue([]);
   render(<AccountSettings />);
   const logo = within(screen.getByRole('region', { name: 'Logo' }));
   expect(await logo.findByText('Could not load logo')).toBeVisible();
   expect(logo.queryByText('No logo uploaded')).not.toBeInTheDocument();
   expect(logo.queryByRole('img')).not.toBeInTheDocument();
});

test('the six Address fields are small outlined inputs that keep their types and are what Save address sends', async () => {
   fetchAccountInformation.mockResolvedValue({
      status: 200,
      account: {
         accountData: {
            account_info_id: 1,
            account_name: 'TEST FIXTURE ACCOUNT',
            account_street: '1 Test Street',
            account_city: 'Testville',
            account_state: 'TS',
            account_zip: '12345',
            account_phone: '555-0100',
            account_email: 'before@example.test'
         }
      }
   });
   // A refused save leaves the typed values and the message on screen.
   putUpdateAccountAddress.mockResolvedValue({ status: 400, message: 'Address was not saved.' });
   render(<AccountSettings />);
   const address = within(screen.getByRole('region', { name: 'Address' }));
   await address.findByDisplayValue('1 Test Street');

   const fields = [
      ['Street address', 'text', '1 Test Street', '2 Test Street'],
      ['City', 'text', 'Testville', 'Newtown'],
      ['State', 'text', 'TS', 'NS'],
      ['Zip', 'text', '12345', '54321'],
      ['Phone', 'tel', '555-0100', '555-0199'],
      ['Email', 'email', 'before@example.test', 'after@example.test']
   ];
   for (const [label, type, loaded, typed] of fields) {
      const input = address.getByLabelText(label);
      expect(input).toHaveAttribute('type', type);
      expect(input.value).toBe(loaded);
      expect(input.closest('.MuiInputBase-root')).toHaveClass('MuiOutlinedInput-root', 'MuiInputBase-sizeSmall');
      fireEvent.change(input, { target: { value: typed } });
      expect(input.value).toBe(typed);
   }
   fireEvent.click(address.getByRole('button', { name: 'Save address' }));

   expect(await address.findByText('Address was not saved.')).toBeInTheDocument();
   expect(putUpdateAccountAddress).toHaveBeenCalledTimes(1);
   expect(putUpdateAccountAddress.mock.calls[0][0]).toMatchObject({
      account_info_id: 1,
      account_id: 9001,
      account_street: '2 Test Street',
      account_city: 'Newtown',
      account_state: 'NS',
      account_zip: '54321',
      account_phone: '555-0199',
      account_email: 'after@example.test'
   });
});

const addressAccount = {
   status: 200,
   account: { accountData: { account_info_id: 1, account_name: 'TEST FIXTURE ACCOUNT', account_street: '1 Test Street', account_state: 'TS', account_zip: '12345' } }
};

test('a saved address keeps its values, disables Save while saving and takes ZIP+4', async () => {
   fetchAccountInformation.mockResolvedValue(addressAccount);
   let finish;
   putUpdateAccountAddress.mockReturnValue(new Promise(resolve => { finish = resolve; }));
   render(<AccountSettings />);
   const address = within(screen.getByRole('region', { name: 'Address' }));
   await address.findByDisplayValue('1 Test Street');
   const zip = address.getByLabelText('Zip');
   expect(zip).toHaveAttribute('inputmode', 'numeric');
   expect(zip).toHaveAttribute('maxlength', '10');
   fireEvent.change(zip, { target: { value: '12345-6789' } });
   const state = address.getByLabelText('State');
   fireEvent.change(state, { target: { value: 'Ontario' } });
   const save = address.getByRole('button', { name: 'Save address' });
   fireEvent.click(save);
   fireEvent.click(save);
   expect(putUpdateAccountAddress).toHaveBeenCalledTimes(1);
   expect(save).toBeDisabled();
   expect(save).toHaveAttribute('aria-busy', 'true');
   finish({ status: 200, message: 'Address saved.' });
   expect(await address.findByText('Address saved.')).toBeInTheDocument();
   expect(address.getByLabelText('Street address')).toHaveValue('1 Test Street');
   expect(address.getByLabelText('Zip')).toHaveValue('12345-6789');
   expect(state).toHaveValue('Ontario');
   expect(address.getByRole('button', { name: 'Save address' })).toBeEnabled();
});

test('the first save\'s confirmation timer does not erase the error of a later failed save', async () => {
   jest.useFakeTimers();
   try {
      fetchAccountInformation.mockResolvedValue(addressAccount);
      putUpdateAccountAddress
         .mockResolvedValueOnce({ status: 200, message: 'Address saved.' })
         .mockRejectedValueOnce(new Error('Network Error'));
      render(<AccountSettings />);
      const address = within(screen.getByRole('region', { name: 'Address' }));
      await address.findByDisplayValue('1 Test Street');

      fireEvent.click(address.getByRole('button', { name: 'Save address' }));
      expect(await address.findByText('Address saved.')).toBeInTheDocument();
      fireEvent.click(address.getByRole('button', { name: 'Save address' }));
      expect(await address.findByText('Network Error')).toBeInTheDocument();

      act(() => {
         jest.advanceTimersByTime(5000);
      });
      expect(address.getByText('Network Error')).toBeInTheDocument();
   } finally {
      jest.useRealTimers();
   }
});

test('a failed address save shows the error and re-enables Save', async () => {
   fetchAccountInformation.mockResolvedValue(addressAccount);
   putUpdateAccountAddress.mockRejectedValue(new Error('Network Error'));
   render(<AccountSettings />);
   const address = within(screen.getByRole('region', { name: 'Address' }));
   await address.findByDisplayValue('1 Test Street');
   fireEvent.click(address.getByRole('button', { name: 'Save address' }));
   expect(await address.findByText('Network Error')).toBeInTheDocument();
   expect(address.getByRole('button', { name: 'Save address' })).toBeEnabled();
   expect(address.getByLabelText('Street address')).toHaveValue('1 Test Street');
});

test('address editing waits for a successful load, including after retry', async () => {
   let finish;
   fetchAccountInformation.mockRejectedValueOnce(new Error('Address unavailable'))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
   render(<UpdateAccountAddress />);
   const street = screen.getByLabelText('Street address');
   const save = screen.getByRole('button', { name: 'Save address' });
   expect(street).toBeDisabled();
   expect(save).toBeDisabled();
   expect(await screen.findByRole('alert')).toHaveTextContent('Address unavailable');
   expect(screen.getByLabelText('Billing address')).toBeDisabled();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(screen.getByRole('status')).toHaveTextContent('Loading account address');
   expect(street).toBeDisabled();
   await act(async () => finish(addressAccount));
   expect(street).toBeEnabled();
   expect(street).toHaveValue('1 Test Street');
   expect(save).toBeEnabled();
});
