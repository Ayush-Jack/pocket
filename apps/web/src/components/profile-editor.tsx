'use client'

import { useRef, useState, useTransition } from 'react'
import {
  resetProfileAvatarAction,
  saveProfileNameAction,
  setProfileEmojiAction,
  uploadProfilePhotoAction,
} from '@/app/actions'
import { ProfileAvatar } from '@/components/profile-avatar'
import type { Profile } from '@/lib/drive-api'

const MAX_NAME = 40
const MAX_PHOTO_BYTES = 5 * 1024 * 1024

export const AVATAR_EMOJIS = [
  '😀', '😎', '🥳', '🤓', '😇', '🤠', '🥰', '😺',
  '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐧', '🦄',
  '🐙', '🦋', '🌸', '🌻', '🌈', '⭐', '🔥', '⚡',
  '🍕', '🍩', '☕', '🎧', '🎮', '📷', '🚀', '💎',
]

export function ProfileEditor({ initial }: { initial: Profile }) {
  const [profile, setProfile] = useState(initial)
  const [name, setName] = useState(initial.displayName ?? initial.telegramName)
  const [customEmoji, setCustomEmoji] = useState('')
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const fileRef = useRef<HTMLInputElement>(null)

  function run(action: () => Promise<{ ok: boolean; message: string; profile?: Profile }>) {
    startTransition(async () => {
      const result = await action()
      if (result.profile) setProfile(result.profile)
      setNotice({ ok: result.ok, text: result.message })
    })
  }

  const trimmed = name.trim()
  const nameChanged = trimmed !== (profile.displayName ?? profile.telegramName)

  return (
    <div className="flex flex-col gap-4">
      <article data-rise="" className="clay flex flex-col items-center gap-3 px-4 py-6 sm:px-6">
        <span key={`${profile.avatar}-${profile.avatarVersion}`} className="avatar-pop">
          <ProfileAvatar profile={profile} className="h-28 w-28 text-4xl" />
        </span>
        <p className="font-[family-name:var(--font-display)] text-2xl font-medium">{profile.name}</p>
        {profile.displayName ? <p className="text-sm text-[var(--muted)]">Telegram name: {profile.telegramName}</p> : null}
      </article>

      <form
        data-rise=""
        className="clay flex flex-col gap-3 px-4 py-4 sm:px-6 sm:py-5"
        onSubmit={(event) => {
          event.preventDefault()
          run(() => saveProfileNameAction(trimmed || null))
        }}
      >
        <label htmlFor="profile-name" className="font-semibold">
          Display name
        </label>
        <input
          id="profile-name"
          value={name}
          maxLength={MAX_NAME}
          autoComplete="nickname"
          onChange={(event) => setName(event.target.value)}
          className="clay-well-sm px-4 py-3 text-base outline-none"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending || !trimmed || !nameChanged} className="clay-pill bg-[var(--accent)] px-4 py-2.5 text-sm disabled:opacity-50">
            Save name
          </button>
          {profile.displayName ? (
            <button
              type="button"
              disabled={pending}
              className="clay-pill bg-[var(--clay)] px-4 py-2.5 text-sm disabled:opacity-50"
              onClick={() => {
                setName(profile.telegramName)
                run(() => saveProfileNameAction(null))
              }}
            >
              Use Telegram name
            </button>
          ) : null}
          <span className="ml-auto text-xs text-[var(--muted)]">
            {[...trimmed].length}/{MAX_NAME}
          </span>
        </div>
      </form>

      <section data-rise="" className="clay flex flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5" aria-labelledby="avatar-heading">
        <h2 id="avatar-heading" className="font-semibold">
          Avatar
        </h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={pending}
            className="clay-pill bg-[var(--mint)] px-4 py-2.5 text-sm disabled:opacity-50"
            onClick={() => fileRef.current?.click()}
          >
            Upload photo
          </button>
          <button
            type="button"
            disabled={pending || profile.avatar === 'initials'}
            className="clay-pill bg-[var(--peach)] px-4 py-2.5 text-sm disabled:opacity-50"
            onClick={() => run(resetProfileAvatarAction)}
          >
            Use initials
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              if (file.size > MAX_PHOTO_BYTES) {
                setNotice({ ok: false, text: 'Use a photo under 5 MB.' })
                return
              }
              const form = new FormData()
              form.set('photo', file)
              run(() => uploadProfilePhotoAction(form))
            }}
          />
        </div>
        <p className="text-sm text-[var(--muted)]">Photos are cropped to a square and shrunk to 256 px.</p>

        <div>
          <p className="mb-2 text-sm text-[var(--muted)]">Or pick an emoji</p>
          <div className="clay-well-sm grid grid-cols-8 gap-1 p-2" role="listbox" aria-label="Emoji avatars">
            {AVATAR_EMOJIS.map((emoji) => {
              const selected = profile.avatar === 'emoji' && profile.avatarEmoji === emoji
              return (
                <button
                  key={emoji}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={pending}
                  onClick={() => run(() => setProfileEmojiAction(emoji))}
                  className={`flex aspect-square items-center justify-center rounded-2xl text-2xl transition-transform hover:scale-110 ${selected ? 'bg-[var(--accent)]' : ''}`}
                >
                  {emoji}
                </button>
              )
            })}
          </div>
        </div>
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            const emoji = customEmoji.trim()
            if (emoji) run(() => setProfileEmojiAction(emoji))
          }}
        >
          <label htmlFor="custom-emoji" className="text-sm text-[var(--muted)]">
            Any other emoji
          </label>
          <input
            id="custom-emoji"
            value={customEmoji}
            maxLength={16}
            placeholder="🙂"
            onChange={(event) => setCustomEmoji(event.target.value)}
            className="clay-well-sm w-20 px-3 py-2 text-center text-xl outline-none"
          />
          <button type="submit" disabled={pending || !customEmoji.trim()} className="clay-pill bg-[var(--lilac)] px-4 py-2 text-sm disabled:opacity-50">
            Use emoji
          </button>
        </form>
      </section>

      <p role="status" aria-live="polite" className={`min-h-6 w-fit text-sm ${notice?.ok === false && !pending ? 'rounded-2xl bg-[var(--peach)] px-3 py-2' : 'text-[var(--muted)]'}`}>
        {pending ? 'Saving…' : notice?.text ?? ''}
      </p>
    </div>
  )
}
