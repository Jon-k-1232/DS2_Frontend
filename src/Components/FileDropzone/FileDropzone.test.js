import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FileDropzone from './FileDropzone';

const setup = (props = {}) => {
   render(<FileDropzone onFileSelected={jest.fn()} {...props} />);
   const click = jest.spyOn(screen.getByTestId('file-dropzone-input'), 'click').mockImplementation(() => {});
   return { click, zone: screen.getByRole('button', { name: 'Browse files' }) };
};

test('the dashed box is a single button, so there is one tab stop', () => {
   setup();
   expect(screen.getAllByRole('button')).toHaveLength(1);
   expect(screen.getByRole('button', { name: 'Browse files' })).toHaveAccessibleDescription(
      'Drag and drop files here Accepted formats: Any'
   );
});

test('clicking anywhere in the dashed box opens the file picker', () => {
   const { click } = setup();
   userEvent.click(screen.getByText('Drag and drop files here'));
   expect(click).toHaveBeenCalledTimes(1);
});

test('Enter and Space on the focused box each open the picker exactly once', () => {
   const { click, zone } = setup();
   userEvent.tab();
   expect(zone).toHaveFocus();
   userEvent.keyboard('{enter}');
   expect(click).toHaveBeenCalledTimes(1);
   userEvent.keyboard(' ');
   expect(click).toHaveBeenCalledTimes(2);
});

test('the visible Browse Files label opens the picker once, not twice', () => {
   const { click } = setup();
   userEvent.click(screen.getByText('Browse files'));
   expect(click).toHaveBeenCalledTimes(1);
});

test('a disabled box neither opens the picker nor takes focus', () => {
   const { click, zone } = setup({ disabled: true });
   expect(zone).toBeDisabled();
   fireEvent.click(zone);
   userEvent.tab();
   userEvent.keyboard('{enter}');
   expect(zone).not.toHaveFocus();
   expect(click).not.toHaveBeenCalled();
});

test('a dropped file is still handed to onFileSelected', () => {
   const onFileSelected = jest.fn();
   setup({ onFileSelected });
   const file = new File(['x'], 'tracker.csv', { type: 'text/csv' });
   fireEvent.drop(screen.getByRole('button', { name: 'Browse files' }), { dataTransfer: { files: [file] } });
   expect(onFileSelected).toHaveBeenCalledWith(file);
});
