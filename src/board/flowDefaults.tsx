import { Background, ConnectionMode, Controls, type Viewport } from '@xyflow/react'
import type { MutableRefObject } from 'react'
import { flowColorMode } from '../theme'
import { GRID } from './useBoard'

// What every board's React Flow has the same: how lines are drawn and boxes dragged, the grid, the zoom range, the look.
export const FLOW_DEFAULTS = {
  connectionMode: ConnectionMode.Loose,
  connectionRadius: 40,
  nodeDragThreshold: 4,
  nodeClickDistance: 8,
  zoomOnDoubleClick: false,
  snapToGrid: true,
  snapGrid: [GRID, GRID] as [number, number],
  minZoom: 0.2,
  maxZoom: 2,
  // Read once at load: changing the theme setting reloads the page.
  colorMode: flowColorMode(),
  proOptions: { hideAttribution: true },
}

// Coming back to a diagram shows the view as it was left; only a diagram never shown fits its content.
export const viewportProps = (viewports: MutableRefObject<Record<string, Viewport>>, id: string) =>
  viewports.current[id] ? { defaultViewport: viewports.current[id] } : { fitView: true, fitViewOptions: { padding: 0.3, maxZoom: 1 } }

// The dotted grid and the zoom buttons.
export function FlowBackdrop() {
  return (
    <>
      <Background gap={24} size={1.4} />
      <Controls showInteractive={false} />
    </>
  )
}
