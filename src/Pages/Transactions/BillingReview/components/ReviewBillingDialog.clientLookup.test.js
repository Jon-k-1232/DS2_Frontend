import { render, screen, within } from '@testing-library/react';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

// Each test sets the lookup state the dialog sees: pending, loaded rows, or failed.
let mockLookup;
jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingEntitiesCalls', () => ({ entitiesCall: jest.fn() }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('../../../../Components/Lookups/useReviewReferences', () => workspace => ({
   ...workspace,
   customersList: { activeCustomerData: { activeCustomers: mockLookup.rows } },
   referencesLoading: mockLookup.loading,
   referencesError: mockLookup.error
}));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => ({ __esModule: true, default: () => null, useCustomerChoices: () => ({ rows: [] }) }));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [] }));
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
