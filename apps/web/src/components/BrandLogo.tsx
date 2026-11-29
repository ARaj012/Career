import Image from 'next/image'
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/brand'

// The Snova logo (S roadmap, star, "nova" and tagline) exactly as designed; see public/brand.
// Both files are 788 x 320 px, cropped the same way; the navbar copy only leaves out the tagline,
// which would be too small to read at navbar size.
const RATIO = 788 / 320

/** The Snova logo at a given height in px (width follows the logo's shape). */
export default function BrandLogo({ height, tagline = true, priority = false, className = '' }: {
  height: number
  /** false: the same logo without the tagline line (used in the navbar) */
  tagline?: boolean
  priority?: boolean
  className?: string
}) {
  return (
    <Image
      src={tagline ? '/brand/snova-logo-320.webp' : '/brand/snova-logo-notagline-320.webp'}
      alt={tagline ? `${BRAND_NAME} — ${BRAND_TAGLINE}` : BRAND_NAME}
      width={Math.round(height * RATIO)}
      height={height}
      priority={priority}
      className={`select-none ${className}`}
    />
  )
}
