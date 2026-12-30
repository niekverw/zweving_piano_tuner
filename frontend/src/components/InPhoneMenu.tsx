import React from 'react';
import { createPortal } from 'react-dom';
import { usePhoneSheet } from '../stores/phoneSheet';

/** The part of the phone's menu that belongs to a page: shown at its top while the menu is open. */
const InPhoneMenu: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const slot = usePhoneSheet((s) => s.slot);
  return slot && createPortal(children, slot);
};

export default InPhoneMenu;
