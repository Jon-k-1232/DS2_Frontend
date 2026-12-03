import { handleApiError } from './handleApiError';
import TokenService from './TokenService';

jest.mock('./TokenService', () => ({ handleLogout: jest.fn() }));

test.each([
   [400, '/jobs', false, 'Server message'],
   [409, '/jobs', false, 'Server message'],
   [422, '/jobs', false, 'Server message'],
   [500, '/jobs', false, 'Request failed'],
   [401, '/jobs', true, 'Request failed'],
   [401, '/login', false, 'Request failed']
])('handles HTTP %i on %s', async (status, pathname, redirect, expectedMessage) => {
   const error = Object.assign(new Error('Request failed'), { response: { status, data: { message: 'Server message' } } });
   const location = { pathname, assign: jest.fn() };

   await expect(handleApiError(error, location)).rejects.toBe(error);
   expect(error.message).toBe(expectedMessage);
   expect(TokenService.handleLogout).toHaveBeenCalledTimes(redirect ? 1 : 0);
   expect(location.assign.mock.calls).toEqual(redirect ? [['/login']] : []);
});

test('preserves a network error without logging out', async () => {
   const error = new Error('Network Error');
   await expect(handleApiError(error)).rejects.toBe(error);
   expect(error.message).toBe('Network Error');
   expect(TokenService.handleLogout).not.toHaveBeenCalled();
});

test.each([undefined, '', '   ', 42])('preserves the original error when the server message is %p', async message => {
   const error = Object.assign(new Error('Request failed'), { response: { status: 409, data: { message } } });
   await expect(handleApiError(error)).rejects.toBe(error);
   expect(error.message).toBe('Request failed');
});
