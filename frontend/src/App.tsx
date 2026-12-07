import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toast } from './components/Toast';
import { AssignScreen } from './screens/AssignScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LandingScreen } from './screens/LandingScreen';
import { PeopleScreen } from './screens/PeopleScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { ScanningScreen } from './screens/ScanningScreen';
import { SummaryScreen } from './screens/SummaryScreen';
import { useBillStore } from './store/useBillStore';

/** Screens after /scan need a bill in the store; without one, go to the app home (/start). */
function RequireBill({ children }: { children: ReactNode }) {
  const hasBill = useBillStore((s) => s.hasBill);
  return hasBill ? <>{children}</> : <Navigate to="/start" replace />;
}

/** Route change: fade in and slide 16px, 220ms ease-out. */
function Page({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

export default function App() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Page><LandingScreen /></Page>} />
          <Route path="/start" element={<Page><HomeScreen /></Page>} />
          <Route path="/scan" element={<Page><ScanningScreen /></Page>} />
          <Route path="/review" element={<RequireBill><Page><ReviewScreen /></Page></RequireBill>} />
          <Route path="/people" element={<RequireBill><Page><PeopleScreen /></Page></RequireBill>} />
          <Route path="/assign" element={<RequireBill><Page><AssignScreen /></Page></RequireBill>} />
          <Route path="/summary" element={<Page><SummaryScreen /></Page>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AnimatePresence>
      <Toast />
    </>
  );
}
