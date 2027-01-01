/**
 * صف عنوان الشاشة الموحّد (بند 10): زر الرجوع أول خانة، وبعده العنوان، وبعده
 * أزرار الشاشة لو فيها.
 *
 * الزر عرضه ثابت (`--tap-min`)، فالعنوان ما بيتزحلقش لما يطول أو يقصر،
 * والرسائل بتظهر تحت الصف مش جواه — يعني الزر ثابت في نفس المكان في كل
 * الشاشات وفي كل الحالات.
 *
 * الرجوع بياخده من `backTargetFor(pathname)`، فالشاشات ما بتحتاجش تعرف أبوها
 * بنفسها؛ ولو الشاشة فيها تفاصيل جوه نفسها (فاتورة مفتوحة) بتمرّر `onBack`.
 */
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { backTargetFor } from '../app/back-target';
import { BackButton } from './BackButton';

export interface PageHeadProps {
  title: string;
  /** رجوع جوه الشاشة نفسها بدل التنقّل بين المسارات. */
  onBack?: () => void;
  /** مسار رجوع صريح، أو `null` لشاشة من غير رجوع. سيبه فاضي ياخده من المسار. */
  back?: string | null;
  /** أزرار أو عدّاد في آخر الصف. */
  children?: ReactNode;
}

export function PageHead({ title, onBack, back, children }: PageHeadProps) {
  const { pathname } = useLocation();
  const target = back === undefined ? backTargetFor(pathname) : back;

  return (
    <header className="page-head">
      {onBack ? <BackButton onBack={onBack} /> : target ? <BackButton fallback={target} /> : null}
      <h1 className="page-head__title">{title}</h1>
      {children ? <div className="page-head__actions">{children}</div> : null}
    </header>
  );
}
