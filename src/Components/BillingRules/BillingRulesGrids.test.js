import React, { useState } from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { context } from '../../App';
import WorkDescriptionsGrid from '../../Pages/WorkDescriptions/WorkDescriptionGrids/WorkDescriptionGrids';
import JobTypesGrid from '../../Pages/Jobs/JobGrids/JobTypesGrid';
import JobCatagoriesGrid from '../../Pages/Jobs/JobGrids/JobCatagoriesGrid';
import { fetchBillingRules, putBillingRule, putCategoryBusiness } from '../../Services/ApiCalls/BillingRulesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/BillingRulesCalls', () => ({
   fetchBillingRules: jest.fn(),
   putBillingRule: jest.fn(),
   putCategoryBusiness: jest.fn(),
   putEntityBillUnlisted: jest.fn(),
   createJobAndPost: jest.fn()
}));
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});
jest.mock('../../Pages/WorkDescriptions/WorkDescriptionForms/AddWorkDescription/AddWorkDescription', () => ({ customerData, setCustomerData }) => {
   const grid = customerData.workDescriptionsList.activeWorkDescriptionsData.grid;
   return (
      <button onClick={() => setCustomerData({ ...customerData, workDescriptionsList: { activeWorkDescriptionsData: { grid: { ...grid, rows: [...grid.rows, { id: 3, general_work_description_id: 3, general_work_description: 'Payroll' }] } } } })}>
         Save new work type
      </button>
   );
});

beforeAll(() => {
   HTMLCanvasElement.prototype.getContext = () => ({ measureText: text => ({ width: String(text).length * 7 }) });
});

const JFK = { billing_entity_id: 1, name: 'JFK & Associates', is_default: true };
const KFA = { billing_entity_id: 2, name: 'Kimmel Financial', is_default: false };

const wdData = {
   workDescriptionsList: {
      activeWorkDescriptionsData: {
         grid: {
            columns: [{ field: 'general_work_description_id' }, { field: 'general_work_description', headerName: 'Work description' }, { field: 'estimated_time' }, { field: 'is_general_work_description_active' }],
            rows: [
               { id: 1, general_work_description_id: 1, general_work_description: 'Tax prep', estimated_time: 1, is_general_work_description_active: true },
               { id: 2, general_work_description_id: 2, general_work_description: 'Lunch', estimated_time: 1, is_general_work_description_active: true }
            ]
         }
      }
   }
};

// JFK: Tax prep inherited billable, Lunch explicitly not billable.
// KFA (bills only checked work types): Tax prep explicitly billable, Lunch inherited not billable.
const rulesFor = (id, extra = {}) => ({
   entity: { billing_entity_id: id, name: id === 1 ? JFK.name : KFA.name, bill_unlisted_work: id === 1 },
   entities: [KFA, JFK],
   workDescriptions: id === 1
      ? [{ id: 1, label: 'Tax prep', active: true, rule: null, effective: true }, { id: 2, label: 'Lunch', active: true, rule: false, effective: false }]
      : [{ id: 1, label: 'Tax prep', active: true, rule: true, effective: true }, { id: 2, label: 'Lunch', active: true, rule: null, effective: false }],
   jobTypes: [],
   jobCategories: [],
   ...extra
});

function Harness({ Grid, initial }) {
   const [data, setData] = useState(initial);
   return <Grid customerData={data} setCustomerData={setData} />;
}
const mount = (Grid, initial, role = 'admin') =>
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: role } }}>
            <Harness Grid={Grid} initial={initial} />
         </context.Provider>
      </MemoryRouter>
   );

const giveReason = async (dialog, reason) => {
   fireEvent.change(within(dialog).getByLabelText(/Reason for change/), { target: { value: reason } });
   const save = within(dialog).getByRole('button', { name: 'Save' });
   // The save settles (or fails) after a few microtasks; the callers assert the settled dialog.
   await act(async () => save.click());
};

beforeEach(() => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rulesFor(id ?? 1));
   putBillingRule.mockResolvedValue({ rule: {} });
   putCategoryBusiness.mockResolvedValue({ category: {} });
});

