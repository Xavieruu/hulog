import type { MetadataRoute } from 'next'
import { tokens } from '../tokens'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Hulog',
    short_name: 'Hulog',
    start_url: '/',
    display: 'standalone',
    background_color: tokens.light.bg,
    theme_color: tokens.light.primary,
    icons: [{ src: '/hulog.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
