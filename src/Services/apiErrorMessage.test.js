import { apiErrorMessage } from './apiErrorMessage';

test('uses the HTTP response message ahead of the Axios status text', () => {
   expect(apiErrorMessage({ message: 'Request failed with status code 409', response: { data: { message: 'Client already exists.' } } })).toBe('Client already exists.');
});

test('reads legacy body errors and network errors', () => {
   expect(apiErrorMessage({ status: 400, message: 'A name is required.' })).toBe('A name is required.');
   expect(apiErrorMessage(new Error('Network Error'))).toBe('Network Error');
});

test.each([null, {}, { response: {} }, { response: { data: { message: '  ' } } }])('uses the friendly fallback for a missing message', error => {
   expect(apiErrorMessage(error, 'Unable to save.')).toBe('Unable to save.');
});
