import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import EmployeeTrackerDashboard from './EmployeeTrackerDashboard';
import { context } from '../../../App';
import { fetchOutstandingTimesheetCounts, fetchAllEmployeeTimesheetsByID } from '../../../Services/ApiCalls/FetchCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/FetchCalls', () => ({ fetchOutstandingTimesheetCounts: jest.fn(), fetchAllEmployeeTimesheetsByID: jest.fn() }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({ downloadTimeTrackerByName: jest.fn() }));

const employees = { timesheetsByEmployees: [{ user_id: 4, display_name: 'Pat Lee', trackers_uploaded_this_month: 0, trackers_to_date: 1 }] };
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <EmployeeTrackerDashboard />
      </context.Provider>
   );

const tile = name => screen.getByRole('group', { name });

// A fixed "now" (December 15, 2026 at local noon) and upload instants built from local parts, so the month a
// tracker falls in does not depend on the machine's time zone or the real date.
const RealDate = Date;
const NOW = new RealDate(2026, 11, 15, 12).toISOString();
const UPLOADED_DEC = new RealDate(2026, 11, 3, 12).toISOString();
const UPLOADED_NOV = new RealDate(2026, 10, 27, 12).toISOString();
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

test('the page title and the stat tiles total every loaded employee, whatever the search shows', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue({
      timesheetsByEmployees: [
         { user_id: 4, display_name: 'Pat Lee', trackers_uploaded_this_month: '3', trackers_to_date: '10' },
         { user_id: 5, display_name: 'Sam Roe', trackers_uploaded_this_month: 4, trackers_to_date: 7 }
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
      timesheetsByEmployees: [...employees.timesheetsByEmployees, { user_id: 5, display_name: 'Sam Roe', trackers_uploaded_this_month: 2 }]
   });
   mount();
   expect(await screen.findByText('Sam Roe')).toBeInTheDocument();

   expect(within(tile('Trackers this month')).getByText('2')).toBeInTheDocument();
   expect(within(tile('Trackers to date')).getByText('—')).toBeInTheDocument();
});

test('Clear resets the search text and the date filters', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   mount();
   expect(await screen.findByText('Pat Lee')).toBeInTheDocument();
   const clear = screen.getByRole('button', { name: 'Clear filters' });
   expect(clear).toBeDisabled();

   // Search text alone counts as an active filter.
   fireEvent.change(screen.getByPlaceholderText('Search employees…'), { target: { value: 'zzz' } });
   expect(screen.getByText('1 active')).toBeInTheDocument();
   expect(clear).toBeEnabled();
   expect(screen.queryByText('Pat Lee')).not.toBeInTheDocument();

   fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } });
   fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-02-01' } });
   expect(screen.getByText('3 active')).toBeInTheDocument();
   fireEvent.click(clear);

   expect(screen.getByLabelText('From')).toHaveValue('');
   expect(screen.getByLabelText('To')).toHaveValue('');
   expect(screen.getByPlaceholderText('Search employees…')).toHaveValue('');
   expect(screen.getByText('Pat Lee')).toBeInTheDocument();
   expect(clear).toBeDisabled();
});

test('the download button names its timesheet and the month header is a keyboard-operable button', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   // Fixed clock: uploaded mid-month at local noon, so no time zone moves it into another month.
   freezeNow(NOW);
   fetchAllEmployeeTimesheetsByID.mockResolvedValue({
      allEmployeeTimesheets: [{ timesheet_name: 'pat-lee-week-1.xlsx', time_tracker_start_date: '2026-12-01T00:00:00.000Z', time_tracker_end_date: '2026-12-01T00:00:00.000Z', created_at: UPLOADED_DEC }]
   });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));

   expect(await screen.findByRole('button', { name: 'Download timesheet pat-lee-week-1.xlsx' })).toBeInTheDocument();
   const month = screen.getByRole('button', { expanded: true, name: /Current month/ });
   expect(month).toHaveAttribute('tabindex', '0');
   fireEvent.click(month);
   expect(month).toHaveAttribute('aria-expanded', 'false');
   expect(screen.queryByRole('button', { name: 'Download timesheet pat-lee-week-1.xlsx' })).not.toBeInTheDocument();

   // The focused header also opens on Enter and closes on Space.
   month.focus();
   fireEvent.keyDown(month, { key: 'Enter', code: 'Enter' });
   expect(month).toHaveAttribute('aria-expanded', 'true');
   expect(screen.getByRole('button', { name: 'Download timesheet pat-lee-week-1.xlsx' })).toBeInTheDocument();
   fireEvent.keyDown(month, { key: ' ', code: 'Space' });
   fireEvent.keyUp(month, { key: ' ', code: 'Space' });
   expect(month).toHaveAttribute('aria-expanded', 'false');
});

