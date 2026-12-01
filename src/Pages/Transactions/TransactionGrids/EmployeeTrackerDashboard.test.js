import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import EmployeeTrackerDashboard from './EmployeeTrackerDashboard';
import { context } from '../../../App';
import { fetchOutstandingTimesheetCounts, fetchAllEmployeeTimesheetsByID } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchOutstandingTimesheetCounts: jest.fn(), fetchAllEmployeeTimesheetsByID: jest.fn() }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({ downloadTimeTrackerByName: jest.fn() }));

const employees = { timesheetsByEmployees: [{ user_id: 4, display_name: 'Pat Lee', trackers_by_month: 0, trackers_to_date: 1 }] };
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <EmployeeTrackerDashboard />
      </context.Provider>
   );

const tile = name => screen.getByRole('group', { name });

test('the page title and the stat tiles total every loaded employee, whatever the search shows', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue({
      timesheetsByEmployees: [
         { user_id: 4, display_name: 'Pat Lee', trackers_by_month: '3', trackers_to_date: '10' },
         { user_id: 5, display_name: 'Sam Roe', trackers_by_month: 4, trackers_to_date: 7 }
      ]
   });
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Employee trackers' })).toBeInTheDocument();
   expect(screen.getByRole('status', { name: 'Loading employee trackers' })).toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Staff' })).not.toBeInTheDocument();
   expect(await screen.findByText('Pat Lee')).toBeInTheDocument();
   expect(screen.queryByRole('status', { name: 'Loading employee trackers' })).not.toBeInTheDocument();

   fireEvent.change(screen.getByPlaceholderText('Search employees…'), { target: { value: 'sam' } });

   expect(screen.queryByText('Pat Lee')).not.toBeInTheDocument();
   expect(screen.getByText('1 employee')).toBeInTheDocument();
   expect(within(tile('Staff')).getByText('2')).toBeInTheDocument();
   expect(within(tile('Trackers this month')).getByText('7')).toBeInTheDocument();
   expect(within(tile('Trackers to date')).getByText('17')).toBeInTheDocument();
});

test('a missing count shows a dash instead of a short total', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue({
      timesheetsByEmployees: [...employees.timesheetsByEmployees, { user_id: 5, display_name: 'Sam Roe', trackers_by_month: 2 }]
   });
   mount();
   expect(await screen.findByText('Sam Roe')).toBeInTheDocument();

   expect(within(tile('Trackers this month')).getByText('2')).toBeInTheDocument();
   expect(within(tile('Trackers to date')).getByText('—')).toBeInTheDocument();
});

test('Clear resets the date filters and leaves the search alone', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   mount();
   expect(await screen.findByText('Pat Lee')).toBeInTheDocument();
   const clear = screen.getByRole('button', { name: 'Clear' });
   expect(clear).toBeDisabled();

   fireEvent.change(screen.getByPlaceholderText('Search employees…'), { target: { value: 'pat' } });
   fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } });
   fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-02-01' } });
   expect(screen.getByText('2 active')).toBeInTheDocument();
   fireEvent.click(clear);

   expect(screen.getByLabelText('From')).toHaveValue('');
   expect(screen.getByLabelText('To')).toHaveValue('');
   expect(screen.getByPlaceholderText('Search employees…')).toHaveValue('pat');
   expect(clear).toBeDisabled();
});

test('a failed employee load is an error, not "No employees found", and Retry refetches', async () => {
   fetchOutstandingTimesheetCounts.mockRejectedValueOnce(new Error('Read failed')).mockResolvedValue(employees);
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Employee trackers could not be loaded.');
   expect(screen.queryByText('No employees found.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Pat Lee')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchOutstandingTimesheetCounts).toHaveBeenCalledTimes(2);
});

test('an earlier request that fails after a close and reopen does not overwrite the newer trackers', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   const pending = [];
   fetchAllEmployeeTimesheetsByID.mockImplementation(() => new Promise((resolve, reject) => pending.push({ resolve, reject })));
   mount();
   const name = await screen.findByText('Pat Lee');
   fireEvent.click(name); // open
   fireEvent.click(name); // close
   fireEvent.click(name); // reopen before the first request answers
   expect(pending).toHaveLength(2);

   await act(async () => pending[1].resolve({ allEmployeeTimesheets: [] }));
   expect(screen.getByText('No time trackers submitted yet.')).toBeInTheDocument();
   await act(async () => pending[0].reject(new Error('Old request')));

   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(screen.getByText('No time trackers submitted yet.')).toBeInTheDocument();
});

test("a failed load of one employee's trackers is an error, not an empty list, and Retry refetches", async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   fetchAllEmployeeTimesheetsByID.mockRejectedValueOnce(new Error('Read failed')).mockResolvedValue({ allEmployeeTimesheets: [] });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));
   expect(await screen.findByRole('alert')).toHaveTextContent('Trackers for Pat Lee could not be loaded.');
   expect(screen.queryByText('No time trackers submitted yet.')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('No time trackers submitted yet.')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchAllEmployeeTimesheetsByID).toHaveBeenCalledTimes(2);
});
