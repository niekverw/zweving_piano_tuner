import React from 'react';

/** A button in a line of text, so drawn as a link; hit over 48 px. */
const TextButton: React.FC<{ onClick: () => void; children: string }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="text-link">
    {children}
  </button>
);

export default TextButton;
