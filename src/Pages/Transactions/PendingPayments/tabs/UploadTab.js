import { SectionSkeleton } from '../../../../Components/Design/AsyncState';
import React, { useState, useEffect, useContext, useCallback, useRef } from 'react';
import { Stack, LinearProgress, Alert, AlertTitle, Typography, Box, Button, Chip, CircularProgress } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import dayjs from 'dayjs';
import { context } from '../../../../App';
import FileDropzone from '../../../../Components/FileDropzone/FileDropzone';
import { uploadPaymentFile, fetchPaymentFiles, deletePaymentFile } from '../../../../Services/ApiCalls/PendingPaymentsCalls';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import LoadError from '../../../../Components/LoadError';
import { dateColumn } from '../../../../Components/Design/gridFormatters';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../../../Components/DataGrids/pageSizes';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export default function UploadTab({ onCountsChanged }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const [selectedFile, setSelectedFile] = useState(null);
   const [uploading, setUploading] = useState(false);
   const [feedback, setFeedback] = useState(null);
   const [processingNotice, setProcessingNotice] = useState(false);
   const [files, setFiles] = useState(null);
   const [filesLoading, setFilesLoading] = useState(false);
   const [filesError, setFilesError] = useState('');
   const [pendingDelete, setPendingDelete] = useState(null);
   const deleteFlight = useRef(false);
   const [deletingFile, setDeletingFile] = useState(false);

   const loadFiles = useCallback(async () => {
      if (!accountID || !userID || !token) return;
      setFilesLoading(true);
      setFilesError('');
      try {
         const response = await fetchPaymentFiles(accountID, userID, token);
         if (response?.status >= 400 || !Array.isArray(response?.files)) throw new Error('File list unavailable');
         setFiles(response.files);
      } catch (error) {
         console.error('Error loading files:', error);
         setFiles([]);
         setFilesError('Uploaded files could not be loaded.');
      } finally {
         setFilesLoading(false);
      }
   }, [accountID, userID, token]);

   useEffect(() => {
      loadFiles();
   }, [loadFiles]);

   const handleUpload = async () => {
      if (!selectedFile) return;
      setUploading(true);
      setFeedback(null);

      try {
         const result = await uploadPaymentFile(selectedFile, accountID, userID, token);
         if (result.status === 200) {
            setFeedback({ type: 'success', message: `${result.fileName} uploaded successfully.` });
            setProcessingNotice(true);
            setSelectedFile(null);
            loadFiles();
            onCountsChanged();
         } else {
            setFeedback({ type: 'error', message: result.message });
         }
      } catch (error) {
         setFeedback({ type: 'error', message: error.response?.data?.message || 'Upload failed.' });
      } finally {
         setUploading(false);
      }
   };

   // The confirmation stays open (busy) until the request settles.
   const handleDeleteFile = async sourceFile => {
      if (deleteFlight.current) return;
      deleteFlight.current = true;
      setDeletingFile(true);
      try {
         const result = await deletePaymentFile(sourceFile, accountID, userID, token);
         if (result.status === 200) {
            setFeedback({ type: 'success', message: 'File and associated pending payments deleted.' });
            setTimeout(() => setFeedback(null), 3000);
            loadFiles();
            onCountsChanged();
         } else {
            setFeedback({ type: 'error', message: result.message });
         }
      } catch (error) {
         setFeedback({ type: 'error', message: error.response?.data?.message || 'Delete failed.' });
      } finally {
         deleteFlight.current = false;
         setDeletingFile(false);
         setPendingDelete(null);
      }
   };

   const fileColumns = [
      { field: 'source_file', headerName: 'File name', flex: 1, minWidth: 300 },
      dateColumn({ field: 'uploaded_at', headerName: 'Uploaded', width: 140 }),
      { field: 'payment_count', headerName: 'Payments', width: 100, type: 'number' },
      { field: 'processed_count', headerName: 'Approved', width: 100, type: 'number' },
      {
         field: 'processing_status', headerName: 'Processing status', width: 150, sortable: false,
         renderCell: ({ row }) => {
            const count = Number(row.payment_count || 0);
            const approved = Number(row.processed_count || 0);
            if (count === 0) {
               // File uploaded but no payments extracted yet — could be processing or failed
               const uploadedAt = dayjs(row.uploaded_at);
               const minutesAgo = dayjs().diff(uploadedAt, 'minute');
               if (minutesAgo > 15) return <Chip label='Error' size='small' color='error' />;
               return <Chip label='Processing' size='small' color='info' />;
            }
            if (approved === count) return <Chip label='All approved' size='small' color='success' />;
            if (approved > 0) return <Chip label='Partial' size='small' color='warning' />;
            return <Chip label='Pending review' size='small' color='default' />;
         }
      },
      {
         field: 'actions', headerName: '', width: 130, sortable: false, filterable: false,
         renderCell: ({ row }) => (
            <Button
               size='small'
               variant='outlined'
               color='error'
               sx={{ whiteSpace: 'nowrap' }}
               disabled={row.has_processed}
               onClick={e => {
                  e.stopPropagation();
                  setPendingDelete(row);
               }}
            >
               {row.has_processed ? 'Locked' : 'Delete file'}
            </Button>
         )
      }
   ];

   return (
      <Stack spacing={3}>
         {feedback && <Alert severity={feedback.type} onClose={() => setFeedback(null)}>{feedback.message}</Alert>}

         {processingNotice && (
            <Alert severity='info' onClose={() => setProcessingNotice(false)}>
               <AlertTitle>File processing in progress</AlertTitle>
               Uploaded files typically take 5-10 minutes to process. Payments will appear in the "New payments"
               tab once extraction is complete. If a file shows an "Error" status in the table below after 15 minutes,
               the processing may have failed — please re-upload the file or contact support.
            </Alert>
         )}

         {/* Upload section */}
         <Box>
            <Typography variant='subtitle1' sx={{ mb: 1 }}>Upload payment documents</Typography>
            <FileDropzone
               acceptExtensions={['.pdf']}
               maxSizeBytes={MAX_FILE_SIZE_BYTES}
               label='Drag and drop payment PDFs here'
               onFileSelected={file => setSelectedFile(file)}
               onError={message => setFeedback({ type: 'error', message })}
               selectedFile={selectedFile}
               onClear={() => setSelectedFile(null)}
            />
            {selectedFile && (
               <Box sx={{ mt: 2, display: 'flex', gap: 2, alignItems: 'center' }}>
                  <Typography variant='body2'>{selectedFile.name}</Typography>
                  <Button variant='contained' size='small' onClick={handleUpload} disabled={uploading} aria-busy={uploading || undefined} startIcon={uploading ? <CircularProgress size={14} color='inherit' /> : undefined}>
                     Upload
                  </Button>
               </Box>
            )}
         </Box>

         {/* Uploaded files list */}
         <Box>
            <Typography variant='subtitle1' sx={{ mb: 1 }}>Uploaded files</Typography>
            {filesLoading && files && <LinearProgress aria-label='Refreshing uploaded files' />}
            {filesError ? (
               <LoadError message={filesError} onRetry={loadFiles} />
            ) : !files ? <SectionSkeleton label="Loading uploaded files" /> : (
               <DataGrid
                  rows={files}
                  columns={fileColumns}
                  getRowId={row => row.source_file}
                  localeText={{noRowsLabel: 'No uploaded files.', noResultsOverlayLabel: 'No files match these filters.'}}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  initialState={{ pagination: { paginationModel: { pageSize: DEFAULT_PAGE_SIZE } } }}
                  autoHeight
                  disableRowSelectionOnClick
               />
            )}
         </Box>

         {pendingDelete && (
            <ConfirmDialog
               title='Delete uploaded file'
               description={`Delete ${pendingDelete.source_file}? The pending payments read from this file are deleted with it.`}
               confirmLabel='Delete file'
               busy={deletingFile}
               onCancel={() => setPendingDelete(null)}
               onConfirm={() => handleDeleteFile(pendingDelete.source_file)}
            />
         )}
      </Stack>
   );
}
