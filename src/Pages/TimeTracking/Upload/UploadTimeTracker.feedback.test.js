import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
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
   render(
      <MemoryRouter>
         <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'employee', displayName: 'Pat' } }}>
            <UploadTimeTracker setPageTitle={jest.fn()} />
         </context.Provider>
      </MemoryRouter>
   );
   fireEvent.change(screen.getByTestId('file-dropzone-input'), { target: { files: [new File(['x'], 'tracker.csv', { type: 'text/csv' })] } });
   fireEvent.click(screen.getByRole('button', { name: 'Upload tracker.csv' }));
   await screen.findAllByRole('alert');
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
   expect(within(panel).getByText('Fix 3 problems and upload again')).toBeInTheDocument();
   expect(within(panel).getAllByRole('listitem')).toHaveLength(3);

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

test('the refusal heading counts distinct problems, and a warnings-only refusal says so', () => {
   const { unmount } = render(<LineFeedback refused lineFeedback={[
      { row: 4, problem: 'non_work', phrase: 'gym' },
      { row: 4, problem: 'vague_description', reason: 'No detail.' },
      { row: 9, problem: 'vague_description', reason: 'No detail.' },
      { row: 9, problem: 'vague_description', reason: 'No detail.' }
   ]} />);
   // Three distinct problems: the repeated row 9 item is listed once, so the heading and the list agree.
   expect(screen.getByText('Fix 3 problems and upload again')).toBeInTheDocument();
   expect(screen.getAllByRole('listitem')).toHaveLength(3);
   unmount();

   render(<LineFeedback refused warnings={['The file has no Date column.']} />);
   const panel = screen.getByRole('alert', { name: 'Rows to fix before uploading again' });
   expect(within(panel).getByText('Fix 1 problem and upload again')).toBeInTheDocument();
   expect(within(panel).queryByText(/Fix 0 problems/)).toBeNull();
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
   ['an unexpected local error', new Error('Something broke.')]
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
   expect(screen.queryByText('Validation errors')).toBeNull();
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
   expect(screen.queryByText('Validation errors')).toBeNull();
});

test('a refusal with validation errors still shows the Validation Errors section', async () => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 400, data: { message: 'Fix the file.', errors: ['Row 4: Duration is required.'] } } });
   await mountAndUpload();

   expect(screen.getByText('Validation errors')).toBeInTheDocument();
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
   expect(within(card).getByText('Submitting for', { selector: 'label' })).toBeInTheDocument();
   expect(within(card).getByRole('button', { name: 'Browse files' })).toBeInTheDocument();
   expect(within(card).getByRole('button', { name: 'Upload tracker' })).toBeDisabled();
   expect(screen.getByRole('button', { name: 'Download latest template' })).toBeEnabled();
   expect(within(card).queryByRole('button', { name: 'Download latest template' })).toBeNull();
});

test('the tracker details list the dates and who it was submitted for and by', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: 'Uploaded.',
      metadata: { startDate: '2026-11-16', submittedForDisplayName: 'Sam', submittedForUserId: 90014, submittedByDisplayName: 'Pat', submittedByUserId: 90013 }
   });
   await mountAndUpload();

   expect(screen.getByRole('definition', { name: 'Start date' })).toHaveTextContent('2026-11-16');
   expect(screen.getByRole('definition', { name: 'End date' })).toHaveTextContent('N/A');
   expect(screen.getByRole('definition', { name: 'Submitted for' })).toHaveTextContent('Sam');
   expect(screen.getByRole('definition', { name: 'Submitted by' })).toHaveTextContent('Pat');
});

test('a tracker submitted for oneself has no "Submitted By" row', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: 'Uploaded.',
      metadata: { submittedForDisplayName: 'Pat', submittedForUserId: 90013, submittedByDisplayName: 'Pat', submittedByUserId: 90013 }
   });
   await mountAndUpload();

   expect(screen.getByRole('definition', { name: 'Submitted for' })).toHaveTextContent('Pat');
   expect(screen.queryByRole('definition', { name: 'Submitted by' })).toBeNull();
});

const DUPLICATE_SENTENCE = '2 rows were already uploaded earlier and skipped as duplicates.';

test('a partial-duplicate upload says the duplicate sentence once, whether the server or the page wrote it', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: `tracker.csv uploaded. ${DUPLICATE_SENTENCE}`,
      inserted_count: 5,
      duplicates_skipped: [{ row: 2 }, { row: 3 }],
      duplicates_skipped_count: 2
   });
   await mountAndUpload();
   expect(document.body.textContent.split('already uploaded earlier').length - 1).toBe(1);
   expect(screen.getByText(/5 rows saved/)).toBeInTheDocument();
});

test('a partial-duplicate upload whose message is silent about duplicates still gets the sentence once', async () => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: 'tracker.csv uploaded.',
      inserted_count: 5,
      duplicates_skipped: [{ row: 2 }, { row: 3 }]
   });
   await mountAndUpload();
   expect(document.body.textContent.split('already uploaded earlier').length - 1).toBe(1);
});

