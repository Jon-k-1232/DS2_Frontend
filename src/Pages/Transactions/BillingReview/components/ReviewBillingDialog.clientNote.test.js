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
jest.mock('../../../../Components/Lookups/useJobChoices', () => () => ({ rows: [] }));
jest.mock('../../../../Components/Dialogs/InformationDialog', () => () => null);
jest.mock('../../TransactionForms/AddTransaction/FormSubComponents/RetainerSelection', () => () => null);

const data = {
   teamMembersList: { activeUserData: { activeUsers: [{ user_id: 90013, display_name: 'Synthetic Employee', user_name: 'employee.one', billing_rate: 150 }] } },
   customersList: {
      activeCustomerData: {
         activeCustomers: [
            { customer_id: 7, display_name: 'Twin Client' },
            { customer_id: 9, display_name: 'Twin Client' },
            { customer_id: 5, display_name: 'Fixture Client' }
         ]
      }
   },
   workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions: [] } },
   accountJobsList: { activeJobData: { activeJobs: [] } }
};
const base = { timesheet_entry_id: 77, date: '2026-11-20', duration: 7, category: 'Payroll', employee_name: 'Synthetic Employee', matched_user_id: 90013, notes: 'Payroll run', billing_entity_id: 3 };

const open = entry => {
   entitiesCall.mockResolvedValue({ entities: [{ billing_entity_id: 3, name: 'Tax', active: true, billing_increment_minutes: 15 }] });
   return render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager' } }}>
         <ReviewBillingDialog open entry={entry} onClose={jest.fn()} onApplied={jest.fn()} customerData={data} setCustomerData={jest.fn()} />
      </context.Provider>
   );
};

const clientRow = () => screen.getAllByRole('row').find(row => within(row).queryByText('Client'));

test('a name shared by several clients asks for a choice and lists each candidate with its ID', async () => {
   open({ ...base, company_name: 'Twin Client' });
   expect(await screen.findByText(/Several clients share this name\. Choose one\./)).toBeVisible();
   const note = clientRow().cells[2];
   expect(note).toHaveTextContent('Twin Client (ID 7); Twin Client (ID 9)');
   expect(note).not.toHaveTextContent('is not in your active client list');
});

test('candidate names come from the matching rows, not an earlier row with the same ID', async () => {
   const rows = data.customersList.activeCustomerData.activeCustomers;
   rows.unshift({ customer_id: 7, display_name: 'Earlier alias' });
   try {
      open({ ...base, company_name: 'Twin Client' });
      await screen.findByText(/Several clients share this name/);
      const note = clientRow().cells[2];
      expect(note).toHaveTextContent('Twin Client (ID 7); Twin Client (ID 9)');
      expect(note).not.toHaveTextContent('Earlier alias');
   } finally {
      rows.shift();
   }
});

test('a name with no client keeps the not-in-active-list message', async () => {
   open({ ...base, company_name: 'Nobody Inc' });
   expect(await screen.findByText(/"Nobody Inc" is not in your active client list/)).toBeVisible();
   expect(screen.queryByText(/Several clients share this name/)).not.toBeInTheDocument();
});
