import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BillingEntitiesPage from './BillingEntitiesPage';
import workspaceRoutes from '../../Routes/WorkspaceRoutes';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';
import { putEntityBillingIncrement } from '../../Services/ApiCalls/BillingRulesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Components/BillingRules/BillUnlistedSetting', () => () => null);
jest.mock('../../Components/BillingRules/BusinessDefaultJobType', () => () => null);
jest.mock('../../Services/ApiCalls/BillingRulesCalls', () => ({ putEntityBillingIncrement: jest.fn() }));
// Role queries over the whole business page are slow in a full parallel run.
jest.setTimeout(15000);

const entity = { billing_entity_id: 2, name: 'Advisory', legal_name: 'Advisory LLC', invoice_prefix: 'ADV', active: true, is_default: false, version: 1 };
const provide = (accessLevel, path, routes) =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel } }}>
         <MemoryRouter initialEntries={[path]}>
            <Routes>{routes}</Routes>
         </MemoryRouter>
      </context.Provider>
   );
const mount = accessLevel => provide(accessLevel, '/settings/entities/2', <Route path='/settings/entities/:entityId' element={<BillingEntitiesPage />} />);
// The routes and guards the app itself uses.
const mountApp = (accessLevel, path) => provide(accessLevel, path, workspaceRoutes({}));
const reason = value => fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value } });
const saveButton = () => screen.getByRole('button', { name: 'Save billing increment' });

beforeEach(() => {
   entitiesCall.mockImplementation(async path => (path === '/2' ? { entity, aliases: [] } : { entities: [{ ...entity, billing_increment_minutes: 6 }] }));
   putEntityBillingIncrement.mockResolvedValue({ status: 200 });
});

test('an admin saves a new billing increment with a reason, and is refused without one', async () => {
   mount('admin');
   await screen.findByDisplayValue('Advisory LLC');
   const field = await screen.findByLabelText('Billing increment');
   expect(field).toHaveTextContent('6 minutes (0.1 h)');
   expect(saveButton()).toBeDisabled();

   fireEvent.mouseDown(field);
   const list = screen.getByRole('listbox');
   expect(within(list).getAllByRole('option').map(o => o.textContent)).toEqual([
      '1 minute (0.0167 h)', '5 minutes (0.0833 h)', '6 minutes (0.1 h)', '10 minutes (0.1667 h)', '15 minutes (0.25 h)'
   ]);
   fireEvent.click(within(list).getByRole('option', { name: '5 minutes (0.0833 h)' }));
   await waitFor(() => expect(saveButton()).toBeEnabled());

   for (const value of ['', '   ', 'ab']) {
      reason(value);
      fireEvent.click(saveButton());
      expect(screen.getByText(/Enter a reason for change/)).toBeInTheDocument();
   }
   expect(putEntityBillingIncrement).not.toHaveBeenCalled();

   reason('  Firm bills in five minutes  ');
   await act(async () => fireEvent.click(saveButton()));
   expect(putEntityBillingIncrement).toHaveBeenCalledTimes(1);
   expect(putEntityBillingIncrement).toHaveBeenCalledWith(9001, 90013, { entityId: 2, billingIncrementMinutes: 5, reason: 'Firm bills in five minutes' });
   expect(screen.getByText('Saved for Advisory.')).toBeInTheDocument();
   expect(screen.queryByText(/Enter a reason for change/)).not.toBeInTheDocument();
   expect(saveButton()).toBeDisabled();
});

test('a refused save shows the server message and can be retried', async () => {
   putEntityBillingIncrement.mockRejectedValueOnce(new Error('Only admins can change this.'));
   mount('admin');
   await screen.findByDisplayValue('Advisory LLC');
   fireEvent.mouseDown(await screen.findByLabelText('Billing increment'));
   fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '15 minutes (0.25 h)' }));
   reason('Quarter hours');
   await waitFor(() => expect(saveButton()).toBeEnabled());
   await act(async () => fireEvent.click(saveButton()));
   expect(screen.getByText('Only admins can change this.')).toBeInTheDocument();
   expect(screen.queryByText('Saved for Advisory.')).not.toBeInTheDocument();
   expect(saveButton()).toBeEnabled();
});

test('a manager reaches the list and a business, and sees the increment read-only', async () => {
   mountApp('manager', '/settings/entities');
   expect(await screen.findByText('6 minutes (0.1 h)')).toBeInTheDocument();
   expect(screen.queryByRole('link', { name: 'Add business' })).not.toBeInTheDocument();
   expect(screen.queryByRole('link', { name: 'Opening balances' })).not.toBeInTheDocument();
   expect(screen.queryByRole('link', { name: 'Edit Advisory' })).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('link', { name: 'View Advisory' }));
   expect(await screen.findByRole('heading', { name: 'Billing increment' })).toBeInTheDocument();
   expect(await screen.findByText('6 minutes (0.1 h)')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument();
   expect(screen.queryByLabelText('Billing increment')).not.toBeInTheDocument();
   expect(screen.queryByLabelText(/Reason for change/)).not.toBeInTheDocument();
   // Only the list managers may read; no admin detail request and no change.
   expect(entitiesCall.mock.calls.filter(call => call.length && call[0])).toEqual([]);
   expect(putEntityBillingIncrement).not.toHaveBeenCalled();
});

test.each([
   ['manager', '/settings/entities/cutover', 'Only admins and super admins can open this page.'],
   ['employee', '/settings/entities', 'Only managers, admins and super admins can open this page.'],
   ['employee', '/settings/entities/2', 'Only managers, admins and super admins can open this page.']
])('a %s is refused at %s', async (role, path, notice) => {
   mountApp(role, path);
   expect(await screen.findByRole('alert')).toHaveTextContent(notice);
   expect(screen.getByRole('link', { name: 'Back to home' })).toBeInTheDocument();
   expect(entitiesCall).not.toHaveBeenCalled();
});
