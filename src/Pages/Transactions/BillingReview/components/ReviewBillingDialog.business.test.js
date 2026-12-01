import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import { applyHeldEntry } from '../../../../Services/ApiCalls/BillingReviewCalls';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingReviewCalls', () => ({ applyHeldEntry: jest.fn(), reprocessHeldEntryWithOverrides: jest.fn() }));
jest.mock('../../../../Components/Lookups/useReviewReferences', () => workspace => ({ ...workspace, referencesLoading: false, referencesError: '' }));
jest.mock('../../../../Components/Lookups/CustomerPicker', () => ({
   __esModule: true,
   default: () => null,
   useCustomerChoices: workspace => ({ rows: workspace.customersList?.activeCustomerData?.activeCustomers || [] })
}));
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [{ customer_id: 5, customer_job_id: 10, job_description: 'Payroll' }] }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

const entities = [
   { billing_entity_id: 2, name: 'Advisory', active: true, billing_increment_minutes: 5 },
   { billing_entity_id: 3, name: 'Tax', active: true, is_default: true, billing_increment_minutes: 15 }
];
const data = {
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, display_name: 'Synthetic Employee', user_name: 'employee.one', billing_rate: 150 }] } },
   customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 5, display_name: 'Fixture Client' }] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 1, general_work_description: 'Payroll' }] } },
   accountJobsList: { activeJobData: { activeJobs: [{ customer_id: 5, customer_job_id: 10, job_description: 'Payroll' }] } }
};
const held = { timesheet_entry_id: 77, date: '2026-11-20', duration: 7, category: 'Payroll', company_name: 'Fixture Client', matched_user_id: 90013, hold_reason: 'low_ai_confidence', notes: 'Payroll run' };

test('a held entry without a business is not priced as the default one and cannot be applied', async () => {
   entitiesCall.mockResolvedValue({ entities });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={held} onClose={jest.fn()} onApplied={jest.fn()} customerData={data} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   // The businesses have loaded, and neither (not even the default) is selected.
   expect(await screen.findByRole('option', { name: 'Tax' })).toBeInTheDocument();
   const picker = screen.getByLabelText(/Billing business/);
   expect(picker).toHaveValue('');
   expect(picker).toBeDisabled();
   expect(screen.getByText(/no billing business.*Business assignments/)).toBeInTheDocument();

   const submit = screen.getByRole('button', { name: 'Manual Submission' });
   expect(submit).toBeDisabled();
   await act(async () => fireEvent.click(submit));
   expect(applyHeldEntry).not.toHaveBeenCalled();
}, 15000);

test.each([
   ['Pat Nobody', '"Pat Nobody" does not match an active user. Choose the employee below.'],
   // Matching stays exact: part of an active user's name is not that user.
   ['Synthetic', '"Synthetic" does not match an active user. Choose the employee below.'],
   ['', 'No matched employee. Choose the employee below.']
])('the unmatched employee warning names what the tracker said (%s)', async (employeeName, warning) => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={{ ...held, matched_user_id: null, employee_name: employeeName }} onClose={jest.fn()} onApplied={jest.fn()} customerData={data} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByText(warning)).toBeInTheDocument();
}, 15000);

test('a matched user who is no longer available is not reported as an unmatched name', async () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={{ ...held, matched_user_id: 404, employee_name: 'Synthetic Employee' }} onClose={jest.fn()} onApplied={jest.fn()} customerData={data} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByText('The matched user (ID 404) is not available as an active user. Choose the employee below.')).toBeInTheDocument();
   expect(screen.queryByText(/does not match an active user/)).not.toBeInTheDocument();
   // The one active user with that name is not substituted: the choice stays manual.
   expect(screen.getByText(/Manual fix required/).parentElement).toHaveTextContent('Employee');
}, 15000);

test('a name shared by two active users is reported as shared and left for the user to choose', async () => {
   const twins = {
      ...data,
      teamMembersList: { activeUserData: { activeUsers: [
         { user_id: 1, display_name: 'Sam Twin', user_name: 'sam.one', billing_rate: 100 },
         { user_id: 2, display_name: 'sam twin', user_name: 'sam.two', billing_rate: 100 }
      ] } }
   };
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={{ ...held, matched_user_id: null, employee_name: 'Sam Twin' }} onClose={jest.fn()} onApplied={jest.fn()} customerData={twins} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByText('"Sam Twin" matches more than one active user. Choose the employee below.')).toBeInTheDocument();
   expect(screen.queryByText(/does not match an active user/)).not.toBeInTheDocument();
}, 15000);

test.each([
   [2, '25.01'],
   [3, '37.50']
])('a held entry of business %s is priced by that business, which cannot be changed', async (businessId, total) => {
   entitiesCall.mockResolvedValue({ entities });
   applyHeldEntry.mockResolvedValue({});
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={{ ...held, billing_entity_id: businessId }} onClose={jest.fn()} onApplied={jest.fn()} customerData={data} setCustomerData={jest.fn()} />
      </context.Provider>
   );
   const picker = await screen.findByLabelText(/Billing business/);
   await waitFor(() => expect(picker).toHaveValue(String(businessId)));
   expect(picker).toBeDisabled();
   await waitFor(() => expect(screen.getByText(new RegExp(`Total:\\s*${total.replace('.', '\\.')}`))).toBeInTheDocument());

   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Manual Submission' })));
   expect(applyHeldEntry).toHaveBeenCalledWith(9001, 90013, 77, expect.objectContaining({ duration_minutes: 7, total_transaction: total }), 'session');
}, 15000);
