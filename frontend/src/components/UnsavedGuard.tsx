import { useBlocker } from 'react-router-dom'
import { useBeforeUnload } from '../lib/hooks'
import { SavePrompt } from './ui'

/**
 * Blocks in-app navigation while there is unsaved work and asks
 * "Do you want to save?" (Yes / No / Cancel). `isDirty` is read at navigation time.
 */
export function UnsavedGuard({ isDirty, dirtyHint, save, message }: {
  isDirty: () => boolean; dirtyHint: boolean; save: () => Promise<void>; message: string
}) {
  useBeforeUnload(dirtyHint)
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    isDirty() && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search)
  if (blocker.state !== 'blocked') return null
  return (
    <SavePrompt message={message}
      onYes={async () => { try { await save(); blocker.proceed() } catch { blocker.reset() } }}
      onNo={() => blocker.proceed()}
      onCancel={() => blocker.reset()} />
  )
}