test('the default business is listed first and loaded without asking', async () => {
   mount(WorkDescriptionsGrid, wdData);
   expect(await screen.findByText('Billable rules for JFK & Associates.')).toBeVisible();
   expect(fetchBillingRules).toHaveBeenCalledWith(9001, 90013, null);
   expect(screen.getByRole('heading', { level: 1, name: 'Work descriptions' })).toBeVisible();
   expect(screen.getAllByText('1.00')).toHaveLength(2);
   const info = screen.getByRole('button', { name: 'About business rules' });
   fireEvent.mouseOver(info);
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Billable rules apply to work for this business.');
   const options = within(screen.getByLabelText('Business')).getAllByRole('option').map(o => o.textContent);
   expect(options).toEqual(['JFK & Associates (default)', 'Kimmel Financial']);
});

test('admin: changing Billable asks for a 3-character reason and sends the rule for the selected business', async () => {
   mount(WorkDescriptionsGrid, wdData);
   const box = await screen.findByRole('checkbox', { name: 'Billable: Tax prep' });
   expect(box).toBeChecked();
   expect(screen.getByText('Inherited: billable')).toBeVisible();
   fireEvent.click(box);
   const dialog = screen.getByRole('dialog', { name: 'Mark “Tax prep” not billable' });
   expect(dialog).toHaveTextContent('for JFK & Associates');
   const save = within(dialog).getByRole('button', { name: 'Save' });
   expect(save).toBeDisabled();
   fireEvent.change(within(dialog).getByLabelText(/Reason for change/), { target: { value: '  ab  ' } });
   expect(save).toBeDisabled();
   await giveReason(dialog, '  Not billed to clients ');
   expect(putBillingRule).toHaveBeenCalledTimes(1);
   expect(putBillingRule).toHaveBeenCalledWith(9001, 90013, { entityId: 1, subjectKind: 'work_description', subjectId: 1, isBillable: false, reason: 'Not billed to clients' });
   expect(await screen.findByText('Saved for JFK & Associates.')).toBeVisible();
});

