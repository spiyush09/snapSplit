import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useLayoutEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SiteHeader } from './components/SiteHeader';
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

function Page({ children, landing = false }: { children: ReactNode; landing?: boolean }) {
  const reduce = useReducedMotion();
  // Reset only after the outgoing page has faded away.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.12, ease: 'easeIn' } }}
      transition={{ duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      {!landing && <SiteHeader />}
      {/* Keep shared selection animations independent of the route exit. */}
      <AnimatePresence>{children}</AnimatePresence>
    </motion.div>
  );
}

export default function App() {
  const location = useLocation();

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Page landing><LandingScreen /></Page>} />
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
