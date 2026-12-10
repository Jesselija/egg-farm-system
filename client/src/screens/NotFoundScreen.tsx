import { useNavigate } from 'react-router';
import { Icon } from '../components/Icon';
import { BigButton } from '../components/ui';
import { t } from '../i18n';

export function NotFoundScreen() {
  const navigate = useNavigate();
  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center gap-5 px-4">
      <Icon name="info" className="h-12 w-12 text-slate-500" />
      <h1 className="text-center text-2xl font-bold">{t('notFound.title')}</h1>
      <BigButton icon="home" onClick={() => navigate('/', { replace: true })}>
        {t('notFound.home')}
      </BigButton>
    </main>
  );
}
