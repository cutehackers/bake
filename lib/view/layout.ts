// spec 2026-12-16-pane-activity D1: the pane's size classes. A picture is drawn at its own pixel width and never grows
// with the pane; a wide pane gets two columns instead. Pure. A column is about 8 px.

export type SizeClass = 'narrow' | 'regular' | 'wide'

export interface PaneLayout {
  cls: SizeClass
  // The width the stage picture is drawn at, in CSS px.
  imageWidth: number
  // Two columns: the card and the stages on the left, Activity and Files on the right.
  columns: boolean
}

const PX_PER_COLUMN = 8
export const NARROW_PX = 360
export const WIDE_PX = 960
export const IMAGE_MAX = 520
export const COLUMN_IMAGE = 480

export function paneLayout(bodyColumns: number | undefined): PaneLayout {
  const px = (bodyColumns ?? 40) * PX_PER_COLUMN
  if (px >= WIDE_PX) return { cls: 'wide', imageWidth: COLUMN_IMAGE, columns: true }
  if (px >= NARROW_PX) return { cls: 'regular', imageWidth: Math.min(IMAGE_MAX, px), columns: false }
  return { cls: 'narrow', imageWidth: Math.max(260, px), columns: false }
}
