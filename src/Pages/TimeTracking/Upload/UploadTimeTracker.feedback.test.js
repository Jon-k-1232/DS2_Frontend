import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import UploadTimeTracker from './UploadTimeTracker';
import { context } from '../../../App';
import { fetchTimeTrackingUsers, uploadTimeTrackerFile } from '../../../Services/ApiCalls/TimeTrackingCalls';
import LineFeedback, { feedbackLine } from './LineFeedback';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({
   uploadTimeTrackerFile: jest.fn(), downloadLatestTimeTrackerTemplate: jest.fn(), fetchTimeTrackingUsers: jest.fn()
}));

const lineFeedback = [
   { row: 12, date: '2026-11-18', problem: 'non_work', phrase: 'haircut' },
   { row: 7, date: '2026-11-17', problem: 'vague_description', reason: '"work" does not say what was done.', suggestion: 'Prepared 2025 Form 1040 workpapers' },
   { row: 3, date: '2026-11-16', problem: 'non_work', phrase: 'lunch', message: 'remove personal time from your tracker' }
];

const mountAndUpload = async () => {
   const { container } = render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'employee', displayName: 'Pat' } }}>
            <UploadTimeTracker setPageTitle={jest.fn()} />
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'tracker.csv', { type: 'text/csv' })] } });
   await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit tracker.csv' })));
};

beforeEach(() => jest.clearAllMocks());

test('row lines read plainly for each problem', () => {
   expect(feedbackLine(lineFeedback[0])).toBe('Row 12 (Nov 18): "haircut" – remove personal time from your tracker');
   expect(feedbackLine(lineFeedback[1])).toBe('Row 7: too vague – "work" does not say what was done. Try: Prepared 2025 Form 1040 workpapers');
});

test('a refused upload lists every row at once, grouped by problem', async () => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data: { message: 'Fix the rows below and upload again.', errors: [], lineFeedback } } });
   await mountAndUpload();

   expect(screen.getByText('Fix the rows below and upload again.')).toBeInTheDocument();
   const panel = screen.getByRole('alert', { name: 'Rows to fix before uploading again' });
   expect(within(panel).getByText('Fix 3 rows and upload again')).toBeInTheDocument();

   const nonWork = within(panel).getByRole('region', { name: 'Personal or non-work time' });
   expect(within(nonWork).getByText('Personal or non-work time (2)')).toBeInTheDocument();
   const items = within(nonWork).getAllByRole('listitem').map(li => li.textContent);
   expect(items).toEqual([
      'Row 3 (Nov 16): "lunch" – remove personal time from your tracker',
      'Row 12 (Nov 18): "haircut" – remove personal time from your tracker'
   ]);

   const vague = within(panel).getByRole('region', { name: 'Descriptions that are too vague' });
   expect(within(vague).getByText('Row 7: too vague – "work" does not say what was done. Try: Prepared 2025 Form 1040 workpapers')).toBeInTheDocument();
});

test('a successful upload with feedback (warn mode) shows a non-blocking notice with warnings', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: 'tracker.csv validated and uploaded successfully.',
      metadata: { startDate: '2026-11-16', endDate: '2026-11-20' },
      lineFeedback: [lineFeedback[1]],
      warnings: ['Row 9 has no job type; it will be held for review.']
   });
   await mountAndUpload();

   expect(screen.getByText('tracker.csv validated and uploaded successfully.')).toBeInTheDocument();
   expect(screen.queryByRole('alert', { name: 'Rows to fix before uploading again' })).toBeNull();
   const notice = screen.getByRole('status', { name: 'Rows to review' });
   expect(within(notice).getByText('Uploaded — please review these rows')).toBeInTheDocument();
   expect(within(notice).getByText(/Nothing was blocked/)).toBeInTheDocument();
   expect(within(notice).getByText('Row 7: too vague – "work" does not say what was done. Try: Prepared 2025 Form 1040 workpapers')).toBeInTheDocument();
   expect(within(notice).getByText('Row 9 has no job type; it will be held for review.')).toBeInTheDocument();
});

