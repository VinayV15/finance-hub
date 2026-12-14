/** Shared chart styling, so every chart reads as one system (colors come from the tokens in index.css). */
export const AXIS = { tick: { fill: 'var(--axis)', fontSize: 12 }, axisLine: false, tickLine: false } as const
export const GRID = { vertical: false, stroke: 'var(--grid)' } as const
