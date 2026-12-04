import { render, screen, within } from '@testing-library/react';
import { context } from '../../../../App';
import ReviewBillingDialog from './ReviewBillingDialog';
import { entitiesCall } from '../../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/BillingEntitiesCalls', () => ({ entitiesCall: jest.fn() }));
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

const data = {
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, display_name: 'Synthetic Employee', user_name: 'employee.one', billing_rate: 150 }] } },
   customersList: { activeCustomerData: { activeCustomers: [{ customer_id: 5, display_name: 'Fixture Client' }] } },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [{ general_work_description_id: 1, general_work_description: 'Payroll' }] } },
   accountJobsList: { activeJobData: { activeJobs: [{ customer_id: 5, customer_job_id: 10, job_description: 'Payroll' }] } }
};
const base = { timesheet_entry_id: 77, date: '2026-11-20', duration: 7, category: 'Payroll', company_name: 'Fixture Client', employee_name: 'Synthetic Employee', matched_user_id: 90013, notes: 'Payroll run', billing_entity_id: 3 };

const open = entry => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 3, name: 'Tax', active: true, billing_increment_minutes: 15 }] });
   return render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={entry} onClose={jest.fn()} onApplied={jest.fn()} customerData={data} setCustomerData={jest.fn()} />
      </context.Provider>
   );
};

const labelAndValue = (label, value) => screen.getByText((_, node) => node.matches('.MuiTypography-root') && node.textContent === `${label} ${value}`);

const appliedChips = () => screen.getAllByRole('row').map(row => within(row).queryByText(/^(AI|from tracker|from notes|manual required)$/)?.textContent).filter(Boolean);

test.each([
   ['status Not processed yet', 'not_processed'],
   ['a hold with no AI fields', 'low_ai_confidence']
])('%s: no AI suggestion means no AI client guess and no AI badge, and name matches say from tracker', async (_, hold_reason) => {
   open({ ...base, hold_reason });
   expect(await screen.findByText('No AI suggestion')).toBeInTheDocument();

   expect(screen.queryByText('AI client guess:')).not.toBeInTheDocument();
   expect(labelAndValue('Client from tracker:', 'Fixture Client')).toBeVisible();
   expect(appliedChips()).not.toContain('AI');
   expect(appliedChips()).toContain('from tracker');
}, 15000);

test('a not_processed entry whose only AI field is a zero confidence shows no AI chip and no AI confidence', async () => {
   open({ ...base, hold_reason: 'not_processed', ai_confidence: 0 });
   expect(await screen.findByText('No AI suggestion')).toBeInTheDocument();
   expect(screen.queryByText(/^AI:/)).not.toBeInTheDocument();
   expect(screen.queryByText('AI confidence:')).not.toBeInTheDocument();
   expect(screen.queryByText('AI client guess:')).not.toBeInTheDocument();
   expect(labelAndValue('Client from tracker:', 'Fixture Client')).toBeVisible();
}, 15000);

test('the AI client guess comes from suggested_customer_display_name, apart from the tracker client', async () => {
   open({ ...base, company_name: 'Tracker Client', hold_reason: 'low_ai_confidence', suggested_customer_display_name: 'Suggested Client', ai_confidence: 0.42 });
   expect(await screen.findByText('AI client guess:')).toBeInTheDocument();
   expect(labelAndValue('AI client guess:', 'Suggested Client')).toBeVisible();
   expect(screen.queryByText('Client from tracker:')).not.toBeInTheDocument();
   expect(screen.getByText('AI confidence:')).toBeInTheDocument();
}, 15000);

test('each row is badged by its own source: an AI category does not make the tracker employee match AI', async () => {
   open({ ...base, category: 'Miscellaneous', hold_reason: 'low_ai_confidence', ai_suggested_category: 'Payroll', ai_confidence: 0.42 });
   expect(await screen.findByText(/^AI: Payroll/)).toBeInTheDocument();
   const rowFor = field => screen.getAllByRole('row').find(row => within(row).queryByText(field));
   expect(within(rowFor('Employee')).getByText('from tracker')).toBeInTheDocument();
   expect(within(rowFor('Employee')).queryByText('AI')).not.toBeInTheDocument();
   expect(within(rowFor('Work description')).getByText('AI')).toBeInTheDocument();
}, 15000);

test('with an AI suggestion the AI wording and badge stay', async () => {
   open({ ...base, hold_reason: 'low_ai_confidence', suggested_customer_id: 5, suggested_customer_display: 'Fixture Client', ai_confidence: 0.42, ai_reason: 'Weak category match' });
   expect(await screen.findByText('AI client guess:')).toBeInTheDocument();
   expect(labelAndValue('AI client guess:', 'Fixture Client')).toBeVisible();
   expect(screen.queryByText('Client from tracker:')).not.toBeInTheDocument();
   expect(screen.queryByText('No AI suggestion')).not.toBeInTheDocument();
   expect(appliedChips()).toContain('AI');
}, 15000);

test('a processing error and confidence alone stay under the error status', async () => {
   open({ ...base, hold_reason: 'bedrock_error', ai_confidence: 0.5, ai_reason: 'Service timed out.' });
   expect(await screen.findByText('No AI suggestion')).toBeVisible();
   expect(screen.getByText('Bedrock error: Service timed out.')).toBeVisible();
   // eslint-disable-next-line testing-library/no-node-access -- Check the scroll container that can clip floating labels.
   expect(getComputedStyle(screen.getByRole('dialog').querySelector('.MuiDialogContent-root')).paddingTop).toBe('16px');
   expect(screen.queryByText('AI reasoning:')).toBeNull();
   expect(screen.queryByText('AI confidence:')).toBeNull();
});

test.each([
   [{ company_name: 'Unlisted client', suggested_customer_display: 'Fixture Client' }, 'AI'],
   [{ suggested_customer_id: 999, suggested_customer_display: 'Unlisted client' }, 'from tracker']
])('the prefilled client agrees with the comparison and its source', async (fields, source) => {
   open({ ...base, ...fields });
   const clientRow = screen.getAllByRole('row').find(row => within(row).queryByText('Client'));
   expect(within(clientRow).getByText(source)).toBeVisible();
   expect(clientRow.cells[2]).toHaveTextContent('Fixture Client');
   expect(await screen.findByRole('combobox', { name: /Select client/i })).toHaveValue('Fixture Client');
});

test('a reason alone remains processing detail without an AI suggestion', async () => {
   open({ ...base, hold_reason: 'low_ai_confidence', ai_reason: 'No matching category.' });
   expect(await screen.findByText('No AI suggestion')).toBeVisible();
   expect(labelAndValue('Processing detail:', 'No matching category.')).toBeVisible();
   expect(screen.queryByText('AI reasoning:')).toBeNull();
});
