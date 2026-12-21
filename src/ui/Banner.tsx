import type { ReactNode } from 'react';
import { Button } from './Button';

export type BannerTone = 'info' | 'warning' | 'danger' | 'success';

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  children: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

/** تنبيه أعلى/أسفل الشاشة (خطة 10.3). */
export function Banner({
  tone = 'info',
  title,
  children,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
}: BannerProps) {
  return (
    <div className={`banner banner--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <div className="banner__body">
        {title ? <strong className="banner__title">{title}</strong> : null}
        <span>{children}</span>
      </div>
      {actionLabel || secondaryLabel ? (
        <div className="banner__actions">
          {actionLabel ? (
            <Button variant="secondary" onClick={onAction}>
              {actionLabel}
            </Button>
          ) : null}
          {secondaryLabel ? (
            <Button variant="ghost" onClick={onSecondary}>
              {secondaryLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
