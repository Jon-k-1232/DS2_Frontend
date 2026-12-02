import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TimeTrackingSettings from './TimeTrackingSettings';
import { context } from '../../../App';
import { fetchTimeTrackerStaffSettings, updateTimeTrackerStaffMember } from '../../../Services/ApiCalls/TimeTrackingCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({
   fetchTimeTrackerStaffSettings: jest.fn(),
   addTimeTrackerStaffMembers: jest.fn(),
   updateTimeTrackerStaffMember: jest.fn()
}));
jest.mock('@mui/x-data-grid', () => ({
   DataGrid: ({ rows, columns }) => (
      <div>
         {rows.map((row, index) => (
            <div key={index}>
               {columns.map(column => (
                  <div key={column.field}>{column.renderCell ? column.renderCell({ row }) : String(row[column.field] ?? '')}</div>
               ))}
            </div>
         ))}
      </div>
   )
}));

const staff = {
   availableUsers: [{ user_id: 1, display_name: 'Sam Staff' }],
   staff: [{ id: 5, display_name: 'Sam Staff', email: 'sam@example.test', is_active: true }],
   activeStaffUserIds: [1]
};
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <TimeTrackingSettings />
      </context.Provider>
   );
const openConfirmation = async () => {
   mount();
   fireEvent.click(await screen.findByRole('button', { name: 'Remove Sam Staff' }));
   return screen.getByRole('dialog', { name: 'Remove tracker staff?' });
};

beforeEach(() => {
   fetchTimeTrackerStaffSettings.mockResolvedValue(staff);
   updateTimeTrackerStaffMember.mockResolvedValue({});
});

test('the page counts active staff and users still available to add', async () => {
   fetchTimeTrackerStaffSettings.mockResolvedValue({
      ...staff,
      staff: [...staff.staff, { id: 6, display_name: 'Former staff', is_active: false }],
      availableUsers: [...staff.availableUsers, { user_id: 2, display_name: 'Avery' }, { user_id: 3, display_name: 'Morgan' }]
   });
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Tracker settings' })).toBeVisible();
   expect(within(await screen.findByRole('group', { name: 'Active staff' })).getByText('1')).toBeVisible();
   expect(within(screen.getByRole('group', { name: 'Available users' })).getByText('2')).toBeVisible();
});

test('removing tracker staff asks first, and Cancel removes nobody', async () => {
   const dialog = await openConfirmation();
   expect(within(dialog).getByText('Remove Sam Staff from time tracker staff?')).toBeInTheDocument();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(updateTimeTrackerStaffMember).not.toHaveBeenCalled();
});

test('confirming removes that staff member', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

   expect(await screen.findByText('Sam Staff removed from time tracker staff.')).toBeInTheDocument();
   expect(updateTimeTrackerStaffMember).toHaveBeenCalledWith(9001, 90013, 5, false, 'local');
});

test('a failed staff load shows an error instead of an empty list, and Retry loads it', async () => {
   fetchTimeTrackerStaffSettings.mockRejectedValueOnce({ response: { data: { message: 'Staff list unavailable.' } } });
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Staff list unavailable.');
   expect(screen.queryByText('Active time tracker staff')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Sam Staff')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchTimeTrackerStaffSettings).toHaveBeenCalledTimes(2);
});
