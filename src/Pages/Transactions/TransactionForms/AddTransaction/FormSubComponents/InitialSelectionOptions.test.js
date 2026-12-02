import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { context } from '../../../../../App';
import { entitiesCall } from '../../../../../Services/ApiCalls/BillingEntitiesCalls';
import { postNewRetainer, postNewWriteOff } from '../../../../../Services/ApiCalls/PostCalls';
import Retainer from '../Retainer';
import WriteOff from '../WriteOff';
import InitialSelectionOptions from './InitialSelectionOptions';

jest.mock('../../../../../Services/ApiCalls/PostCalls', () => ({postNewRetainer: jest.fn(), postNewWriteOff: jest.fn()}));
jest.mock('../../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts', () => () => null);
jest.mock('../../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount', () => () => null);
jest.mock('../../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [], loading: false }));
jest.mock('../../../../Customer/CustomerForms/AddCustomer/NewCustomer', () => () => null);
jest.mock('../../../../Jobs/JobForms/AddJob/NewJob', () => () => null);

const clients = [{ customer_id: 7, display_name: 'Client One' }, { customer_id: 8, display_name: 'Client Two' }];
const invoice = { customer_invoice_id: 5, invoice_number: 'INV-5', remaining_balance_on_invoice: '1234.5', billing_entity_id: 2 };
function Form({page, initial = {}}) {
   const [items, setItems] = useState({ entityId: null, selectedCustomer: null, selectedInvoice: null, selectedJob: null, selectedTeamMember: null, ...initial });
   return <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2 } }}>
      <InitialSelectionOptions page={page} selectedItems={items} setSelectedItems={setItems}
         customerData={{ customersList: { activeCustomerData: { activeCustomers: clients } }, customerInvoiceData: { customerInvoices: [invoice] } }}/>
   </context.Provider>;
}
beforeEach(() => {
   sessionStorage.clear();
   entitiesCall.mockResolvedValue({ entities: [1,2].map(id => ({ billing_entity_id: id, name: 'Business ' + id, active: true, is_default: id === 1 })) });
});

test.each(['Retainer', 'Time', 'Charge', 'WriteOff', 'Payment'])('%s keeps the explicitly chosen business when picking and switching clients', async page => {
   render(<Form page={page}/>);
   const business = screen.getByLabelText(/Billing business/);
   await waitFor(() => expect(business).toHaveValue('1'));
   fireEvent.change(business, { target: { value: '2' } });
   for (const client of clients) {
      fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select client' }));
      fireEvent.click(await screen.findByRole('option', { name: client.display_name }));
      expect(business).toHaveValue('2');
   }
});

test('the job picker and its reload button become available after choosing a client', async () => {
   render(<Form page='Time'/>);
   const job = () => screen.getByRole('combobox', { name: 'Select job' });
   const reload = screen.getByRole('button', { name: 'Reload jobs for this client' });
   expect(job()).toBeDisabled();
   expect(job()).toHaveAccessibleDescription('Choose a client first');
   expect(reload).toHaveAttribute('aria-label', 'Reload jobs for this client');
   expect(reload).toBeDisabled();
   fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select client' }));
   fireEvent.click(await screen.findByRole('option', { name: 'Client One' }));
   expect(job()).toBeEnabled();
   expect(reload).toBeEnabled();
});

test('payment choices wait for a business and match the selected invoice by ID after a reload', async () => {
   entitiesCall.mockResolvedValue({entities: []});
   const view = render(<Form page='Payment' initial={{ selectedCustomer: clients[0] }}/>);
   const picker = () => screen.getByRole('combobox', { name: 'Select invoice for invoice payment' });
   expect(picker()).toHaveAccessibleDescription('Choose a billing business first');
   fireEvent.mouseDown(picker());
   expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
   view.rerender(<Form key='selected' page='Payment' initial={{ entityId: 2, selectedCustomer: clients[0], selectedInvoice: { ...invoice, customer_invoice_id: '5' } }}/>);
   expect(picker()).toHaveValue('INV-5 Remaining: $1,234.50');
   fireEvent.mouseDown(picker());
   expect(await screen.findByRole('option', { name: /INV-5.*Remaining: \$1,234.50/, selected: true })).toBeVisible();
});

