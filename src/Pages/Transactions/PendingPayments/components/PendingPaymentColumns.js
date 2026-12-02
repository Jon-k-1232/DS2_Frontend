import { Button, Chip } from '@mui/material';
import { dateColumn, moneyColumn } from '../../../../Components/Design/gridFormatters';

const amount = () => moneyColumn({ field: 'payment_amount', headerName: 'Amount', width: 120 });
const paymentDate = () => dateColumn({ field: 'payment_date', headerName: 'Date', width: 120 });

export const getNewPaymentColumns = ({ onDelete }) => [
   { field: 'customer_name', headerName: 'Name on payment', flex: 1.2, minWidth: 150 },
   { field: 'matched_customer_name', headerName: 'Matched client', flex: 1.5, minWidth: 170 },
   amount(),
   paymentDate(),
   { field: 'form_of_payment', headerName: 'Type', width: 90 },
   { field: 'payment_reference_number', headerName: 'Reference', width: 110 },
   { field: 'source_file', headerName: 'Source file', flex: 1, minWidth: 140 },
   {
      field: 'actions',
      headerName: '',
      width: 150,
      sortable: false,
      filterable: false,
      renderCell: ({ row }) => (
         <Button
            size='small'
            variant='outlined'
            color='error'
            sx={{ whiteSpace: 'nowrap' }}
            onClick={e => {
               e.stopPropagation();
               onDelete(row.payment_id);
            }}
         >
            Delete payment
         </Button>
      )
   }
];

export const getProcessedPaymentColumns = ({ onViewFile }) => [
   { field: 'customer_name', headerName: 'Name on payment', flex: 1, minWidth: 140 },
   { field: 'matched_customer_name', headerName: 'Matched client', flex: 1.3, minWidth: 160 },
   amount(),
   paymentDate(),
   { field: 'form_of_payment', headerName: 'Type', width: 90 },
   { field: 'payment_reference_number', headerName: 'Reference', width: 110 },
   dateColumn({ field: 'date_processed', headerName: 'Processed', width: 130 }),
   {
      field: 'view_file',
      headerName: '',
      width: 90,
      sortable: false,
      filterable: false,
      renderCell: ({ row }) => (
         <Button size='small' onClick={e => { e.stopPropagation(); onViewFile(row.source_file); }}>
            View
         </Button>
      )
   }
];

export const getAllPaymentColumns = ({ onViewFile }) => [
   { field: 'customer_name', headerName: 'Name on payment', flex: 1, minWidth: 140 },
   { field: 'matched_customer_name', headerName: 'Matched client', flex: 1.3, minWidth: 160 },
   amount(),
   paymentDate(),
   { field: 'form_of_payment', headerName: 'Type', width: 90 },
   { field: 'payment_reference_number', headerName: 'Reference', width: 110 },
   {
      field: 'status',
      headerName: 'Status',
      width: 110,
      sortable: false,
      renderCell: ({ row }) => {
         if (row.is_payment_processed) return <Chip label='Processed' size='small' color='success' />;
         return <Chip label='Pending' size='small' color='warning' />;
      }
   },
   {
      field: 'view_file',
      headerName: '',
      width: 80,
      sortable: false,
      filterable: false,
      renderCell: ({ row }) => (
         <Button size='small' onClick={e => { e.stopPropagation(); onViewFile(row.source_file); }}>
            View
         </Button>
      )
   }
];
