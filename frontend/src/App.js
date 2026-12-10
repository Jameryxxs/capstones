import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import MobileBottomNav from './components/MobileBottomNav';
import { getUserRole } from './api';

// Pages
import Landing from './pages/Landing';
import Dashboard from './pages/Dashboard';
import LiveMonitoring from './pages/LiveMonitoring';
import Prices from './pages/Prices';
import Retailers from './pages/Retailers';
import Supply from './pages/Supply';
import SupplyRecords from './pages/SupplyRecords';
import Reports from './pages/Reports';
import Analytics from './pages/Analytics';
import Settings from './pages/Settings';
import DataEntry from './pages/DataEntry';
import BulletinManagement from './pages/BulletinManagement';
import MarketMap from './pages/MarketMap';
import MyProducts from './pages/MyProducts';
import Login from './pages/Login';
import Register from './pages/Register';
import Applications from './pages/Applications';
import StaffManagement from './pages/StaffManagement';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const token = localStorage.getItem('access_token');
  const role = getUserRole();

  if (!token || !role) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

const Layout = ({ children }) => {
  const location = useLocation();
  const isAuthPage = ['/', '/login', '/register'].includes(location.pathname);
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 1024);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 1024);
  const [isPhone, setIsPhone] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 1024;
      setIsMobile(mobile);
      setIsPhone(window.innerWidth <= 768);
      if (!mobile) setSidebarOpen(true);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close sidebar on navigation if on mobile
  useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location.pathname, isMobile]);

  const toggleSidebar = () => setSidebarOpen(!sidebarOpen);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-main)' }}>
      <Navbar onToggleSidebar={toggleSidebar} isMobile={isMobile} isAuthPage={isAuthPage} />
      <div style={{ display: 'flex' }}>
        {!isAuthPage && (
          <Sidebar 
            isOpen={sidebarOpen} 
            onClose={() => setSidebarOpen(false)} 
            isMobile={isMobile} 
          />
        )}
        <main 
          style={{ 
            flex: 1, 
            padding: location.pathname === '/'
              ? '60px 0 0'
              : (isPhone ? '70px 12px calc(86px + env(safe-area-inset-bottom))' : (isMobile ? '72px 18px 36px' : '80px 36px 40px')), 
            marginLeft: (isAuthPage || isMobile) ? 0 : (sidebarOpen ? '240px' : '70px'),
            transition: 'margin 0.3s ease',
            width: '100%',
            maxWidth: '100%',
            minWidth: 0,
            boxSizing: 'border-box',
            overflowX: 'hidden'
          }}
        >
          {children}
        </main>
      </div>
      {isPhone && !isAuthPage && (
        <MobileBottomNav onOpenMenu={toggleSidebar} />
      )}
    </div>
  );
};

function App() {
  return (
    <Router>
      <Layout>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/monitoring" element={<LiveMonitoring />} />
          <Route path="/market-map" element={<MarketMap />} />
          <Route path="/prices" element={<Prices />} />
          <Route path="/supply-records" element={<SupplyRecords />} />
          <Route path="/retailers" element={<Retailers />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Role-Protected Routes */}
          <Route
            path="/my-stall"
            element={
              <ProtectedRoute allowedRoles={['retailer', 'supplier', 'admin', 'staff']}>
                <MyProducts />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-products"
            element={
              <ProtectedRoute allowedRoles={['retailer', 'supplier', 'admin', 'staff']}>
                <MyProducts />
              </ProtectedRoute>
            }
          />
          <Route
            path="/supply"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff']}>
                <Supply />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff', 'retailer', 'supplier']}>
                <Reports />
              </ProtectedRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff']}>
                <Analytics />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff', 'retailer', 'supplier']}>
                <Settings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/data-entry"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff']}>
                <DataEntry />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bulletin-management"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff']}>
                <BulletinManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/applications"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <Applications />
              </ProtectedRoute>
            }
          />
          <Route
            path="/staff-management"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <StaffManagement />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </Router>
  );
}

export default App;
