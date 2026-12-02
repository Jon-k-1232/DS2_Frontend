import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PaymentOptions from './PaymentOptions';

jest.mock('../../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('./RetainerSelection', () => () => null);

function Harness({ initial }) {
   const [selectedItems, setSelectedItems] = React.useState({ formOfPayment: null, paymentReferenceNumber: '', unitCost: '', currentAmount: '', ...initial });
   return (
      <>
         <PaymentOptions selectedItems={selectedItems} setSelectedItems={setSelectedItems} page='editRetainer' />
         <output data-testid='state'>{JSON.stringify({ unitCost: selectedItems.unitCost, currentAmount: selectedItems.currentAmount })}</output>
      </>
   );
}

const state = () => JSON.parse(screen.getByTestId('state').textContent);

test('typed amounts keep their exact text in both fields (Trello #13)', () => {
   render(<Harness />);
   const starting = screen.getByLabelText('Starting amount');
   const remaining = screen.getByLabelText('Remaining amount');

   act(() => userEvent.type(starting, '100.0'));
   act(() => userEvent.type(remaining, '100.0'));

   expect(starting.value).toBe('100.0');
   expect(remaining.value).toBe('100.0');
   expect(state()).toEqual({ unitCost: '100.0', currentAmount: '100.0' });
});

test.each([
   ['-5.00', '5.00'],
   ['-.50', '.50']
])('a typed or pasted negative %s is stored and shown as %s in both fields', (typed, kept) => {
   render(<Harness />);
   const starting = screen.getByLabelText('Starting amount');
   const remaining = screen.getByLabelText('Remaining amount');

   fireEvent.change(starting, { target: { value: typed } });
   fireEvent.change(remaining, { target: { value: typed } });

   expect(state()).toEqual({ unitCost: kept, currentAmount: kept });
   expect(starting.value).toBe(kept);
   expect(remaining.value).toBe(kept);
});

test('saved negative credits are shown as positive amounts', () => {
   render(<Harness initial={{ unitCost: '-250.00', currentAmount: -75.5 }} />);
   expect(screen.getByLabelText('Starting amount').value).toBe('250.00');
   expect(screen.getByLabelText('Remaining amount').value).toBe('75.5');
});
