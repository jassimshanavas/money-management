import React, { Suspense, lazy, useEffect } from 'react';
import './v2.css';
import { AppProvider as FirebaseAppProvider } from '../context/AppContextFirebase';
import { useApp } from '../hooks/useAppContext';
import { usePath, navigate } from './router';
import { NavBar, Splash } from './ui/chrome';
import Welcome from './screens/Welcome';
import Home from './screens/Home';
import Add from './screens/Add';
import Menu from './screens/Menu';
import Notifications from './screens/Notifications';
import History from './screens/History';
import Wallets from './screens/Wallets';
import Statement from './screens/Statement';
import Trends from './screens/Trends';
import Loans from './screens/Loans';
import Categories from './screens/Categories';
import Budget from './screens/Budget';
import Goals from './screens/Goals';
import SmartBudget from './screens/SmartBudget';
import Insights from './screens/Insights';
import Forecast from './screens/Forecast';
import Recurring from './screens/Recurring';
import Shared from './screens/Shared';
import Scanner from './screens/Scanner';
import Tax from './screens/Tax';
import Reports from './screens/Reports';
import Profile from './screens/Profile';
import Settings from './screens/Settings';
import ManageCategories from './screens/ManageCategories';
import CategoryPace from './screens/CategoryPace';
import Payday from './screens/Payday';
import Tags from './screens/Tags';

// Sample data for local design work only: open http://localhost:5173/?mock in
// the dev server. Vite strips this branch from production builds.
const MockProvider = import.meta.env.DEV ? lazy(() => import('./dev/MockProvider')) : null;

// Screens rebuilt in the Spentro design.
const SCREENS = {
  '/': Home,
  '/menu': Menu,
  '/notifications': Notifications,
  '/history': History,
  '/wallets': Wallets,
  '/wallets/billing': Statement,
  '/trends': Trends,
  '/emi': Loans,
  '/categories': Categories,
  '/budget': Budget,
  '/budget/category': CategoryPace,
  '/goals': Goals,
  '/smart-budget': SmartBudget,
  '/insights': Insights,
  '/forecast': Forecast,
  '/payday': Payday,
  '/recurring': Recurring,
  '/tags': Tags,
  '/shared': Shared,
  '/scanner': Scanner,
  '/tax': Tax,
  '/reports': Reports,
  '/profile': Profile,
  '/settings': Settings,
  '/settings/categories': ManageCategories,
};

function useLightOnly() {
  // The redesign is light-themed. The shared data provider re-applies the
  // classic dark mode class from saved settings, so keep it off while here.
  useEffect(() => {
    const root = document.documentElement;
    const strip = () => root.classList.contains('dark') && root.classList.remove('dark');
    strip();
    const obs = new MutationObserver(strip);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    document.body.classList.add('sp-body');
    document.title = 'Spentro';
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp && !vp.content.includes('viewport-fit')) vp.content += ', viewport-fit=cover';
    return () => obs.disconnect();
  }, []);
}

function Shell() {
  const app = useApp();
  const { user, loading, dataLoading, transactions } = app;
  const path = usePath();

  const known = !!SCREENS[path] || path === '/add';
  useEffect(() => { if (!known) navigate('/', { replace: true }); }, [known]);


  if (loading) return <Splash />;
  if (!user) return <Welcome />;

  let cached = false;
  try { cached = !!localStorage.getItem('moneyTrackerData') && localStorage.getItem('currentUserId') === user.uid; } catch { /* storage blocked */ }
  if (dataLoading && !cached && !(transactions && transactions.length)) return <Splash />;

  if (path === '/add') return <div className="sp-app"><Add /></div>;

  const Screen = SCREENS[path];
  let screen;
  if (Screen) screen = <Screen />;
  else screen = <Home />;

  return (
    <div className="sp-app">
      <div className="sp-screen" key={path}>
        {screen}
        <div className="sp-dock"><NavBar /></div>
      </div>
    </div>
  );
}

export default function V2App() {
  useLightOnly();
  let mock = false;
  if (MockProvider) {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.has('mock')) sessionStorage.setItem('spentro-mock', '1');
      if (q.has('nomock')) sessionStorage.removeItem('spentro-mock');
      mock = sessionStorage.getItem('spentro-mock') === '1';
    } catch { mock = false; }
  }
  if (mock) {
    return (
      <Suspense fallback={<Splash />}>
        <MockProvider><Shell /></MockProvider>
      </Suspense>
    );
  }
  return (
    <FirebaseAppProvider>
      <Shell />
    </FirebaseAppProvider>
  );
}
