import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { BdmProvider } from './context/BdmContext.tsx';
import { ToastProvider } from './components/motion/MotionPrimitives.tsx';
import { Layout } from './components/Layout.tsx';
import { BdmDashboardPage } from './pages/BdmDashboardPage.tsx';
import { VisitWorkflowPage } from './pages/VisitWorkflowPage.tsx';
import { OutletsPage } from './pages/OutletsPage.tsx';
import { OutletDetailPage } from './pages/OutletDetailPage.tsx';
import { VisitsLogPage } from './pages/VisitsLogPage.tsx';
import { ActionItemsPage } from './pages/ActionItemsPage.tsx';
import { ManagementDashboardPage } from './pages/ManagementDashboardPage.tsx';
import { DataQualityPage } from './pages/DataQualityPage.tsx';
import { ChecklistTemplatesPage } from './pages/ChecklistTemplatesPage.tsx';

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <BrowserRouter>
          <BdmProvider>
            <Layout>
              <Routes>
                <Route path="/" element={<BdmDashboardPage />} />
                <Route path="/visit/new" element={<VisitWorkflowPage />} />
                <Route path="/visit/:visitId" element={<VisitWorkflowPage />} />
                <Route path="/outlets" element={<OutletsPage />} />
                <Route path="/outlets/:code" element={<OutletDetailPage />} />
                <Route path="/visits" element={<VisitsLogPage />} />
                <Route path="/actions" element={<ActionItemsPage />} />
                <Route path="/management" element={<ManagementDashboardPage />} />
                <Route path="/data-quality" element={<DataQualityPage />} />
                <Route path="/checklists" element={<ChecklistTemplatesPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </BdmProvider>
        </BrowserRouter>
      </ToastProvider>
    </MotionConfig>
  );
}
