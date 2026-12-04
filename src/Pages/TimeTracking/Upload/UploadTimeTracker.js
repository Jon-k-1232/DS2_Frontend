import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Divider, FormControl, InputLabel, Link, MenuItem, Paper, Select, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import DownloadIcon from '@mui/icons-material/Download';
import { DataGrid } from '@mui/x-data-grid';
import dayjs from 'dayjs';
import { context } from '../../../App';
import { uploadTimeTrackerFile, downloadLatestTimeTrackerTemplate, fetchTimeTrackingUsers } from '../../../Services/ApiCalls/TimeTrackingCalls';
import FileDropzone from '../../../Components/FileDropzone/FileDropzone';
import { uploadInstant } from '../uploadInstant';
import LineFeedback from './LineFeedback';
import LoadError from '../../../Components/LoadError';
import { recordDate } from '../../../Components/Design/gridFormatters';
import { DetailRows, DetailSection, PageHeader, SummaryCard } from '../../../Components/Design';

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

// POST /time-tracking/upload refuses a duplicate with a 409 in two shapes: the
// whole file matches an earlier upload (duplicate_of), or every row in it was
// already uploaded (duplicates_skipped with nothing left to insert).
const isDuplicateRefusal = error =>
   error?.response?.status === 409 &&
   Boolean(error.response.data?.duplicate_of || Array.isArray(error.response.data?.duplicates_skipped));

// The one thing the server's duplicate message leaves out: when the earlier
// upload happened, shown in the user's local time.
const earlierUploadDetail = data => {
   const [earliest] = (data.duplicate_of ? [data.duplicate_of] : data.duplicates_skipped)
      .map(item => item?.uploaded_at)
      .filter(Boolean)
      .map(uploadInstant)
      .filter(value => dayjs(value).isValid())
      .sort((a, b) => dayjs(a).valueOf() - dayjs(b).valueOf());
   if (!earliest) return null;
   return `${data.duplicate_of ? 'Uploaded' : 'First uploaded'} on ${recordDate(earliest, { pattern: 'MMM D, YYYY h:mm A' })}.`;
};

const UNREADABLE_FILE_MESSAGE = 'This file could not be read as a spreadsheet';
// Text that names the whole file (or the parser) as the failure, such as "The workbook is corrupt." or
// "Unable to parse spreadsheet."
const UNREADABLE_TEXT = new RegExp(
   [
      String.raw`\b(?:file|spreadsheet|workbook)\s+(?:could not|couldn'?t|cannot|can'?t|was unable to|is unable to|failed to)\s+be\s+(?:read|parsed|opened)\b`,
      String.raw`\b(?:unable to|could not|couldn'?t|cannot|can'?t|failed to)\s+(?:parse|read|open)\s+(?:the\s+|this\s+|your\s+)?(?:file|spreadsheet|workbook)\b`,
      String.raw`\b(?:unreadable|corrupt(?:ed)?)\s+(?:file|spreadsheet|workbook)\b`,
      String.raw`\b(?:file|spreadsheet|workbook)\s+(?:(?:is|was|appears(?: to be)?)\s+)?(?:unreadable|corrupt(?:ed)?)\b`,
      String.raw`not a valid (?:spreadsheet|excel|workbook|xls)`,
      String.raw`end of central directory`,
      String.raw`bad (?:zip|compound)`
   ].join('|'),
   'i'
);
// A message about one row, cell or the B1 owner name is about the content of a readable sheet, never the file itself.
const CONTENT_LEVEL_TEXT = /^\s*(?:row|line|cell|column)\b|^\s*[A-Z]{1,3}\d+\s*[:\-–]/i;
const namesUnreadableFile = text => typeof text === 'string' && !CONTENT_LEVEL_TEXT.test(text) && UNREADABLE_TEXT.test(text);

// A file that is not a spreadsheet at all. The server names it with the code UNREADABLE_FILE, which always wins;
// without the code, the sign is a file- or parser-level failure message. A readable spreadsheet that lacks its header
// or B1 owner name, or has a row that cannot be read, is an ordinary template problem and keeps its actionable errors.
const isUnreadableFile = (data, errors) => {
   const code = String(data?.code ?? data?.errorCode ?? data?.error_code ?? data?.error ?? '').toUpperCase();
   if (code === 'UNREADABLE_FILE') return true;
   return namesUnreadableFile(data?.message) || errors.some(namesUnreadableFile);
};

// The browser could not read the chosen file at all (uploadTimeTrackerFile marks it with the same code).
const isLocalReadFailure = error => !error?.response && error?.code === 'UNREADABLE_FILE';

