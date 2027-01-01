/**
 * توصيل ورقة «صنف حرّ» بالشاشة: الورقة نفسها عرض، والإضافة بترجع `true` لو
 * السطر اتضاف — الورقة بتقفل ساعتها.
 */
import { SaleFreeItemSheet } from './SaleFreeItemSheet';
import type { FreeLineInput } from './use-add-free-line';
import type { FreeItemSheetState } from './use-free-item-sheet';

export interface SaleFreeItemOverlayProps {
  sheet: FreeItemSheetState;
  busy: boolean;
  addFree: (input: FreeLineInput) => Promise<boolean>;
}

export function SaleFreeItemOverlay({ sheet, busy, addFree }: SaleFreeItemOverlayProps) {
  return (
    <SaleFreeItemSheet
      open={sheet.open}
      suggestions={sheet.names}
      busy={busy}
      onClose={() => sheet.setOpen(false)}
      onAdd={async (input) => {
        const done = await addFree(input);
        if (done) sheet.setOpen(false);
        return done;
      }}
    />
  );
}
