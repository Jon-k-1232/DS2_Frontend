import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { defaultWorkThrough } from '../../Invoices/CreateNewInvoice/billingPeriod';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import CustomerProfileSubRoutes from '../../../Routes/GroupedRoutes/CustomerRoutes/CustomerProfileSubRoutes';
import { fetchAccountExplanation, fetchCustomerProfileInformation, fetchIntegrityFlags } from '../../../Services/ApiCalls/FetchCalls';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({
   fetchCustomerProfileInformation: jest.fn(), fetchAccountExplanation: jest.fn(), fetchIntegrityFlags: jest.fn(), acknowledgeIntegrityFlag: jest.fn()
}));
// The profile header is real: it holds the Business selector.
jest.mock('../../../Services/ApiCalls/PostCalls', () => ({ postInvoiceCreation: jest.fn() }));
jest.mock('./CustomerProfileInvoices', () => () => null);
jest.mock('./CustomerProfileTransactions', () => () => null);
jest.mock('./CustomerProfileJobs', () => () => null);
jest.mock('./CustomerProfilePayments', () => () => null);
jest.mock('./CustomerRetainers', () => () => null);
jest.mock('./CustomerProfileAIAudit', () => () => null);
jest.mock('./CustomerProfileAuditRecord', () => () => null);
jest.mock('./EditCustomerProfile', () => () => null);

const now = { kind: 'now', unbilled: { lines: 0, hours: 0, amount: 0 }, heldCredit: 0, balance: 0, balanceSource: 'engine', preCreditBalance: 0, auditBalance: 0, agrees: true, byEntity: [] };
const explanation = { status: 200, customerId: 7, customerName: 'Dummy Client LLC', entityId: null, timeline: [now], issues: [], summary: { issues: 0, money: 0 }, generatedAt: '2026-11-29T12:00:00Z' };

function Where() {
   const location = useLocation();
   const navigate = useNavigate();
   return <><div data-testid='where'>{location.pathname + location.search}</div><button onClick={() => navigate(-1)}>Back</button></>;
}
const firm = value => value === '3' ? 'Firm A' : 'Firm B';
const pickerShows = value => screen.findByRole('button', { name: firm(value), pressed: true });
const choose = async value => fireEvent.click(await screen.findByRole('button', { name: firm(value) }));
const renderProfile = (url, accessLevel = 'Manager') => render(
   <MemoryRouter initialEntries={[url]}>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local', accessLevel } }}>
         <Where />
         <Routes>
            <Route path='/clients/:customerId/*' element={<CustomerProfileSubRoutes customerData={{}} setCustomerData={() => {}} />} />
         </Routes>
      </context.Provider>
   </MemoryRouter>
);

beforeEach(() => {
   jest.clearAllMocks();
   const entities = [
      { billing_entity_id: 3, name: 'Firm A', active: true, is_default: true },
      { billing_entity_id: 5, name: 'Firm B', active: true }
   ];
   entitiesCall.mockImplementation(async path => (path ? { balances: [] } : { entities }));
   postInvoiceCreation.mockResolvedValue({ status: 200, invoicesWithDetail: [{}] });
   fetchCustomerProfileInformation.mockResolvedValue({ status: 200, customerData: { customerData: { customer_id: 7, customer_name: 'Dummy Client LLC' } } });
   fetchAccountExplanation.mockResolvedValue(explanation);
   fetchIntegrityFlags.mockResolvedValue({ status: 200, flags: [] });
});

test('an Account audit link selects its business; switching businesses through the profile selector sticks', async () => {
   renderProfile('/clients/7/explain?entityId=3');
   expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
   expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(1);
   expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', 3);
   expect(fetchAccountExplanation).toHaveBeenCalledTimes(1);
   expect(fetchIntegrityFlags).toHaveBeenCalledTimes(1);
   expect(fetchAccountExplanation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 3, workThroughDate: defaultWorkThrough() });

   await choose('5');
   // The old profile is not shown for the new business: Explain waits for the profile of business 5.
   expect(screen.getByRole('status', { name: 'Loading balances' })).toBeVisible();
   expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument();
   expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
   await pickerShows('5');
   expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/explain\?entityId=5$/);
   expect(fetchCustomerProfileInformation).toHaveBeenCalledTimes(2);
   expect(fetchCustomerProfileInformation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', 5);
   // One explanation read and one flags read for this picker change.
   expect(fetchAccountExplanation).toHaveBeenCalledTimes(2);
   expect(fetchIntegrityFlags).toHaveBeenCalledTimes(2);
   expect(fetchAccountExplanation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 5, workThroughDate: defaultWorkThrough() });
   expect(fetchIntegrityFlags).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 5 });

   await choose('3');
   expect(await screen.findByText(/Nothing to fix/)).toBeVisible();
   await pickerShows('3');
   expect(screen.getByTestId('where')).toHaveTextContent(/^\/clients\/7\/explain\?entityId=3$/);
   // Each selector change read once, for the chosen business.
   const entityIds = fetchAccountExplanation.mock.calls.map(call => call[4].entityId);
   expect(entityIds).toEqual([3, 5, 3]);
   expect(fetchIntegrityFlags.mock.calls.map(call => call[4].entityId)).toEqual([3, 5, 3]);
});