test('a failed save keeps the dialog open with the typed reason and the error, and a retry can succeed', async () => {
   putBillingRule.mockRejectedValueOnce(Object.assign(new Error('Server unavailable'), { status: 503 }));
   mount(WorkDescriptionsGrid, wdData);
   fireEvent.click(await screen.findByRole('checkbox', { name: 'Billable: Tax prep' }));
   const dialog = screen.getByRole('dialog', { name: 'Mark “Tax prep” not billable' });
   await giveReason(dialog, 'Not billed to clients');
   expect(screen.getByRole('dialog', { name: 'Mark “Tax prep” not billable' })).toBeInTheDocument();
   expect(within(dialog).getByLabelText(/Reason for change/)).toHaveValue('Not billed to clients');
   expect(within(dialog).getByRole('alert')).toHaveTextContent('Not saved for JFK & Associates: Server unavailable');
   expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
   await waitFor(() => expect(putBillingRule).toHaveBeenCalledTimes(2));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('the dialog waits for the save and closes only after it succeeds', async () => {
   let finishSave;
   putBillingRule.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
   mount(WorkDescriptionsGrid, wdData);
   fireEvent.click(await screen.findByRole('checkbox', { name: 'Billable: Tax prep' }));
   await giveReason(screen.getByRole('dialog', { name: 'Mark “Tax prep” not billable' }), 'Not billed to clients');
   expect(screen.getByRole('dialog')).toBeInTheDocument();
   const saving = within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' });
   expect(saving).toHaveAttribute('aria-busy', 'true');
   expect(saving).toBeDisabled();
   finishSave({ rule: {} });
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

function Where() {
   return <div data-testid='where'>{useLocation().pathname}</div>;
}

test('a click in the Billable cell away from its controls opens the row; the checkbox does not', async () => {
   render(
      <MemoryRouter initialEntries={['/settings/work-descriptions']}>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
            <Harness Grid={WorkDescriptionsGrid} initial={wdData} />
            <Where />
         </context.Provider>
      </MemoryRouter>
   );
   const box = await screen.findByRole('checkbox', { name: 'Billable: Tax prep' });
   fireEvent.click(box);
   expect(screen.getByTestId('where')).toHaveTextContent(/^\/settings\/work-descriptions$/);
   const dialog = screen.getByRole('dialog', { name: 'Mark “Tax prep” not billable' });
   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
   fireEvent.click(screen.getByText('Inherited: billable'));
   await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/settings\/work-descriptions\/.+/));
});

test('admin: Clear rule sends null so the row shows its inherited value again', async () => {
   mount(WorkDescriptionsGrid, wdData);
   expect(await screen.findByText('Rule: not billable')).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Clear rule for Lunch' }));
   await giveReason(screen.getByRole('dialog', { name: 'Clear rule for “Lunch”' }), 'Use the default');
   expect(putBillingRule).toHaveBeenCalledWith(9001, 90013, { entityId: 1, subjectKind: 'work_description', subjectId: 2, isBillable: null, reason: 'Use the default' });
});

test('admin: after clearing a rule, controls stay unavailable until the re-read arrives', async () => {
   // JFK bills unlisted work, so clearing Lunch's explicit "not billable" makes it billable.
   mount(WorkDescriptionsGrid, wdData);
   fireEvent.click(await screen.findByRole('button', { name: 'Clear rule for Lunch' }));
   let finishLoad;
   fetchBillingRules.mockImplementation(() => new Promise(resolve => { finishLoad = resolve; }));
   await giveReason(screen.getByRole('dialog', { name: 'Clear rule for “Lunch”' }), 'Use the default');
   expect(putBillingRule).toHaveBeenCalledWith(9001, 90013, { entityId: 1, subjectKind: 'work_description', subjectId: 2, isBillable: null, reason: 'Use the default' });
   expect(await screen.findByText('Saved for JFK & Associates.')).toBeVisible();
   await waitFor(() => expect(finishLoad).toBeDefined());

   // The stale "not billable" must not appear as an enabled inherited control.
   expect(screen.queryByRole('checkbox', { name: 'Billable: Lunch' })).not.toBeInTheDocument();
   expect(screen.queryByText(/Inherited: not billable/)).not.toBeInTheDocument();
   expect(screen.getByText('Updating…')).toBeInTheDocument();
   expect(screen.getByRole('checkbox', { name: 'Billable: Tax prep' })).toBeDisabled();

   const base = rulesFor(1);
   await act(async () => finishLoad({ ...base, workDescriptions: [base.workDescriptions[0], { id: 2, label: 'Lunch', active: true, rule: null, effective: true }] }));
   await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Billable: Lunch' })).toBeEnabled());
   expect(screen.getByRole('checkbox', { name: 'Billable: Lunch' })).toBeChecked();
   expect(screen.getAllByText('Inherited: billable')).toHaveLength(2);
   expect(screen.queryByRole('button', { name: 'Clear rule for Lunch' })).not.toBeInTheDocument();
   expect(putBillingRule).toHaveBeenCalledTimes(1);
});

test('manager: rules are visible but read-only', async () => {
   mount(WorkDescriptionsGrid, wdData, 'manager');
   const box = await screen.findByRole('checkbox', { name: 'Billable: Tax prep' });
   expect(box).toBeChecked();
   expect(box).toBeDisabled();
   expect(screen.getByText('Only admins can change billable rules. You can view them here.')).toBeVisible();
   expect(screen.queryByRole('button', { name: /Clear rule/ })).not.toBeInTheDocument();
   fireEvent.click(box);
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(putBillingRule).not.toHaveBeenCalled();
});

test('switching business: nothing from the old business is shown or editable while the new rules load', async () => {
   let resolveKfa;
   fetchBillingRules.mockImplementation((_a, _u, id) => (id === 2 ? new Promise(resolve => { resolveKfa = resolve; }) : Promise.resolve(rulesFor(1))));
   mount(WorkDescriptionsGrid, wdData);
   await screen.findByRole('button', { name: 'Clear rule for Lunch' });
   fireEvent.change(screen.getByLabelText('Business'), { target: { value: '2' } });
   expect(screen.getByText('Loading billable rules for Kimmel Financial…')).toBeVisible();
   expect(screen.queryByRole('checkbox', { name: /Billable:/ })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Clear rule/ })).not.toBeInTheDocument();
   expect(screen.queryByText('Rule: not billable')).not.toBeInTheDocument();
   expect(screen.getAllByText('Loading…')).toHaveLength(2);
   await act(async () => resolveKfa(rulesFor(2)));
   expect(screen.getByText('Billable rules for Kimmel Financial.')).toBeVisible();
   expect(screen.getByRole('checkbox', { name: 'Billable: Lunch' })).not.toBeChecked();
   expect(screen.getByText(/Inherited: not billable \(not checked/)).toBeVisible();
   expect(screen.getByText('Kimmel Financial bills only work types checked Billable.')).toBeVisible();
});

test('switching business: a late response for an earlier selection is ignored', async () => {
   let resolveKfa;
   fetchBillingRules.mockImplementation((_a, _u, id) => (id === 2 ? new Promise(resolve => { resolveKfa = resolve; }) : Promise.resolve(rulesFor(1))));
   mount(WorkDescriptionsGrid, wdData);
   await screen.findByText('Billable rules for JFK & Associates.');
   fireEvent.change(screen.getByLabelText('Business'), { target: { value: '2' } });
   fireEvent.change(screen.getByLabelText('Business'), { target: { value: '1' } });
   await screen.findByText('Billable rules for JFK & Associates.');
   await act(async () => resolveKfa(rulesFor(2)));
   expect(screen.getByText('Billable rules for JFK & Associates.')).toBeVisible();
   expect(screen.getByLabelText('Business')).toHaveValue('1');
   expect(screen.getByRole('button', { name: 'Clear rule for Lunch' })).toBeEnabled();
   expect(screen.queryByText('Kimmel Financial bills only work types checked Billable.')).not.toBeInTheDocument();
});

test('switching business: a rejected load shows the error, hides rules and allows retry', async () => {
   fetchBillingRules.mockImplementation((_a, _u, id) => (id === 2 ? Promise.reject(Object.assign(new Error('Server unavailable'), { status: 503 })) : Promise.resolve(rulesFor(1))));
   mount(WorkDescriptionsGrid, wdData);
   await screen.findByText('Billable rules for JFK & Associates.');
   fireEvent.change(screen.getByLabelText('Business'), { target: { value: '2' } });
   expect(await screen.findByText('Could not load billable rules for Kimmel Financial: Server unavailable')).toBeVisible();
   expect(screen.queryByRole('checkbox', { name: /Billable:/ })).not.toBeInTheDocument();
   expect(screen.getAllByText('Unavailable')).toHaveLength(2);
   expect(screen.queryByText('Billable rules for JFK & Associates.')).not.toBeInTheDocument();
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rulesFor(id ?? 1));
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
   expect(await screen.findByText('Billable rules for Kimmel Financial.')).toBeVisible();
   expect(fetchBillingRules).toHaveBeenLastCalledWith(9001, 90013, 2);
   expect(putBillingRule).not.toHaveBeenCalled();
});