test('a successful upload says how many rows were saved when the API returns a count', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'tracker.csv uploaded.', inserted_count: 7 });
   await mountAndUpload();
   expect(screen.getByText('tracker.csv uploaded. 7 rows saved.')).toBeInTheDocument();
});

test('one saved row reads singular, and no count means no invented number', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Uploaded.', inserted_count: 1 });
   await mountAndUpload();
   expect(screen.getByText('Uploaded. 1 row saved.')).toBeInTheDocument();
});

test('a response without a count says nothing about rows saved', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Uploaded.' });
   await mountAndUpload();
   expect(screen.getByText('Uploaded.')).toBeInTheDocument();
   expect(document.body).not.toHaveTextContent(/rows? saved/);
});

test('an upload time without a zone is read as UTC and shown in local time', async () => {
   const instant = new Date(Date.UTC(2026, 10, 30, 23, 15));
   const local = dayjs(instant).format('MMM D, YYYY h:mm A');
   uploadTimeTrackerFile.mockRejectedValue({
      response: { status: 409, data: { message: 'Already uploaded. Nothing was saved.', duplicate_of: { uploaded_at: '2026-11-30 23:15:00' } } }
   });
   await mountAndUpload();
   expect(screen.getByText(`Uploaded on ${local}.`)).toBeInTheDocument();
});

test.each([
   ['the UNREADABLE_FILE code', { code: 'UNREADABLE_FILE', message: 'Bad file.', errors: ['Missing header "Date"', 'B1: owner name is required.'] }],
   ['a message that says the file is corrupt', { message: 'The workbook is corrupt.', errors: [] }],
   ['a parser failure in the errors', { message: 'Fix the file.', errors: ['End of central directory record not found.'] }]
])('%s shows only that the file could not be read as a spreadsheet', async (_, data) => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data } });
   await mountAndUpload();
   expect(screen.getByRole('alert')).toHaveTextContent('This file could not be read as a spreadsheet');
   expect(document.body).not.toHaveTextContent(/header|B1/i);
   expect(screen.queryByText('Validation errors')).toBeNull();
});

test('a lone B1 error is still an ordinary validation error', async () => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data: { message: 'Fix the file.', errors: ['B1: owner name is required.'] } } });
   await mountAndUpload();
   expect(within(screen.getByRole('grid')).getByText('B1: owner name is required.')).toBeInTheDocument();
   expect(document.body).not.toHaveTextContent('could not be read as a spreadsheet');
});

test('the Fix N headline counts the B1 owner-name error with the listed rows', async () => {
   uploadTimeTrackerFile.mockRejectedValue({
      response: { status: 422, data: { message: 'Fix the rows below.', errors: ['B1: owner name is required.'], lineFeedback: lineFeedback.slice(0, 2) } }
   });
   await mountAndUpload();
   const panel = screen.getByRole('alert', { name: 'Rows to fix before uploading again' });
   expect(within(panel).getByText('Fix 3 problems and upload again')).toBeInTheDocument();
   // The B1 error is one of the three listed problems.
   expect(within(panel).getAllByRole('listitem').map(li => li.textContent)).toContain('B1: owner name is required.');
   expect(within(panel).getAllByRole('listitem')).toHaveLength(3);
});

test('a validation error that only restates a listed row does not count twice', () => {
   render(<LineFeedback refused lineFeedback={[{ row: 7, problem: 'non_work', phrase: 'gym' }]}
      otherProblems={['Row 7: "gym" – remove personal time from your tracker.','B1: owner name is required.', 'B1: owner name is required.']} />);
   expect(screen.getByText('Fix 2 problems and upload again')).toBeInTheDocument();
   expect(screen.getAllByRole('listitem')).toHaveLength(2);
});

test('two different problems on one row plus the B1 error count as three', async () => {
   uploadTimeTrackerFile.mockRejectedValue({
      response: { status: 422, data: {
         message: 'Fix the rows below.',
         errors: ['B1: owner name is required.'],
         lineFeedback: [
            { row: 7, problem: 'non_work', phrase: 'gym' },
            { row: 7, problem: 'vague_description', reason: 'No detail.' }
         ]
      } }
   });
   await mountAndUpload();
   const panel = screen.getByRole('alert', { name: 'Rows to fix before uploading again' });
   expect(within(panel).getByText('Fix 3 problems and upload again')).toBeInTheDocument();
   expect(within(panel).getAllByRole('listitem')).toHaveLength(3);
});

