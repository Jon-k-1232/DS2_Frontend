jest.mock('axios', () => ({}));
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import NewCustomer from './NewCustomer';
import AutoCompleteWithDialog from '../../../../Components/Dialogs/AutoCompleteWithDialog';
import { context } from '../../../../App';
import { postNewCustomer } from '../../../../Services/ApiCalls/PostCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewCustomer: jest.fn() }));

const success = { status: 200, message: 'Customer saved.', customersList: { rows: [] }, recurringCustomersList: {} };
function mount(props = {}) {
   const update = jest.fn();
   render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
      <NewCustomer customerData={{}} setCustomerData={update} {...props} />
   </context.Provider>);
   return update;
}
function setup(props) {
   const update = mount(props);
   fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Mary Ann' } });
   fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Van Buren' } });
   return update;
}
beforeEach(() => jest.clearAllMocks());

test('a pending save disables submission and rapid clicks send one customer', async () => {
   let finish;
   postNewCustomer.mockReturnValue(new Promise(resolve => { finish = resolve; }));
   const update = setup();
   const button = screen.getByRole('button', { name: 'Save client', exact: true });
   fireEvent.click(button); fireEvent.click(button);
   expect(postNewCustomer).toHaveBeenCalledTimes(1);
   expect(button).toBeDisabled();
   await act(async () => finish(success));
   expect(update).toHaveBeenCalledTimes(1);
   expect(screen.getByLabelText('First name')).toHaveValue('');
   expect(screen.getByRole('alert')).toHaveTextContent('Customer saved.');
});

test('lost confirmation is visible, retains the draft and permits an explicit retry', async () => {
   postNewCustomer.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValueOnce(success);
   const update = setup();
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   expect(await screen.findByRole('alert')).toHaveTextContent(/Network Error.*check the client list/i);
   expect(screen.getByLabelText('First name')).toHaveValue('Mary Ann');
   expect(screen.getByLabelText('Last name')).toHaveValue('Van Buren');
   expect(update).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
   expect(postNewCustomer).toHaveBeenCalledTimes(2);
});

test.each([400, 403])('an HTTP %i refusal retains the draft and displays the server message', async status => {
   postNewCustomer.mockRejectedValueOnce({ message: `Request failed with status code ${status}`, response: { status, data: { message: 'Not authorized to create this client.' } } });
   const update = setup();
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Not authorized to create this client.');
   expect(screen.getByRole('alert')).not.toHaveTextContent('Check the client list');
   expect(screen.getByLabelText('First name')).toHaveValue('Mary Ann');
   expect(screen.getByRole('button', { name: 'Save client', exact: true })).toBeEnabled();
   expect(update).not.toHaveBeenCalled();
});

test('a body-status refusal retains the draft and allows correction', async () => {
   postNewCustomer.mockResolvedValueOnce({ status: 400, message: 'A client name is required.' });
   const update = setup();
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   expect(await screen.findByRole('alert')).toHaveTextContent('A client name is required.');
   expect(screen.getByLabelText('First name')).toHaveValue('Mary Ann');
   expect(screen.getByRole('button', { name: 'Save client', exact: true })).toBeEnabled();
   expect(update).not.toHaveBeenCalled();
});

test('Save client with every field blank is blocked with First Name and Last Name errors', () => {
   mount();
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   expect(postNewCustomer).not.toHaveBeenCalled();
   expect(screen.getByLabelText('First name')).toBeInvalid();
   expect(screen.getByText('First name is required.')).toBeInTheDocument();
   expect(screen.getByText('Last name is required.')).toBeInTheDocument();
   // The errors clear as the fields are corrected.
   fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Mary Ann' } });
   expect(screen.queryByText('First name is required.')).not.toBeInTheDocument();
   expect(screen.getByText('Last name is required.')).toBeInTheDocument();
});

test('a business needs its company name, not a first and last name', async () => {
   postNewCustomer.mockResolvedValueOnce(success);
   const update = mount();
   fireEvent.click(screen.getByLabelText('Business'));
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   expect(postNewCustomer).not.toHaveBeenCalled();
   expect(screen.getByText('Business name is required.')).toBeInTheDocument();
   fireEvent.change(screen.getByLabelText('Business name'), { target: { value: 'Acme Ltd' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
   expect(postNewCustomer).toHaveBeenCalledTimes(1);
});

test('onSuccess is called once after a saved client and not after a refused one', async () => {
   const onSuccess = jest.fn();
   postNewCustomer.mockResolvedValueOnce({ status: 400, message: 'No.' }).mockResolvedValueOnce(success);
   setup({ onSuccess });
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   expect(await screen.findByRole('alert')).toHaveTextContent('No.');
   expect(onSuccess).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('button', { name: 'Save client', exact: true }));
   await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
});

test('added from a client picker, the footer is the picker dialog\'s, shown once, and Save client saves and closes it', async () => {
   postNewCustomer.mockResolvedValueOnce(success);
   const onAdded = jest.fn();
   function Picker() {
      const [dialogOpen, setDialogOpen] = React.useState(true);
      return (
         <AutoCompleteWithDialog dialogTitle='Add client' dialogOpen={dialogOpen} setDialogOpen={setDialogOpen} onAdded={onAdded}
            autoCompleteProps={{ autoCompleteLabel: 'Select Client', autoCompleteOptionsList: [], optionLabelProperty: 'display_name', valueTestProperty: 'customer_id', addedOptionLabel: 'Add New Client', selectedOption: null, handleAutocompleteChange: () => {} }}>
            <NewCustomer customerData={{}} setCustomerData={() => {}} />
         </AutoCompleteWithDialog>
      );
   }
   render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}><Picker /></context.Provider>);
   const dialog = await screen.findByRole('dialog', { name: 'Add client' });
   const actions = dialog.querySelector('.MuiDialogActions-root');
   expect(within(actions).getAllByRole('button').map(button => button.textContent)).toEqual(['Cancel', 'Save client']);
   expect(within(dialog).getAllByRole('button', { name: 'Save client' })).toHaveLength(1);
   expect(within(dialog).getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);

   fireEvent.change(within(dialog).getByLabelText('First name'), { target: { value: 'Mary Ann' } });
   fireEvent.change(within(dialog).getByLabelText('Last name'), { target: { value: 'Van Buren' } });
   fireEvent.click(within(actions).getByRole('button', { name: 'Save client' }));
   await waitFor(() => expect(onAdded).toHaveBeenCalledWith(success));
   expect(postNewCustomer).toHaveBeenCalledTimes(1);
   await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add client' })).not.toBeInTheDocument());
});

test('Zip accepts ZIP+4 as text and State stays free text with USPS suggestions', () => {
   mount();
   const zip = screen.getByLabelText('Zip');
   expect(zip).toHaveAttribute('type', 'text');
   expect(zip).toHaveAttribute('inputmode', 'numeric');
   expect(zip).toHaveAttribute('maxlength', '10');
   fireEvent.change(zip, { target: { value: '85001-1234' } });
   expect(zip).toHaveValue('85001-1234');
   const state = screen.getByLabelText('State');
   fireEvent.change(state, { target: { value: 'Ontario' } });
   expect(state).toHaveValue('Ontario');
   fireEvent.change(state, { target: { value: 'A' } });
   fireEvent.keyDown(state, { key: 'ArrowDown' });
   expect(screen.getByRole('option', { name: 'AZ' })).toBeInTheDocument();
});
