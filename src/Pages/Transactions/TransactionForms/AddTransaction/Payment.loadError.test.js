import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { context } from '../../../../App';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import Payment from './Payment';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [], loading: false }));
jest.mock('../../../Customer/CustomerForms/AddCustomer/NewCustomer', () => () => null);
jest.mock('../../../Jobs/JobForms/AddJob/NewJob', () => () => null);

const businessId = 900101;
const customer = { customer_id: 4, display_name: 'Client One' };
const invoice = { customer_invoice_id: 5, invoice_number: 'INV-105', remaining_balance_on_invoice: 78, billing_entity_id: businessId };
const profile = invoices => ({ customerInvoiceData: { customerInvoices: invoices } });
const picker = () => screen.getByRole('combobox', { name: 'Select invoice for invoice payment' });
const selectClient = async () => {
   const customerData = {
      customersList: { activeCustomerData: { activeCustomers: [customer] } },
      teamMembersList: { activeUserData: { activeUsers: [] } }
   };
   render(
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2 } }}>
         <Payment customerData={customerData} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select client' }));
   fireEvent.click(await screen.findByRole('option', { name: 'Client One' }));
};

// The first lookup after choosing a client spans all businesses, to pick one.
beforeEach(() => sessionStorage.clear());

test('Retry checks invoices for the same client and business and restores the unpaid invoice', async () => {
   fetchCustomerProfileInformation.mockResolvedValueOnce(profile([invoice]))
      .mockResolvedValueOnce({ status: 500, message: 'Unavailable' })
      .mockResolvedValue(profile([invoice]));
   await selectClient();
   expect(await screen.findByRole('alert')).toHaveTextContent('Invoices for Client One could not be loaded. Unavailable');
   expect(picker()).toBeDisabled();
   expect(screen.queryByText(/statement shows \$0 due/)).not.toBeInTheDocument();
   expect(screen.queryByRole('checkbox', { name: /hold this payment/i })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   await screen.findByRole('checkbox', { name: /hold this payment/i });
   fireEvent.mouseDown(picker());
   expect(await screen.findByRole('option', { name: /INV-105.*Remaining: \$78.00/ })).toBeInTheDocument();
   expect(fetchCustomerProfileInformation.mock.calls).toEqual([
      [1, 2, 4, undefined, null, 'invoices'],
      ...Array(2).fill([1, 2, 4, undefined, businessId, 'invoices'])
   ]);
   userEvent.type(picker(), 'other invoice');
   expect(screen.getByText('No matching invoice')).toBeInTheDocument();
   expect(screen.queryByText(/statement shows \$0 due/)).not.toBeInTheDocument();
});

test('zero-balance guidance appears only after the lookup succeeds with no open invoices', async () => {
   let finish;
   fetchCustomerProfileInformation.mockResolvedValueOnce(profile([]))
      .mockImplementation(() => new Promise(resolve => { finish = resolve; }));
   await selectClient();
   await waitFor(() => expect(finish).toBeDefined());
   expect(picker()).toBeDisabled();
   expect(screen.queryByRole('checkbox', { name: /hold this payment/i })).not.toBeInTheDocument();

   await act(async () => finish(profile([])));
   fireEvent.mouseDown(picker());
   expect(await screen.findByText(/statement shows \$0 due/)).toBeInTheDocument();
});

test('a late empty response from the previous business cannot clear the current lookup error', async () => {
   entitiesCall.mockResolvedValue({ entities: [
      { billing_entity_id: businessId, name: 'First business', active: true, is_default: true },
      { billing_entity_id: 9, name: 'Second business', active: true }
   ] });
   let finishFirst;
   fetchCustomerProfileInformation.mockResolvedValueOnce(profile([]))
      .mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce({ status: 500, message: 'Unavailable' });
   await selectClient();
   await waitFor(() => expect(finishFirst).toBeDefined());
   fireEvent.change(screen.getByLabelText(/Billing business/), { target: { value: '9' } });
   expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');

   await act(async () => finishFirst(profile([])));
   expect(screen.getByRole('alert')).toHaveTextContent('Unavailable');
   expect(picker()).toBeDisabled();
   expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(1, 2, 4, undefined, 9, 'invoices');
});

test('a tree-only profile supplies the business and the invoice picker', async () => {
   fetchCustomerProfileInformation.mockResolvedValue({ customerInvoiceData: { treeGrid: { rows: [invoice] } } });
   await selectClient();
   await screen.findByRole('checkbox', { name: /hold this payment/i });
   fireEvent.mouseDown(picker());
   expect(await screen.findByRole('option', { name: /INV-105.*Remaining: \$78.00/ })).toBeVisible();
});