const spanning = [
   { timesheet_name: 'spans.xlsx', time_tracker_start_date: '2026-11-25T00:00:00.000Z', time_tracker_end_date: '2026-12-02T00:00:00.000Z', created_at: UPLOADED_DEC },
   { timesheet_name: 'older.xlsx', time_tracker_start_date: '2026-11-24T00:00:00.000Z', time_tracker_end_date: '2026-11-26T00:00:00.000Z', created_at: UPLOADED_NOV }
];
const overlapEmployee = { user_id: 4, display_name: 'Pat Lee', trackers_by_month: 2, trackers_uploaded_this_month: 1, trackers_to_date: 2 };

test('a tracker spanning two months is grouped by its upload month, shows its period, and the badge counts that group', async () => {
   freezeNow(NOW);
   fetchOutstandingTimesheetCounts.mockResolvedValue({ timesheetsByEmployees: [overlapEmployee] });
   fetchAllEmployeeTimesheetsByID.mockResolvedValue({ allEmployeeTimesheets: spanning });
   mount();
   // Before opening: the server's upload-month count, not the period-overlap count (2), on the badge and the tile.
   expect(await screen.findByText('1 this month')).toBeInTheDocument();
   expect(within(tile('Trackers this month')).getByText('1')).toBeInTheDocument();
   fireEvent.click(screen.getByText('Pat Lee'));

   const current = await screen.findByRole('button', { expanded: true, name: /Current month/ });
   expect(within(current).getByText('1 tracker')).toBeInTheDocument();
   // Opening the employee does not change the badge.
   expect(screen.getByText('1 this month')).toBeInTheDocument();
   expect(screen.getByText('spans.xlsx')).toBeInTheDocument();
   expect(screen.queryByText('older.xlsx')).not.toBeInTheDocument();
   expect(screen.getByText(/Period Nov 25, 2026 – Dec 2, 2026/)).toBeInTheDocument();
});

test('legacy counts load automatically for each missing employee while all accordions remain closed', async () => {
   freezeNow(NOW);
   fetchOutstandingTimesheetCounts.mockResolvedValue({ timesheetsByEmployees: [
      { user_id: 4, display_name: 'Pat Lee', trackers_by_month: 2, trackers_to_date: 2 },
      { user_id: 5, display_name: 'Sam Roe', trackers_to_date: 1 },
      { user_id: 6, display_name: 'Alex Green', trackers_uploaded_this_month: 3 }
   ] });
   fetchAllEmployeeTimesheetsByID.mockImplementation(async (_, __, id) => ({
      allEmployeeTimesheets: id === 4 ? spanning : [spanning[1]]
   }));
   mount();
   expect(await screen.findByText('1 this month')).toBeVisible();
   expect(screen.getByText('0 this month')).toBeVisible();
   expect(screen.getByText('3 this month')).toBeVisible();
   expect(within(tile('Trackers this month')).getByText('4')).toBeVisible();
   expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(3);
   expect(fetchAllEmployeeTimesheetsByID).toHaveBeenCalledTimes(2);
});

test('the badge follows the rendered current-month group when a date filter hides its trackers', async () => {
   freezeNow(NOW);
   fetchOutstandingTimesheetCounts.mockResolvedValue({ timesheetsByEmployees: [overlapEmployee] });
   fetchAllEmployeeTimesheetsByID.mockResolvedValue({ allEmployeeTimesheets: spanning });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));
   await screen.findByText('spans.xlsx');
   expect(screen.getByText('1 this month')).toBeInTheDocument();

   // Only older.xlsx's period reaches this range; the December upload is filtered out of the group and the badge.
   fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-10' } });
   fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-24' } });
   expect(screen.queryByText('spans.xlsx')).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: /Current month/ })).not.toBeInTheDocument();
   expect(screen.getByText('0 this month')).toBeInTheDocument();
});

