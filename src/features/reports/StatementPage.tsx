/** مسار /reports/statement — كشف الحساب: أي عضو نشط (بند 6). */
import { ScreenGate } from '../permissions/ScreenGate';
import { StatementSheet } from './StatementSheet';
import { reportsSource } from './reports-source';

export function StatementPage() {
  return (
    <ScreenGate>
      <StatementSheet source={reportsSource} />
    </ScreenGate>
  );
}
