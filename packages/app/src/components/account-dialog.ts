import { html, LitElement, nothing } from 'lit';
import { browserStorage } from '../state/browser-storage.ts';
import { changePassword, signInAddress, signOut } from '../sync/account-session.ts';
import type { ServerSync } from '../sync/server-sync.ts';
import type { UiContext } from './context.ts';

/**
 * Fork (Ryland): the account the app is signed in to. It says whether everything is saved to the server,
 * and lets the user sync now, change their password or sign out.
 */
export class AccountDialog extends LitElement {
  static override properties = {
    open: { attribute: false },
    username: { attribute: false },
    sync: { attribute: false },
    context: { attribute: false },
    passwordMessage: { state: true },
    confirmSignOut: { state: true },
    busy: { state: true },
  };

  declare open: boolean;
  declare username: string;
  declare sync: ServerSync;
  declare context: UiContext;
  /** What the last password change said, and whether it worked. */
  declare passwordMessage: { text: string; ok: boolean } | undefined;
  /** Signing out was asked with changes still unsent: the user must confirm. */
  declare confirmSignOut: boolean;
  declare busy: boolean;
  private unsubscribe: (() => void) | undefined;

  constructor() {
    super();
    this.open = false;
    this.passwordMessage = undefined;
    this.confirmSignOut = false;
    this.busy = false;
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override disconnectedCallback(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    if (changed.has('sync')) {
      this.unsubscribe?.();
      this.unsubscribe = this.sync?.subscribe(() => this.requestUpdate());
    }
  }

  protected override updated(): void {
    const dialog = this.querySelector('dialog');
    if (this.open && !dialog?.open) dialog?.showModal();
    if (!this.open && dialog?.open) dialog.close();
  }

  protected override render() {
    const { t } = this.context;
    return html`
      <dialog class="account-dialog" aria-labelledby="account-heading" @close=${this.closed}>
        <h2 id="account-heading">${t('account.title')}</h2>
        <p>${t('account.signedInAs', { username: this.username })}</p>
        <p class=${this.sync.status === 'signedOut' || this.sync.status === 'failed' ? 'warning' : 'note'}>${this.statusText()}</p>
        ${this.sync.status === 'signedOut'
          ? html`<p><a class="button" href=${signInAddress(location)}>${t('account.signIn')}</a></p>`
          : html`<p><button type="button" ?disabled=${this.sync.status === 'syncing'} @click=${() => void this.sync.sync()}>${t('account.syncNow')}</button></p>`}

        <details>
          <summary>${t('account.changePassword')}</summary>
          <form class="account-password" @submit=${this.submitPassword}>
            <label>${t('account.currentPassword')}<input name="current" type="password" autocomplete="current-password" required /></label>
            <label>${t('account.newPassword')}<input name="next" type="password" autocomplete="new-password" minlength="10" required /></label>
            <label>${t('account.repeatPassword')}<input name="repeat" type="password" autocomplete="new-password" minlength="10" required /></label>
            ${this.passwordMessage ? html`<p class=${this.passwordMessage.ok ? 'note' : 'warning'} role="status">${this.passwordMessage.text}</p>` : nothing}
            <button type="submit" ?disabled=${this.busy}>${t('account.changePassword')}</button>
          </form>
        </details>

        <p class="note">${t('account.removedHere')}</p>
        ${this.confirmSignOut
          ? html`<p class="warning">${t('account.signOutPending', { count: String(this.sync.pending) })}</p>
              <p><button type="button" class="danger" ?disabled=${this.busy} @click=${() => void this.signOutNow()}>${t('account.signOutAnyway')}</button></p>`
          : html`<p><button type="button" ?disabled=${this.busy} @click=${() => void this.askSignOut()}>${t('account.signOut')}</button></p>`}
        <form method="dialog"><button>${t('app.close')}</button></form>
      </dialog>
    `;
  }

  private statusText(): string {
    const { t } = this.context;
    const { status, pending, lastSynced } = this.sync;
    if (status === 'syncing') return t('account.syncing');
    if (status === 'offline') return t('account.offline');
    if (status === 'signedOut') return t('account.signedOut');
    if (status === 'failed') return t('account.failed');
    if (pending > 0) return t('account.pending', { count: String(pending) });
    const time = lastSynced ? lastSynced.toLocaleTimeString(this.context.language, { hour: '2-digit', minute: '2-digit' }) : t('account.never');
    return t('account.synced', { time });
  }

  private readonly submitPassword = async (event: SubmitEvent) => {
    event.preventDefault();
    const { t } = this.context;
    const form = event.target as HTMLFormElement;
    const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value;
    if (value('next') !== value('repeat')) {
      this.passwordMessage = { text: t('account.passwordsDiffer'), ok: false };
      return;
    }
    this.busy = true;
    const outcome = await changePassword((url, init) => fetch(url, init), value('current'), value('next'));
    this.busy = false;
    const messages = {
      changed: 'account.passwordChanged',
      wrong: 'account.passwordWrong',
      tooShort: 'account.passwordShort',
      tooLong: 'account.passwordLong',
      throttled: 'account.passwordThrottled',
      failed: 'account.passwordFailed',
    } as const;
    this.passwordMessage = { text: t(messages[outcome]), ok: outcome === 'changed' };
    if (outcome === 'changed') form.reset();
  };

  /** Sends what waits first; asks before losing anything that still can't be sent. */
  private async askSignOut(): Promise<void> {
    this.busy = true;
    await this.sync.sync();
    this.busy = false;
    if (this.sync.pending > 0) {
      this.confirmSignOut = true;
      return;
    }
    await this.signOutNow();
  }

  private async signOutNow(): Promise<void> {
    this.busy = true;
    await signOut(browserStorage(), this.username, (url, init) => fetch(url, init));
    location.replace('./login');
  }

  private readonly closed = () => {
    this.confirmSignOut = false;
    this.passwordMessage = undefined;
    this.dispatchEvent(new Event('close'));
  };
}

customElements.define('gl-account-dialog', AccountDialog);