test('switching business: a save that finishes after the switch stays with the business it was made for', async () => {
   let finishSave;
   putBillingRule.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
   mount(WorkDescriptionsGrid, wdData);
   fireEvent.click(await screen.findByRole('checkbox', { name: 'Billable: Tax prep' }));
   await giveReason(screen.getByRole('dialog', { name: 'Mark “Tax prep” not billable' }), 'Internal only');
   expect(putBillingRule).toHaveBeenCalledWith(9001, 90013, expect.objectContaining({ entityId: 1, subjectId: 1, isBillable: false }));
   fireEvent.change(screen.getByLabelText('Business'), { target: { value: '2' } });
   // JFK's controls disappear in the same render as the switch. The reason dialog
   // stays open while the save is pending, so the page behind it is aria-hidden.
   expect(screen.queryByRole('checkbox', { name: /Billable:/, hidden: true })).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Clear rule/, hidden: true })).not.toBeInTheDocument();
   const kfaTax = await screen.findByRole('checkbox', { name: 'Billable: Tax prep', hidden: true });
   expect(screen.getByText('Billable rules for Kimmel Financial.')).toBeVisible();
   expect(kfaTax).toBeChecked();
   expect(kfaTax).toBeDisabled(); // writes are serialized while the earlier save is pending
   const loadsBefore = fetchBillingRules.mock.calls.length;
   await act(async () => finishSave({ rule: { subject_id: 1, is_billable: false } }));
   expect(screen.getByText('Saved for JFK & Associates.')).toBeVisible();
   expect(screen.getByText('Billable rules for Kimmel Financial.')).toBeVisible();
   expect(screen.getByRole('checkbox', { name: 'Billable: Tax prep' })).toBeChecked();
   expect(screen.getByRole('checkbox', { name: 'Billable: Tax prep' })).toBeEnabled();
   expect(fetchBillingRules.mock.calls.length).toBe(loadsBefore);
   expect(putBillingRule).toHaveBeenCalledTimes(1);
});

