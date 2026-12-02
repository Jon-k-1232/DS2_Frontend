import { fireEvent, render, screen } from '@testing-library/react';
import AccessSelections from './AccessSelections';

const openOptions = () => fireEvent.mouseDown(screen.getByLabelText('Access Level'));

test('an empty access level highlights no option', () => {
   render(<AccessSelections selectedItems={{ role: '', accessLevel: '' }} setSelectedItems={() => {}} />);
   openOptions();
   expect(screen.getAllByRole('option')).toHaveLength(4);
   screen.getAllByRole('option').forEach(option => expect(option).not.toHaveAttribute('aria-selected', 'true'));
   expect(screen.getByRole('option', { name: 'Super Admin' })).not.toHaveAttribute('aria-selected', 'true');
});

test('a chosen access level is the only option marked selected', () => {
   render(<AccessSelections selectedItems={{ role: '', accessLevel: 'Manager' }} setSelectedItems={() => {}} />);
   openOptions();
   expect(screen.getByRole('option', { name: 'Manager' })).toHaveAttribute('aria-selected', 'true');
   expect(screen.getByRole('option', { name: 'Super Admin' })).not.toHaveAttribute('aria-selected', 'true');
});
