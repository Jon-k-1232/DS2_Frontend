import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import UploadTimeTracker from './UploadTimeTracker';
import { context } from '../../../App';
import { uploadTimeTrackerFile } from '../../../Services/ApiCalls/TimeTrackingCalls';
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
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session', accessLevel: 'employee', displayName: 'Pat' } }}>
         <UploadTimeTracker setPageTitle={jest.fn()} />
      </context.Provider>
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

test('no feedback panel when the response has none', async () => {
   uploadTimeTrackerFile.mockResolvedValue({ message: 'Uploaded.', metadata: {} });
   await mountAndUpload();
   expect(screen.queryByRole('status', { name: 'Rows to review' })).toBeNull();
});
