import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import CustomerProfileSubRoutes from './CustomerProfileSubRoutes';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import { fetchCustomerProfileInformation } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchCustomerProfileInformation: jest.fn() }));
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));

// The profile header is real; the tab pages are not under test.
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileInvoices', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileTransactions', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileJobs', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfilePayments', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerRetainers', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileExplain', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileAIAudit', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/CustomerProfileAuditRecord', () => () => null);
jest.mock('../../../Pages/Customer/CustomerProfile/EditCustomerProfile', () => () => null);

const entities = [
   { billing_entity_id: 2, name: 'Tax', active: true, is_default: false },
   { billing_entity_id: 3, name: 'Books', active: true, is_default: true }
];
const balanceRow = (id, activity = {}) => ({
   billing_entity_id: id,
   billed: 0,
   nextStatement: 0,
   heldFunds: 0,
   heldReceiptCredit: 0,
   ...activity
});
const mockBalances = rows => entitiesCall.mockImplementation(async path => (path ? { balances: rows } : { entities }));

function Where() {
   const location = useLocation();
   const navigate = useNavigate();
   return (
      <>
         <div data-testid='where'>{location.pathname + location.search + location.hash}</div>
         <button onClick={() => navigate(-1)}>Back</button>
         <Link to='/clients/8'>Next client</Link>
         {/* Stays on the mounted profile: no redirect to the opening tab, no business to choose. */}
         <Link to='/clients/8/statements?entityId=2'>Next client statements</Link>
      </>
   );
}
const renderProfile = url =>
   render(
      <MemoryRouter future={{v7_startTransition:true}} initialEntries={['/clients', url]} initialIndex={1}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'Admin' } }}>
            <Where />
            <Routes>
               <Route path='/clients' element={<div>Client list</div>} />
               <Route path='/clients/:customerId/*' element={<CustomerProfileSubRoutes customerData={{}} setCustomerData={() => {}} />} />
            </Routes>
         </context.Provider>
      </MemoryRouter>
   );
const url = () => screen.getByTestId('where').textContent;
const picker = () => within(screen.getByRole('group', { name: 'Business' }));
const pickerShows = value => waitFor(() => expect(picker().getByRole('button', { pressed: true })).toHaveValue(value));
const profileLoads = () => fetchCustomerProfileInformation.mock.calls.map(call => [call[2], call[4]]);
// Reads of the balances; the calls without a path list the businesses.
const balanceReads = () => entitiesCall.mock.calls.filter(([path]) => path);
// The header's Current Balance is the selected business's invoice preview: 200 for Tax, 300 for Books.
const currentBalance = () => screen.getByRole('group', { name: 'Current balance' }).textContent;

beforeEach(() => {
   fetchCustomerProfileInformation.mockImplementation(async (accountID, userID, customerID) => ({
      status: 200,
      customerData: { customerData: { customer_id: customerID, customer_name: `Client ${customerID}` } }
   }));
   postInvoiceCreation.mockImplementation(async configuration => ({
      status: 200,
      invoicesWithDetail: [{ invoiceTotal: configuration.invoiceCreationSettings.entityId * 100 }]
   }));
});

it.each(['billed', 'nextStatement', 'heldFunds', 'heldReceiptCredit'])('selects the only business with a non-zero %s', async field => {
   mockBalances([balanceRow(2, { [field]: -25 }), balanceRow(3, { billed: '0.00' })]);
   renderProfile('/clients/7');

   expect(await screen.findByText('$200.00')).toBeInTheDocument();
   expect(url()).toBe('/clients/7/statements?entityId=2');
   await pickerShows('2');
   expect(balanceReads()).toEqual([['/balances?customerId=7']]);
   // One profile load, for the chosen business only.
   expect(profileLoads()).toEqual([[7, 2]]);
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();

   // The choice replaced the history entry, so Back leaves the profile.
   fireEvent.click(screen.getByRole('button', { name: 'Back' }));
   expect(url()).toBe('/clients');
});

it('selects the account default when several businesses have activity', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3, { heldFunds: 5 })]);
   renderProfile('/clients/7');

   expect(await screen.findByText('$300.00')).toBeInTheDocument();
   expect(url()).toBe('/clients/7/statements?entityId=3');
   await pickerShows('3');
   expect(profileLoads()).toEqual([[7, 3]]);
});

