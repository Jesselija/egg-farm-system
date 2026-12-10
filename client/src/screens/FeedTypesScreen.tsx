import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { BottomSheet } from '../components/entry';
import { Icon } from '../components/Icon';
import { ManagerOnly, OnlineButton } from '../components/manage';
import {
  Badge,
  BigButton,
  Card,
  EmptyState,
  ErrorText,
  Skeleton,
  Switch,
  TextField,
} from '../components/ui';
import { saveFeedType } from '../data/manage';
import { db } from '../db/db';
import type { FeedType } from '../db/types';
import { t } from '../i18n';
import { errorText } from '../lib/errors';
import { showToast } from '../lib/toast';

const feedCodes = { ALREADY_EXISTS: 'feedTypes.nameTaken' };

/** Add or edit one feed type. A type no longer used is switched off, never deleted. */
function FeedTypeSheet({ feedType, onClose }: { feedType: FeedType | 'new'; onClose: () => void }) {
  const editing = feedType === 'new' ? null : feedType;
  const [name, setName] = useState(editing?.name ?? '');
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError(t('feedTypes.nameRequired'));
      return;
    }
    const changes = editing
      ? {
          ...(name.trim() !== editing.name ? { name: name.trim() } : {}),
          ...(isActive !== editing.isActive ? { isActive } : {}),
        }
      : { name: name.trim() };
    if (editing && Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveFeedType(changes, editing?.id);
      showToast(t('feedTypes.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught, feedCodes));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open onClose={onClose} title={editing ? t('feedTypes.edit') : t('feedTypes.new')}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <TextField
          label={t('feedTypes.name')}
          hint={t('feedTypes.nameHint')}
          value={name}
          onChange={setName}
          maxLength={60}
        />
        {editing && (
          <Switch
            label={t('feedTypes.inUse')}
            description={t('feedTypes.inUseHint')}
            checked={isActive}
            onChange={setIsActive}
          />
        )}
        <ErrorText>{error}</ErrorText>
        <OnlineButton type="submit" busy={busy}>
          {t('common.save')}
        </OnlineButton>
      </form>
    </BottomSheet>
  );
}

/** S-26 Feed types list with add and edit (owner, manager). */
export function FeedTypesScreen() {
  const feedTypes = useLiveQuery(
    async () =>
      (await db.feedTypes.toArray())
        .filter((type) => !type.deletedAt)
        .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name)),
    [],
  );
  const user = useCurrentUser();
  const tracking = useLiveQuery(
    async () => (await db.farms.get(user.farmId))?.feedTrackingEnabled,
    [user.farmId],
  );
  const [open, setOpen] = useState<FeedType | 'new' | null>(null);

  return (
    <ManagerOnly>
      <TopBar title={t('feedTypes.title')} back />
      <main className="flex flex-col gap-3 px-4 py-5">
        {tracking === false && (
          <p className="rounded-xl bg-sky-50 p-3 text-base text-sky-900">
            {t('feedTypes.trackingOff')}{' '}
            {user.role === 'OWNER' ? (
              <Link to="/settings" className="flex min-h-12 items-center font-semibold underline">
                {t('more.settings')}
              </Link>
            ) : (
              t('feedTypes.askOwner')
            )}
          </p>
        )}
        {!feedTypes ? (
          <Skeleton />
        ) : feedTypes.length === 0 ? (
          <EmptyState icon="feed" text={t('feedTypes.empty')} />
        ) : (
          feedTypes.map((type) => (
            <button key={type.id} type="button" onClick={() => setOpen(type)} className="text-left">
              <Card className={`flex items-center gap-3 ${type.isActive ? '' : 'opacity-60'}`}>
                <p className="flex-1 text-lg font-semibold">{type.name}</p>
                {!type.isActive && <Badge>{t('feedTypes.notInUse')}</Badge>}
                <Icon name="chevron" className="text-slate-500" />
              </Card>
            </button>
          ))
        )}
        <BigButton tone="secondary" icon="plus" onClick={() => setOpen('new')}>
          {t('feedTypes.add')}
        </BigButton>
      </main>
      {open && (
        <FeedTypeSheet
          key={open === 'new' ? 'new' : open.id}
          feedType={open}
          onClose={() => setOpen(null)}
        />
      )}
    </ManagerOnly>
  );
}
