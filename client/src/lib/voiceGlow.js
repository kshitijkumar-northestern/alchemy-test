// voice-glow's band (the line of light along the glow's top edge) ignores colorVariant,
// shipping violet/pink on light and RGB fringes on dark. These greys come from its own
// mono palette so the voice glow stays monochrome like the rest of the UI.
export const MONO_BAND = {
  light: { core: 'rgb(60, 60, 60)', above: 'rgb(110, 110, 110)', mid: 'rgb(90, 90, 90)', below: 'rgb(125, 125, 125)' },
  dark: { core: 'rgb(255, 255, 255)', above: 'rgb(190, 190, 190)', mid: 'rgb(215, 215, 215)', below: 'rgb(170, 170, 170)' },
}
