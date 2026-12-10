import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { useCurrentUser } from '../auth/session';
import { TopBar } from '../components/AppShell';
import { BottomSheet, ChipGroup } from '../components/entry';
import { Icon } from '../components/Icon';
import { ManagerOnly, OnlineButton } from '../components/manage';
import { PinReveal, TemporaryPinField, temporaryPinError } from '../components/pin';
import {
  Badge,
  BigButton,
  Card,
  EmptyState,
  ErrorText,
  Skeleton,
  TextField,
} from '../components/ui';
import {
  canManage,
  createUser,
  resetPin,
  updateUser,
  useFarmUsers,
  type FarmUser,
} from '../data/users';
import { t } from '../i18n';
import { errorText } from '../lib/errors';
import { formatDateTime } from '../lib/format';
import { showToast } from '../lib/toast';
import { formatPhoneInput, normalizeUgPhone } from '../lib/validation';

const roleTone = { OWNER: 'green', MANAGER: 'sky', WORKER: 'slate' } as const;
const phoneCodes = { ALREADY_EXISTS: 'users.phoneTaken' };

/** "0772 123 456" from "+256772123456". */
function localPhone(phone: string): string {
  return formatPhoneInput(phone.replace(/^\+256/, '0'));
}

/** Shown when the list cannot load: no internet, or the server could not be reached. */
function Unavailable({ online, error }: { online: boolean; error: unknown }) {
  return <EmptyState icon="offline" text={online ? errorText(error) : t('users.needsInternet')} />;
}

/** S-23 Users list (owner, manager). */
export function UsersScreen() {
  const navigate = useNavigate();
  const { users, error, online } = useFarmUsers();
  return (
    <ManagerOnly>
      <TopBar title={t('users.title')} back />
      <main className="flex flex-col gap-3 px-4 py-5">
        {!users ? (
          error || !online ? (
            <Unavailable online={online} error={error} />
          ) : (
            <Skeleton />
          )
        ) : (
          users.map((user) => (
            <Link key={user.id} to={`/users/${user.id}`}>
              <Card className={`flex items-center gap-3 ${user.isActive ? '' : 'opacity-60'}`}>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                    {user.fullName}
                    <Badge tone={roleTone[user.role]}>{t(`role.${user.role}`)}</Badge>
                    {!user.isActive && <Badge tone="red">{t('users.inactive')}</Badge>}
                  </p>
                  <p className="text-base text-slate-600">
                    {user.lastSyncedAt
                      ? t('users.lastSynced', { when: formatDateTime(user.lastSyncedAt) })
                      : t('users.neverSynced')}
                  </p>
                </div>
                <Icon name="chevron" className="text-slate-500" />
              </Card>
            </Link>
          ))
        )}
        <BigButton
          tone="secondary"
          icon="plus"
          onClick={() => navigate('/users/new')}
          disabled={!online}
        >
          {online ? t('users.add') : t('common.needsInternet')}
        </BigButton>
      </main>
    </ManagerOnly>
  );
}

/** After saving: the PIN, big, to tell the person. */
function PinDone({ name, pin, onDone }: { name: string; pin: string; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-lg">{t('users.tellPin', { name })}</p>
      <PinReveal pin={pin} />
      <p className="text-base text-slate-600">{t('users.firstLoginNote')}</p>
      <BigButton icon="check" onClick={onDone}>
        {t('common.done')}
      </BigButton>
    </div>
  );
}

