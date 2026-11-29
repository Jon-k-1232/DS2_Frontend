import React from 'react';
import { Alert, Button } from '@mui/material';

// Something that could not be loaded must say so and offer a retry, not look empty.
export default function LoadError({ message, onRetry }) {
   return (
      <Alert
         severity='error'
         action={
            <Button color='inherit' size='small' onClick={onRetry}>
               Retry
            </Button>
         }>
         {message}
      </Alert>
   );
}
