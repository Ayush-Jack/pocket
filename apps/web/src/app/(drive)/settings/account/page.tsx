import { LogoutButton } from '@/components/logout-button'
import { PageRise } from '@/components/page-rise'
import { getAccount } from '@/lib/drive-api'

export default async function AccountSettingsPage() {
  const account = await getAccount()
  if (!account.ok || !account.data) {
    return (
      <p className="clay px-6 py-5 text-lg" role="alert">
        {account.message ?? 'The account could not be loaded.'}
      </p>
    )
  }

  return (
    <PageRise>
      <div className="flex flex-col gap-4">
        <h2 data-rise="" className="font-[family-name:var(--font-display)] text-2xl font-medium">Account & storage</h2>
        <p data-rise="" className="text-[var(--muted)]">This browser is connected to the account already signed in on this computer.</p>
        <article data-rise="" className="clay px-4 py-4 sm:px-6 sm:py-5">
          <p className="text-sm text-[var(--muted)]">Telegram user</p>
          <p className="mt-1 break-all font-[family-name:var(--font-mono)] text-lg sm:text-xl">{account.data.telegramUserId}</p>
        </article>
        <article data-rise="" className="clay px-4 py-4 sm:px-6 sm:py-5">
          <p className="text-sm text-[var(--muted)]">Folder</p>
          <p className="mt-1 break-words font-[family-name:var(--font-display)] text-lg sm:text-xl">{account.data.folderName}</p>
          <p className="mt-2 text-sm text-[var(--muted)]">Files are stored in your Telegram Saved Messages.</p>
        </article>
        <div data-rise="">
          <LogoutButton />
        </div>
      </div>
    </PageRise>
  )
}
