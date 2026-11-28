import { remainingLabel } from './RetainerSelection';

jest.mock('../../../../../App', () => ({ context: require('react').createContext({}) }));

test('a stored negative retainer balance reads as a positive amount remaining', () => {
   expect(remainingLabel(-500)).toBe('Remaining: $500.00');
   expect(remainingLabel('-1234.5')).toBe('Remaining: $1,234.50');
   expect(remainingLabel(0)).toBe('Remaining: $0.00');
   expect(remainingLabel(undefined)).toBe('Remaining: —');
});
