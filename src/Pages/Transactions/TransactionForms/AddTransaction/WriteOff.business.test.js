import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';
import { postNewWriteOff } from '../../../../Services/ApiCalls/PostCalls';
import { fetchCustomerProfileInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../../App';
import WriteOff from './WriteOff';

jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewWriteOff: jest.fn() }));
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [], loading: false }));
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts', () => () => null);
jest.mock('../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount', () => () => null);
jest.mock('../../../Customer/CustomerForms/AddCustomer/NewCustomer', () => () => null);
jest.mock('../../../Jobs/JobForms/AddJob/NewJob', () => () => null);

const customer = { customer_id: 4, display_name: 'Client One' };
const invoice = (id, business, remaining = 78) => ({ customer_invoice_id: id, invoice_number: `INV-${id}`, remaining_balance_on_invoice: remaining, billing_entity_id: business });
const businesses = defaultId => ({ entities: [1, 2].map(id => ({ billing_entity_id: id, name: `Business ${id}`, active: true, is_default: id === defaultId })) });
const answer = invoices => fetchCustomerProfileInformation.mockImplementation(async () => ({ customerInvoiceData: { customerInvoices: invoices } }));
const picker = () => screen.getByLabelText(/Billing business/);
const mount = props => render(
   <context.Provider value={{ loggedInUser: { accountID: 1, userID: 2, accessLevel: 'admin' } }}>
      <WriteOff customerData={{ customersList: { activeCustomerData: { activeCustomers: [customer] } } }} setCustomerData={jest.fn()} {...props} />
   </context.Provider>
);
const selectClient = async () => {
   fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select client' }));
   fireEvent.click(await screen.findByRole('option', { name: 'Client One' }));
};

beforeEach(() => sessionStorage.clear());

test('with no page business, it opens on the account default, not a business remembered from earlier work', async () => {
   sessionStorage.setItem('ds2.business.1.account', '1');
   entitiesCall.mockResolvedValue(businesses(2));
   mount();
   await waitFor(() => expect(picker()).toHaveValue('2'));
});

test('the business selected on the page is the default', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   mount({ defaultEntityId: 1 });
   await waitFor(() => expect(picker()).toHaveValue('1'));
});

test('choosing a client with open statements in one business selects it; several fall back to the page business', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   answer([invoice(5, 1), invoice(6, 2, 0)]);
   mount();
   await waitFor(() => expect(picker()).toHaveValue('2'));
   await selectClient();
   await waitFor(() => expect(picker()).toHaveValue('1'));
});

test('open statements in several businesses keep the default', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   answer([invoice(5, 1), invoice(6, 2)]);
   mount();
   await selectClient();
   await waitFor(() => expect(fetchCustomerProfileInformation).toHaveBeenCalled());
   await waitFor(() => expect(picker()).toHaveValue('2'));
});

test('a successful save reports the message to the page', async () => {
   entitiesCall.mockResolvedValue(businesses(2));
   answer([]);
   postNewWriteOff.mockResolvedValue({ status: 200, message: 'Write-off saved for Client One.' });
   const onSaved = jest.fn();
   mount({ onSaved });
   await selectClient();
   await waitFor(() => expect(picker()).toHaveValue('2'));
   fireEvent.change(screen.getByLabelText('Reason for write-off'), { target: { value: 'Courtesy' } });
   fireEvent.change(screen.getByLabelText('Write-off amount'), { target: { value: '2' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save write-off' }));
   await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Write-off saved for Client One.'));
});
