import { Route, Routes } from 'react-router-dom';
import { HomePage } from './features/home/HomePage';
import { PocPage } from './features/poc/PocPage';
import { LogsPage } from './features/logs/LogsPage';
import { NotFoundPage } from './features/home/NotFoundPage';

/** مسارات المرحلة 0 بس. شاشات البيع والدخول في المراحل اللي بعدها. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/poc" element={<PocPage />} />
      <Route path="/logs" element={<LogsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
