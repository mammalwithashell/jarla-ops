import { X } from 'lucide-react';
import type { ReactNode } from 'react';

interface BottomSheetProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

export function BottomSheet({ title, subtitle, onClose, children }: BottomSheetProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-espresso/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-parchment border-t sm:border border-stone rounded-t-3xl sm:rounded-2xl max-h-[90dvh] overflow-y-auto shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-stone-strong" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-stone">
          <div>
            <h2 className="font-display text-xl font-semibold text-espresso leading-tight">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-umber mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 -mr-1 rounded-full text-umber hover:bg-sand transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
