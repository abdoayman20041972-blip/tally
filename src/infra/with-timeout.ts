/**
 * مهلة قصوى لأي وعد في الشل: الفشل والمهلة بيوصلوا للنداء كخطأ، مش انتظار
 * مفتوح. من غيرها فحص واحد معلّق بيسيب الشاشة على «بنتأكد» للأبد.
 */
export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}_timeout`)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(`${label}_failed`));
      },
    );
  });
}