// Whether the server's own text already says the same count, so the page does not repeat it.
const saysSavedCount = (text, count) => new RegExp(`\\b${count}\\s+rows?\\s+(?:were\\s+|was\\s+)?saved\\b|\\bsaved\\s+${count}\\s+rows?\\b`, 'i').test(text);
// Either word order: "2 rows were already uploaded and skipped" or "Skipped 2 duplicate rows."
const saysSkippedCount = (text, count) =>
   new RegExp(
      `\\bskipped\\s+${count}\\s+(?:duplicates?|(?:duplicate\\s+)?rows?)\\b|\\b${count}\\s+duplicate\\s+rows?\\b|\\b${count}\\s+rows?\\b[^.]*\\b(?:duplicates?|already (?:been )?uploaded|skipped)`,
      'i'
   ).test(text);

// The number of rows the server says it saved, or null when the response carries no count.
const savedRowCount = response => {
   const count = [response?.inserted_count, response?.insertedCount, response?.rows_saved, response?.rowsSaved, response?.metadata?.insertedCount]
      .find(value => value != null && value !== '' && Number.isFinite(Number(value)));
   return count == null ? null : Number(count);
};

// When the server includes the workbook name in a B1 mismatch, show it alongside
// the selected employee. Leave other validation messages (including an empty B1) intact.
function ownerMismatchText(message, employee, cellValue) {
   if (!employee || typeof message !== 'string') return message;
   const ownerCell = /\bB1\b|\btracker owner\b/i.test(message);
   const mismatch = /match/i.test(message) || (/\b(?:owner|employee|name)\b/i.test(message) && /\bexpected\b/i.test(message));
   if (!ownerCell || !mismatch) return message;
   const found = message.match(/\b(?:found|got|received|actual(?: name)?)\s*[:=]?\s*(.+)/i)?.[1];
   const afterCell = message.match(/\bB1\b\s*[:=]?\s*(?:(?:contains|reads|says|is)\s+)?(.+)/i)?.[1];
   const named = (found || afterCell || '').trim().match(/^(?:["“]([^"”]+)["”]|['‘](.+?)['’](?=\s|[.,;:]|$)|\(([^)]+)\))/);
   const owner = cellValue || named?.slice(1).find(Boolean) || found?.replace(/[.\s]+$/, '');
   return `The name in cell B1${owner ? ` (${owner})` : ''} doesn't match the employee you're uploading for (${employee}).`;
}

const UploadTimeTracker = ({ setPageTitle }) => {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token, accessLevel, displayName } = loggedInUser;

   const [selectedFile, setSelectedFile] = useState(null);
   const [uploading, setUploading] = useState(false);
   const [downloadingTemplate, setDownloadingTemplate] = useState(false);
   const [feedback, setFeedback] = useState({ type: null, message: '' });
   const [validationErrors, setValidationErrors] = useState([]);
   const [validationMetadata, setValidationMetadata] = useState(null);
   // A 201 can say "uploaded, but some rows were already-seen duplicates and
   // were skipped" (duplicates_skipped alongside a real inserted_count). A
   // refused duplicate (409) is reported by the single error alert instead.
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

   const feedbackFrom = (data, refused, otherProblems = []) =>
      (Array.isArray(data?.lineFeedback) && data.lineFeedback.length) || (Array.isArray(data?.warnings) && data.warnings.length) || otherProblems.length
         ? { lineFeedback: data.lineFeedback || [], warnings: data.warnings || [], refused, otherProblems }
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
         const savedCount = savedRowCount(response);
         const savedSentence = savedCount != null && !saysSavedCount(successMessage, savedCount) ? ` ${savedCount} row${savedCount === 1 ? '' : 's'} saved.` : '';
         setFeedback({ type: 'success', message: `${successMessage}${savedSentence}` });
         setValidationMetadata(responseMetadata);
         setValidationNote(response?.note || policyNote);
         setLineFeedback(feedbackFrom(response, false));
         // 201 can still carry rows that were skipped as duplicates alongside
         // the ones that were actually inserted.
         if (Array.isArray(response?.duplicates_skipped) && response.duplicates_skipped.length > 0) {
            // The success message already says so when the server's own text states the skipped-row count.
            const skippedCount = Number(response?.duplicates_skipped_count ?? response.duplicates_skipped.length);
            if (!saysSkippedCount(successMessage, skippedCount)) setDuplicateInfo({
               duplicatesSkippedCount: skippedCount,
               duplicatesSkipped: response.duplicates_skipped
            });
         }
         setSelectedFile(null);
      } catch (error) {
         const responseData = error?.response?.data || {};
         const employee = submissionUsers.find(user => String(user.userId) === String(submissionUserId))?.displayName;
         const describeMismatch = (text, owner) =>
            ownerMismatchText(text, employee, owner || responseData.metadata?.employeeName || responseData.employeeName);
         const message = uploadOutcomeUnknown(error)
            ? unknownOutcomeMessage
            : describeMismatch(responseData.message) || 'Unable to upload the time tracker. Please try again.';
         const duplicate = isDuplicateRefusal(error);
         const errors = (Array.isArray(responseData.errors) ? responseData.errors : [])
            .map(item => typeof item === 'string' ? describeMismatch(item) : describeMismatch(item?.message, item?.actual))
            .filter(text => typeof text === 'string' && text.trim());
         const note = responseData.note || policyNote;
         if (isLocalReadFailure(error) || (error?.response && !duplicate && isUnreadableFile(responseData, errors))) {
            // Nothing in a file that cannot be read can be fixed row by row, so no header, B1 or row messages.
            setValidationErrors([]);
            setValidationNote(note);
            setValidationMetadata(null);
            setFeedback({ type: 'error', message: UNREADABLE_FILE_MESSAGE });
            setLineFeedback(null);
            return;
         }
         // A duplicate gets one message: nothing that repeats it, and no row panel.
         setValidationErrors(duplicate ? errors.filter(text => text !== message) : errors);
         setValidationNote(note);
         setValidationMetadata(null);
         setFeedback({ type: 'error', message, detail: duplicate ? earlierUploadDetail(responseData) : null });
         // The headline counts the listed validation errors too, not only the row feedback.
         setLineFeedback(duplicate ? null : feedbackFrom(responseData, true, errors));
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
         { field: 'message', headerName: 'Validation error', flex: 1, sortable: false }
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

   const detailRows = validationMetadata
      ? [
           ['Start date', validationMetadata.startDate || 'N/A'],
           ['End date', validationMetadata.endDate || 'N/A'],
           validationMetadata.submittedForDisplayName && ['Submitted for', validationMetadata.submittedForDisplayName],
           validationMetadata.submittedByDisplayName &&
              validationMetadata.submittedByUserId !== validationMetadata.submittedForUserId && ['Submitted by', validationMetadata.submittedByDisplayName]
        ].filter(Boolean)
      : [];

   return (
      <Box>
         {/* Master-template management lives on its own sidebar page
             (Master Tracker Template), gated to super admins. */}
         <PageHeader
            title='Upload time tracker'
            actions={
               <Button
                  variant='outlined'
                  color='primary'
                  startIcon={downloadingTemplate ? <CircularProgress size={18} color='inherit' /> : <DownloadIcon />}
                  onClick={handleTemplateDownload}
                  disabled={downloadingTemplate}
                  sx={{ whiteSpace: 'nowrap' }}
               >
                  Download latest template
               </Button>
            }
         />

         <SummaryCard label='Submit your time tracker' sx={{ maxWidth: 760 }}>
            <Typography variant='body2' color='text.secondary'>
               Drop your completed tracker below to submit it for billing review. Need the blank tracker? Download the latest template, fill it out, then drop it below.
            </Typography>

            {canSubmitForOthers && submissionUsersError && (
               <LoadError message={submissionUsersError} onRetry={() => setSubmissionUsersAttempt(n => n + 1)} />
            )}

            {canSubmitForOthers && !submissionUsersError && (
               <FormControl size='small' sx={{ minWidth: 260, maxWidth: 360 }}>
                  <InputLabel id='submission-user-select-label'>Submitting for</InputLabel>
                  <Select
                     labelId='submission-user-select-label'
                     id='submission-user-select'
                     value={submissionUserId}
                     label='Submitting for'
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

            {/* Primary upload, directly under the dropzone so it's visible the moment
                a file is dropped (no scrolling). */}
            <Box display='flex' justifyContent='flex-end'>
               <Button
                  variant='contained'
                  color='primary'
                  onClick={handleUpload}
                  disabled={uploading || !selectedFile || (canSubmitForOthers && (loadingSubmissionUsers || Boolean(submissionUsersError)))}
               >
                  {uploading ? <CircularProgress size={18} color='inherit' /> : selectedFile ? `Upload ${selectedFile.name}` : 'Upload tracker'}
               </Button>
            </Box>

            {feedback.message && (
               <Alert severity={feedback.type || 'info'} onClose={resetFeedback}>
                  {feedback.message}
                  {feedback.detail && <Typography variant='body2' sx={{ mt: 0.5 }}>{feedback.detail}</Typography>}
               </Alert>
            )}

            {lineFeedback && <LineFeedback {...lineFeedback} />}

            {duplicateInfo && (
               <Alert severity='info'>
                  <Typography variant='body2'>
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
               <DetailSection title='Tracker details'>
                  <DetailRows rows={detailRows} />
               </DetailSection>
            )}
         </SummaryCard>

         {/* Full width, outside the narrower card, so long messages are not cut off. */}
         {validationErrors.length > 0 && (
            <Paper variant='outlined' sx={{ p: 2, borderRadius: 2 }}>
               <Stack spacing={1}>
                  <Typography variant='subtitle1'>Validation errors</Typography>
                  <DataGrid
                     rows={errorRows}
                     columns={errorColumns}
                     autoHeight
                     disableColumnMenu
                     disableRowSelectionOnClick
                     hideFooter
                  />
               </Stack>
            </Paper>
         )}
      </Box>
   );
};

export default UploadTimeTracker;
