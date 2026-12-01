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
jest.mock('../../../Services/ApiCalls/AnalyticsCalls', () => ({ downloadCustomerStatement: jest.fn() }));

// The profile header and its balance tables are real; the tab pages are not under test.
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
   name: entities.find(entity => entity.billing_entity_id === id).name,
   billed: 0,
   nextStatement: 0,
   heldFunds: 0,
   heldReceiptCredit: 0,
   ...activity
});
const mockBalances = rows => entitiesCall.mockImplementation(async path => (path ? { balances: rows, totals: { billed: 0, nextStatement: 0 } } : { entities }));
const balanceLabels = [
   'Starting Retainers/ Pre Payments:',
   'Current Retainer/ Pre Payment:',
   'Payments Since Last Bill:',
   'Total Charges This Cycle:',
   'Current Balance:'
];

function Where() {
   const location = useLocation();
   const navigate = useNavigate();
   return (
      <>
         <div data-testid='where'>{location.pathname + location.search}</div>
         <button onClick={() => navigate(-1)}>Back</button>
         <Link to='/clients/8'>Next client</Link>
      </>
   );
}
const renderProfile = url =>
   render(
      <MemoryRouter initialEntries={['/clients', url]} initialIndex={1}>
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
const picker = () => screen.getByRole('combobox');
const profileLoads = () => fetchCustomerProfileInformation.mock.calls.map(call => [call[2], call[4]]);
const balanceTable = () => screen.findByRole('table', { name: 'Balances by business' });
// Reads of the balances; the calls without a path list the businesses.
const balanceReads = () => entitiesCall.mock.calls.filter(([path]) => path);

beforeEach(() => {
   fetchCustomerProfileInformation.mockImplementation(async (accountID, userID, customerID) => ({
      status: 200,
      customerData: { customerData: { customer_id: customerID, customer_name: `Client ${customerID}` } }
   }));
   postInvoiceCreation.mockResolvedValue({
      status: 200,
      invoicesWithDetail: [{
         retainers: { retainerTotal: -60 },
         remainingRetainer: -40,
         payments: { paymentsReceivedTotal: -80 },
         transactions: { transactionsTotal: 140 },
         invoiceTotal: 290
      }]
   });
});

it.each(['billed', 'nextStatement', 'heldFunds', 'heldReceiptCredit'])('selects the only business with a non-zero %s and shows its balance rows', async field => {
   mockBalances([balanceRow(2, { [field]: -25 }), balanceRow(3, { billed: '0.00' })]);
   renderProfile('/clients/7');

   expect(await screen.findByText('290')).toBeInTheDocument();
   expect(url()).toBe('/clients/7?entityId=2');
   await waitFor(() => expect(picker()).toHaveValue('2'));
   balanceLabels.forEach(label => expect(screen.getByText(label)).toBeInTheDocument());
   expect(screen.queryByRole('table', { name: 'Balances by business' })).not.toBeInTheDocument();
   expect(entitiesCall).toHaveBeenCalledWith('/balances?customerId=7');
   // One profile load, for the chosen business only.
   expect(profileLoads()).toEqual([[7, 2]]);

   // The choice replaced the history entry, so Back leaves the profile.
   fireEvent.click(screen.getByRole('button', { name: 'Back' }));
   expect(url()).toBe('/clients');
});

it('stays on All businesses with a Total row when two businesses have activity', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3, { heldFunds: 5 })]);
   renderProfile('/clients/7');

   const table = await balanceTable();
   expect(within(table).getByText('Total')).toBeInTheDocument();
   expect(within(table).getByText('Tax')).toBeInTheDocument();
   expect(within(table).getByText('Books')).toBeInTheDocument();
   expect(url()).toBe('/clients/7');
   expect(picker()).toHaveValue('');
   expect(profileLoads()).toEqual([[7, null]]);
   expect(postInvoiceCreation).not.toHaveBeenCalled();
   // The table shows the response of the default business lookup.
   expect(balanceReads()).toEqual([['/balances?customerId=7']]);
});

it('reads the balances again when All businesses is picked later', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3, { heldFunds: 5 })]);
   renderProfile('/clients/7');
   await balanceTable();
   await screen.findByRole('option', { name: 'Tax' });

   fireEvent.change(picker(), { target: { value: '2' } });
   await screen.findByText('290');
   await screen.findByRole('option', { name: 'Tax' });
   mockBalances([balanceRow(2, { billed: 999 }), balanceRow(3, { heldFunds: 5 })]);
   fireEvent.change(picker(), { target: { value: '' } });

   expect(within(await balanceTable()).getAllByText('$999.00').length).toBeGreaterThan(0);
   expect(balanceReads()).toEqual([['/balances?customerId=7'], ['/balances?customerId=7']]);
});

it('reads the balances again after another tab replaced the first table', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3, { heldFunds: 5 })]);
   renderProfile('/clients/7/edit');
   await screen.findByRole('combobox');
   expect(balanceReads()).toHaveLength(1);
   mockBalances([balanceRow(2, { billed: 999 }), balanceRow(3, { heldFunds: 5 })]);

   fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));

   expect((await screen.findAllByText('$999.00')).length).toBeGreaterThan(0);
   expect(balanceReads().length).toBeGreaterThan(1);
});

