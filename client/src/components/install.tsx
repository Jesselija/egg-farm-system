import { useState } from 'react';
import { t } from '../i18n';
import {
  canInstall,
  dismissInstallCard,
  promptInstall,
  showInstallCard,
  useInstall,
} from '../lib/install';
import { BottomSheet } from './entry';
import { Icon } from './Icon';
import { BigButton, Card } from './ui';

/** iPhone steps: Share ⬆ → "Add to Home Screen", with the two icons drawn large. */
export function IosInstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const step = 'flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-3 text-base';
  const picture =
    'flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-green-100 text-green-800';
  return (
    <BottomSheet open={open} onClose={onClose} title={t('install.iosTitle')}>
      <ol className="flex flex-col gap-3">
        <li className={step}>
          <span className={picture}>
            <Icon name="share" className="h-8 w-8" />
          </span>
          <span>{t('install.iosStep1')}</span>
        </li>
        <li className={step}>
          <span className={picture}>
            <Icon name="addSquare" className="h-8 w-8" />
          </span>
          <span>{t('install.iosStep2')}</span>
        </li>
        <li className={step}>
          <span className={picture}>
            <Icon name="egg" className="h-8 w-8" />
          </span>
          <span>{t('install.iosStep3')}</span>
        </li>
      </ol>
      <div className="mt-4">
        <BigButton tone="secondary" onClick={onClose}>
          {t('common.done')}
        </BigButton>
      </div>
    </BottomSheet>
  );
}

/** Starts installing: Chrome's dialog on Android, the steps on iPhone. */
export function useStartInstall() {
  const state = useInstall();
  const [iosOpen, setIosOpen] = useState(false);
  const start = () => {
    if (state.canPrompt) void promptInstall();
    else if (state.ios) setIosOpen(true);
  };
  const sheet = <IosInstallSheet open={iosOpen} onClose={() => setIosOpen(false)} />;
  return { available: canInstall(state), start, sheet };
}

/** S-29 The "Install on your phone" card on Home. */
export function InstallCard() {
  const state = useInstall();
  const { start, sheet } = useStartInstall();
  if (!showInstallCard(state)) return sheet;
  return (
    <>
      <Card className="flex flex-col gap-3 border-green-200 bg-green-50">
        <div className="flex items-start gap-3">
          <Icon name="download" className="mt-0.5 h-6 w-6 text-green-800" />
          <p className="flex-1 text-base font-medium text-green-950">{t('install.cardText')}</p>
          <button
            type="button"
            aria-label={t('install.notNow')}
            onClick={dismissInstallCard}
            className="-m-2 flex h-11 w-11 items-center justify-center rounded-full text-green-900 active:bg-green-100"
          >
            <Icon name="cross" />
          </button>
        </div>
        <BigButton icon="download" onClick={start}>
          {state.canPrompt ? t('install.install') : t('install.howTo')}
        </BigButton>
      </Card>
      {sheet}
    </>
  );
}
