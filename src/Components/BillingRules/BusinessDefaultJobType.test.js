import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { context } from '../../App';
import BusinessDefaultJobType from './BusinessDefaultJobType';
import { fetchBillingRules, putEntityDefaultJobType } from '../../Services/ApiCalls/BillingRulesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/BillingRulesCalls', () => ({ fetchBillingRules: jest.fn(), putEntityDefaultJobType: jest.fn() }));

const view = (entityId, role = 'admin') => (
   <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: role } }}>
      <BusinessDefaultJobType entityId={entityId} />
   </context.Provider>
);
const rules = (id, defaultJobTypeId = null) => ({
   entity: { billing_entity_id: id, name: id === 2 ? 'Kimmel Financial' : 'JFK & Associates', default_job_type_id: defaultJobTypeId },
   entities: [],
   jobCategories: [{ id: 1, label: 'Accounting', billingEntityId: 1 }, { id: 2, label: 'Securities', billingEntityId: 2 }, { id: 4, label: 'Rental', billingEntityId: null }],
   jobTypes: [
      { id: 10, label: 'Investment Account Review', active: true, categoryId: 2, categoryLabel: 'Securities' },
      { id: 11, label: 'Old Advisory', active: false, categoryId: 2, categoryLabel: 'Securities' },
      { id: 20, label: '2025 Personal Tax Return', active: true, categoryId: 1, categoryLabel: 'Accounting' },
      { id: 30, label: 'Research', active: true, categoryId: 4, categoryLabel: 'Rental' }
   ]
});
const field = () => screen.getByLabelText('Job for clients without one');

beforeEach(() => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rules(id));
   putEntityDefaultJobType.mockImplementation(async (_a, _u, { entityId, defaultJobTypeId }) => ({ billing_entity_id: entityId, default_job_type_id: defaultJobTypeId }));
});

test('offers only active job types not owned by another business, and saves the choice with a reason', async () => {
   render(view('2'));
   await waitFor(() => expect(field()).not.toHaveAttribute('aria-disabled', 'true'));
   expect(screen.getByText(/waits in Work review/)).toBeVisible();
   fireEvent.mouseDown(field());
   const list = screen.getByRole('listbox');
   expect(within(list).getAllByRole('option').map(o => o.textContent)).toEqual([
      'None (hold the work for review)', 'Investment Account Review (Securities)', 'Research (Rental)'
   ]);
   fireEvent.click(within(list).getByRole('option', { name: 'Investment Account Review (Securities)' }));
   const dialog = screen.getByRole('dialog', { name: 'Set the default job type' });
   expect(dialog).toHaveTextContent('Tracker work for Kimmel Financial will create a “Investment Account Review (Securities)” job for a client that has no job of this business yet.');
   const save = within(dialog).getByRole('button', { name: 'Save' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for this setting/), { target: { value: 'KFA work goes to the advisory job' } });
   await act(async () => fireEvent.click(save));
   expect(putEntityDefaultJobType).toHaveBeenCalledWith(9001, 90013, { entityId: 2, defaultJobTypeId: 10, reason: 'KFA work goes to the advisory job' });
   expect(screen.getByText('Saved for Kimmel Financial.')).toBeVisible();
   expect(screen.getByText(/creates this job automatically/)).toBeVisible();
});

test('choosing None clears the default', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rules(id, 10));
   render(view('2'));
   await waitFor(() => expect(field()).toHaveTextContent('Investment Account Review (Securities)'));
   fireEvent.mouseDown(field());
   fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'None (hold the work for review)' }));
   const dialog = screen.getByRole('dialog', { name: 'Clear the default job type' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for this setting/), { target: { value: 'Back to review' } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })));
   expect(putEntityDefaultJobType).toHaveBeenCalledWith(9001, 90013, { entityId: 2, defaultJobTypeId: null, reason: 'Back to review' });
});

test('a saved default that is now inactive stays shown, labelled inactive, and is not offered as a new choice once changed', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rules(id, 11));
   render(view('2'));
   await waitFor(() => expect(field()).toHaveTextContent('Old Advisory (Securities) (inactive)'));
   fireEvent.mouseDown(field());
   expect(within(screen.getByRole('listbox')).getAllByRole('option').map(o => o.textContent)).toEqual([
      'None (hold the work for review)', 'Investment Account Review (Securities)', 'Research (Rental)', 'Old Advisory (Securities) (inactive)'
   ]);
   fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Research (Rental)' }));
   const dialog = screen.getByRole('dialog', { name: 'Set the default job type' });
   fireEvent.change(within(dialog).getByLabelText(/Reason for this setting/), { target: { value: 'Use research' } });
   await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })));
   expect(putEntityDefaultJobType).toHaveBeenCalledWith(9001, 90013, { entityId: 2, defaultJobTypeId: 30, reason: 'Use research' });
   // The outgoing menu and dialog are still animating closed; reopen only once both are gone, using the trigger.
   await waitFor(() => {
      expect(screen.queryByRole('listbox', { hidden: true })).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument();
   });
   const trigger = screen.getByRole('combobox', { name: /Job for clients without one/ });
   expect(trigger).toHaveTextContent('Research (Rental)');
   fireEvent.mouseDown(trigger);
   expect(within(await screen.findByRole('listbox')).getAllByRole('option').map(o => o.textContent)).toEqual([
      'None (hold the work for review)', 'Investment Account Review (Securities)', 'Research (Rental)'
   ]);
});

test('a saved default that is no longer in the list at all shows as an inactive numbered job type', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rules(id, 77));
   render(view('2'));
   await waitFor(() => expect(field()).toHaveTextContent('Job type #77 (inactive)'));
});

test('a manager sees the setting but cannot change it', async () => {
   render(view('2', 'manager'));
   await waitFor(() => expect(fetchBillingRules).toHaveBeenCalled());
   await waitFor(() => expect(screen.getByText(/waits in Work review/)).toBeVisible());
   expect(field()).toHaveAttribute('aria-disabled', 'true');
});