test('the refusal heading counts distinct rows, and a warnings-only refusal says so', () => {
   const { unmount } = render(<LineFeedback refused lineFeedback={[
      { row: 4, problem: 'non_work', phrase: 'gym' },
      { row: 4, problem: 'vague_description', reason: 'No detail.' },
      { row: 9, problem: 'vague_description', reason: 'No detail.' }
   ]} />);
   expect(screen.getByText('Fix 2 rows and upload again')).toBeInTheDocument();
   unmount();

   render(<LineFeedback refused warnings={['The file has no Date column.']} />);
   const panel = screen.getByRole('alert', { name: 'Rows to fix before uploading again' });
   expect(within(panel).getByText('Review the warnings below and upload again')).toBeInTheDocument();
   expect(within(panel).queryByText(/Fix 0 rows/)).toBeNull();
   expect(within(panel).getByText('The file has no Date column.')).toBeInTheDocument();
});

test.each([
   ['HTTP 502', { response: { status: 502, data: '<html>Bad Gateway</html>' } }],
   ['HTTP 503', { response: { status: 503, data: { message: 'Service Unavailable' } } }],
   ['HTTP 504', { response: { status: 504, data: {} } }],
   ['a network error', { code: 'ERR_NETWORK', request: {} }],
   ['a timeout', { code: 'ECONNABORTED', request: {} }]
])('%s says the tracker may have been saved and links to the history', async (_, error) => {
   uploadTimeTrackerFile.mockRejectedValue(error);
   await mountAndUpload();

   expect(screen.getByRole('alert')).toHaveTextContent(
      'The server took too long to answer. Your tracker may still have been saved — check Your trackers before uploading it again.'
   );
   expect(screen.getByRole('link', { name: 'Your trackers' })).toHaveAttribute('href', '/time-tracking/history');
   expect(screen.queryByText('Unable to upload the time tracker. Please try again.')).toBeNull();
});

test.each([
   ['HTTP 500', { response: { status: 500, data: {} } }],
   ['a file that cannot be read', new Error('The file could not be read.')]
])('%s keeps the generic upload message', async (_, error) => {
   uploadTimeTrackerFile.mockRejectedValue(error);
   await mountAndUpload();

   expect(screen.getByText('Unable to upload the time tracker. Please try again.')).toBeInTheDocument();
   expect(screen.queryByRole('link', { name: 'Your trackers' })).toBeNull();
});

// Built from local time parts, so the expected text holds in any time zone.
const uploadedAt = new Date(2026, 11, 1, 9, 45, 54, 394).toISOString();
const later = new Date(2026, 11, 2, 15, 5).toISOString();

test.each([
   [
      'an identical file (duplicate_of)',
      'This tracker was already uploaded as "tracker.csv" (45 identical rows for 2026-11-16 to 2026-11-20). Nothing was saved. To replace that upload, ask an admin to delete its rows first.',
      { duplicate_of: { timesheet_name: 'tracker.csv', row_count: 45, uploaded_at: uploadedAt }, errors: [] },
      'Uploaded on Dec 1, 2026 9:45 AM.'
   ],
   [
      'all rows duplicates (duplicates_skipped)',
      'Every row in this file was already uploaded. Nothing was saved.',
      {
         duplicates_skipped: [{ row: 2, uploaded_at: later }, { row: 3, uploaded_at: uploadedAt }],
         duplicates_skipped_count: 2,
         errors: [''],
         warnings: ['Row 3 was already uploaded.']
      },
      'First uploaded on Dec 1, 2026 9:45 AM.'
   ]
])('a 409 for %s shows exactly one alert with a local date and no Validation Errors', async (_, message, data, detail) => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 409, data: { message, ...data } } });
   await mountAndUpload();

   const alerts = screen.getAllByRole('alert');
   expect(alerts).toHaveLength(1);
   expect(within(alerts[0]).getByText(message, { exact: false })).toBeInTheDocument();
   expect(within(alerts[0]).getByText(detail)).toBeInTheDocument();
   expect(document.body).not.toHaveTextContent(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
   expect(screen.queryByRole('status')).toBeNull();
   expect(screen.queryByText('Validation Errors')).toBeNull();
   expect(screen.queryByRole('grid')).toBeNull();
});

