'use client'

let pending: Promise<Response> | undefined

export async function getSession() {
  pending ??= fetch('/api/auth/session', { cache: 'no-store' }).finally(() => { pending = undefined })
  return (await pending).clone()
}
