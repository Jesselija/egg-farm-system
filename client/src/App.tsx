import { Navigate, Outlet, RouterProvider, createBrowserRouter, useLocation } from 'react-router';
import { redirectFor } from './auth/redirect';
import { useSession } from './auth/session';
import { AppShell, PlainShell, ToastHost, UpdatePrompt } from './components/AppShell';
import { Icon } from './components/Icon';
import { t } from './i18n';
import { ChangePinScreen } from './screens/ChangePinScreen';
import { ConflictReviewScreen, ConflictsScreen } from './screens/ConflictsScreen';
import { CorrectRecordScreen } from './screens/CorrectRecordScreen';
import { FarmSettingsScreen } from './screens/FarmSettingsScreen';
import { FeedTypesScreen } from './screens/FeedTypesScreen';
import { FlockDetailScreen } from './screens/FlockDetailScreen';
import { FlockFormScreen } from './screens/FlockFormScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { HousesScreen } from './screens/HousesScreen';
import { RecordDetailScreen } from './screens/RecordDetailScreen';
import { AddUserScreen, UserDetailScreen, UsersScreen } from './screens/UsersScreen';
import { EggEntryScreen } from './screens/EggEntryScreen';
import { FeedEntryScreen } from './screens/FeedEntryScreen';
import { HealthEntryScreen } from './screens/HealthEntryScreen';
import { MortalityEntryScreen } from './screens/MortalityEntryScreen';
import { FlocksScreen } from './screens/FlocksScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { MoreScreen } from './screens/MoreScreen';
import { NotFoundScreen } from './screens/NotFoundScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { SetupScreen } from './screens/SetupScreen';
import { SyncScreen } from './screens/SyncScreen';

/** S-01 Start: shown for a moment while the phone's data opens. */
function StartScreen() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-green-700 text-amber-50">
      <Icon name="egg" className="h-14 w-14" />
      <p className="text-xl font-semibold">{t('app.name')}</p>
      <p className="text-base opacity-80">{t('app.loading')}</p>
    </main>
  );
}

/** Decides which screens can be seen before and after login. */
function Gate() {
  const state = useSession();
  const { pathname } = useLocation();
  if (state.status === 'loading') return <StartScreen />;
  const target = redirectFor(state, pathname);
  if (target) return <Navigate to={target} replace />;
  return (
    <>
      <Outlet />
      <ToastHost />
      <UpdatePrompt />
    </>
  );
}

const router = createBrowserRouter([
  {
    element: <Gate />,
    children: [
      {
        element: <PlainShell />,
        children: [
          { path: '/setup', element: <SetupScreen /> },
          { path: '/login', element: <LoginScreen /> },
          { path: '/change-pin', element: <ChangePinScreen /> },
        ],
      },
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <HomeScreen /> },
          { path: '/flocks', element: <FlocksScreen /> },
          { path: '/more', element: <MoreScreen /> },
          { path: '/sync', element: <SyncScreen /> },
          { path: '/profile', element: <ProfileScreen /> },
          { path: '/record/eggs', element: <EggEntryScreen /> },
          { path: '/record/deaths', element: <MortalityEntryScreen /> },
          { path: '/record/health', element: <HealthEntryScreen /> },
          { path: '/record/feed', element: <FeedEntryScreen /> },
          { path: '/flocks/new', element: <FlockFormScreen /> },
          { path: '/flocks/:id', element: <FlockDetailScreen /> },
          { path: '/flocks/:id/edit', element: <FlockFormScreen /> },
          { path: '/houses', element: <HousesScreen /> },
          { path: '/history', element: <HistoryScreen /> },
          { path: '/records/:entity/:id', element: <RecordDetailScreen /> },
          { path: '/records/:entity/:id/correct', element: <CorrectRecordScreen /> },
          { path: '/conflicts', element: <ConflictsScreen /> },
          { path: '/conflicts/:id', element: <ConflictReviewScreen /> },
          { path: '/users', element: <UsersScreen /> },
          { path: '/users/new', element: <AddUserScreen /> },
          { path: '/users/:id', element: <UserDetailScreen /> },
          { path: '/feed-types', element: <FeedTypesScreen /> },
          { path: '/settings', element: <FarmSettingsScreen /> },
        ],
      },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