test('a new work type added from the grid dialog gets its Billable control straight away', async () => {
   mount(WorkDescriptionsGrid, wdData);
   await screen.findByRole('checkbox', { name: 'Billable: Tax prep' });
   fetchBillingRules.mockImplementation(async (_a, _u, id) => {
      const base = rulesFor(id ?? 1);
      return { ...base, workDescriptions: [...base.workDescriptions, { id: 3, label: 'Payroll', active: true, rule: null, effective: true }] };
   });
   fireEvent.click(screen.getByRole('button', { name: 'Add work description' }));
   expect(await screen.findByRole('dialog', { name: 'Add work description' })).toBeVisible();
   fireEvent.click(screen.getByText('Save new work type'));
   // The add dialog is still open (the rest of the page is aria-hidden behind it).
   const payroll = await screen.findByRole('checkbox', { name: 'Billable: Payroll', hidden: true });
   expect(payroll).toBeChecked();
   expect(payroll).toBeEnabled();
   expect(fetchBillingRules).toHaveBeenLastCalledWith(9001, 90013, 1);
});

const jtData = {
   jobTypesList: {
      activeJobTypesData: {
         grid: {
            columns: [{ field: 'job_type_id' }, { field: 'job_description' }, { field: 'customer_job_category' }, { field: 'customer_job_category_id' }, { field: 'is_job_type_active' }, { field: 'book_rate' }, { field: 'estimated_straight_time' }],
            rows: [{ id: 7, job_type_id: 7, job_description: '2025 Partnership Return', customer_job_category: 'Tax', customer_job_category_id: 3, is_job_type_active: true, book_rate: 1234.5, estimated_straight_time: 1.5 }]
         }
      }
   }
};

test('job type with its own rule billable but a blocking category shows the effective state and stays editable', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rulesFor(id ?? 1, {
      jobTypes: [{ id: 7, label: '2025 Partnership Return', categoryId: 3, categoryLabel: 'Tax', active: true, rule: true, effective: false }],
      jobCategories: [{ id: 3, label: 'Tax', active: true, billingEntityId: 1, rule: false, effective: false }]
   }));
   mount(JobTypesGrid, jtData);
   expect(screen.getByRole('heading', { level: 1, name: 'Job types' })).toBeVisible();
   expect(screen.getByText('$1,234.50')).toBeVisible();
   expect(screen.getByText('1.50')).toBeVisible();
   const box = await screen.findByRole('checkbox', { name: 'Billable: 2025 Partnership Return' });
   expect(box).toBeChecked();
   expect(box).toBeEnabled();
   expect(screen.getByText('Rule: billable · Effective: not billable (category “Tax” is not billable)')).toBeVisible();
   fireEvent.click(box);
   await giveReason(screen.getByRole('dialog', { name: 'Mark “2025 Partnership Return” not billable' }), 'Not a client service');
   expect(putBillingRule).toHaveBeenLastCalledWith(9001, 90013, { entityId: 1, subjectKind: 'job_type', subjectId: 7, isBillable: false, reason: 'Not a client service' });
   await waitFor(() => expect(screen.getByRole('button', { name: 'Clear rule for 2025 Partnership Return' })).toBeEnabled());
   fireEvent.click(screen.getByRole('button', { name: 'Clear rule for 2025 Partnership Return' }));
   await giveReason(screen.getByRole('dialog', { name: 'Clear rule for “2025 Partnership Return”' }), 'Follow category');
   expect(putBillingRule).toHaveBeenLastCalledWith(9001, 90013, { entityId: 1, subjectKind: 'job_type', subjectId: 7, isBillable: null, reason: 'Follow category' });
});

