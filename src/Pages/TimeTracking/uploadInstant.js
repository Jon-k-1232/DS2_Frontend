// The server stores upload times in UTC; a timestamp that arrives without a zone is read as UTC, not as local time.
export const uploadInstant = value =>
   typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value.trim())
      ? `${value.trim().replace(' ', 'T')}Z`
      : value;
