import { fireEvent, render, screen, within } from '@testing-library/react';
import NewJobDescriptionSelections from './NewJobDescriptionSelections';

const selected = { jobDescription: '', customerJobCategory: null, bookRate: '', estimatedStraightTime: '' };

test('renders when no category list has loaded (defaults to an empty list, not an object)', () => {
   render(<NewJobDescriptionSelections customerData={{}} selectedItems={selected} setSelectedItems={() => {}} />);
   fireEvent.keyDown(screen.getByLabelText('Job category'), { key: 'ArrowDown' });
   expect(screen.getByText('No options')).toBeInTheDocument();
});

test('lists categories in the order given, not sorted', () => {
   const customerData = {
      jobCategoriesList: {
         activeJobCategoriesData: {
            activeJobCategories: [
               { customer_job_category_id: 3, customer_job_category: 'tax' },
               { customer_job_category_id: 1, customer_job_category: 'Rental' },
               { customer_job_category_id: 2, customer_job_category: 'Audit' }
            ]
         }
      }
   };
   render(<NewJobDescriptionSelections customerData={customerData} selectedItems={selected} setSelectedItems={() => {}} />);
   fireEvent.keyDown(screen.getByLabelText('Job category'), { key: 'ArrowDown' });
   expect(within(screen.getByRole('listbox')).getAllByRole('option').map(option => option.textContent)).toEqual(['tax', 'Rental', 'Audit']);
});

test('a saved inactive category is appended after the active ones', () => {
   const customerData = {
      jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 3, customer_job_category: 'Tax' }, { customer_job_category_id: 2, customer_job_category: 'Audit' }] } }
   };
   const saved = { customer_job_category_id: 9, customer_job_category: 'Payroll', inactive: true };
   render(<NewJobDescriptionSelections customerData={customerData} selectedItems={{ ...selected, customerJobCategory: saved }} setSelectedItems={() => {}} />);
   expect(screen.getByLabelText('Job category')).toHaveValue('Payroll (inactive)');
   fireEvent.keyDown(screen.getByLabelText('Job category'), { key: 'ArrowDown' });
   expect(within(screen.getByRole('listbox')).getAllByRole('option').map(option => option.textContent)).toEqual(['Tax', 'Audit', 'Payroll (inactive)']);
});

test('a category list that arrives after the record replaces the inactive stand-in', () => {
   const saved = { customer_job_category_id: 3, customer_job_category: 'Tax', inactive: true };
   const props = { selectedItems: { ...selected, customerJobCategory: saved }, setSelectedItems: () => {} };
   const { rerender } = render(<NewJobDescriptionSelections customerData={{}} {...props} />);
   expect(screen.getByLabelText('Job category')).toHaveValue('Tax (inactive)');
   const loaded = { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 3, customer_job_category: 'Tax' }] } } };
   rerender(<NewJobDescriptionSelections customerData={loaded} {...props} />);
   expect(screen.getByLabelText('Job category')).toHaveValue('Tax');
});

test('matches the selected category to an option by id, not by object identity', () => {
   const customerData = { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 3, customer_job_category: 'Tax' }] } } };
   const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
   try {
      render(
         <NewJobDescriptionSelections
            customerData={customerData}
            selectedItems={{ ...selected, customerJobCategory: { customer_job_category_id: 3, customer_job_category: 'Tax' } }}
            setSelectedItems={() => {}}
         />
      );
      expect(screen.getByLabelText('Job category')).toHaveValue('Tax');
      expect(warn).not.toHaveBeenCalled();
   } finally {
      warn.mockRestore();
   }
});
