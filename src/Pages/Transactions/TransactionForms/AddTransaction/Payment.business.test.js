import { postNewPayment } from '../../../../Services/ApiCalls/PostCalls';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { context } from '../../../../App';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import Payment from './Payment';
import { preferredPaymentEntity } from './FormSubComponents/usePreferredPaymentEntity';

jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewPayment: jest.fn() }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [], loading: false }));
jest.mock('../../../Customer/CustomerForms/AddCustomer/NewCustomer', () => () => null);
jest.mock('../../../Jobs/JobForms/AddJob/NewJob', () => () => null);

const customer = { customer_id: 4, display_name: 'Client One' };
const invoice = (id, business, remaining = 78) => ({ customer_invoice_id: id, invoice_number: `INV-${id}`, remaining_balance_on_invoice: remaining, billing_entity_id: business });
const businesses = defaultId => ({ entities: [1, 2].map(id => ({ billing_entity_id: id, name: `Business ${id}`, active: true, is_default: id === defaultId })) });
// The lookup without a business answers with every business's invoices.
const answer = invoices => fetchCustomerProfileInformation.mockImplementation(async (a, u, c, t, entityId) => ({
   customerInvoiceData: { customerInvoices: invoices.filter(row => !entityId || row.billing_entity_id === entityId) }
}));
const picker = () => screen.getByLabelText(/Billing business/);
const selectClient = async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2 } }}>
         <Payment customerData={{ customersList: { activeCustomerData: { activeCustomers: [customer] } }, teamMembersList: { activeUserData: { activeUsers: [] } } }} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select client' }));
   fireEvent.click(await screen.findByRole('option', { name: 'Client One' }));
};

beforeEach(() => sessionStorage.clear());

test('choosing a client selects the one business with an open invoice over the default, and it can be changed', async () => {
   entitiesCall.mockResolvedValue(businesses(1));
   answer([invoice(5, 2), invoice(6, 1, 0)]);
   await selectClient();
   expect(await screen.findByRole('checkbox', { name: /hold this payment/i })).toBeEnabled();
   expect(picker()).toHaveValue('2');
   expect(screen.getByRole('combobox', { name: 'Select invoice for invoice payment' })).toBeEnabled();
   expect(screen.getByRole('button', { name: 'Save payment' })).toBeEnabled();

   fireEvent.change(picker(), { target: { value: '1' } });
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(1, 2, 4, undefined, 1, 'invoices'));
   expect(picker()).toHaveValue('1');
});

test('open invoices at several businesses fall back to the default business', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   answer([invoice(5, 1), invoice(6, 2)]);
   await selectClient();
   await screen.findByRole('checkbox', { name: /hold this payment/i });
   expect(picker()).toHaveValue('2');
});

test('a business remembered from earlier work does not beat the account default, and a manual choice stays', async () => {
   sessionStorage.setItem('ds2.business.1.4', '1');
   entitiesCall.mockResolvedValue(businesses(2));
   answer([invoice(5, 1), invoice(6, 2)]);
   await selectClient();
   await screen.findByRole('checkbox', { name: /hold this payment/i });
   expect(picker()).toHaveValue('2');

   fireEvent.change(picker(), { target: { value: '1' } });
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(1, 2, 4, undefined, 1, 'invoices'));
   await screen.findByRole('checkbox', { name: /hold this payment/i });
   expect(picker()).toHaveValue('1');
});

test('a failed business lookup selects nothing, not even the default, and Retry resolves it', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   answer([invoice(5, 1)]);
   fetchCustomerProfileInformation.mockResolvedValueOnce({ status: 500, message: 'Unavailable' });
   await selectClient();
   expect(await screen.findByRole('alert')).toHaveTextContent('The billing business for Client One could not be worked out. Unavailable');
   await waitFor(() => expect(picker()).toBeEnabled());
   expect(picker()).toHaveValue('');
   expect(screen.getByRole('button', { name: 'Save payment' })).toBeDisabled();
   expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(1);

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   await waitFor(() => expect(picker()).toHaveValue('1'));
   expect(await screen.findByRole('checkbox', { name: /hold this payment/i })).toBeEnabled();
   expect(screen.queryByText(/could not be worked out/)).not.toBeInTheDocument();
});

test('after a failed business lookup the chosen business loads its invoices', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   answer([invoice(5, 1)]);
   fetchCustomerProfileInformation.mockResolvedValueOnce({ status: 500, message: 'Unavailable' });
   await selectClient();
   await screen.findByRole('alert');
   await waitFor(() => expect(picker()).toBeEnabled());

   fireEvent.change(picker(), { target: { value: '1' } });
   expect(await screen.findByRole('checkbox', { name: /hold this payment/i })).toBeEnabled();
   expect(picker()).toHaveValue('1');
   expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(1, 2, 4, undefined, 1, 'invoices');
   expect(screen.queryByText(/could not be worked out/)).not.toBeInTheDocument();
});

test('an ambiguous client with no default business waits for the user', async () => {
   entitiesCall.mockResolvedValue(businesses(null));
   answer([invoice(5, 1), invoice(6, 2)]);
   await selectClient();
   expect(await screen.findByText('Choose a billing business first')).toBeInTheDocument();
   await waitFor(() => expect(picker()).toBeEnabled());
   expect(picker()).toHaveValue('');
   expect(screen.getByRole('button', { name: 'Save payment' })).toBeDisabled();
   expect(screen.queryByRole('checkbox', { name: /hold this payment/i })).not.toBeInTheDocument();
});

test('the referenced invoice decides the business; otherwise only a single open business does', () => {
   const rows = [invoice(5, 1), invoice(6, 2)];
   expect(preferredPaymentEntity(rows, 'INV-6')).toBe(2);
   expect(preferredPaymentEntity(rows, 5)).toBe(1);
   expect(preferredPaymentEntity(rows, 'unknown')).toBeNull();
   expect(preferredPaymentEntity(rows)).toBeNull();
   // A newer paid statement at one business does not hide the other's open invoice.
   expect(preferredPaymentEntity([{ ...invoice(5, 1), invoice_date: '2026-01-31' }, { ...invoice(6, 2, 0), invoice_date: '2026-09-30' }])).toBe(1);
   expect(preferredPaymentEntity([])).toBeNull();
});

test('creating a payment shows the database refusal and leaves the amount in the form', async () => {
   entitiesCall.mockResolvedValue(businesses(1));
   answer([]);
   postNewPayment.mockRejectedValueOnce({ message: 'Request failed with status code 500', response: { status: 500, data: { message: 'Payment could not be recorded.' } } });
   await selectClient();
   fireEvent.click(await screen.findByRole('checkbox', { name: /hold this payment/i }));
   fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Form of payment' }));
   fireEvent.click(await screen.findByRole('option', { name: 'Cash' }));
   fireEvent.change(screen.getByLabelText('Payment amount'), { target: { value: '25' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
   expect(await screen.findByRole('alert')).toHaveTextContent('Payment could not be recorded.');
   expect(screen.getByLabelText('Payment amount')).toHaveValue(25);
});
