/**
 * شاشة أخطاء الكاشيرين عند المالك (خطة المرحلة 7، بند 6).
 *
 * المالك بس (المسار محروس بـ`RequireOwner`، والسياسة على السيرفر بتحرس القراءة
 * كمان). بتقرا استعلام مباشر — مفيش جدول محلي ولا استريم — فبلا نت بتقول
 * «مش معروف دلوقتي» بدل ما تعرض قايمة قديمة كأنها حالية.
 *
 * الرسم نفسه في `ClientErrorsScreen` عشان المعرض البصري يرسم نفس المكوّن.
 */
import { useCallback, useEffect, useState } from 'react';
import { t } from '../../i18n/ar';
import {
  deleteReadClientErrors,
  listClientErrors,
  markClientErrorsRead,
} from '../../data/repos/client-errors';
import { ClientErrorsScreen, type ClientErrorsView } from './ClientErrorsScreen';

export function ClientErrorsPage() {
  const [state, setState] = useState<ClientErrorsView>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    const result = await listClientErrors();
    if (result.status === 'ok') setState({ kind: 'ok', rows: result.rows });
    else setState({ kind: result.status });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function markAllRead() {
    if (state.kind !== 'ok') return;
    const unread = state.rows.filter((row) => !row.read_at).map((row) => row.id);
    if (unread.length === 0) return;
    setBusy(true);
    const updated = await markClientErrorsRead(unread);
    setBusy(false);
    if (updated === null) {
      setNotice(t('ceActionFailed'));
      return;
    }
    setNotice(t('ceMarkedRead', { count: updated }));
    await load();
  }

  async function removeRead() {
    setBusy(true);
    const removed = await deleteReadClientErrors();
    setBusy(false);
    if (removed === null) {
      setNotice(t('ceActionFailed'));
      return;
    }
    setNotice(t('ceDeleted', { count: removed }));
    await load();
  }

  return (
    <ClientErrorsScreen
      state={state}
      busy={busy}
      notice={notice}
      onRefresh={() => void load()}
      onMarkRead={() => void markAllRead()}
      onDeleteRead={() => void removeRead()}
    />
  );
}
