import { render, screen } from '@testing-library/react';
import CustomerEntityType from './CustomerEntityType';

test('the Individual / Business choice has a visible group label', () => {
   render(<CustomerEntityType selectedItems={{ isCommercialCustomer: true }} setSelectedItems={() => {}} />);
   expect(screen.getByRole('radiogroup', { name: 'Client type' })).toBeInTheDocument();
   expect(screen.getByLabelText('Business')).toBeChecked();
   expect(screen.getByLabelText('Individual')).not.toBeChecked();
});