it.each([
   ['active', { active: true }],
   ['inactive', { active: false }],
   ['without an active flag', {}]
])('selects the default business when no business has activity and the default is %s', async (_, status) => {
   const accountEntities = [entities[0], { billing_entity_id: 3, name: 'Books', is_default: true, ...status }];
   entitiesCall.mockImplementation(async path => (path ? { balances: [balanceRow(2), balanceRow(3)] } : { entities: accountEntities }));
   renderProfile('/clients/7');

   expect(await screen.findByText('$300.00')).toBeInTheDocument();
   expect(url()).toBe('/clients/7/statements?entityId=3');
   await pickerShows('3');
   expect(profileLoads()).toEqual([[7, 3]]);
});

it('changing the Business selector replaces entityId and reloads the header, and tabs keep the choice', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3, { heldFunds: 5 })]);
   renderProfile('/clients/7');
   await screen.findByText('$300.00');
   await screen.findByRole('button', { name: 'Tax' });
   expect(picker().getAllByRole('button').map(option => option.textContent)).toEqual(['Tax', 'Books']);
   expect(screen.queryByRole('button', { name: 'All businesses' })).not.toBeInTheDocument();

   fireEvent.click(picker().getByRole('button', { name: 'Tax' }));

   expect(await screen.findByText('$200.00')).toBeInTheDocument();
   expect(screen.queryByText('$300.00')).not.toBeInTheDocument();
   expect(currentBalance()).toContain('$200.00');
   expect(url()).toBe('/clients/7/statements?entityId=2');
   expect(profileLoads()).toEqual([[7, 3], [7, 2]]);

   fireEvent.click(screen.getByRole('tab', { name: 'Credits & retainers' }));
   await screen.findByText('$200.00');
   expect(url()).toBe('/clients/7/credits?entityId=2');
   expect(balanceReads()).toHaveLength(1);
});

const loaded = customerID => ({ status: 200, customerData: { customerData: { customer_id: customerID, customer_name: `Client ${customerID}` } } });
// The next profile read stays pending until the returned function is called.
const holdNextProfile = () => {
   let finish;
   fetchCustomerProfileInformation.mockImplementationOnce(() => new Promise(resolve => (finish = resolve)));
   return response => act(async () => finish(response));
};
const loadingSections = ['Loading balances', 'Loading billing and balances', 'Loading recurring plan'];

it('keeps the client card, the toggle and its focus while another business loads', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3, { heldFunds: 5 })]);
   renderProfile('/clients/7');
   await screen.findByText('$300.00');
   const card = screen.getByRole('region', { name: 'Client summary' });
   const tax = await screen.findByRole('button', { name: 'Tax' });
   const finish = holdNextProfile();

   tax.focus();
   fireEvent.click(tax);

   expect(url()).toBe('/clients/7/statements?entityId=2');
   expect(screen.getByRole('region', { name: 'Client summary' })).toBe(card);
   expect(within(card).getByRole('heading', { name: 'Client 7' })).toBeVisible();
   expect(within(card).getByText('Client #7')).toBeVisible();
   expect(within(card).getByRole('definition', { name: 'Contact name' })).toHaveTextContent('Client 7');
   expect(within(card).getByRole('button', { name: 'Edit client' })).toBeVisible();
   expect(picker().getByRole('button', { pressed: true })).toBe(tax);
   expect(tax).toHaveFocus();
   // Only the tiles and the two business columns wait; nothing of the old business is left in them.
   expect(within(card).getAllByRole('status').map(status => status.getAttribute('aria-label'))).toEqual(loadingSections);
   // The tile stays visible with a pending value; the previous business's amount is gone.
   expect(screen.getByRole('group', { name: 'Current balance' })).toBeVisible();
   expect(screen.getByRole('group', { name: 'Current balance' })).not.toHaveTextContent('$300.00');
   expect(screen.queryByRole('definition', { name: 'Outstanding total' })).not.toBeInTheDocument();
   expect(screen.queryByRole('definition', { name: 'Recurring client' })).not.toBeInTheDocument();

   await finish(loaded(7));

   expect(await screen.findByText('$200.00')).toBeVisible();
   expect(within(card).queryByRole('status')).not.toBeInTheDocument();
   expect(tax).toHaveFocus();
});

