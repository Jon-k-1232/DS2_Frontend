/**
 * @jest-environment ./test-support/utcEnvironment.js
 */
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import EmployeeTrackerDashboard from './EmployeeTrackerDashboard';
import { context } from '../../../App';
import { fetchOutstandingTimesheetCounts, fetchAllEmployeeTimesheetsByID } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchOutstandingTimesheetCounts: jest.fn(), fetchAllEmployeeTimesheetsByID: jest.fn() }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({ downloadTimeTrackerByName: jest.fn() }));

// The browser runs in UTC; months are the business zone's (America/Phoenix, UTC-7, no daylight saving).
const RealDate = Date;
const freezeNow = iso => {
   global.Date = class extends RealDate {
      constructor(...args) {
         if (args.length) super(...args);
         else super(iso);
      }
      static now() {
         return new RealDate(iso).getTime();
      }
   };
};
afterEach(() => {
   global.Date = RealDate;
});

const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <EmployeeTrackerDashboard />
      </context.Provider>
   );

test('the browser is outside Phoenix for this file', () => {
   expect(new RealDate(2026, 11, 1, 3).getUTCHours()).toBe(3);
});

test('an upload at Dec 1 03:00 UTC is a November upload (Nov 30 20:00 in Phoenix) for the group, badge and tile', async () => {
   freezeNow('2026-12-15T19:00:00.000Z');
   fetchOutstandingTimesheetCounts.mockResolvedValue({
      timesheetsByEmployees: [{ user_id: 4, display_name: 'Pat Lee', trackers_by_month: 2, trackers_to_date: 2 }]
   });
   fetchAllEmployeeTimesheetsByID.mockResolvedValue({
      allEmployeeTimesheets: [
         { timesheet_name: 'boundary.xlsx', time_tracker_start_date: '2026-11-23T00:00:00.000Z', time_tracker_end_date: '2026-11-29T00:00:00.000Z', created_at: '2026-12-01T03:00:00.000Z' },
         { timesheet_name: 'december.xlsx', time_tracker_start_date: '2026-12-01T00:00:00.000Z', time_tracker_end_date: '2026-12-05T00:00:00.000Z', created_at: '2026-12-01T07:00:00.000Z' }
      ]
   });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));
   await screen.findByText('december.xlsx');

   const current = screen.getByRole('button', { name: /Current month/ });
   expect(within(current).getByText('1 tracker')).toBeInTheDocument();
   expect(screen.queryByText('boundary.xlsx')).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: /November 2026/ })).toBeInTheDocument();
   expect(screen.getByText('1 this month')).toBeInTheDocument();
   expect(within(screen.getByRole('group', { name: 'Trackers this month' })).getByText('1')).toBeInTheDocument();
});
