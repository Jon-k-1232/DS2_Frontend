import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
