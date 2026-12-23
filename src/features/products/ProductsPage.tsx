/** مسار /products — الحارس (مالك بس) والشاشة (بند 6). */
import { ScreenGate } from '../permissions/ScreenGate';
import { ProductsScreen } from './ProductsScreen';
import { productsSource } from './products-source';

export function ProductsPage() {
  return (
    <ScreenGate ownerOnly>
      <ProductsScreen source={productsSource} />
    </ScreenGate>
  );
}