/** S-24 Add a user: name, phone, role, temporary PIN. Needs internet. */
export function AddUserScreen() {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  // Managers can only add workers (FR-1.4).
  const [role, setRole] = useState<'MANAGER' | 'WORKER' | null>(
    me.role === 'OWNER' ? null : 'WORKER',
  );
  const [pin, setPin] = useState('');
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeUgPhone(phone);
    const found = {
      fullName: fullName.trim().length >= 2 ? null : t('users.nameShort'),
      phone: normalized ? null : t('validation.phone'),
      role: role ? null : t('validation.required'),
      pin: temporaryPinError(pin),
    };
    setErrors(found);
    setFormError(null);
    if (Object.values(found).some(Boolean) || !normalized || !role) return;
    setBusy(true);
    try {
      await createUser({ fullName: fullName.trim(), phone: normalized, role, temporaryPin: pin });
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ALREADY_EXISTS') {
        setErrors({ phone: t('users.phoneTaken') });
      } else {
        setFormError(errorText(error, phoneCodes));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ManagerOnly>
      <TopBar title={t('users.newTitle')} back />
      <main className="px-4 py-5">
        {saved ? (
          <PinDone
            name={fullName.trim()}
            pin={pin}
            onDone={() => navigate('/users', { replace: true })}
          />
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <TextField
              label={t('users.fullName')}
              value={fullName}
              onChange={setFullName}
              error={errors.fullName}
              autoComplete="off"
              maxLength={120}
            />
            <TextField
              label={t('users.phone')}
              value={phone}
              onChange={(value) => setPhone(formatPhoneInput(value))}
              error={errors.phone}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="0772 123 456"
            />
            {me.role === 'OWNER' ? (
              <ChipGroup
                label={t('users.role')}
                options={[
                  { value: 'WORKER', label: t('role.WORKER') },
                  { value: 'MANAGER', label: t('role.MANAGER') },
                ]}
                value={role}
                onChange={setRole}
                error={errors.role}
              />
            ) : (
              <p className="text-base text-slate-700">{t('users.addsWorker')}</p>
            )}
            <TemporaryPinField value={pin} onChange={setPin} error={errors.pin} />
            <ErrorText>{formError}</ErrorText>
            <OnlineButton type="submit" busy={busy}>
              {t('users.save')}
            </OnlineButton>
          </form>
        )}
      </main>
    </ManagerOnly>
  );
}

