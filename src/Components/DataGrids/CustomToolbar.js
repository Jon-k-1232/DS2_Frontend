import React, { useCallback, useId, useMemo, useState } from 'react';
import { GridToolbarContainer, GridToolbarExport, GridToolbarFilterButton, GridToolbarColumnsButton, GridToolbarQuickFilter, gridColumnDefinitionsSelector, gridColumnVisibilityModelSelector, gridFilteredSortedRowIdsSelector, gridSortedRowIdsSelector, selectedGridRowsSelector, useGridApiContext, useGridSelector } from '@mui/x-data-grid';
import { DialogActions, DialogContent, DialogTitle, Dialog, Box, Button } from '@mui/material';
import DialogFormContext, { useFormActionsRegistry } from '../Dialogs/DialogFormContext';

// One add dialog. A form that renders FormActions gets a DialogActions footer in place of the legacy Cancel row.
function ToolbarDialog({ titleId, dialogTitle, dialogSize, open, onClose, children }) {
   const { hasFormActions, registerFormActions, footerNode, footerRef } = useFormActionsRegistry();
   const dialogForm = useMemo(
      () => ({ onCancel: onClose, registerFormActions, footerNode }),
      [onClose, registerFormActions, footerNode]
   );
   return (
      <Dialog aria-labelledby={titleId} maxWidth={dialogSize ? dialogSize : 'md'} fullWidth style={{ display: 'flex', justifyContent: 'center' }} open={open} onClose={onClose}>
         <DialogTitle id={titleId}>{dialogTitle}</DialogTitle>
         <DialogContent>
            <DialogFormContext.Provider value={dialogForm}>{children}</DialogFormContext.Provider>
         </DialogContent>
         {hasFormActions ? (
            <DialogActions key='form-actions' ref={footerRef} sx={{ px: 3, pb: 2 }} />
         ) : (
            // Keyed apart from the row above so the FormActions target is never reused for it.
            <DialogActions key='legacy' sx={{ px: 3, pb: 2 }}>
               <Button variant='text' onClick={onClose}>Cancel</Button>
            </DialogActions>
         )}
      </Dialog>
   );
}

// Print temporarily replaces the grid's rows. Keep all loaded selected IDs in sort order
// so MUI can apply its current filter without dropping selections hidden by that filter.
const selectedRowsToPrint = ({ apiRef }) => {
   const selected = apiRef.current.getSelectedRows();
   return gridSortedRowIdsSelector(apiRef).filter(id => selected.has(id));
};

function ExportButton({ renderExport, defaultExportIds = [] }) {
   const apiRef = useGridApiContext();
   const columns = useGridSelector(apiRef, gridColumnDefinitionsSelector);
   const visibility = useGridSelector(apiRef, gridColumnVisibilityModelSelector);
   const selected = useGridSelector(apiRef, selectedGridRowsSelector);
   const filtered = useGridSelector(apiRef, gridFilteredSortedRowIdsSelector);
   const fields = columns.filter(column => !column.disableExport &&
      (visibility[column.field] !== false || defaultExportIds.includes(column.field))).map(column => column.field);
   // Custom menus choose rows per action, including current-page and all-matching server exports.
   if (renderExport) return renderExport(fields);
   const hasSelection = selected.size > 0;
   return <GridToolbarExport
      disabled={hasSelection && !filtered.some(id => selected.has(id))}
      csvOptions={{ fields }}
      printOptions={{ fields, getRowsToExport: hasSelection ? selectedRowsToPrint : undefined }}
   />;
}

// Adds Custom tool bar to Grid. Allows for a plus Icon to be added to the top of the grid. along with the tools, and generalize search.
const CustomToolbar = ({
   arrayOfButtons,
   title,
   // A page that already shows the title in its header passes this.
   hideTitle = false,
   dialogSize,
   hideGridTools,
   showGridTools,
   showQuickFilter = true,
   renderToolbarContent,
   defaultExportIds,
   renderExport
}) => {
   const titleId=useId();
   const [openDialog, setOpenDialog] = useState(null);

   const handleClickOpen = index => () => setOpenDialog(index);
   const handleClose = useCallback(() => setOpenDialog(null), []);
   const shouldShowGridTools = showGridTools !== undefined ? showGridTools : !hideGridTools;
   return (
      <GridToolbarContainer>
         {title && !hideTitle && <Box sx={{ padding: '10px', fontSize: '18px', fontWeight: 'bold' }}>{title}</Box>}
         {arrayOfButtons &&
            arrayOfButtons.map((button, index) => (
               <div key={index}>
                  {/* The grid's primary create action. */}
                  <Button variant='contained' size='small' startIcon={button.icon()} aria-label={button.tooltipText} onClick={handleClickOpen(index)}>
                     {button.tooltipText || button.dialogTitle || 'Add'}
                  </Button>
                  <ToolbarDialog titleId={`${titleId}-${index}`} dialogTitle={button.dialogTitle} dialogSize={dialogSize} open={openDialog === index} onClose={handleClose}>
                     {button.component()}
                  </ToolbarDialog>
               </div>
            ))}
         {shouldShowGridTools && (
            <>
               <GridToolbarColumnsButton />
               <GridToolbarFilterButton />
               <ExportButton renderExport={renderExport} defaultExportIds={defaultExportIds} />
               <div style={{ flexGrow: 1 }} />
               {renderToolbarContent && <Box sx={{ paddingRight: '10px' }}>{renderToolbarContent()}</Box>}
               {showQuickFilter && (
                  // IMPORTANT: parser + formatter must be lossless inverses, or
                  // MUI re-derives the input value from quickFilterValues and
                  // strips whatever the parser dropped — most visibly trailing
                  // spaces. The old "split(',').map(trim).filter(non-empty)"
                  // parser caused "guenther [space] j" to flicker to "guentherj"
                  // after the debounce because the trailing space was trimmed
                  // out and then the formatter rebuilt the input without it.
                  //
                  // Treat the entire input as a single filter term — preserves
                  // every character the user types. Trade-off: comma-separated
                  // OR-filtering (rarely used) no longer works.
                  <GridToolbarQuickFilter
                     sx={{ paddingRight: '10px' }}
                     quickFilterParser={input => (input && input.length > 0 ? [input] : [])}
                     quickFilterFormatter={values => (values && values.length ? values[0] : '')}
                     debounceMs={100}
                  />
               )}
            </>
         )}
      </GridToolbarContainer>
   );
};

export default CustomToolbar;
