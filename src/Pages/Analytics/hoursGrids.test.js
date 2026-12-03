import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../App';
import TimeAllocationPage from './TimeAllocationPage';
import WipAgingPage from './WipAgingPage';
import { fetchTimeAllocation, fetchWipAging } from '../../Services/ApiCalls/AnalyticsCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({ fetchTimeAllocation: jest.fn(), fetchWipAging: jest.fn(), downloadTimeAllocationCsv: jest.fn(), downloadYearEndPacket: jest.fn() }));
jest.mock('./useExcludedCustomers', () => {
   const value = { ready: true, excludedIds: [], filter: null };
   return () => value;
});
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => null);
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} autoHeight disableVirtualization /> };
});
beforeEach(() => {
   jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ measureText: () => ({ width: 80 }) });
});
afterEach(() => jest.restoreAllMocks());

const mount = Page => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <Page />
      </context.Provider>
   </MemoryRouter>
);
const texts = (root, field) => [...root.querySelectorAll(`.MuiDataGrid-cell[data-field="${field}"]`)].map(cell => cell.textContent);
const filterHours = async (grid, field) => {
   const region = within(grid);
   fireEvent.click(region.getByRole('columnheader', { name: field.header }).querySelector('.MuiDataGrid-menuIconButton'));
   fireEvent.click(await screen.findByRole('menuitem', { name: 'Filter' }));
   fireEvent.change(await screen.findByPlaceholderText('Filter value'), { target: { value: '.1667' } });
};

test('WIP aging keeps a billing increment visible and searchable', async () => {
   fetchWipAging.mockResolvedValue({ wipAging: [
      { customer_id: 1, display_name: 'Acme', is_active: true, unbilled_hours: 0.1667, days_old: 2 },
      { customer_id: 2, display_name: 'Beta', is_active: true, unbilled_hours: 1.5, days_old: 1 }
   ] });
   const { container } = mount(WipAgingPage);
   await screen.findByText('Acme');
   expect(texts(container, 'unbilled_hours')).toEqual(['0.1667', '1.50']);
   await filterHours(container, { header: /Hours/ });
   await waitFor(() => expect(texts(container, 'unbilled_hours')).toEqual(['0.1667']));
});

test('the WIP and time allocation summaries show ten minutes as their grids do', async () => {
   fetchWipAging.mockResolvedValue({ wipAging: [{ customer_id: 1, display_name: 'Acme', is_active: true, unbilled_hours: 10 / 60, days_old: 2 }] });
   const wip = mount(WipAgingPage);
   expect(await screen.findByRole('group', { name: 'Total hours' })).toHaveTextContent('0.1667');
   expect(texts(wip.container, 'unbilled_hours')).toEqual(['0.1667']);
   wip.unmount();

   const hours = 10 / 60;
   fetchTimeAllocation.mockResolvedValue({ timeAllocation: {
      summary: { entries: 1, total_hours: hours, billable_hours: hours, nonbillable_hours: 0, work_entered_value: 0, billed_amount: 0 },
      byWorkDescription: [{ work_description: 'Payroll', hours, billed_amount: 0 }], byCustomer: [], monthly: [], trackerByCategory: [],
      effort: { summary: { hours }, topClientsByHours: [{ customer_id: 1, customer: 'Acme', hours }] }
   } });
   mount(TimeAllocationPage);
   const effortSummary = await screen.findByRole('region', { name: 'Effort summary' });
   expect(within(effortSummary).getByRole('group', { name: 'Total hours' })).toHaveTextContent('0.1667');
   const posted = screen.getByRole('region', { name: 'Posted work and billing' });
   expect(within(posted).getByRole('group', { name: 'Total hours' })).toHaveTextContent('0.1667');
   expect(within(screen.getByRole('region', { name: 'Top clients by hours' })).getByRole('cell', { name: '0.1667' })).toBeInTheDocument();
   expect(screen.getByRole('cell', { name: 'Payroll' }).closest('tr')).toHaveTextContent('0.1667');
});

test('time allocation keeps a billing increment visible and searchable', async () => {
   const staff = (user_id, name, hours) => ({ user_id, staff: name, is_active: true, hours, billable_hours: 0, nonbillable_hours: hours, unposted_hours: 0 });
   fetchTimeAllocation.mockResolvedValue({ timeAllocation: {
      summary: { entries: 0, total_hours: 0, billable_hours: 0, nonbillable_hours: 0, work_entered_value: 0, billed_amount: 0 },
      byWorkDescription: [], byCustomer: [], monthly: [], trackerByCategory: [],
      effort: { summary: {}, byStaff: [staff(1, 'Ann Lee', 0.1667), staff(2, 'Ben Ortiz', 1.5)] }
   } });
   mount(TimeAllocationPage);
   const grid = await screen.findByRole('region', { name: 'Effort by staff' });
   await waitFor(() => expect(texts(grid, 'hours')).toEqual(['0.1667', '1.50']));
   expect(texts(grid, 'nonbillable_hours')).toEqual(['0.1667', '1.50']);
   await filterHours(grid, { header: /Total hours/ });
   await waitFor(() => expect(texts(grid, 'hours')).toEqual(['0.1667']));
});
