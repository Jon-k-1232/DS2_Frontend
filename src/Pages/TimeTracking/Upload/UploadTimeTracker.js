import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Divider, FormControl, InputLabel, Link, MenuItem, Paper, Select, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import DownloadIcon from '@mui/icons-material/Download';
import { DataGrid } from '@mui/x-data-grid';
import { context } from '../../../App';
import { uploadTimeTrackerFile, downloadLatestTimeTrackerTemplate, fetchTimeTrackingUsers } from '../../../Services/ApiCalls/TimeTrackingCalls';
import FileDropzone from '../../../Components/FileDropzone/FileDropzone';
import LineFeedback from './LineFeedback';
import LoadError from '../../../Components/LoadError';

const acceptedExtensions = ['.csv', '.xls', '.xlsx', '.xlsm'];
const MAX_FILE_SIZE_BYTES = 1024 * 1024;

// A gateway error, or a request that got no response: the server may still have saved the tracker.
const uploadOutcomeUnknown = error =>
   error?.response
      ? [502, 503, 504].includes(error.response.status)
      : Boolean(error?.request) || ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error?.code);

const unknownOutcomeMessage = (
   <>
      The server took too long to answer. Your tracker may still have been saved — check{' '}
      <Link component={RouterLink} to='/time-tracking/history'>Your trackers</Link> before uploading it again.
   </>
);

