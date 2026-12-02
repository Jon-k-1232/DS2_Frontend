import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UploadTab from './UploadTab';
import { context } from '../../../../App';
import { fetchPaymentFiles, deletePaymentFile } from '../../../../Services/ApiCalls/PendingPaymentsCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PendingPaymentsCalls', () => ({ uploadPaymentFile: jest.fn(), fetchPaymentFiles: jest.fn(), deletePaymentFile: jest.fn() }));
// jsdom has no layout, so the real grid would not render the later action column.
jest.mock('@mui/x-data-grid', () => ({
   ...jest.requireActual('@mui/x-data-grid'),
   DataGrid: ({ rows, columns }) => (
      <div>
         {rows.map((row, index) => (
            <div key={index}>
               {columns.map(column => {
                  const value = row[column.field];
                  const text = column.valueFormatter ? column.valueFormatter({ value }) : String(value ?? '');
                  return <div key={column.field}>{column.renderCell ? column.renderCell({ row, value }) : text}</div>;
               })}
            </div>
         ))}
      </div>
   )
}));

const file = { source_file: 'scan.pdf', payment_count: 2, processed_count: 0, has_processed: false, uploaded_at: '2026-11-01T12:00:00' };
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, token: 'local' } }}>
         <UploadTab onCountsChanged={() => {}} />
      </context.Provider>
   );
const openConfirmation = async () => {
   mount();
   fireEvent.click(await screen.findByRole('button', { name: 'Delete file' }));
   return screen.getByRole('dialog', { name: 'Delete uploaded file' });
};

beforeEach(() => {
   jest.spyOn(console, 'error').mockImplementation(() => {});
   fetchPaymentFiles.mockResolvedValue({ files: [file] });
   deletePaymentFile.mockResolvedValue({ status: 200 });
});
afterEach(() => jest.restoreAllMocks());

test('deleting an uploaded scan asks first, and Cancel deletes nothing', async () => {
   const dialog = await openConfirmation();
   expect(within(dialog).getByText(/Delete scan\.pdf\?/)).toBeInTheDocument();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(deletePaymentFile).not.toHaveBeenCalled();
});

test('confirming deletes the scan and refreshes the files', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete file' }));

   expect(await screen.findByText('File and associated pending payments deleted.')).toBeInTheDocument();
   expect(deletePaymentFile).toHaveBeenCalledWith('scan.pdf', 9001, 90013, 'local');
   await waitFor(() => expect(fetchPaymentFiles).toHaveBeenCalledTimes(2));
});

test('the confirmation stays open and busy until the file delete settles, and a double click deletes once', async () => {
   let finish;
   deletePaymentFile.mockReturnValue(new Promise(resolve => (finish = resolve)));
   const dialog = await openConfirmation();
   const confirm = within(dialog).getByRole('button', { name: 'Delete file' });

   fireEvent.click(confirm);
   fireEvent.click(confirm);

   expect(deletePaymentFile).toHaveBeenCalledTimes(1);
   expect(screen.getByRole('dialog', { name: 'Delete uploaded file' })).toBe(dialog);
   expect(confirm).toBeDisabled();
   expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

   await act(async () => finish({ status: 200 }));

   await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
   expect(screen.getByText('File and associated pending payments deleted.')).toBeInTheDocument();
   expect(deletePaymentFile).toHaveBeenCalledTimes(1);
});

test('a failed file delete shows the server message and closes the confirmation', async () => {
   deletePaymentFile.mockRejectedValue({ response: { status: 500, data: { message: 'File store unavailable' } } });
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Delete file' }));

   expect(await screen.findByRole('alert')).toHaveTextContent('File store unavailable');
   expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
   expect(fetchPaymentFiles).toHaveBeenCalledTimes(1);
});

test('an uploaded file shows its upload date in the shared format', async () => {
   mount();
   expect(await screen.findByText('Nov 1, 2026')).toBeInTheDocument();
});

test('a failed file load shows an error, and Retry loads the files', async () => {
   fetchPaymentFiles.mockRejectedValueOnce(new Error('Read failed'));
   mount();
   expect(await screen.findByRole('alert')).toHaveTextContent('Uploaded files could not be loaded.');

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('scan.pdf')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchPaymentFiles).toHaveBeenCalledTimes(2);
});
