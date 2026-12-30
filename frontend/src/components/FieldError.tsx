import React from 'react';
import { IconNotAllowed } from '../assets/icons';

/** What is wrong with a form field, under it. Point the field's aria-describedby at `id` and set aria-invalid. */
const FieldError: React.FC<{ id?: string; role?: 'alert'; children: React.ReactNode }> = ({ id, role, children }) => (
  <p id={id} role={role} className="flex items-center gap-2 font-semibold">
    <IconNotAllowed className="shrink-0" />
    <span>{children}</span>
  </p>
);

export default FieldError;