test('choosing another business updates the URL and preserves it across reload and tab navigation', async () => {
   const view = renderProfile('/clients/7/explain?workThroughDate=2026-10-15');
   await screen.findByText(/Nothing to fix/);
   await choose('5');
   await screen.findByText(/Nothing to fix/);
   const url = screen.getByTestId('where').textContent;
   expect(url).toBe('/clients/7/explain?workThroughDate=2026-10-15&entityId=5');
   view.unmount();
   renderProfile(url);
   await screen.findByText(/Nothing to fix/);
   await pickerShows('5');
   expect(fetchAccountExplanation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 5, workThroughDate: '2026-10-15' });
   fireEvent.click(screen.getByRole('tab', { name: 'Statements' }));
   await pickerShows('5');
   expect(screen.getByRole('tab', { name: 'Statements' })).toHaveAttribute('aria-selected', 'true');
});

test('Back from a business-specific fix restores the prior business and work-through date', async () => {
   fetchAccountExplanation.mockResolvedValue({ ...explanation, issues: [{
      code: 'unlinked_payments', severity: 'money', customerId: 7, entityId: 3, entityName: 'Firm A', title: 'Unlinked payments',
      explanation: 'A payment is unlinked.', amount: 20, refs: [{ kind: 'payment', id: 14 }], refCount: 1,
      suggestedFix: { action: 'link_payments', label: 'Apply these payments to a statement', route: '/payments?customerId=7&entityId=3' }
   }] });
   const previous = '/clients/7/explain?workThroughDate=2026-10-15&entityId=5';
   renderProfile(previous);
   fireEvent.click(await screen.findByRole('button', { name: 'Apply these payments to a statement' }));
   await pickerShows('3');
   expect(screen.getByTestId('where')).toHaveTextContent('/clients/7/receipts?entityId=3');
   fireEvent.click(screen.getByRole('button', { name: 'Back' }));
   await screen.findByRole('article');
   await pickerShows('5');
   expect(screen.getByTestId('where').textContent).toBe(previous);
   expect(fetchAccountExplanation).toHaveBeenLastCalledWith(9001, 90013, 7, 'local', { entityId: 5, workThroughDate: '2026-10-15' });
});

test('Retry on the Explain URL repeats the failed profile request before loading the explanation', async () => {
   fetchCustomerProfileInformation.mockResolvedValueOnce({ status: 500, message: 'Unable to load customer.' });
   renderProfile('/clients/7/explain?entityId=3');
   expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load customer.');
   expect(fetchAccountExplanation).not.toHaveBeenCalled();
   expect(fetchIntegrityFlags).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   await screen.findByText(/Nothing to fix/);
   expect(fetchCustomerProfileInformation.mock.calls).toEqual(Array(2).fill([9001, 90013, 7, 'local', 3]));
   expect(fetchAccountExplanation).toHaveBeenCalledTimes(1);
   expect(fetchIntegrityFlags).toHaveBeenCalledTimes(1);
});

for (const accessLevel of ['employee', 'Owner']) {
   test(`${accessLevel} opening the Explain URL gets no tab and makes no Explain or flags request`, async () => {
      renderProfile('/clients/7/explain', accessLevel);
      expect(await screen.findByText('Only managers, admins and super admins can explain an account.')).toBeVisible();
      expect(screen.getByRole('link', { name: 'Back to home' })).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'Explain this account' })).not.toBeInTheDocument();
      expect(screen.queryByRole('tab', { selected: true })).not.toBeInTheDocument();
      expect(fetchAccountExplanation).not.toHaveBeenCalled();
      expect(fetchIntegrityFlags).not.toHaveBeenCalled();
   });
}
