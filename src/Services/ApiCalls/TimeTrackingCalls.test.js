import axios from 'axios';
import { uploadTimeTrackerFile } from './TimeTrackingCalls';

jest.mock('axios', () => ({ post: jest.fn() }));

test('a file the browser cannot read rejects with UNREADABLE_FILE and sends nothing', async () => {
   const file = { name: 'tracker.xlsx', type: '', arrayBuffer: () => Promise.reject(new Error('NotReadableError')) };
   await expect(uploadTimeTrackerFile(file, 1, 2, 'token', 2)).rejects.toMatchObject({ code: 'UNREADABLE_FILE' });
   expect(axios.post).not.toHaveBeenCalled();
});