it('does not keep one client’s card while another client loads', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7');
   await screen.findByText('$200.00');
   const finish = holdNextProfile();

   fireEvent.click(screen.getByRole('link', { name: 'Next client statements' }));

   expect(screen.getByRole('region', { name: 'Loading client summary', busy: true })).toBeVisible();
   expect(screen.queryByRole('heading', { name: 'Client 7' })).not.toBeInTheDocument();
   await waitFor(() => expect(profileLoads()).toEqual([[7, 2], [8, 2]]));
   expect(screen.queryByRole('heading', { name: 'Client 7' })).not.toBeInTheDocument();

   await finish(loaded(8));
   expect(await screen.findByRole('heading', { name: 'Client 8' })).toBeVisible();
});

it('chooses again for another client', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7');
   await screen.findByText('$200.00');
   await screen.findByRole('button', { name: 'Books' });
   fireEvent.click(picker().getByRole('button', { name: 'Books' }));
   await screen.findByText('$300.00');

   fireEvent.click(screen.getByRole('link', { name: 'Next client' }));

   await screen.findByText('$200.00');
   expect(url()).toBe('/clients/8/statements?entityId=2');
   expect(entitiesCall).toHaveBeenCalledWith('/balances?customerId=8');
   expect(profileLoads()).toEqual([[7, 2], [7, 3], [8, 2]]);
});

it('keeps the bookmark fragment and the other parameters when it writes the business into the URL', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7/receipts?keep=1#receipts');

   expect(await screen.findByText('$200.00')).toBeInTheDocument();
   expect(url()).toBe('/clients/7/receipts?keep=1&entityId=2#receipts');

   await screen.findByRole('button', { name: 'Books' });
   fireEvent.click(picker().getByRole('button', { name: 'Books' }));
   await screen.findByText('$300.00');
   expect(url()).toBe('/clients/7/receipts?keep=1&entityId=3#receipts');

   // Both writes replaced the history entry.
   fireEvent.click(screen.getByRole('button', { name: 'Back' }));
   expect(url()).toBe('/clients');
});

it('keeps an entityId that is already in the URL', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7?entityId=3');

   expect(await screen.findByText('$300.00')).toBeInTheDocument();
   await pickerShows('3');
   expect(url()).toBe('/clients/7/statements?entityId=3');
   expect(profileLoads()).toEqual([[7, 3]]);
   expect(balanceReads()).toEqual([]);
});

it.each(['0', '', 'abc', '-1', '999'])('replaces the unusable entityId "%s" with the opening business', async value => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile(`/clients/7?entityId=${value}`);

   expect(await screen.findByText('$200.00')).toBeInTheDocument();
   expect(url()).toBe('/clients/7/statements?entityId=2');
   expect(profileLoads()).toEqual([[7, 2]]);
});

it.each([
   ['fails', () => Promise.reject(new Error('Balances unavailable.')), 'Balances unavailable.'],
   ['returns no balance list', () => Promise.resolve({}), 'Unable to load balances.']
])('opens the default business and says so when the activity lookup %s', async (_, lookup, message) => {
   entitiesCall.mockImplementation(path => (path ? lookup() : Promise.resolve({ entities })));
   renderProfile('/clients/7');

   expect(await screen.findByText('$300.00')).toBeInTheDocument();
   expect(screen.getByRole('alert')).toHaveTextContent(`the default business is shown. ${message}`);
   expect(url()).toBe('/clients/7/statements?entityId=3');
   expect(profileLoads()).toEqual([[7, 3]]);

   await screen.findByRole('button', { name: 'Tax' });
   fireEvent.click(picker().getByRole('button', { name: 'Tax' }));
   await screen.findByText('$200.00');
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('a client that does not exist (balances 404) opens the default business without a second "could not check" alert', async () => {
   const notFound = Object.assign(new Error('Request failed with status code 404'), { response: { status: 404, data: { status: 404, message: 'Client not found.' } } });
   entitiesCall.mockImplementation(path => (path ? Promise.reject(notFound) : Promise.resolve({ entities })));
   renderProfile('/clients/7');

   expect(await screen.findByText('$300.00')).toBeInTheDocument();
   expect(url()).toBe('/clients/7/statements?entityId=3');
   expect(screen.queryByText(/Could not check which business/)).not.toBeInTheDocument();
});

it('loads no profile without the business list, and Retry reads it again', async () => {
   entitiesCall.mockRejectedValueOnce(new Error('Businesses unavailable.'));
   renderProfile('/clients/7?entityId=3');

   expect(await screen.findByRole('alert')).toHaveTextContent('Businesses unavailable.');
   expect(fetchCustomerProfileInformation).not.toHaveBeenCalled();

   mockBalances([balanceRow(3, { billed: 1 })]);
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('$300.00')).toBeInTheDocument();
   expect(profileLoads()).toEqual([[7, 3]]);
});

it('loads no profile until the balances decide, and keeps a tab opened in the meantime', async () => {
   let finish;
   entitiesCall.mockImplementation(path => (path ? new Promise(resolve => (finish = resolve)) : Promise.resolve({ entities })));
   renderProfile('/clients/7?workThroughDate=2026-10-15');

   expect(screen.getByRole('region', { name: 'Loading client summary', busy: true })).toBeVisible();
   await waitFor(() => expect(finish).toBeDefined());
   expect(fetchCustomerProfileInformation).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('tab', { name: 'Work' }));

   await act(async () => finish({ balances: [balanceRow(2, { billed: 100 })] }));

   await screen.findByText('$200.00');
   expect(url()).toBe('/clients/7/work?workThroughDate=2026-10-15&entityId=2');
   expect(profileLoads()).toEqual([[7, 2]]);
});