test.each([
   ['an unreadable date', { message: 'Fix the file.', errors: ['The date in row 7 is unreadable.'] }, ['The date in row 7 is unreadable.']],
   ['a row-level read error', { message: 'Fix the file.', errors: ['Row 7: The date could not be read', 'B1: owner name is required.'] }, ['Row 7: The date could not be read', 'B1: owner name is required.']],
   ['a row-level corrupt-cell error', { message: 'Fix the file.', errors: ['Row 3: The duration is corrupt.'] }, ['Row 3: The duration is corrupt.']]
])('%s is not mistaken for an unreadable file and stays listed', async (_, data, listed) => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data } });
   await mountAndUpload();
   listed.forEach(text => expect(within(screen.getByRole('grid')).getByText(text)).toBeInTheDocument());
   expect(document.body).not.toHaveTextContent('could not be read as a spreadsheet');
});

test.each([
   ['Unable to parse spreadsheet.', { message: 'Fix the file.', errors: ['Unable to parse spreadsheet.'] }],
   ['the code, even beside a row error', { code: 'UNREADABLE_FILE', message: 'Fix the file.', errors: ['Row 7: The date could not be read'] }]
])('%s shows only that the file could not be read as a spreadsheet', async (_, data) => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data } });
   await mountAndUpload();
   expect(screen.getByRole('alert')).toHaveTextContent('This file could not be read as a spreadsheet');
   expect(document.body).not.toHaveTextContent(/Row 7|Unable to parse/);
   expect(screen.queryByText('Validation errors')).toBeNull();
});

test.each(['Skipped 2 duplicate rows.', 'Skipped 2 duplicates.'])('%s in the server message gets no second skipped-row notice', async notice => {
   uploadTimeTrackerFile.mockResolvedValue({
      message: `tracker.csv uploaded. ${notice}`,
      inserted_count: 5,
      duplicates_skipped: [{ row: 2 }, { row: 3 }],
      duplicates_skipped_count: 2
   });
   await mountAndUpload();
   expect(document.body.textContent.match(/duplicate/gi)).toHaveLength(1);
   expect(document.body).not.toHaveTextContent('already uploaded earlier');
});

test('a file named duplicate.csv still gets the skipped-row notice', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'duplicate.csv uploaded.', inserted_count: 4, duplicates_skipped: [{ row: 2 }, { row: 3 }] });
   await mountAndUpload();
   expect(screen.getByText(/2 rows were already uploaded earlier and skipped as duplicates\./)).toBeInTheDocument();
});

test('a count-free success message still gets the numeric inserted_count', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Rows saved successfully.', inserted_count: 9 });
   await mountAndUpload();
   expect(screen.getByText('Rows saved successfully. 9 rows saved.')).toBeInTheDocument();
});

test('a readable file missing its header and B1 owner keeps both actionable errors', async () => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data: { message: 'Fix the file.', errors: ['Header row not found.', 'B1: owner name is required.'] } } });
   await mountAndUpload();
   expect(within(screen.getByRole('grid')).getByText('Header row not found.')).toBeInTheDocument();
   expect(within(screen.getByRole('grid')).getByText('B1: owner name is required.')).toBeInTheDocument();
   expect(document.body).not.toHaveTextContent('could not be read as a spreadsheet');
});

test('a file the browser cannot read says it could not be read as a spreadsheet', async () => {
   uploadTimeTrackerFile.mockRejectedValue(Object.assign(new Error('This file could not be read as a spreadsheet'), { code: 'UNREADABLE_FILE' }));
   await mountAndUpload();
   expect(screen.getByRole('alert')).toHaveTextContent('This file could not be read as a spreadsheet');
   expect(screen.queryByText('Unable to upload the time tracker. Please try again.')).toBeNull();
});

test('no feedback panel when the response has none', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Uploaded.', metadata: {} });
   await mountAndUpload();
   expect(screen.queryByRole('status', { name: 'Rows to review' })).toBeNull();
});

test.each([[[]], [[lineFeedback[0]]]])('the refusal counts B1, distinct actionable warnings and rows', async rows => {
   const mismatch = "The name in cell B1 (Sam) doesn't match the employee you're uploading for (Pat).";
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data: {
      message: 'Fix the file.', errors: ['Cell B1 contains "Sam" but must match the owner.'],
      warnings: ['Correct the date column.', { message: 'Correct the date column.' }], lineFeedback: rows
   } } });
   await mountAndUpload();
   const panel = within(screen.getByRole('alert', { name: 'Rows to fix before uploading again' }));
   expect(panel.getByText(`Fix ${rows.length + 2} problems and upload again`)).toBeVisible();
   expect(panel.getByText(mismatch)).toBeVisible();
   expect(panel.getAllByRole('listitem')).toHaveLength(rows.length + 2);
});

test('an owner mismatch with names after the expected value identifies the actual B1 owner', async () => {
   uploadTimeTrackerFile.mockRejectedValue({ response: { status: 422, data: {
      message: 'Fix the file.', errors: ["Cell B1 must match the selected employee. Expected 'Pat', found 'Sam Lee'."]
   } } });
   await mountAndUpload();
   expect(within(screen.getByRole('grid')).getByText("The name in cell B1 (Sam Lee) doesn't match the employee you're uploading for (Pat).")).toBeVisible();
});