/** Reset a forgotten PIN: choose or generate a new temporary one, then show it. */
function ResetPinSheet({ user, onClose }: { user: FarmUser; onClose: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function save() {
    const problem = temporaryPinError(pin);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await resetPin(user.id, pin);
      setDone(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open onClose={onClose} title={t('users.resetTitle', { name: user.fullName })}>
      {done ? (
        <PinDone name={user.fullName} pin={pin} onDone={onClose} />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-base text-slate-700">{t('users.resetBody')}</p>
          <TemporaryPinField value={pin} onChange={setPin} error={error} />
          <OnlineButton busy={busy} onClick={() => void save()}>
            {t('users.resetPin')}
          </OnlineButton>
        </div>
      )}
    </BottomSheet>
  );
}

/** Change name and (owner only) role. */
function EditUserSheet({
  user,
  canChangeRole,
  onClose,
  onSaved,
}: {
  user: FarmUser;
  canChangeRole: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [role, setRole] = useState<'MANAGER' | 'WORKER'>(
    user.role === 'MANAGER' ? 'MANAGER' : 'WORKER',
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (fullName.trim().length < 2) {
      setError(t('users.nameShort'));
      return;
    }
    const changes = {
      ...(fullName.trim() !== user.fullName ? { fullName: fullName.trim() } : {}),
      ...(canChangeRole && role !== user.role ? { role } : {}),
    };
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    try {
      await updateUser(user.id, changes);
      showToast(t('users.saved'));
      onSaved();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open onClose={onClose} title={t('users.editTitle')}>
      <div className="flex flex-col gap-4">
        <TextField
          label={t('users.fullName')}
          value={fullName}
          onChange={setFullName}
          maxLength={120}
        />
        {canChangeRole && (
          <ChipGroup
            label={t('users.role')}
            options={[
              { value: 'WORKER', label: t('role.WORKER') },
              { value: 'MANAGER', label: t('role.MANAGER') },
            ]}
            value={role}
            onChange={(value) => value && setRole(value)}
          />
        )}
        <ErrorText>{error}</ErrorText>
        <OnlineButton busy={busy} onClick={() => void save()}>
          {t('common.save')}
        </OnlineButton>
      </div>
    </BottomSheet>
  );
}

/** Deactivate (they can no longer log in; their records stay) or reactivate. */
function ActiveSheet({
  user,
  onClose,
  onSaved,
}: {
  user: FarmUser;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deactivating = user.isActive;

  async function save() {
    setBusy(true);
    try {
      await updateUser(user.id, { isActive: !user.isActive });
      showToast(deactivating ? t('users.deactivated') : t('users.reactivated'));
      onSaved();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={
        deactivating
          ? t('users.deactivateTitle', { name: user.fullName })
          : t('users.reactivateTitle', { name: user.fullName })
      }
    >
      <p className="mb-4 text-base text-slate-700">
        {deactivating ? t('users.deactivateBody') : t('users.reactivateBody')}
      </p>
      <ErrorText>{error}</ErrorText>
      <div className="grid grid-cols-2 gap-3">
        <BigButton tone="secondary" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </BigButton>
        <OnlineButton
          tone={deactivating ? 'danger' : 'primary'}
          busy={busy}
          onClick={() => void save()}
        >
          {deactivating ? t('users.deactivate') : t('users.reactivate')}
        </OnlineButton>
      </div>
    </BottomSheet>
  );
}

/** S-24 One user: details, Edit, Reset PIN, Deactivate. */
export function UserDetailScreen() {
  const { id } = useParams();
  const me = useCurrentUser();
  const { users, error, online, reload } = useFarmUsers();
  const [sheet, setSheet] = useState<'edit' | 'pin' | 'active' | null>(null);
  const user = users?.find((u) => u.id === id);

  let content;
  if (!users) {
    content = error || !online ? <Unavailable online={online} error={error} /> : <Skeleton />;
  } else if (!user) {
    content = <EmptyState icon="user" text={t('users.notFound')} />;
  } else {
    const manageable = canManage(me, user);
    content = (
      <div className="flex flex-col gap-4">
        <Card>
          <p className="flex flex-wrap items-center gap-2 text-xl font-bold">
            {user.fullName}
            <Badge tone={roleTone[user.role]}>{t(`role.${user.role}`)}</Badge>
          </p>
          <dl className="mt-3 space-y-2 text-base">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">{t('users.phone')}</dt>
              <dd className="tabular font-semibold">{localPhone(user.phone)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">{t('users.status')}</dt>
              <dd className="font-semibold">
                {user.isActive ? t('users.active') : t('users.inactive')}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-600">{t('users.lastSyncedLabel')}</dt>
              <dd className="font-semibold">
                {user.lastSyncedAt ? formatDateTime(user.lastSyncedAt) : t('users.never')}
              </dd>
            </div>
          </dl>
          {user.mustChangePin && user.isActive && (
            <p className="mt-3 text-base text-amber-900">{t('users.waitingFirstLogin')}</p>
          )}
        </Card>
        {manageable ? (
          <div className="flex flex-col gap-3">
            <BigButton tone="secondary" onClick={() => setSheet('edit')}>
              {t('users.edit')}
            </BigButton>
            {user.isActive && (
              <BigButton tone="secondary" icon="key" onClick={() => setSheet('pin')}>
                {t('users.resetPin')}
              </BigButton>
            )}
            <BigButton
              tone={user.isActive ? 'danger' : 'secondary'}
              onClick={() => setSheet('active')}
            >
              {user.isActive ? t('users.deactivate') : t('users.reactivate')}
            </BigButton>
          </div>
        ) : (
          <p className="text-base text-slate-600">
            {user.id === me.id ? t('users.isYou') : t('users.cannotManage')}
          </p>
        )}
      </div>
    );
  }

  const done = () => {
    setSheet(null);
    void reload();
  };

  return (
    <ManagerOnly>
      <TopBar title={user?.fullName ?? t('users.title')} back />
      <main className="px-4 py-5">{content}</main>
      {user && sheet === 'edit' && (
        <EditUserSheet
          user={user}
          canChangeRole={me.role === 'OWNER'}
          onClose={() => setSheet(null)}
          onSaved={done}
        />
      )}
      {user && sheet === 'pin' && <ResetPinSheet user={user} onClose={done} />}
      {user && sheet === 'active' && (
        <ActiveSheet user={user} onClose={() => setSheet(null)} onSaved={done} />
      )}
    </ManagerOnly>
  );
}
