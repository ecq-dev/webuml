import { TidyButton } from './TidyButton'
import type { HeaderToolsProps } from './types'

// Header bar control of an open diagram whose boxes can be put in order (use case and deployment diagrams).
export function TidyHeader({ apiRef }: HeaderToolsProps) {
  return <TidyButton apiRef={apiRef} />
}
