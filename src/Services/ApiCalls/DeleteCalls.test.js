import axios from 'axios';
import { deleteCustomer, deleteJob, deleteJobType, deleteJobCategory, deleteWorkDescription } from './DeleteCalls';

jest.mock('axios');

const refused = (status, message) => Object.assign(new Error('Request failed'), { response: { status, data: { status, message } } });

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => console.error.mockRestore());

test('a delete the server refuses returns its status and message for the page to show (Trello #21)', async () => {
   axios.delete.mockRejectedValueOnce(refused(409, 'Locked: part of a sent invoice.'));
   await expect(deleteCustomer(900101, 9001, 90013, 't')).resolves.toEqual({ status: 409, message: 'Locked: part of a sent invoice.' });
});

test.each([
   ['job', deleteJob],
   ['job type', deleteJobType],
   ['job category', deleteJobCategory],
   ['work description', deleteWorkDescription]
])('a %s delete that fails without a server answer still returns a message', async (what, fn) => {
   axios.delete.mockRejectedValueOnce(new Error('Network Error'));
   await expect(fn(1, 9001, 90013, 't')).resolves.toEqual({ status: 500, message: `The ${what} could not be deleted.` });
});

test('a successful delete still returns the server body', async () => {
   axios.delete.mockResolvedValueOnce({ data: { status: 200, message: 'Deleted.' } });
   await expect(deleteJob(1, 9001, 90013, 't')).resolves.toEqual({ status: 200, message: 'Deleted.' });
});
