import { createClient } from '@supabase/supabase-js';
import { config, isSyncConfigured } from '../infra/config';

/** عميل Supabase بالمفتاح العام بس (خطة 7.1). مفيش service_role هنا أبداً. */
export const supabase = isSyncConfigured()
  ? createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null;
