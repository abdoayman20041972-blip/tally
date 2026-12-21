/**
 * قاعدة الجهاز (خطة 7.1): SQLite بـ vfs: 'auto'، وهي المصدر اللي التطبيق بيقرأ ويكتب فيه.
 * الملف ده هو المكان الوحيد اللي بيعمل instantiate للـ PowerSyncDatabase.
 */
import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema } from './schema';

let instance: PowerSyncDatabase | null = null;

export function getDb(): PowerSyncDatabase {
  if (!instance) {
    instance = new PowerSyncDatabase({
      schema: AppSchema,
      database: {
        dbFilename: 'tally.db',
        vfs: 'auto',
      },
    });
  }
  return instance;
}
