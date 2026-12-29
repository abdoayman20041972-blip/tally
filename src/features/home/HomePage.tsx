/**
 * الرئيسية (29 ديسمبر): لوحة أرقام بدل صفحة حالة البناء.
 *
 * اللي اتشال من هنا: جملة «دي نسخة المرحلة 2»، جدول الباليت والتباين، لوحة
 * إعداد البيئة، قايمة قبول المرحلة 0، وكارت التثبيت — الأولين اتنقلوا لشاشة
 * «عن النسخة» (للمالك)، والتثبيت بقى نص إرشادي هناك، وقايمة القبول اتشالت
 * لأن المرحلة 0 عدّت خلاص.
 *
 * وكمان (29 ديسمبر) المظهر وحجم الخط اتنقلوا لكارت في الإعدادات
 * (`settings/AppearanceCard`) — الرئيسية بقت لوحة الأرقام بس.
 */
import { useEffect, useState } from 'react';
import type { Role } from '../../domain/permissions';
import { PinPrompt } from '../pin/PinPrompt';
import { usePermissions } from '../permissions/usePermissions';
import { HomeDashboard } from './HomeDashboard';
import { loadHomeStats, type HomeStats } from './home-data';

export interface HomePageProps {
  /** المعرض البصري بيحقن محمّل بديل من غير قاعدة. */
  loadStats?: () => Promise<HomeStats | null>;
  /** المعرض بيحقن الدور عشان يرسم اللوحتين. */
  role?: Role | null;
}

export function HomePage({ loadStats = loadHomeStats, role }: HomePageProps = {}) {
  const permissions = usePermissions();
  const effectiveRole = role ?? permissions.role;
  const [stats, setStats] = useState<HomeStats | null>(null);

  useEffect(() => {
    let alive = true;
    void loadStats().then((loaded) => {
      if (alive) setStats(loaded);
    });
    return () => {
      alive = false;
    };
  }, [loadStats]);

  return (
    <div className="page">
      <HomeDashboard role={effectiveRole} stats={stats} />

      <PinPrompt />
    </div>
  );
}