test('job type inheriting a blocked category can be set billable, and the dialog says the category still blocks it', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rulesFor(id ?? 1, {
      jobTypes: [{ id: 7, label: '2025 Partnership Return', categoryId: 3, categoryLabel: 'Tax', active: true, rule: null, effective: false }],
      jobCategories: [{ id: 3, label: 'Tax', active: true, billingEntityId: 1, rule: false, effective: false }]
   }));
   mount(JobTypesGrid, jtData);
   const box = await screen.findByRole('checkbox', { name: 'Billable: 2025 Partnership Return' });
   expect(box).not.toBeChecked();
   expect(screen.getByText('Inherited: not billable (category “Tax” is not billable)')).toBeVisible();
   fireEvent.click(box);
   const dialog = screen.getByRole('dialog', { name: 'Mark “2025 Partnership Return” billable' });
   expect(dialog).toHaveTextContent('Category “Tax” is still not billable for JFK & Associates');
   await giveReason(dialog, 'Billable when category allows');
   expect(putBillingRule).toHaveBeenLastCalledWith(9001, 90013, { entityId: 1, subjectKind: 'job_type', subjectId: 7, isBillable: true, reason: 'Billable when category allows' });
});

const catData = {
   jobCategoriesList: {
      activeJobCategoriesData: {
         grid: {
            columns: [{ field: 'customer_job_category_id' }, { field: 'customer_job_category' }, { field: 'is_job_category_active' }],
            rows: [{ id: 3, customer_job_category_id: 3, customer_job_category: 'Securities', is_job_category_active: true }]
         }
      }
   }
};
const catRules = id => rulesFor(id ?? 1, { jobCategories: [{ id: 3, label: 'Securities', active: true, billingEntityId: null, rule: null, effective: true }] });

test('job categories: admin sets the Business column through PUT /billing-rules/category', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => catRules(id));
   mount(JobCatagoriesGrid, catData);
   expect(screen.getByRole('heading', { level: 1, name: 'Job categories' })).toBeVisible();
   const owner = await screen.findByLabelText('Business for Securities');
   expect(owner).toHaveValue('');
   expect(screen.getByRole('checkbox', { name: 'Billable: Securities' })).toBeChecked();
   fireEvent.change(owner, { target: { value: '2' } });
   const dialog = screen.getByRole('dialog', { name: 'Business for “Securities”' });
   expect(dialog).toHaveTextContent('Only work for Kimmel Financial may use jobs in “Securities”.');
   await giveReason(dialog, 'Securities work is KFA');
   expect(putCategoryBusiness).toHaveBeenCalledWith(9001, 90013, { categoryId: 3, billingEntityId: 2, reason: 'Securities work is KFA' });
   expect(await screen.findByText('Saved for category “Securities”.')).toBeVisible();
});

