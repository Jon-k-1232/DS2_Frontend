import { shownAmount } from './PaymentOptions';

jest.mock('../../../../../App', () => ({ context: require('react').createContext({}) }));

test('payment and retainer amounts are shown positive and typed text is kept as entered (Trello #13)', () => {
   expect(shownAmount(-100.05)).toBe(100.05);
   expect(shownAmount('-250.00')).toBe('250.00');
   expect(shownAmount('100.')).toBe('100.');
   expect(shownAmount('100.0')).toBe('100.0');
   expect(shownAmount('')).toBe('');
   expect(shownAmount(undefined)).toBe('');
   expect(shownAmount(0)).toBe(0);
});
