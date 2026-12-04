import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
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

   userEvent.type(starting, '100.0');
   userEvent.type(remaining, '100.0');

   expect(starting.value).toBe('100.0');
   expect(remaining.value).toBe('100.0');
   expect(state()).toEqual({ unitCost: '100.0', currentAmount: '100.0' });
});

test.each(['-5.00', '-.50', '1.001'])('invalid input %s stays visible for correction in both fields', typed => {
   render(<Harness />);
   for (const label of ['Starting amount', 'Remaining amount']) {
      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value: typed } });
      expect(input.value).toBe(typed);
      expect(input).toHaveAttribute('aria-invalid', 'true');
   }
});
