import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface TooltipGroupContextValue {
  hasRecentOpen: () => boolean;
  notifyOpen: () => void;
  notifyClose: () => void;
}

const TooltipGroupContext = createContext<TooltipGroupContextValue | null>(null);

/**
 * Coordinates adjacent toolbar tooltips (emil-design-eng pattern):
 * First hover waits briefly to avoid accidental triggers; moving across adjacent
 * icons swaps tooltips instantaneously with 0ms animation.
 */
export const TooltipGroup: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const openCountRef = useRef(0);
  const lastClosedAtRef = useRef(0);

  const hasRecentOpen = useCallback(() => {
    if (openCountRef.current > 0) return true;
    return Date.now() - lastClosedAtRef.current < 420;
  }, []);

  const notifyOpen = useCallback(() => {
    openCountRef.current += 1;
  }, []);

  const notifyClose = useCallback(() => {
    openCountRef.current = Math.max(0, openCountRef.current - 1);
    lastClosedAtRef.current = Date.now();
  }, []);

  return (
    <TooltipGroupContext.Provider value={{ hasRecentOpen, notifyOpen, notifyClose }}>
      {children}
    </TooltipGroupContext.Provider>
  );
};

interface ToolbarTooltipProps {
  label: string;
  sublabel?: string;
  align?: 'center' | 'left' | 'right';
  disabled?: boolean;
  children: React.ReactNode;
}

export const ToolbarTooltip: React.FC<ToolbarTooltipProps> = ({
  label,
  sublabel,
  align = 'center',
  disabled = false,
  children
}) => {
  const group = useContext(TooltipGroupContext);
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const timerRef = useRef<number | null>(null);
  const isOpenRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const show = useCallback(
    (pointerType?: string) => {
      if (disabled || pointerType === 'touch') return;
      clearTimer();

      const shouldInstant = group ? group.hasRecentOpen() : false;
      if (shouldInstant) {
        if (!isOpenRef.current) {
          isOpenRef.current = true;
          group?.notifyOpen();
        }
        setInstant(true);
        setOpen(true);
        return;
      }

      timerRef.current = window.setTimeout(() => {
        if (!isOpenRef.current) {
          isOpenRef.current = true;
          group?.notifyOpen();
        }
        setInstant(false);
        setOpen(true);
      }, 220);
    },
    [clearTimer, disabled, group]
  );

  const hide = useCallback(() => {
    clearTimer();
    if (isOpenRef.current) {
      isOpenRef.current = false;
      group?.notifyClose();
    }
    setOpen(false);
  }, [clearTimer, group]);

  useEffect(() => {
    if (disabled && isOpenRef.current) {
      hide();
    }
  }, [disabled, hide]);

  useEffect(() => {
    return () => {
      clearTimer();
      if (isOpenRef.current) {
        isOpenRef.current = false;
        group?.notifyClose();
      }
    };
  }, [clearTimer, group]);

  const posClass =
    align === 'right'
      ? 'right-0 translate-x-0 origin-top-right'
      : align === 'left'
        ? 'left-0 translate-x-0 origin-top-left'
        : 'left-1/2 origin-top';

  const tooltipClass =
    align === 'center'
      ? 'saas-tooltip'
      : 'saas-popover';

  return (
    <div
      className="relative inline-flex"
      onPointerEnter={e => show(e.pointerType)}
      onPointerLeave={hide}
      onFocus={() => show('keyboard')}
      onBlur={hide}
      onClick={hide}
    >
      {children}
      {open && !disabled && (
        <div
          role="tooltip"
          data-instant={instant ? 'true' : undefined}
          className={`pointer-events-none absolute top-full mt-2 z-50 ${posClass} ${tooltipClass} px-2.5 py-1.5 rounded-lg bg-[#181820]/95 backdrop-blur-md border border-white/[0.12] shadow-xl shadow-black/60 whitespace-nowrap`}
        >
          <div className="text-[11px] font-medium text-zinc-100 leading-tight">{label}</div>
          {sublabel && (
            <div className="text-[10px] text-zinc-400 leading-tight mt-0.5">{sublabel}</div>
          )}
        </div>
      )}
    </div>
  );
};