test('a retainer with a client and an amount cannot post until a billing business is chosen', async () => {
   entitiesCall.mockResolvedValue({entities: []});
   render(<context.Provider value={{loggedInUser: {accountID: 1, userID: 2}}}>
      <Retainer customerData={{customersList: {activeCustomerData: {activeCustomers: clients}}}} setCustomerData={jest.fn()}/>
   </context.Provider>);
   fireEvent.mouseDown(screen.getByRole('combobox', {name: 'Select client'}));
   fireEvent.click(await screen.findByRole('option', {name: 'Client One'}));
   fireEvent.change(screen.getByLabelText('Payment amount'), {target: {value: '15'}});
   fireEvent.click(screen.getByRole('button', {name: 'Save retainer'}));
   expect(screen.getByRole('alert')).toHaveTextContent('Select a billing business.');
   expect(postNewRetainer).not.toHaveBeenCalled();
});

test('the new retainer form has no team-member field and submits once the other required fields are filled', async () => {
   postNewRetainer.mockResolvedValue({status: 200, message: 'saved', accountRetainersList: []});
   render(<context.Provider value={{loggedInUser: {accountID: 1, userID: 2}}}>
      <Retainer customerData={{customersList: {activeCustomerData: {activeCustomers: clients}}}} setCustomerData={jest.fn()}/>
   </context.Provider>);
   expect(screen.queryByRole('combobox', {name: 'Select team member'})).not.toBeInTheDocument();
   await waitFor(() => expect(screen.getByLabelText(/Billing business/)).toHaveValue('1'));
   fireEvent.mouseDown(screen.getByRole('combobox', {name: 'Select client'}));
   fireEvent.click(await screen.findByRole('option', {name: 'Client One'}));
   fireEvent.change(screen.getByLabelText('Payment amount'), {target: {value: '15'}});
   fireEvent.mouseDown(screen.getByRole('combobox', {name: 'Form of payment'}));
   fireEvent.click(await screen.findByRole('option', {name: 'Cash'}));
   fireEvent.mouseDown(screen.getByRole('combobox', {name: 'Type of hold'}));
   fireEvent.click(await screen.findByRole('option', {name: 'Retainer'}));
   expect(screen.getByRole('button', {name: 'Save retainer'})).toBeEnabled();
   fireEvent.click(screen.getByRole('button', {name: 'Save retainer'}));
   await waitFor(() => expect(postNewRetainer).toHaveBeenCalledTimes(1));
   expect(postNewRetainer.mock.calls[0][0]).not.toHaveProperty('selectedTeamMember');
});

test('the new write-off form has no team-member field and submits once the other required fields are filled', async () => {
   postNewWriteOff.mockResolvedValue({status: 200, message: 'saved', writeOffsList: [], invoicesList: []});
   render(<context.Provider value={{loggedInUser: {accountID: 1, userID: 2, accessLevel: 'admin'}}}>
      <WriteOff customerData={{customersList: {activeCustomerData: {activeCustomers: clients}}}} setCustomerData={jest.fn()}/>
   </context.Provider>);
   expect(screen.queryByRole('combobox', {name: 'Select team member'})).not.toBeInTheDocument();
   fireEvent.mouseDown(screen.getByRole('combobox', {name: 'Select client'}));
   fireEvent.click(await screen.findByRole('option', {name: 'Client One'}));
   fireEvent.change(screen.getByLabelText('Write-off amount'), {target: {value: '15'}});
   expect(screen.getByRole('button', {name: 'Save write-off'})).toBeEnabled();
   fireEvent.click(screen.getByRole('button', {name: 'Save write-off'}));
   await waitFor(() => expect(postNewWriteOff).toHaveBeenCalledTimes(1));
   expect(postNewWriteOff.mock.calls[0][0].loggedByUserID).toBe(2);
});
