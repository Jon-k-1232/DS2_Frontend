import React, { useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { Alert, Box, Button, CircularProgress, Paper } from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import { DataGrid } from '@mui/x-data-grid';
import { context } from '../../../App';
import { downloadTimeTrackerHistoryFile, fetchTimeTrackerHistory } from '../../../Services/ApiCalls/TimeTrackingCalls';
import LoadError from '../../../Components/LoadError';
import { PageHeader, dateColumn } from '../../../Components/Design';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '../../../Components/DataGrids/pageSizes';

const formatFileSize = size => {
   if (!size || Number.isNaN(size)) return '—';
   if (size < 1024) return `${size} B`;
   if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
   return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const TimeTrackerHistory = ({ setPageTitle }) => {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   const [rows, setRows] = useState([]);
   const [loading, setLoading] = useState(false);
   const [feedback, setFeedback] = useState({ type: null, message: '' });
   const [downloading, setDownloading] = useState(false);
   const [activeDownloadKey, setActiveDownloadKey] = useState(null);
   const [loadError, setLoadError] = useState('');

   useEffect(() => {
      setPageTitle('Time Tracker History');
   }, [setPageTitle]);

   const resetFeedback = () => setFeedback({ type: null, message: '' });

   const loadHistory = useCallback(async () => {
      if (!accountID || !userID) return;

      try {
         setLoading(true);
         setLoadError('');
         const history = await fetchTimeTrackerHistory(accountID, userID, token);
         setRows(Array.isArray(history) ? history : []);
      } catch (error) {
         setRows([]);
         setLoadError(error?.response?.data?.message || 'Unable to load your time tracker history.');
      } finally {
         setLoading(false);
      }
   }, [accountID, userID, token]);

   useEffect(() => {
      loadHistory();
   }, [loadHistory]);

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

   const handleDownload = useCallback(
      async row => {
         if (!row) return;
         try {
            setActiveDownloadKey(row.key);
            setDownloading(true);
            const { blob, fileName } = await downloadTimeTrackerHistoryFile(accountID, userID, row.key, token);
            triggerFileDownload(blob, fileName);
            setFeedback({ type: 'success', message: `Downloading ${fileName}.` });
         } catch (error) {
            const message = error?.response?.data?.message || 'Unable to download the requested tracker.';
            setFeedback({ type: 'error', message });
         } finally {
            setActiveDownloadKey(null);
            setDownloading(false);
         }
      },
      [accountID, token, userID]
   );

   const columns = useMemo(
      () => [
         {
            field: 'fileName',
            headerName: 'File name',
            flex: 1,
            minWidth: 220
         },
         dateColumn({
            field: 'uploadedAt',
            headerName: 'Uploaded',
            flex: 1,
            minWidth: 180
         }),
         {
            field: 'size',
            headerName: 'Size',
            width: 120,
            align: 'right',
            headerAlign: 'right',
            valueFormatter: params => formatFileSize(params.value)
         },
         {
            field: 'actions',
            headerName: 'Actions',
            width: 140,
            sortable: false,
            filterable: false,
            renderCell: params => (
               <Button
                  variant='outlined'
                  size='small'
                  startIcon={activeDownloadKey === params.row.key && downloading ? <CircularProgress size={16} color='inherit' /> : <DownloadIcon />}
                  disabled={downloading && activeDownloadKey === params.row.key}
                  onClick={event => {
                     event.stopPropagation();
                     handleDownload(params.row);
                  }}
               >
                  Download
               </Button>
            )
         }
      ],
      [activeDownloadKey, downloading, handleDownload]
   );

   return (
      <Box>
         <PageHeader title='Your trackers' />
         <Paper variant='outlined' sx={{ p: 2, borderRadius: 2 }}>
            {loadError ? (
               <LoadError message={loadError} onRetry={loadHistory} />
            ) : (
               <DataGrid
                  autoHeight
                  rows={rows}
                  columns={columns}
                  disableRowSelectionOnClick
                  loading={loading}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  initialState={{
                     pagination: { paginationModel: { pageSize: DEFAULT_PAGE_SIZE, page: 0 } }
                  }}
               />
            )}
         </Paper>

         {feedback.message && (
            <Alert severity={feedback.type || 'info'} onClose={resetFeedback} sx={{ mt: 2 }}>
               {feedback.message}
            </Alert>
         )}
      </Box>
   );
};

export default TimeTrackerHistory;