test.each([
   ['no upload time', { duplicates_skipped: [{ row: 2 }], duplicates_skipped_count: 1 }],
   ['an unreadable upload time', { duplicate_of: { timesheet_name: 'tracker.csv', uploaded_at: 'not a date' } }]
])('a duplicate with %s shows only the server message', async (_, data) => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 409, data: { message: 'Already uploaded. Nothing was saved.', ...data } } });
   await mountAndUpload();

   expect(screen.getAllByRole('alert')).toHaveLength(1);
   expect(screen.getByRole('alert')).toHaveTextContent(/^Already uploaded\. Nothing was saved\.$/);
   expect(screen.queryByText('Validation Errors')).toBeNull();
});

test('a refusal with validation errors still shows the Validation Errors section', async () => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 400, data: { message: 'Fix the file.', errors: ['Row 4: Duration is required.'] } } });
   await mountAndUpload();

   expect(screen.getByText('Validation Errors')).toBeInTheDocument();
});

test('the page title carries the template download, and the form is one card', async () => {
   fetchTimeTrackingUsers.mockResolvedValue([{ userId: 90013, displayName: 'Pat' }]);
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'manager', displayName: 'Pat' } }}>
         <UploadTimeTracker setPageTitle={jest.fn()} />
      </context.Provider>
   );
   expect(await screen.findByText('Pat (You)')).toBeInTheDocument();

   expect(screen.getByRole('heading', { level: 1, name: 'Upload time tracker' })).toBeInTheDocument();
   const card = screen.getByRole('region', { name: 'Submit your time tracker' });
   expect(within(card).getByText('Submitting For', { selector: 'label' })).toBeInTheDocument();
   expect(within(card).getByRole('button', { name: 'Browse Files' })).toBeInTheDocument();
   expect(within(card).getByRole('button', { name: 'Submit Tracker' })).toBeDisabled();
   expect(screen.getByRole('button', { name: 'Download Latest Template' })).toBeEnabled();
   expect(within(card).queryByRole('button', { name: 'Download Latest Template' })).toBeNull();
});

test('the tracker details list the dates and who it was submitted for and by', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: 'Uploaded.',
      metadata: { startDate: '2026-11-16', submittedForDisplayName: 'Sam', submittedForUserId: 90014, submittedByDisplayName: 'Pat', submittedByUserId: 90013 }
   });
   await mountAndUpload();

   expect(screen.getByRole('definition', { name: 'Start Date' })).toHaveTextContent('2026-11-16');
   expect(screen.getByRole('definition', { name: 'End Date' })).toHaveTextContent('N/A');
   expect(screen.getByRole('definition', { name: 'Submitted For' })).toHaveTextContent('Sam');
   expect(screen.getByRole('definition', { name: 'Submitted By' })).toHaveTextContent('Pat');
});

test('a tracker submitted for oneself has no "Submitted By" row', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: 'Uploaded.',
      metadata: { submittedForDisplayName: 'Pat', submittedForUserId: 90013, submittedByDisplayName: 'Pat', submittedByUserId: 90013 }
   });
   await mountAndUpload();

   expect(screen.getByRole('definition', { name: 'Submitted For' })).toHaveTextContent('Pat');
   expect(screen.queryByRole('definition', { name: 'Submitted By' })).toBeNull();
});

test('no feedback panel when the response has none', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Uploaded.', metadata: {} });
   await mountAndUpload();
   expect(screen.queryByRole('status', { name: 'Rows to review' })).toBeNull();
});