it('keeps Edit client when the business resolves during the tab navigation', async () => {
   let finish;
   entitiesCall.mockImplementation(path => path ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ entities }));
   renderProfile('/clients/7/statements');
   await waitFor(() => expect(finish).toBeDefined());

   const editTab = screen.getByRole('tab', { name: 'Edit client' });
   // Resolve the lookup before React commits the tab click.
   await act(async () => {
      editTab.click();
      finish({ balances: [balanceRow(2, { billed: 100 })] });
   });

   await screen.findByText('$200.00');
   expect(url()).toBe('/clients/7/edit?entityId=2');
});

it('ignores the balances of a client the user has already left', async () => {
   const finish = {};
   entitiesCall.mockImplementation(path => (path ? new Promise(resolve => (finish[path.split('=')[1]] = resolve)) : Promise.resolve({ entities })));
   renderProfile('/clients/7');
   await waitFor(() => expect(finish[7]).toBeDefined());
   fireEvent.click(screen.getByRole('link', { name: 'Next client' }));
   await waitFor(() => expect(finish[8]).toBeDefined());

   await act(async () => finish[7]({ balances: [balanceRow(3, { billed: 100 })] }));
   expect(url()).toBe('/clients/8/statements');
   expect(fetchCustomerProfileInformation).not.toHaveBeenCalled();

   await act(async () => finish[8]({ balances: [balanceRow(2, { billed: 100 })] }));
   await screen.findByText('$200.00');
   expect(url()).toBe('/clients/8/statements?entityId=2');
   expect(profileLoads()).toEqual([[8, 2]]);
});

const renderPicker = async count => {
   const businesses = [...entities, { billing_entity_id: 4, name: 'Closed', active: false },
      { billing_entity_id: 5, name: 'Payroll', active: true }, { billing_entity_id: 6, name: 'Advisory', active: true },
      { billing_entity_id: 7, name: 'Audit', active: true }].slice(0, count);
   entitiesCall.mockResolvedValue({ entities: businesses });
   renderProfile('/clients/7/statements?entityId=2');
   await screen.findByText('$200.00');
};

it('offers only active businesses in the toggle and keeps the current selection when clicked again', async () => {
   await renderPicker(5);
   expect(picker().getAllByRole('button').map(button => button.textContent)).toEqual(['Tax', 'Books', 'Payroll', 'Advisory']);
   fireEvent.click(picker().getByRole('button', { name: 'Tax' }));
   expect(url()).toBe('/clients/7/statements?entityId=2');
});

it('uses a compact select above four businesses and switches the preview', async () => {
   await renderPicker(6);
   const select = screen.getByRole('combobox', { name: 'Business' });
   expect(within(select).getAllByRole('option').map(option => option.textContent)).toEqual(['Tax', 'Books', 'Payroll', 'Advisory', 'Audit']);
   fireEvent.change(select, { target: { value: '3' } });
   await screen.findByText('$300.00');
   expect(url()).toBe('/clients/7/statements?entityId=3');
});
