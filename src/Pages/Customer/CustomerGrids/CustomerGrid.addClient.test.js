jest.mock('axios', () => ({}));
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Customers from './CustomerGrid';
import { context } from '../../../App';
import { fetchCustomers } from '../../../Services/ApiCalls/FetchCalls';
import { postNewCustomer } from '../../../Services/ApiCalls/PostCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomers: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postNewCustomer: jest.fn() }));
jest.mock('../../../Components/DataGrids/PaginationGrid', () => props => <div>{props.renderToolbarContent()}</div>);

const emptyPage = { customersList: { activeCustomerData: { grid: { rows: [], columns: [] }, pagination: { totalItems: 0 } } } };
const saved = { status: 200, message: 'Customer saved.', customersList: { rows: [] }, recurringCustomersList: {} };

beforeEach(() => {
   jest.clearAllMocks();
   fetchCustomers.mockResolvedValue(emptyPage);
});

test('the real Add client form: Save sits in the dialog footer, a pending save leaves Cancel usable, and a reopened draft survives the late answer', async () => {
   let finish;
   postNewCustomer.mockReturnValue(new Promise(resolve => { finish = resolve; }));
   render(<context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'synthetic' } }}><Customers customerData={{}} setCustomerData={() => {}} /></context.Provider>);
   expect(await screen.findByText('0 clients')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Add client' }));
   let dialog = screen.getByRole('dialog', { name: 'Add client' });
   fireEvent.change(within(dialog).getByLabelText('First Name'), { target: { value: 'Mary Ann' } });
   fireEvent.change(within(dialog).getByLabelText('Last Name'), { target: { value: 'Van Buren' } });
   const save = within(dialog).getByRole('button', { name: 'Save client' });
   expect(save.closest('.MuiDialogActions-root')).not.toBeNull();
   expect(within(dialog).getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);

   fireEvent.click(save);
   expect(postNewCustomer).toHaveBeenCalledTimes(1);
   expect(save).toBeDisabled();
   const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
   expect(cancel).toBeEnabled();
   fireEvent.click(cancel);
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

   // Reopening starts a fresh draft with Save available.
   fireEvent.click(screen.getByRole('button', { name: 'Add client' }));
   dialog = screen.getByRole('dialog', { name: 'Add client' });
   expect(within(dialog).getByLabelText('First Name')).toHaveValue('');
   expect(within(dialog).getByRole('button', { name: 'Save client' })).toBeEnabled();
   fireEvent.change(within(dialog).getByLabelText('First Name'), { target: { value: 'Client B' } });

   const before = fetchCustomers.mock.calls.length;
   await act(async () => finish(saved));
   await waitFor(() => expect(fetchCustomers.mock.calls.length).toBeGreaterThan(before));
   expect(screen.getByRole('dialog', { name: 'Add client' })).toBeInTheDocument();
   expect(within(screen.getByRole('dialog', { name: 'Add client' })).getByLabelText('First Name')).toHaveValue('Client B');
   expect(postNewCustomer).toHaveBeenCalledTimes(1);
});