const UploadTimeTracker = ({ setPageTitle }) => {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token, accessLevel, displayName } = loggedInUser;

   const [selectedFile, setSelectedFile] = useState(null);
   const [uploading, setUploading] = useState(false);
   const [downloadingTemplate, setDownloadingTemplate] = useState(false);
   const [feedback, setFeedback] = useState({ type: null, message: '' });
   const [validationErrors, setValidationErrors] = useState([]);
   const [validationMetadata, setValidationMetadata] = useState(null);
   // Duplicate-upload detail. POST /time-tracking/upload can report this three
   // ways: 409 "this exact tracker file was already uploaded" (duplicateOf —
   // trackerDuplicates.js's identicalUpload), 409 "every row in it already
   // exists" (duplicatesSkipped with nothing inserted), or 201 "uploaded, but
   // some rows were already-seen duplicates and were skipped" (duplicatesSkipped
   // alongside a real insertedCount). The response `message` already reads as a
   // full sentence either way; this is the structured version shown alongside it.
   const [duplicateInfo, setDuplicateInfo] = useState(null);
   // Row-level feedback (non-work time, vague descriptions) and warnings.
   // refused: the upload was rejected; otherwise a non-blocking notice (warn mode).
   const [lineFeedback, setLineFeedback] = useState(null);
   const policyNote =
      'Managers and admins can submit on behalf of team members; all other users may only submit their own time tracker files.';
   const [validationNote, setValidationNote] = useState(policyNote);

   const lowercaseAccessLevel = accessLevel?.toLowerCase?.() || '';
   const isSuper = lowercaseAccessLevel === 'super admin';
   const isAdmin = lowercaseAccessLevel === 'admin';
   const isManager = lowercaseAccessLevel === 'manager';
   const canSubmitForOthers = isSuper || isAdmin || isManager;
   const [submissionUserId, setSubmissionUserId] = useState(userID?.toString() || '');
   const [submissionUsers, setSubmissionUsers] = useState([]);
   const [loadingSubmissionUsers, setLoadingSubmissionUsers] = useState(canSubmitForOthers);
   const [submissionUsersError, setSubmissionUsersError] = useState('');
   const [submissionUsersAttempt, setSubmissionUsersAttempt] = useState(0);

   useEffect(() => {
      setPageTitle('Upload Time Tracker');
   }, [setPageTitle]);

   useEffect(() => {
      let isCancelled = false;

      if (!canSubmitForOthers) {
         const selfUserId = userID?.toString() || '';
         setSubmissionUsers([
            {
               userId: Number(userID),
               displayName: displayName || 'You',
               email: ''
            }
         ]);
         setSubmissionUserId(selfUserId);
         setLoadingSubmissionUsers(false);
         return () => {
            isCancelled = true;
         };
      }

      const loadUsers = async () => {
         setLoadingSubmissionUsers(true);
         setSubmissionUsersError('');
         try {
            const users = await fetchTimeTrackingUsers(accountID, userID, token);
            if (isCancelled) return;

            const sortedUsers = [...(users || [])].sort((a, b) => {
               const nameA = (a.displayName || '').toLowerCase();
               const nameB = (b.displayName || '').toLowerCase();
               if (nameA < nameB) return -1;
               if (nameA > nameB) return 1;
               return 0;
            });

            setSubmissionUsers(sortedUsers);

            const currentSelection = submissionUserId || '';
            const selectionExists = sortedUsers.some(
               user => user.userId?.toString() === currentSelection
            );
            const fallbackSelection = userID?.toString() || '';
            setSubmissionUserId(selectionExists ? currentSelection : fallbackSelection);
         } catch (error) {
            if (!isCancelled) {
               setSubmissionUsersError(error?.response?.data?.message || 'Unable to load team members for submission.');
               setSubmissionUsers([]);
            }
         } finally {
            if (!isCancelled) {
               setLoadingSubmissionUsers(false);
            }
         }
      };

      loadUsers();

      return () => {
         isCancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token, canSubmitForOthers, displayName, submissionUsersAttempt]);

   const resetFeedback = () => setFeedback({ type: null, message: '' });

   const handleFileSelected = file => {
      setSelectedFile(file);
      resetFeedback();
      setValidationErrors([]);
      setValidationMetadata(null);
      setValidationNote(policyNote);
      setDuplicateInfo(null);
      setLineFeedback(null);
   };

   const feedbackFrom = (data, refused) =>
      (Array.isArray(data?.lineFeedback) && data.lineFeedback.length) || (Array.isArray(data?.warnings) && data.warnings.length)
         ? { lineFeedback: data.lineFeedback || [], warnings: data.warnings || [], refused }
         : null;

   const handleUpload = async () => {
      if (!selectedFile) {
         setFeedback({ type: 'error', message: 'Select a time tracker file before uploading.' });
         return;
      }

      if (canSubmitForOthers && !submissionUserId) {
         setFeedback({ type: 'error', message: 'Select the team member you are submitting for.' });
         return;
      }

      if (!accountID || !userID) {
         setFeedback({ type: 'error', message: 'Missing account details. Please log in again.' });
         return;
      }

      try {
         setUploading(true);
         setValidationErrors([]);
         setValidationMetadata(null);
         setDuplicateInfo(null);
         setLineFeedback(null);
         const fileName = selectedFile.name;
         const response = await uploadTimeTrackerFile(
            selectedFile,
            accountID,
            userID,
            token,
            submissionUserId || userID
         );
         const responseMetadata = response?.metadata || null;
         const successMessage = (() => {
            const base = response?.message || `${fileName} validated and uploaded successfully.`;
            if (
               responseMetadata?.submittedForDisplayName &&
               responseMetadata?.submittedForUserId !== responseMetadata?.submittedByUserId
            ) {
               return `${base} Submitted for ${responseMetadata.submittedForDisplayName}.`;
            }
            return base;
         })();
         setFeedback({ type: 'success', message: successMessage });
         setValidationMetadata(responseMetadata);
         setValidationNote(response?.note || policyNote);
         setLineFeedback(feedbackFrom(response, false));
         // 201 can still carry rows that were skipped as duplicates alongside
         // the ones that were actually inserted.
         if (Array.isArray(response?.duplicates_skipped) && response.duplicates_skipped.length > 0) {
            setDuplicateInfo({
               kind: 'partial',
               insertedCount: response?.inserted_count ?? null,
               duplicatesSkippedCount: response?.duplicates_skipped_count ?? response.duplicates_skipped.length,
               duplicatesSkipped: response.duplicates_skipped
            });
         }
         setSelectedFile(null);
      } catch (error) {
         const responseData = error?.response?.data || {};
         const message = uploadOutcomeUnknown(error)
            ? unknownOutcomeMessage
            : responseData.message || 'Unable to upload the time tracker. Please try again.';
         const errors = responseData.errors || [];
         const note = responseData.note || policyNote;
         setValidationErrors(errors);
         setValidationNote(note);
         setValidationMetadata(null);
         setFeedback({ type: 'error', message });
         setLineFeedback(feedbackFrom(responseData, true));

         // Two distinct 409 duplicate shapes from POST /time-tracking/upload:
         // the whole file exactly matches an earlier upload (duplicate_of), or
         // every row in it was already uploaded individually (duplicates_skipped
         // with nothing left to insert).
         if (error?.response?.status === 409 && responseData.duplicate_of) {
            setDuplicateInfo({ kind: 'identical', duplicateOf: responseData.duplicate_of });
         } else if (error?.response?.status === 409 && Array.isArray(responseData.duplicates_skipped)) {
            setDuplicateInfo({
               kind: 'all_duplicates',
               duplicatesSkippedCount: responseData.duplicates_skipped_count ?? responseData.duplicates_skipped.length,
               duplicatesSkipped: responseData.duplicates_skipped
            });
         } else {
            setDuplicateInfo(null);
         }
      } finally {
         setUploading(false);
      }
   };

   const triggerFileDownload = (blob, fileName) => {
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
   };

   const handleTemplateDownload = async () => {
      if (!accountID || !userID) {
         setFeedback({ type: 'error', message: 'Missing account details. Please log in again.' });
         return;
      }

      try {
         setDownloadingTemplate(true);
         const { blob, fileName } = await downloadLatestTimeTrackerTemplate(accountID, userID, token);
         triggerFileDownload(blob, fileName);
         setFeedback({ type: 'success', message: `Downloading template ${fileName}.` });
      } catch (error) {
         const message = error?.response?.data?.message || 'Unable to download the latest tracker template.';
         setFeedback({ type: 'error', message });
      } finally {
         setDownloadingTemplate(false);
      }
   };

   const errorColumns = useMemo(
      () => [
         { field: 'order', headerName: '#', width: 80, sortable: false },
         { field: 'message', headerName: 'Validation Error', flex: 1, sortable: false }
      ],
      []
   );

   const errorRows = useMemo(
      () =>
         validationErrors.map((message, index) => ({
            id: index + 1,
            order: index + 1,
            message
         })),
      [validationErrors]
   );

   return (
      <Stack spacing={3}>
         {/* Submit a completed tracker. Master-template management lives on its
             own sidebar page (Master Tracker Template), gated to super admins. */}
         <Paper sx={{ p: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <Box>
               <Typography variant='h5'>Submit Your Time Tracker</Typography>
               <Typography variant='body2' color='text.secondary' sx={{ mt: 0.5 }}>
                  Drop your completed tracker below to submit it for billing review.
               </Typography>
            </Box>

            {/* Step 1 helper — get the blank template. Clearly distinct from submitting. */}
            <Box
               sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  justifyContent: 'space-between',
                  gap: 1.5,
                  p: 2,
                  borderRadius: 1,
                  border: '1px solid',
                  borderColor: 'divider',
                  backgroundColor: 'action.hover'
               }}
            >
               <Box>
                  <Typography variant='subtitle2'>Need the blank tracker?</Typography>
                  <Typography variant='body2' color='text.secondary'>
                     Download the latest template, fill it out, then drop it below.
                  </Typography>
               </Box>
               <Button
                  variant='outlined'
                  color='primary'
                  startIcon={downloadingTemplate ? <CircularProgress size={18} color='inherit' /> : <DownloadIcon />}
                  onClick={handleTemplateDownload}
                  disabled={downloadingTemplate}
                  sx={{ whiteSpace: 'nowrap' }}
               >
                  Download Latest Template
               </Button>
            </Box>

            {canSubmitForOthers && submissionUsersError && (
               <LoadError message={submissionUsersError} onRetry={() => setSubmissionUsersAttempt(n => n + 1)} />
            )}

            {canSubmitForOthers && !submissionUsersError && (
               <FormControl size='small' sx={{ minWidth: 260, maxWidth: 360 }}>
                  <InputLabel id='submission-user-select-label'>Submitting For</InputLabel>
                  <Select
                     labelId='submission-user-select-label'
                     id='submission-user-select'
                     value={submissionUserId}
                     label='Submitting For'
                     onChange={event => setSubmissionUserId(event.target.value)}
                     disabled={loadingSubmissionUsers || uploading}
                  >
                     {loadingSubmissionUsers ? (
                        <MenuItem value='' disabled>
                           Loading team members...
                        </MenuItem>
                     ) : submissionUsers.length ? (
                        submissionUsers.map(user => (
                           <MenuItem key={user.userId} value={user.userId?.toString()}>
                              {user.displayName}
                              {Number(user.userId) === Number(userID) ? ' (You)' : ''}
                           </MenuItem>
                        ))
                     ) : (
                        <MenuItem value='' disabled>
                           No active team members found.
                        </MenuItem>
                     )}
                  </Select>
               </FormControl>
            )}

            <FileDropzone
               acceptExtensions={acceptedExtensions}
               maxSizeBytes={MAX_FILE_SIZE_BYTES}
               label='Drag and drop your completed time tracker here'
               helperText='Accepted formats: CSV, XLS, XLSX, XLSM • Max size 1MB'
               onFileSelected={handleFileSelected}
               onError={message => {
                  setFeedback({ type: 'error', message });
                  setSelectedFile(null);
                  setValidationErrors([]);
                  setValidationMetadata(null);
                  setDuplicateInfo(null);
                  setLineFeedback(null);
               }}
               selectedFile={selectedFile}
               onClear={() => {
                  setSelectedFile(null);
                  setValidationErrors([]);
                  setValidationMetadata(null);
                  setValidationNote(policyNote);
                  setDuplicateInfo(null);
                  setLineFeedback(null);
               }}
            />

            {/* Primary submit — full-width and prominent, directly under the dropzone
                so it's visible the moment a file is dropped (no scrolling). */}
            <Button
               variant='contained'
               color='primary'
               size='large'
               fullWidth
               onClick={handleUpload}
               disabled={uploading || !selectedFile || (canSubmitForOthers && (loadingSubmissionUsers || Boolean(submissionUsersError)))}
            >
               {uploading ? <CircularProgress size={22} color='inherit' /> : selectedFile ? `Submit ${selectedFile.name}` : 'Submit Tracker'}
            </Button>

            {feedback.message && (
               <Alert severity={feedback.type || 'info'} onClose={resetFeedback}>
                  {feedback.message}
               </Alert>
            )}

            {lineFeedback && <LineFeedback {...lineFeedback} />}

            {duplicateInfo?.kind === 'identical' && (
               <Alert severity='warning'>
                  <Typography variant='body2'>
                     Already uploaded as <strong>{duplicateInfo.duplicateOf?.timesheet_name || 'an earlier tracker'}</strong>
                     {duplicateInfo.duplicateOf?.row_count != null
                        ? ` (${duplicateInfo.duplicateOf.row_count} identical row${duplicateInfo.duplicateOf.row_count === 1 ? '' : 's'})`
                        : ''}
                     {duplicateInfo.duplicateOf?.uploaded_at ? ` on ${duplicateInfo.duplicateOf.uploaded_at}` : ''}. Nothing was saved.
                  </Typography>
               </Alert>
            )}

            {duplicateInfo?.kind === 'all_duplicates' && (
               <Alert severity='warning'>
                  <Typography variant='body2'>
                     All {duplicateInfo.duplicatesSkippedCount} row{duplicateInfo.duplicatesSkippedCount === 1 ? '' : 's'} in this file
                     {duplicateInfo.duplicatesSkippedCount === 1 ? ' was' : ' were'} already uploaded earlier. Nothing new was saved.
                  </Typography>
               </Alert>
            )}

            {duplicateInfo?.kind === 'partial' && (
               <Alert severity='info'>
                  <Typography variant='body2'>
                     {duplicateInfo.insertedCount != null && `${duplicateInfo.insertedCount} new row${duplicateInfo.insertedCount === 1 ? '' : 's'} saved. `}
                     {duplicateInfo.duplicatesSkippedCount} row{duplicateInfo.duplicatesSkippedCount === 1 ? '' : 's'}{' '}
                     {duplicateInfo.duplicatesSkippedCount === 1 ? 'was' : 'were'} already uploaded earlier and skipped as duplicate
                     {duplicateInfo.duplicatesSkippedCount === 1 ? '' : 's'}.
                  </Typography>
               </Alert>
            )}

            <Divider />
            <Typography variant='caption' color='text.secondary'>
               {validationNote}
            </Typography>

            {validationMetadata && (
               <Stack spacing={0.5}>
                  <Typography variant='subtitle1'>Tracker Details</Typography>
                  <Typography variant='body2' color='text.secondary'>
                     Start Date: {validationMetadata?.startDate || 'N/A'}
                  </Typography>
                  <Typography variant='body2' color='text.secondary'>
                     End Date: {validationMetadata?.endDate || 'N/A'}
                  </Typography>
                  {validationMetadata?.submittedForDisplayName && (
                     <Typography variant='body2' color='text.secondary'>
                        Submitted For: {validationMetadata.submittedForDisplayName}
                     </Typography>
                  )}
                  {validationMetadata?.submittedByDisplayName &&
                     validationMetadata?.submittedByUserId !== validationMetadata?.submittedForUserId && (
                        <Typography variant='body2' color='text.secondary'>
                           Submitted By: {validationMetadata.submittedByDisplayName}
                        </Typography>
                     )}
               </Stack>
            )}

            {validationErrors.length > 0 && (
               <Stack spacing={1}>
                  <Typography variant='subtitle1'>Validation Errors</Typography>
                  <DataGrid
                     rows={errorRows}
                     columns={errorColumns}
                     autoHeight
                     disableColumnMenu
                     disableRowSelectionOnClick
                     hideFooter
                  />
               </Stack>
            )}
         </Paper>
      </Stack>
   );
};

export default UploadTimeTracker;
