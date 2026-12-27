/**
 * شاشات المرحلة 7ب في المعرض البصري: أخطاء الأجهزة وكارت آخر نسخة.
 *
 * المكوّنات دي هي نفسها اللي في التطبيق (`ClientErrorsScreen` و`BackupCardView`)،
 * وبتاخد الحالة جاهزة بدل ما تقرا من السيرفر — عشان اللقطات وفحص axe يشتغلوا
 * من غير جلسة ولا قاعدة.
 */
import { ClientErrorsScreen } from '../features/logs/ClientErrorsScreen';
import { BackupCardView } from '../features/settings/LastBackupCard';
import type { BackupCardState } from '../domain/backup-card';
import { t } from '../i18n/ar';
import type { ClientErrorRow } from '../data/repos/client-errors';
import type { ClientErrorsView } from '../features/logs/ClientErrorsScreen';

const noop = () => undefined;

const demoRows: ClientErrorRow[] = [
  {
    id: 'e1',
    device_code: 'POC-4A1B',
    area: 'sale',
    message: 'فشل حفظ الفاتورة: [number] — timeout',
    stack: 'Error: timeout\n  at submit (sale-ops.ts:120)',
    at: '2026-12-27T09:12:00Z',
    created_at: '2026-12-27T09:12:03Z',
    read_at: null,
  },
  {
    id: 'e2',
    device_code: 'POC-4A1B',
    area: 'sync',
    message: 'انقطاع الاتصال أثناء رفع [number] عملية',
    stack: '',
    at: '2026-12-26T18:40:00Z',
    created_at: '2026-12-26T18:40:02Z',
    read_at: '2026-12-27T08:00:00Z',
  },
  {
    id: 'e3',
    device_code: 'POC-77C2',
    area: 'customers',
    message: 'كشف حساب طويل: [email]',
    stack: '',
    at: '2026-12-25T11:05:00Z',
    created_at: '2026-12-25T11:05:01Z',
    read_at: null,
  },
];

/** `mode=offline` بيرسم حالة «مش معروف دلوقتي»، و`mode=empty` الحالة الفاضية. */
export function ClientErrorsDemo({ mode }: { mode: string }) {
  const state: ClientErrorsView =
    mode === 'offline'
      ? ({ kind: 'offline' } as const)
      : mode === 'empty'
        ? ({ kind: 'ok', rows: [] } as const)
        : ({ kind: 'ok', rows: demoRows } as const);
  return (
    <ClientErrorsScreen
      state={state}
      busy={false}
      notice={mode === 'notice' ? t('ceMarkedRead', { count: 2 }) : null}
      onRefresh={noop}
      onMarkRead={noop}
      onDeleteRead={noop}
    />
  );
}

/** كارت آخر نسخة بالحالات التلاتة: نجحت / فشلت / مش معروفة. */
export function BackupCardDemo({ mode }: { mode: string }) {
  const state: BackupCardState =
    mode === 'failed'
      ? ({
          kind: 'failed',
          at: '2026-12-27T02:00:00Z',
          error: 'upload failed: 403 from releases API',
        } as const)
      : mode === 'unknown'
        ? ({ kind: 'unknown' } as const)
        : ({
            kind: 'success',
            at: '2026-12-27T02:00:00Z',
            releaseTag: 'tally-20261227T020000Z-4c1a9b2-9f8e7d6c5b4a',
          } as const);
  return (
    <div className="page">
      <BackupCardView state={state} />
    </div>
  );
}
