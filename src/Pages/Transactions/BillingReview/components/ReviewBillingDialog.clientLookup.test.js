import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios from 'axios';
import useJobChoices from '../../../../Components/Lookups/useJobChoices';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

// Each test sets the lookup state the dialog sees: pending, loaded rows, or failed.
let mockLookup;
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingEntitiesCalls', () => ({ entitiesCall: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('axios', () => ({get: jest.fn()}));
jest.mock('../../../../Components/Lookups/useReviewReferences', () => (workspace, entry) => mockLookup ? ({
   ...workspace,
   customersList: { activeCustomerData: { activeCustomers: mockLookup.rows } },
   referencesLoading: mockLookup.loading,
   referencesError: mockLookup.error
}) : jest.requireActual('../../../../Components/Lookups/useReviewReferences').default(workspace, entry));
jest.mock('../../../../Components/Lookups/useJobChoices', () => jest.fn());
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

const data = {
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, display_name: 'Synthetic Employee', user_name: 'employee.one', billing_rate: 150 }] } },
   customersList: { activeCustomerData: { activeCustomers: [] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [] } },
   accountJobsList: { activeJobData: { activeJobs: [] } }
};
const entry = { timesheet_entry_id: 77, date: '2026-11-20', duration: 7, category: 'Payroll', employee_name: 'Synthetic Employee', matched_user_id: 90013, notes: 'Payroll run', billing_entity_id: 3, company_name: 'Twin Client' };
const NOT_LISTED = /is not in your active client list/;

const ui = (workspace = data) => (
   <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
      <ReviewBillingDialog open entry={entry} onClose={jest.fn()} onApplied={jest.fn()} customerData={workspace} setCustomerData={jest.fn()} />
   </context.Provider>
);
const clientRow = () => screen.getAllByRole('row').find(row => within(row).queryByText('Client'));

beforeEach(() => {
   useJobChoices.mockReturnValue({rows: []});
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 3, name: 'Tax', active: true, billing_increment_minutes: 15 }] });
});

test('the not-in-list warning waits for the workspace client directory', async () => {
   mockLookup = { rows: [], loading: false, error: '' };
   const { customersList, ...withoutDirectory } = data;
   const { rerender } = render(ui(withoutDirectory));
   expect(await screen.findByText('Twin Client', { selector: 'td' })).toBeVisible();
   expect(screen.queryByText(NOT_LISTED)).not.toBeInTheDocument();

   rerender(ui(data));
   expect(await screen.findByText(NOT_LISTED)).toBeVisible();
});

test('the not-in-list warning waits for a successful lookup and clears on a pending or failed one', async () => {
   mockLookup = { rows: [], loading: true, error: '' };
   const { rerender } = render(ui());
   expect(await screen.findByText('Twin Client', { selector: 'td' })).toBeVisible();
   expect(screen.queryByText(NOT_LISTED)).not.toBeInTheDocument();

   mockLookup = { rows: [{ customer_id: 7, display_name: 'Twin Client' }, { customer_id: 9, display_name: 'Twin Client' }], loading: false, error: '' };
   rerender(ui());
   expect(await screen.findByText(/Several clients share this name\. Choose one\./)).toBeVisible();
   const note = clientRow().cells[2];
   expect(note).toHaveTextContent('Twin Client (ID 7)');
   expect(note).toHaveTextContent('Twin Client (ID 9)');
   expect(screen.queryByText(NOT_LISTED)).not.toBeInTheDocument();

   mockLookup = { rows: [], loading: false, error: 'Unable to find clients.' };
   rerender(ui());
   expect(screen.queryByText(NOT_LISTED)).not.toBeInTheDocument();
   expect(screen.queryByText(/Several clients share this name/)).not.toBeInTheDocument();
});

function renderPagedDirectory(pageSucceeds) {
   mockLookup = null;
   const first = {customer_id: 7, display_name: 'Twin Client'};
   const later = {customer_id: 9, display_name: 'Twin Client'};
   const firstPage = [first, ...Array.from({length: 49}, (_, i) => ({customer_id: 100 + i, display_name: `Twin Client ${i}`}))];
   axios.get.mockImplementation((url, {params}) => {
      if (params.page === 2 && !pageSucceeds) return Promise.reject(new Error('Second page unavailable'));
      if (params.page === 2 || params.customerId === 9) return Promise.resolve({data: {customers: [later]}});
      return Promise.resolve({data: {customers: params.search === 'Twin Client' ? firstPage : [first]}});
   });
   render(ui({...data, customersList: {activeCustomerData: {remote: true, activeCustomers: []}}}));
}

test('an unflagged tracker lists both pages of namesakes and the form uses the chosen ID', async () => {
   renderPagedDirectory(true);
   const picker = await screen.findByRole('combobox', {name: 'Select client'});
   expect(picker).toHaveValue('');
   expect(clientRow()).toHaveTextContent('Twin Client (ID 7)');
   expect(clientRow()).toHaveTextContent('Twin Client (ID 9)');
   fireEvent.mouseDown(picker);
   expect(await screen.findByRole('option', {name: 'Twin Client (#7)'})).toBeVisible();
   fireEvent.click(screen.getByRole('option', {name: 'Twin Client (#9)'}));
   await waitFor(() => expect(useJobChoices.mock.calls.some(([id]) => id === 9)).toBe(true));
   expect(picker).toHaveValue('Twin Client (#9)');
});

test('an incomplete tracker lookup leaves the client empty and offers the known match', async () => {
   renderPagedDirectory(false);
   const picker = await screen.findByRole('combobox', {name: 'Select client'});
   expect(picker).toHaveValue('');
   expect(screen.getByText(/Second page unavailable/)).toBeVisible();
   fireEvent.mouseDown(picker);
   expect(await screen.findByRole('option', {name: 'Twin Client'})).toBeVisible();
});
