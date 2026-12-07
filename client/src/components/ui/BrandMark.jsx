// Alchemy mark: equilateral triangle cut by 45° bands with 15° step ledges.
// Drawn in currentColor so it follows the theme. Source: public/brand/mark.svg.
const MARK_PATH =
  'M50.17 0L70.28 34.84L54.89 30.71L1.76 83.85Z' +
  'M57.11 39.01L75.54 43.94L85.14 60.58L69.75 56.45L30.08 96.12L0 96.12Z' +
  'M71.97 64.74L90.4 69.68L100 86.31L84.61 82.19L70.68 96.12L40.6 96.12Z'

export function BrandMark({ size = 20, title, className }) {
  return (
    <svg
      viewBox="0 0 100 96.12"
      width={size}
      height={Math.round(size * 0.9612 * 100) / 100}
      fill="currentColor"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : 'true'}
      focusable="false"
    >
      {title && <title>{title}</title>}
      <path d={MARK_PATH} />
    </svg>
  )
}
