import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UpdateTimeTrackerTemplate from './UpdateTimeTrackerTemplate';
import { context } from '../../../App';
import { deleteTimeTrackerTemplate, fetchTimeTrackerTemplates, uploadTimeTrackerTemplate } from '../../../Services/ApiCalls/TimeTrackingCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/TimeTrackingCalls', () => ({
   fetchTimeTrackerTemplates: jest.fn(), uploadTimeTrackerTemplate: jest.fn(), deleteTimeTrackerTemplate: jest.fn()
}));
// The real grid, with every row rendered despite jsdom having no layout.
jest.mock('@mui/x-data-grid', () => {
   const actual = jest.requireActual('@mui/x-data-grid');
   return { ...actual, DataGrid: props => <actual.DataGrid {...props} disableVirtualization /> };
});

const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'session' } }}>
         <UpdateTimeTrackerTemplate setPageTitle={jest.fn()} />
      </context.Provider>
   );
const loaded = { templates: [{ id: 1, key: 'k1', fileName: 'tracker-v2.xlsx', uploadedAt: '2026-11-20T12:00:00' }], managedByOwnerAccount: false };

test('a pending template read shows no grid or owner-managed message until it succeeds', async () => {
   let finish;
   fetchTimeTrackerTemplates.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Tracker template' })).toBeVisible();
   expect(screen.getByRole('progressbar', { name: 'Loading tracker templates' })).toBeInTheDocument();
   expect(screen.queryByRole('grid')).not.toBeInTheDocument();
   expect(screen.queryByText(/there are no templates to show/)).not.toBeInTheDocument();

   await act(async () => finish({ templates: [], managedByOwnerAccount: true }));

   expect(screen.getByRole('grid')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Upload template' })).not.toBeInTheDocument();
   expect(screen.getByText(/there are no templates to show/)).toBeInTheDocument();
   expect(screen.queryByRole('progressbar', { name: 'Loading tracker templates' })).not.toBeInTheDocument();
});

test('an older failed read cannot hide the rows from a newer successful refresh', async () => {
   let failOlder;
   fetchTimeTrackerTemplates
      .mockImplementationOnce(() => new Promise((_, reject) => { failOlder = reject; }))
      .mockResolvedValueOnce(loaded);
   uploadTimeTrackerTemplate.mockResolvedValue({});
   const { container } = mount();
   fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'upload.xlsx')] } });
   fireEvent.click(screen.getByRole('button', { name: 'Upload template' }));
   expect(await screen.findByText('tracker-v2.xlsx')).toBeInTheDocument();

   await act(async () => failOlder({ response: { data: { message: 'Templates unavailable' } } }));

   expect(screen.queryByText('Templates unavailable')).not.toBeInTheDocument();
   expect(screen.getByText('tracker-v2.xlsx')).toBeInTheDocument();
   expect(fetchTimeTrackerTemplates).toHaveBeenCalledTimes(2);
});

test('deleting a row on page two keeps the page and sort while the templates refresh', async () => {
   const templates = Array.from({ length: 12 }, (_, i) => {
      const number = String(i + 1).padStart(2, '0');
      return { id: i + 1, key: `k${number}`, fileName: `tracker-${number}.xlsx` };
   });
   let finishRefresh;
   fetchTimeTrackerTemplates
      .mockResolvedValueOnce({ templates, managedByOwnerAccount: false })
      .mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve; }));
   deleteTimeTrackerTemplate.mockResolvedValue();
   mount();
   await screen.findByText('tracker-01.xlsx');
   const grid = screen.getByRole('grid');
   fireEvent.click(screen.getByText('File name'));
   fireEvent.click(screen.getByText('File name'));
   fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }));
   const row = (await screen.findByText('tracker-02.xlsx')).closest('[role="row"]');

   fireEvent.click(within(row).getByRole('button', { name: 'Delete template' }));
   fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete template' }));
   await waitFor(() => expect(fetchTimeTrackerTemplates).toHaveBeenCalledTimes(2));

   expect(grid).toBeInTheDocument();


   await act(async () => finishRefresh({ templates: templates.filter(t => t.key !== 'k02'), managedByOwnerAccount: false }));
   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

   expect(deleteTimeTrackerTemplate).toHaveBeenCalledWith(9001, 90013, 'k02', 'session');
   expect(screen.getByRole('grid')).toBe(grid);
   expect(screen.getByText('tracker-01.xlsx')).toBeInTheDocument();
   expect(screen.queryByText('tracker-02.xlsx')).not.toBeInTheDocument();
   expect(screen.queryByText('tracker-12.xlsx')).not.toBeInTheDocument();
   expect(screen.getByRole('columnheader', { name: /File name/ })).toHaveAttribute('aria-sort', 'descending');

});

test('a failed template read is not an empty grid, and Retry shows the templates', async () => {
   fetchTimeTrackerTemplates
      .mockRejectedValueOnce({ response: { data: { message: 'Templates unavailable' } } })
      .mockResolvedValue(loaded);
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Templates unavailable');
   expect(screen.queryByRole('grid')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('tracker-v2.xlsx')).toBeInTheDocument();
   expect(within(screen.getByRole('grid')).getByText('Nov 20, 2026')).toBeVisible();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchTimeTrackerTemplates).toHaveBeenCalledTimes(2);
});