test('a tracker with no readable upload date is listed with its period in an unknown group and counted in no month', async () => {
   freezeNow(NOW);
   fetchOutstandingTimesheetCounts.mockResolvedValue({ timesheetsByEmployees: [{ ...overlapEmployee, trackers_uploaded_this_month: 0 }] });
   fetchAllEmployeeTimesheetsByID.mockResolvedValue({
      allEmployeeTimesheets: [
         { timesheet_name: 'no-date.xlsx', time_tracker_start_date: '2026-12-01T00:00:00.000Z', time_tracker_end_date: '2026-12-05T00:00:00.000Z' },
         { timesheet_name: 'bad-date.xlsx', time_tracker_start_date: '2026-12-01T00:00:00.000Z', time_tracker_end_date: '2026-12-05T00:00:00.000Z', created_at: 'not a date' }
      ]
   });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));

   const unknown = await screen.findByRole('button', { name: /Unknown upload date/ });
   expect(within(unknown).getByText('2 trackers')).toBeInTheDocument();
   expect(screen.getByText('no-date.xlsx')).toBeInTheDocument();
   expect(screen.getAllByText(/Period Dec 1, 2026 – Dec 5, 2026/)).toHaveLength(2);
   expect(screen.queryByRole('button', { name: /Current month/ })).not.toBeInTheDocument();
   expect(screen.getByText('0 this month')).toBeInTheDocument();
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

test('closing and reopening during a history read shares the pending request', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   const pending = [];
   fetchAllEmployeeTimesheetsByID.mockImplementation(() => new Promise((resolve, reject) => pending.push({ resolve, reject })));
   mount();
   const name = await screen.findByText('Pat Lee');
   fireEvent.click(name); // open
   fireEvent.click(name); // close
   fireEvent.click(name); // reopen before the first request answers
   expect(pending).toHaveLength(1);

   await act(async () => pending[0].resolve({ allEmployeeTimesheets: [] }));
   expect(screen.getByText('No time trackers submitted yet.')).toBeInTheDocument();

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

test('tracker history includes records beyond the first 200', async () => {
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   const row = n => ({ timesheet_name: 'Tracker ' + n, time_tracker_start_date: '2020-05-01', created_at: new Date(2020, 4, 10, 12).toISOString() });
   fetchAllEmployeeTimesheetsByID.mockResolvedValueOnce({ allEmployeeTimesheets: Array.from({ length: 200 }, (_, i) => row(i)), pagination: { totalItems: 201 } })
      .mockResolvedValueOnce({ allEmployeeTimesheets: [{ ...row(200), time_tracker_start_date: '2019-02-01', created_at: new Date(2019, 1, 10, 12).toISOString() }], pagination: { totalItems: 201 } });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));
   expect(await screen.findByText('200 trackers')).toBeVisible();
   fireEvent.click(screen.getByText('February 2019'));
   expect(screen.getByText('Tracker 200')).toBeVisible();
   expect(fetchAllEmployeeTimesheetsByID.mock.calls.map(call => call.slice(4))).toEqual([[1, 200], [2, 200]]);
});

test('a zone-less December 1 upload is grouped in November and displays the UTC instant in local time', async () => {
   freezeNow(NOW);
   fetchOutstandingTimesheetCounts.mockResolvedValue(employees);
   fetchAllEmployeeTimesheetsByID.mockResolvedValue({ allEmployeeTimesheets: [
      { timesheet_name: 'boundary.xlsx', created_at: '2026-12-01 03:00:00' }
   ] });
   mount();
   fireEvent.click(await screen.findByText('Pat Lee'));
   fireEvent.click(await screen.findByRole('button', { name: /November 2026/ }));
   const uploaded = within(screen.getByText('Uploaded')).getByText('Nov 30, 2026');
   expect(uploaded).toHaveAttribute('data-print', 'Nov 30, 2026 8:00 PM');
});
