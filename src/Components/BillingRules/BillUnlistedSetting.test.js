import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { context } from '../../App';
import BillUnlistedSetting from './BillUnlistedSetting';
import { fetchBillingRules, putEntityBillUnlisted } from '../../Services/ApiCalls/BillingRulesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/BillingRulesCalls', () => ({ fetchBillingRules: jest.fn(), putEntityBillUnlisted: jest.fn() }));

const view = (entityId, role = 'admin') => (
   <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: role } }}>
      <BillUnlistedSetting entityId={entityId} />
   </context.Provider>
);
const names = { 1: 'JFK & Associates', 2: 'Kimmel Financial' };

beforeEach(() => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => ({ entity: { billing_entity_id: id, name: names[id], bill_unlisted_work: id === 1 }, entities: [] }));
   putEntityBillUnlisted.mockResolvedValue({ entity: { billing_entity_id: 2, bill_unlisted_work: true } });
});

const label = "Bill work types that aren't checked";

test('turning it on explains the effect, needs a 3-character reason and saves for this business', async () => {
   render(view('2'));
   const toggle = screen.getByLabelText(label);
   await waitFor(() => expect(toggle).toBeEnabled());
   expect(fetchBillingRules).toHaveBeenCalledWith(9001, 90013, 2);
   expect(toggle).not.toBeChecked();
   fireEvent.click(toggle);
   const dialog = screen.getByRole('dialog', { name: 'Bill unchecked work types' });
   expect(dialog).toHaveTextContent('Work types without an explicit rule can now be billed for Kimmel Financial. Explicit not-billable rules still apply.');
   const save = within(dialog).getByRole('button', { name: 'Save' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for this setting/), { target: { value: 'ok' } });
   expect(save).toBeDisabled();
   fireEvent.change(within(dialog).getByLabelText(/Reason for this setting/), { target: { value: 'KFA bills all work now' } });
   await act(async () => fireEvent.click(save));
   expect(putEntityBillUnlisted).toHaveBeenCalledWith(9001, 90013, { entityId: 2, billUnlistedWork: true, reason: 'KFA bills all work now' });
   expect(screen.getByText('Saved for Kimmel Financial.')).toBeVisible();
   expect(screen.getByLabelText(label)).toBeChecked();
});

test('turning it off says only checked work types are billed', async () => {
   render(view('1'));
   const toggle = screen.getByLabelText(label);
   await waitFor(() => expect(toggle).toBeChecked());
   fireEvent.click(toggle);
   expect(screen.getByRole('dialog', { name: 'Bill only checked work types' })).toHaveTextContent('Only work types checked Billable for JFK & Associates will be billed.');
});

test('a late answer for the previous business is never shown under the new one', async () => {
   let resolveFirst;
   fetchBillingRules.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
   const { rerender } = render(view('1'));
   rerender(view('2'));
   await waitFor(() => expect(screen.getByLabelText(label)).toBeEnabled());
   await act(async () => resolveFirst({ entity: { billing_entity_id: 1, name: names[1], bill_unlisted_work: true }, entities: [] }));
   expect(screen.getByLabelText(label)).not.toBeChecked();
});