it.each([
   ['active', { active: true }],
   ['inactive', { active: false }],
   ['without an active flag', {}]
])('selects the default business when no business has activity and the default is %s', async (_, status) => {
   const accountEntities = [entities[0], { billing_entity_id: 3, name: 'Books', is_default: true, ...status }];
   entitiesCall.mockImplementation(async path => (path ? { balances: [balanceRow(2), balanceRow(3)] } : { entities: accountEntities }));
   renderProfile('/clients/7');

   expect(await screen.findByText('290')).toBeInTheDocument();
   expect(url()).toBe('/clients/7?entityId=3');
   await waitFor(() => expect(picker()).toHaveValue('3'));
   expect(profileLoads()).toEqual([[7, 3]]);
});

it('keeps All businesses once the user picks it after the automatic choice', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7');
   await screen.findByText('290');
   await waitFor(() => expect(picker()).toHaveValue('2'));

   fireEvent.change(picker(), { target: { value: '' } });

   await balanceTable();
   expect(url()).toBe('/clients/7');
   expect(picker()).toHaveValue('');
   expect(profileLoads()).toEqual([[7, 2], [7, null]]);
   // The manual choice reads the balances afresh.
   expect(balanceReads()).toHaveLength(2);
   fireEvent.click(screen.getByRole('tab', { name: 'Credits & retainers' }));
   await balanceTable();
   expect(url()).toBe('/clients/7/credits');
});

it('chooses again for another client', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7');
   await screen.findByText('290');
   await waitFor(() => expect(picker()).toHaveValue('2'));
   fireEvent.change(picker(), { target: { value: '' } });
   await balanceTable();

   fireEvent.click(screen.getByRole('link', { name: 'Next client' }));

   await screen.findByText('290');
   expect(url()).toBe('/clients/8?entityId=2');
   expect(entitiesCall).toHaveBeenCalledWith('/balances?customerId=8');
   expect(profileLoads()).toEqual([[7, 2], [7, null], [8, 2]]);
});

it('keeps an entityId that is already in the URL', async () => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile('/clients/7?entityId=3');

   expect(await screen.findByText('290')).toBeInTheDocument();
   await waitFor(() => expect(picker()).toHaveValue('3'));
   expect(url()).toBe('/clients/7?entityId=3');
   expect(profileLoads()).toEqual([[7, 3]]);
   expect(entitiesCall.mock.calls.filter(([path]) => path)).toEqual([]);
});

it.each(['0', '', 'abc', '-1'])('keeps the explicit invalid entityId "%s" and chooses no business', async value => {
   mockBalances([balanceRow(2, { billed: 100 }), balanceRow(3)]);
   renderProfile(`/clients/7?entityId=${value}`);

   await balanceTable();
   expect(url()).toBe(`/clients/7?entityId=${value}`);
   expect(picker()).toHaveValue('');
   expect(profileLoads()).toEqual([[7, null]]);
   // Only the All businesses table reads the balances; there is no default business lookup.
   expect(entitiesCall.mock.calls.filter(([path]) => path)).toHaveLength(1);
   expect(postInvoiceCreation).not.toHaveBeenCalled();
});

it('shows a balance error when both balance responses have no balance list', async () => {
   entitiesCall.mockImplementation(async path => (path ? {} : { entities }));
   renderProfile('/clients/7');

   expect(await screen.findByText('Unable to load balances. Please retry.')).toBeInTheDocument();
   expect(screen.queryByRole('table', { name: 'Balances by business' })).not.toBeInTheDocument();
   expect(screen.getByRole('heading', { name: 'Client 7' })).toBeInTheDocument();
   expect(url()).toBe('/clients/7');
   // The default business lookup, then the profile's own read.
   expect(entitiesCall.mock.calls.filter(([path]) => path)).toEqual([['/balances?customerId=7'], ['/balances?customerId=7']]);
   expect(profileLoads()).toEqual([[7, null]]);
});

it('loads no profile until the balances decide, and keeps a tab opened in the meantime', async () => {
   let finish;
   entitiesCall.mockImplementation(path => (path ? new Promise(resolve => (finish = resolve)) : Promise.resolve({ entities })));
   renderProfile('/clients/7?workThroughDate=2026-10-15');

   expect(screen.getByRole('status')).toHaveTextContent('Loading...');
   expect(fetchCustomerProfileInformation).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('tab', { name: 'Statements' }));

   await act(async () => finish({ balances: [balanceRow(2, { billed: 100 })] }));

   await screen.findByText('290');
   expect(url()).toBe('/clients/7/statements?workThroughDate=2026-10-15&entityId=2');
   expect(profileLoads()).toEqual([[7, 2]]);
});

it('ignores the balances of a client the user has already left', async () => {
   const finish = {};
   entitiesCall.mockImplementation(path => (path ? new Promise(resolve => (finish[path.split('=')[1]] = resolve)) : Promise.resolve({ entities })));
   renderProfile('/clients/7');
   fireEvent.click(screen.getByRole('link', { name: 'Next client' }));

   await act(async () => finish[7]({ balances: [balanceRow(3, { billed: 100 })] }));
   expect(url()).toBe('/clients/8');
   expect(fetchCustomerProfileInformation).not.toHaveBeenCalled();

   await act(async () => finish[8]({ balances: [balanceRow(2, { billed: 100 })] }));
   await screen.findByText('290');
   expect(url()).toBe('/clients/8?entityId=2');
   expect(profileLoads()).toEqual([[8, 2]]);
});

it('stays on All businesses when the balances call fails', async () => {
   entitiesCall.mockImplementation(path => (path ? Promise.reject(new Error('Balances unavailable.')) : Promise.resolve({ entities })));
   renderProfile('/clients/7');

   expect(await screen.findByText('Balances unavailable.')).toBeInTheDocument();
   expect(url()).toBe('/clients/7');
   expect(profileLoads()).toEqual([[7, null]]);
});
