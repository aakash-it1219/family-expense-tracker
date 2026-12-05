import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    // iOS fills transparent areas with black; give the touch icon a solid background
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#0f766e' } },
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#0f766e' } },
  },
  images: ['public/logo.svg'],
})
