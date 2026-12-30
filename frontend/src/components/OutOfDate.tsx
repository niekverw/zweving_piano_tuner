import React from 'react';

/** A dashed tag; shown only when the server says true. null (unknown, an old row) shows nothing. */
export const OutOfDate: React.FC<{ value: boolean | null | undefined }> = ({ value }) =>
  value === true ? (
    <span className="tag text-sm" title="Made with older settings or an older version of the app.">out of date</span>
  ) : null;
