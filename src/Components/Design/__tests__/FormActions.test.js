import { fireEvent, render, screen, within } from '@testing-library/react';
import FormActions from '../FormActions';
import DialogFormContext from '../../Dialogs/DialogFormContext';

const buttonNames = () => screen.getAllByRole('button').map(button => button.textContent);

it('renders Cancel then the primary, with the given labels', () => {
   const cancel = jest.fn();
   render(<FormActions primaryLabel='Save client' onCancel={cancel} cancelLabel='Back' extra={<button>Preview</button>} />);
   expect(buttonNames()).toEqual(['Preview', 'Back', 'Save client']);
   const primary = screen.getByRole('button', { name: 'Save client' });
   expect(primary).toHaveAttribute('type', 'submit');
   expect(primary).toHaveClass('MuiButton-contained');
   expect(screen.getByRole('button', { name: 'Back' })).toHaveClass('MuiButton-text');
   fireEvent.click(screen.getByRole('button', { name: 'Back' }));
   expect(cancel).toHaveBeenCalledTimes(1);
});

it('uses a plain button and calls onPrimary when primaryType is button', () => {
   const save = jest.fn();
   render(<FormActions primaryLabel='Save retainer' primaryType='button' onPrimary={save} />);
   const primary = screen.getByRole('button', { name: 'Save retainer' });
   expect(primary).toHaveAttribute('type', 'button');
   fireEvent.click(primary);
   expect(save).toHaveBeenCalledTimes(1);
});

it('disables both buttons and shows a spinner while busy', () => {
   render(<FormActions primaryLabel='Save client' onCancel={() => {}} busy />);
   expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
   expect(screen.getByRole('button', { name: 'Save client' })).toBeDisabled();
   expect(screen.getByRole('progressbar')).toBeInTheDocument();
});

it('disables only the primary with primaryDisabled', () => {
   render(<FormActions primaryLabel='Save client' onCancel={() => {}} primaryDisabled />);
   expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
   expect(screen.getByRole('button', { name: 'Save client' })).toBeDisabled();
   expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

it('colors the primary as an error when destructive', () => {
   const { rerender } = render(<FormActions primaryLabel='Save client' />);
   expect(screen.getByRole('button', { name: 'Save client' })).toHaveClass('MuiButton-containedPrimary');
   rerender(<FormActions primaryLabel='Delete client' destructive />);
   expect(screen.getByRole('button', { name: 'Delete client' })).toHaveClass('MuiButton-containedError');
});

it('takes Cancel from the dialog context and registers with the host while mounted', () => {
   const cancel = jest.fn();
   const unregister = jest.fn();
   const registerFormActions = jest.fn(() => unregister);
   const footerNode = document.createElement('div');
   const { unmount } = render(
      <DialogFormContext.Provider value={{ onCancel: cancel, registerFormActions, footerNode }}>
         <FormActions primaryLabel='Save client' />
      </DialogFormContext.Provider>
   );
   expect(registerFormActions).toHaveBeenCalledTimes(1);
   fireEvent.click(within(footerNode).getByRole('button', { name: 'Cancel' }));
   expect(cancel).toHaveBeenCalledTimes(1);
   unmount();
   expect(unregister).toHaveBeenCalledTimes(1);
});

it('prefers its own onCancel over the dialog context', () => {
   const own = jest.fn();
   const host = jest.fn();
   const footerNode = document.createElement('div');
   render(
      <DialogFormContext.Provider value={{ onCancel: host, registerFormActions: () => () => {}, footerNode }}>
         <FormActions primaryLabel='Save client' onCancel={own} />
      </DialogFormContext.Provider>
   );
   fireEvent.click(within(footerNode).getByRole('button', { name: 'Cancel' }));
   expect(own).toHaveBeenCalledTimes(1);
   expect(host).not.toHaveBeenCalled();
});

it('renders no Cancel without a handler', () => {
   render(<FormActions primaryLabel='Save client' />);
   expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
   expect(buttonNames()).toEqual(['Save client']);
});
