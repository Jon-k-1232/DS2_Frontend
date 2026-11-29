import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AccountAuditPage from './AccountAuditPage';
import { context } from '../../App';
import { fetchAuditableCustomers } from '../../Services/ApiCalls/AccountAuditCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AccountAuditCalls', () => ({ fetchAuditableCustomers: jest.fn(), runAccountAudits: jest.fn(), pollAuditJob: jest.fn() }));
jest.mock('./AuditDetailDialog', () => () => null);
jest.mock('../../Components/BillingEntities/EntityPicker', () => ({ onChange }) => <button type='button' onClick={() => onChange(4)}>Choose business 4</button>);

beforeEach(() => jest.clearAllMocks());

const response = { customers: [{ customer_id: 10, display_name: 'Dummy Client', last_app_invoice_total: 100 }], pagination: { totalCount: 1, totalPages: 1 } };

test('each row links to the client\'s Explain tab in the business chosen on the page', async () => {
   fetchAuditableCustomers.mockResolvedValue(response);
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, displayName: 'Super Admin Person', accessLevel: 'Super Admin' } }}>
            <AccountAuditPage />
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findByText('Dummy Client');
   expect(screen.getByRole('link', { name: 'Explain' })).toHaveAttribute('href', '/clients/10/explain');
   fireEvent.click(screen.getByRole('button', { name: 'Choose business 4' }));
   await waitFor(() => expect(screen.getByRole('link', { name: 'Explain' })).toHaveAttribute('href', '/clients/10/explain?entityId=4'));
});

test('opened from an Explain fix (?customerId=&entityId=), the list starts on that client in that business', async () => {
   fetchAuditableCustomers.mockResolvedValue(response);
   render(
      <MemoryRouter initialEntries={['/reports/account-audit?customerId=10&entityId=4']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, displayName: 'Super Admin Person', accessLevel: 'Super Admin' } }}>
            <AccountAuditPage />
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findByText('Dummy Client');
   expect(fetchAuditableCustomers).toHaveBeenCalledTimes(1);
   expect(fetchAuditableCustomers.mock.calls[0][2]).toEqual(expect.objectContaining({ search: '10', entityId: 4 }));
   expect(screen.getByPlaceholderText('Search by name or customer ID')).toHaveValue('10');
   expect(screen.getByRole('link', { name: 'Explain' })).toHaveAttribute('href', '/clients/10/explain?entityId=4');
});

test('opened for one client, the $0 app balance filter starts off so a zero-balance client is listed', async () => {
   const zero = { customers: [{ customer_id: 12, display_name: 'Zero Balance Client', last_app_invoice_total: 0, last_audit_balance: 35, last_balance_difference: -35 }], pagination: { totalCount: 1, totalPages: 1 } };
   fetchAuditableCustomers.mockImplementation((_a, _u, params) => Promise.resolve(params.hideZeroAppBalance ? { customers: [], pagination: { totalCount: 0, totalPages: 1 } } : zero));
   render(
      <MemoryRouter initialEntries={['/reports/account-audit?customerId=12&entityId=4']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, displayName: 'Super Admin Person', accessLevel: 'Super Admin' } }}>
            <AccountAuditPage />
         </context.Provider>
      </MemoryRouter>
   );
   expect(await screen.findByText('Zero Balance Client')).toBeVisible();
   expect(fetchAuditableCustomers).toHaveBeenCalledTimes(1);
   expect(fetchAuditableCustomers.mock.calls[0][2]).toEqual(expect.objectContaining({ search: '12', entityId: 4, hideZeroAppBalance: false }));
   expect(screen.getByRole('checkbox', { name: 'Hide $0 app balance' })).not.toBeChecked();
});

test('opened without a client, the $0 app balance filter starts on as before', async () => {
   fetchAuditableCustomers.mockResolvedValue(response);
   render(
      <MemoryRouter initialEntries={['/reports/account-audit']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, displayName: 'Super Admin Person', accessLevel: 'Super Admin' } }}>
            <AccountAuditPage />
         </context.Provider>
      </MemoryRouter>
   );
   await screen.findByText('Dummy Client');
   expect(fetchAuditableCustomers.mock.calls[0][2]).toEqual(expect.objectContaining({ search: '', hideZeroAppBalance: true }));
});