test('job categories: an ownership change that finishes after switching business shows the new owner for the business now selected', async () => {
   let owner = null;
   fetchBillingRules.mockImplementation(async (_a, _u, id) => rulesFor(id ?? 1, { jobCategories: [{ id: 3, label: 'Securities', active: true, billingEntityId: owner, rule: null, effective: true }] }));
   let finishSave;
   putCategoryBusiness.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
   mount(JobCatagoriesGrid, catData);
   fireEvent.change(await screen.findByLabelText('Business for Securities'), { target: { value: '2' } });
   await giveReason(screen.getByRole('dialog', { name: 'Business for “Securities”' }), 'Securities work is KFA');
   expect(putCategoryBusiness).toHaveBeenCalledWith(9001, 90013, { categoryId: 3, billingEntityId: 2, reason: 'Securities work is KFA' });

   // Switch while the ownership PUT is pending; KFA loads with the old owner.
   fireEvent.change(screen.getByLabelText('Business', { selector: 'select' }), { target: { value: '2' } });
   const kfaOwner = await screen.findByLabelText('Business for Securities');
   expect(screen.getByText('Billable rules for Kimmel Financial.')).toBeVisible();
   expect(kfaOwner).toHaveValue('');
   expect(kfaOwner).toBeDisabled(); // still saving

   const loadsBefore = fetchBillingRules.mock.calls.length;
   owner = 2; // the server now has the new owner
   await act(async () => finishSave({ category: { id: 3, billing_entity_id: 2 } }));
   expect(screen.getByText('Saved for category “Securities”.')).toBeVisible();
   // Shown for the selected business straight away and confirmed by re-reading it.
   expect(screen.getByLabelText('Business for Securities')).toHaveValue('2');
   expect(fetchBillingRules.mock.calls.length).toBe(loadsBefore + 1);
   expect(fetchBillingRules).toHaveBeenLastCalledWith(9001, 90013, 2);
   await waitFor(() => expect(screen.getByLabelText('Business for Securities')).toBeEnabled());
   expect(screen.getByLabelText('Business for Securities')).toHaveValue('2');
   expect(putCategoryBusiness).toHaveBeenCalledTimes(1);
});

// Registers list 20 rows a page and call their status column "Active", not "Is … active".
const withRows = (data, listKey, dataKey, makeRow) => ({
   [listKey]: { [dataKey]: { grid: { ...data[listKey][dataKey].grid, rows: Array.from({ length: 25 }, (_, i) => makeRow(i + 1)) } } }
});
test.each([
   ['Work descriptions', WorkDescriptionsGrid, withRows(wdData, 'workDescriptionsList', 'activeWorkDescriptionsData', id => ({ id, general_work_description_id: id, general_work_description: `Work ${id}`, estimated_time: 1, is_general_work_description_active: true }))],
   ['Job types', JobTypesGrid, withRows(jtData, 'jobTypesList', 'activeJobTypesData', id => ({ id, job_type_id: id, job_description: `Type ${id}`, customer_job_category: 'Tax', customer_job_category_id: 3, is_job_type_active: true, book_rate: 1, estimated_straight_time: 1 }))],
   ['Job categories', JobCatagoriesGrid, withRows(catData, 'jobCategoriesList', 'activeJobCategoriesData', id => ({ id, customer_job_category_id: id, customer_job_category: `Category ${id}`, is_job_category_active: true }))]
])('%s register shows 20 rows per page and an "Active" column', async (_, Grid, data) => {
   mount(Grid, data);
   expect(await screen.findByText(/1–20 of 25/)).toBeInTheDocument();
   expect(screen.getByRole('columnheader', { name: 'Active' })).toBeInTheDocument();
   expect(screen.queryByRole('columnheader', { name: /^Is .* active$/i })).not.toBeInTheDocument();
   await waitFor(() => expect(fetchBillingRules).toHaveBeenCalled());
});

test('job categories: managers see the business but cannot change it', async () => {
   fetchBillingRules.mockImplementation(async (_a, _u, id) => catRules(id));
   mount(JobCatagoriesGrid, catData, 'manager');
   expect(await screen.findByText('Any business')).toBeVisible();
   expect(screen.queryByLabelText('Business for Securities')).not.toBeInTheDocument();
   expect(screen.getByRole('checkbox', { name: 'Billable: Securities' })).toBeDisabled();
});
