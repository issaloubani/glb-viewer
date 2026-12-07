import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

type Scene = {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  viewport: HTMLElement;
  hemi: THREE.Light;
  key: THREE.Light;
  stage: THREE.Object3D;
  grid: THREE.Object3D;
  ground: THREE.Object3D;
  shadowLight: THREE.Light;
  invalidate: () => void;
  frame: () => void;
};

const LIGHTING = { studio: [1, false, false], soft: [0.55, true, false], dark: [0.12, false, true] } as const;
const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping } as const;
const NEUTRAL_GREY = '#767676';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true';

// Lighting, environment, background, tone mapping, ground shadow, auto-rotate pause, the settings popover and
// the R reset. Returns applySettings() for theme changes. Call it after main's toggle() handlers are bound:
// the Ground and Auto-rotate listeners here read the pressed state those set.
export function sceneControls(c: Scene): () => void {
  const lighting = $<HTMLSelectElement>('lighting');
  const background = $<HTMLSelectElement>('background');
  const tone = $<HTMLSelectElement>('tone');
  const bgColor = $<HTMLInputElement>('bg-color');
  const intensity = $<HTMLInputElement>('env-intensity');
  const rotation = $<HTMLInputElement>('env-rotation');
  const shadow = $<HTMLInputElement>('shadow');
  const rotateButton = $('rotate');
  const groundButton = $('ground');
  const button = $('scene');
  const panel = $('scene-panel');

  // A preset sets its defaults; the sliders adjust from there.
  function applyLighting() {
    const [env, soft, dark] = LIGHTING[lighting.value as keyof typeof LIGHTING];
    intensity.value = String(env);
    c.hemi.visible = soft;
    c.key.visible = dark;
    applyEnvironment();
  }

  function applyEnvironment() {
    c.scene.environmentIntensity = intensity.valueAsNumber;
    c.scene.environmentRotation.y = THREE.MathUtils.degToRad(rotation.valueAsNumber);
    $('env-intensity-value').textContent = intensity.valueAsNumber.toFixed(2);
    $('env-rotation-value').textContent = `${rotation.value}°`;
    c.invalidate();
  }

  function applySettings() {
    c.renderer.toneMapping = TONE[tone.value as keyof typeof TONE];
    const mode = background.value;
    c.viewport.classList.toggle('checker', mode === 'transparent');
    bgColor.hidden = mode !== 'custom';
    const theme = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#000';
    const color = mode === 'custom' ? bgColor.value : mode === 'neutral' ? NEUTRAL_GREY : theme;
    c.scene.background = mode === 'transparent' ? null : new THREE.Color(color);
    c.invalidate();
  }

  // The Ground button switches grid and shadow together; the Shadow checkbox only the shadow.
  function applyGround() {
    c.grid.visible = pressed(groundButton);
    c.ground.visible = c.shadowLight.visible = shadow.checked;
    c.stage.visible = c.grid.visible || shadow.checked;
    c.invalidate();
  }

  let hovering = false;
  let dragging = false;
  // The button's pressed state is the user's choice; hovering or dragging the view only pauses it.
  const applyRotate = () => (c.controls.autoRotate = pressed(rotateButton) && !hovering && !dragging);

  function reset() {
    lighting.value = 'studio';
    background.value = 'theme';
    tone.value = 'aces';
    rotation.value = '0';
    shadow.checked = true;
    groundButton.setAttribute('aria-pressed', 'true');
    rotateButton.setAttribute('aria-pressed', 'false');
    applyLighting();
    applySettings();
    applyGround();
    applyRotate();
    c.frame();
    // Other modules (display modes, overlays) listen for this window event and restore their own defaults.
    dispatchEvent(new Event('glbviewer:reset'));
  }

  function setOpen(open: boolean, refocus = false) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      place();
      intensity.focus();
    } else if (refocus) button.focus();
  }

  // Fixed below the button, kept inside the window (the toolbar wraps on narrow editors).
  function place() {
    const r = button.getBoundingClientRect();
    panel.style.top = `${r.bottom + 4}px`;
    panel.style.left = `${Math.max(8, Math.min(r.left, innerWidth - panel.offsetWidth - 8))}px`;
    panel.style.maxHeight = `${innerHeight - r.bottom - 12}px`;
  }

  lighting.addEventListener('change', applyLighting);
  tone.addEventListener('change', applySettings);
  background.addEventListener('change', () => {
    const custom = background.value === 'custom';
    // Start the picker from the colour on screen.
    if (custom && c.scene.background instanceof THREE.Color) bgColor.value = `#${c.scene.background.getHexString()}`;
    applySettings();
    if (custom) bgColor.click();
  });
  bgColor.addEventListener('input', applySettings);
  intensity.addEventListener('input', applyEnvironment);
  rotation.addEventListener('input', applyEnvironment);
  shadow.addEventListener('change', applyGround);
  groundButton.addEventListener('click', () => {
    shadow.checked = pressed(groundButton);
    applyGround();
  });

  rotateButton.addEventListener('click', applyRotate);
  c.viewport.addEventListener('pointerenter', () => {
    hovering = true;
    applyRotate();
  });
  c.viewport.addEventListener('pointerleave', () => {
    hovering = false;
    applyRotate();
  });
  c.controls.addEventListener('start', () => {
    dragging = true;
    applyRotate();
  });
  c.controls.addEventListener('end', () => {
    dragging = false;
    applyRotate();
  });

  button.addEventListener('click', () => setOpen(!!panel.hidden));
  $('scene-reset').addEventListener('click', reset);
  for (const el of [button, panel]) {
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || panel.hidden) return;
      e.stopPropagation(); // Esc closes only the popover, not tools listening on window
      setOpen(false, true);
    });
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target as Node;
      if (!panel.hidden && !panel.contains(t) && !button.contains(t)) setOpen(false);
    },
    true,
  );
  panel.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null;
    if (to && !panel.contains(to) && to !== button) setOpen(false);
  });
  addEventListener('resize', () => panel.hidden || place());

  addEventListener('keydown', (e) => {
    const formControl = e.target instanceof Element && e.target.closest('input, select, textarea');
    if (e.key.toLowerCase() === 'r' && !formControl && !e.ctrlKey && !e.metaKey && !e.altKey) reset();
  });

  applyLighting();
  applySettings();
  return applySettings;
}
