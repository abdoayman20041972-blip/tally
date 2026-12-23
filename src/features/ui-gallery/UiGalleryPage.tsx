/**
 * معرض مكتبة الواجهة (بند 5). صفحة للمطورين بس: مفيش بيانات محل ومفيش قراءة
 * من القاعدة، وبتتعرض على 390px و1280px في الثيمين كإثبات بصري للمكوّنات
 * قبل ما الشاشات الحقيقية تتبني منها.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Dialog } from '../../ui/Dialog';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { Tile } from '../../ui/Tile';
import { WeightText } from '../../ui/WeightText';
import { showToast } from '../../ui/toast-store';
import { t } from '../../i18n/ar';
import { ReviewList } from '../review/ReviewList';
import { SAMPLE_REVIEW_ITEMS } from '../review/review-sample';

export function UiGalleryPage() {
  const [unit, setUnit] = useState<string | null>('kg');
  const [tile, setTile] = useState('kg');
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('uiGalleryTitle')}</h1>
        <p className="muted">{t('uiGalleryIntro')}</p>
        <p className="muted">{t('gallerySampleLine')}</p>
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryMoney')}</h2>
        <div className="row">
          <MoneyText piastres={125000} />
          <MoneyText piastres={9550} />
          <MoneyText piastres={0} />
          <MoneyText piastres={-1250} />
          <MoneyText piastres={123456789} strong />
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryWeight')}</h2>
        <div className="row">
          <WeightText grams={1250} />
          <WeightText grams={250} />
          <WeightText grams={0} />
          <WeightText grams={12500} strong />
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryTiles')}</h2>
        <div className="row">
          {[
            { key: 'kg', label: t('galleryTileKg'), hint: '100 ج' },
            { key: 'head', label: t('galleryTileHead'), hint: '250 ج' },
            { key: 'piece', label: t('galleryTilePiece'), hint: '75.50 ج' },
          ].map((option) => (
            <Tile
              key={option.key}
              label={option.label}
              hint={option.hint}
              selected={tile === option.key}
              onSelect={() => setTile(option.key)}
            />
          ))}
          <Tile label={t('galleryTileKg')} hint="—" disabled onSelect={() => setTile('kg')} />
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('gallerySelect')}</h2>
        <Select
          label={t('gallerySelectLabel')}
          value={unit}
          onChange={setUnit}
          options={[
            { value: 'kg', label: t('gallerySelectKg') },
            { value: 'head', label: t('gallerySelectHead') },
            { value: 'piece', label: t('gallerySelectPiece') },
          ]}
        />
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryOverlays')}</h2>
        <div className="row">
          <Button onClick={() => setSheet(true)}>{t('galleryShowSheet')}</Button>
          <Button variant="secondary" onClick={() => setDialog(true)}>
            {t('galleryShowDialog')}
          </Button>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryToast')}</h2>
        <div className="row">
          <Button onClick={() => showToast(t('galleryToastText'), { tone: 'success' })}>
            {t('galleryShowToast')}
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              showToast(t('galleryToastText'), {
                tone: 'warning',
                actionLabel: t('galleryUndo'),
                onAction: () => showToast(t('galleryUndo'), { tone: 'info' }),
              })
            }
          >
            {t('galleryShowToastAction')}
          </Button>
        </div>
        <div className="row">
          <Chip active onClick={() => showToast(t('galleryToastText'), { tone: 'danger' })}>
            {t('galleryToast')}
          </Chip>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryStates')}</h2>
        <Loading rows={2} />
        <ErrorState
          title={t('galleryErrorTitle')}
          hint={t('galleryErrorHint')}
          onRetry={() => showToast(t('permissionsRetry'), { tone: 'info' })}
          onCopy={() => showToast(t('errorCopied'), { tone: 'success' })}
        />
      </section>

      <section className="card">
        <h2 className="card__title">{t('galleryButtons')}</h2>
        <div className="row">
          <Button>{t('galleryConfirm')}</Button>
          <Button variant="secondary">{t('galleryCancel')}</Button>
          <Button variant="danger">{t('galleryCancel')}</Button>
          <Button variant="ghost">{t('galleryCancel')}</Button>
          <Button loading>{t('loading')}</Button>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('reviewTitle')}</h2>
        <p className="muted">{t('reviewIntro')}</p>
        <p className="review-counter">
          {t('reviewCount', { count: SAMPLE_REVIEW_ITEMS.length })}
        </p>
        <ReviewList
          items={SAMPLE_REVIEW_ITEMS}
          onApprove={() => showToast(t('reviewApproved'), { tone: 'success' })}
          onReject={() => showToast(t('reviewRejectTitle'), { tone: 'warning' })}
        />
        <p className="review-counter">{t('reviewCountZero')}</p>
        <ReviewList
          items={[]}
          onApprove={() => undefined}
          onReject={() => undefined}
        />
      </section>

      <Sheet
        open={sheet}
        title={t('galleryShowSheet')}
        onClose={() => setSheet(false)}
        footer={
          <>
            <Button onClick={() => setSheet(false)}>{t('galleryConfirm')}</Button>
            <Button variant="ghost" onClick={() => setSheet(false)}>
              {t('galleryCancel')}
            </Button>
          </>
        }
      >
        <p>{t('gallerySheetBody')}</p>
      </Sheet>

      <Dialog
        open={dialog}
        title={t('galleryShowDialog')}
        onClose={() => setDialog(false)}
        actions={
          <>
            <Button variant="danger" onClick={() => setDialog(false)}>
              {t('galleryConfirm')}
            </Button>
            <Button variant="ghost" onClick={() => setDialog(false)}>
              {t('galleryCancel')}
            </Button>
          </>
        }
      >
        <p>{t('galleryDialogBody')}</p>
      </Dialog>
    </div>
  );
}
