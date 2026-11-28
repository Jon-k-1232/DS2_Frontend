import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { context } from '../../App';
import WorkDescriptionsGrid from '../../Pages/WorkDescriptions/WorkDescriptionGrids/WorkDescriptionGrids';

jest.mock('axios');
jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../DataGrids/DataGrid', () => () => null);
jest.mock('../../Pages/WorkDescriptions/WorkDescriptionForms/AddWorkDescription/AddWorkDescription', () => () => null);

function mount(role) {
   const entities = [{ billing_entity_id: 1, name: 'Example A' }, { billing_entity_id: 2, name: 'Example B' }];
   axios.get.mockImplementation(async (_url, { params }) => ({
      data: { entities, entity: entities.find(row => row.billing_entity_id === (params.entityId ?? 1)) }
   }));
   const customerData = { workDescriptionsList: { activeWorkDescriptionsData: { grid: { columns: [], rows: [] } } } };
   return render(<MemoryRouter><context.Provider value={{ loggedInUser: { accessLevel: role, accountID: 1, userID: 2 } }}>
      <WorkDescriptionsGrid customerData={customerData} />
   </context.Provider></MemoryRouter>);
}

test('a manager can view business rules but cannot re-check unbilled work', async () => {
   mount('manager');
   await screen.findByText('Billable rules for Example A.');
   expect(screen.queryByRole('button', { name: 'Re-check unbilled work' })).toBeNull();
   expect(axios.post).not.toHaveBeenCalled();
});

test('re-check previews the selected business, applies with a reason, and leaves wrong-business jobs for manual fixing', async () => {
   const base = { transactionId: 51, customerId: 81, date: '2026-05-04', amount: 12.5, reasons: ['Work type is not billable'] };
   const manual = { ...base, transactionId: 52, customerId: 82, reasons: [...base.reasons, 'Job belongs to another business'] };
   const changed = { ...base, transactionId: 53, customerId: 83, amount: '12.50' };
   axios.post.mockResolvedValueOnce({ data: [base, manual, changed] }).mockResolvedValueOnce({ data: [
      { ...base, applied: true }, { ...manual, applied: false }, { ...changed, applied: false, error: 'Line changed.' }
   ] });
   mount('admin');
   await screen.findByText(`Billable rules for Example A.`);
   fireEvent.change(screen.getByLabelText('Business'), { target: { value: '2' } });
   await screen.findByText(`Billable rules for Example B.`);
   fireEvent.click(screen.getByRole('button', { name: 'Re-check unbilled work' }));
   const dialog = within(await screen.findByRole('dialog'));
   expect(await dialog.findByText('3 lines · $37.50 total')).toBeVisible();
   expect(dialog.getByText('$25.00 can be marked not billable.')).toBeVisible();
   expect(axios.post).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/billing-rules\/recheck\/1\/2$/), { entityId: 2, dryRun: true, reason: 'Preview' });
   const manualRow = within(dialog.getByRole('row', { name: /Job belongs to another business/ }));
   expect(manualRow.getByText(/Job belongs to another business/)).toBeVisible();
   expect(manualRow.getByText('Manual fix only')).toBeVisible();
   const apply = dialog.getByRole('button', { name: 'Mark these 2 not billable' });
   fireEvent.change(dialog.getByLabelText(/Reason for change/), { target: { value: ' ab ' } });
   expect(apply).toBeDisabled();
   fireEvent.change(dialog.getByLabelText(/Reason for change/), { target: { value: ' Updated rules ' } });
   fireEvent.click(apply);
   expect(await dialog.findByText('Applied')).toBeVisible();
   expect(dialog.getByText('Line changed.')).toBeVisible();
   expect(manualRow.getByText('Manual fix only')).toBeVisible();
   expect(axios.post).toHaveBeenCalledTimes(2);
   expect(axios.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/billing-rules\/recheck\/1\/2$/), { entityId: 2, dryRun: false, reason: 'Updated rules' });
   expect(dialog.queryByRole('button', { name: /Mark these/ })).toBeNull();
});
