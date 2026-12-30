import React, { useCallback, useId, useRef, useState } from 'react';
import ThemeChoice from './ThemeChoice';
import { IconAppearance } from '../assets/icons';
import { usePlaced } from '../shared/usePlaced';
import { useOutsidePress } from '../shared/useOutsidePress';

/** The header's button for the appearance, a drawing only, and the small panel under it with the theme choice. Escape or a press elsewhere closes it. */
const AppearanceMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  usePlaced(open, panel, root, { align: 'right', gap: 8 });
  const close = useCallback(() => setOpen(false), []);
  useOutsidePress(root, open, close);

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); button.current?.focus(); } }}
    >
      <button
        ref={button}
        type="button"
        className="btn btn-quiet px-2!"
        aria-label="Appearance"
        title="Appearance"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <IconAppearance size={20} />
      </button>
      {open && (
        <div ref={panel} id={id} role="group" aria-label="Appearance" className="surface rounded-card! absolute z-30 w-72 overflow-y-auto p-4 flex flex-col gap-2">
          <h2 className="text-lg">Appearance</h2>
          <ThemeChoice />
        </div>
      )}
    </div>
  );
};

export default AppearanceMenu;
