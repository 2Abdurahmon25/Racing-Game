import * as THREE from 'three';

export interface DevTuningHooks {
  cameraFov: number;
  fogDensityScale: number;
  bloomIntensity: number;
  sunElevation: number;
  onChange: (patch: {
    cameraFov?: number;
    fogDensityScale?: number;
    bloomIntensity?: number;
    sunElevation?: number;
  }) => void;
}

export interface DevToolsHandle {
  update: () => void;
  dispose: () => void;
}

/**
 * Attaches dev-only stats-gl FPS/CPU/GPU panel and lil-gui live tuner.
 * Completely tree-shaken in production builds (gated behind import.meta.env.DEV).
 */
export async function attachDevTools(
  container: HTMLElement,
  renderer: THREE.WebGLRenderer,
  hooks: DevTuningHooks,
): Promise<DevToolsHandle> {
  if (!import.meta.env.DEV) {
    return { update: () => {}, dispose: () => {} };
  }

  let disposed = false;
  let statsInstance: {
    dom?: HTMLElement;
    init?: (gl: WebGLRenderingContext | WebGL2RenderingContext) => void;
    update: () => void;
  } | null = null;
  let guiInstance: { destroy: () => void } | null = null;

  try {
    const [{ default: Stats }, { default: GUI }] = await Promise.all([
      import('stats-gl'),
      import('lil-gui'),
    ]);
    if (disposed) return { update: () => {}, dispose: () => {} };

    const stats = new Stats({ trackGPU: false, trackHz: false, minimal: true });
    stats.init?.(renderer.getContext());
    if (stats.dom) {
      stats.dom.style.position = 'fixed';
      stats.dom.style.bottom = '12px';
      stats.dom.style.left = '210px';
      stats.dom.style.top = 'auto';
      stats.dom.style.zIndex = '40';
      stats.dom.style.opacity = '0.88';
      stats.dom.style.display = 'none'; // Toggleable via lil-gui
      container.appendChild(stats.dom);
    }
    statsInstance = stats;

    const gui = new GUI({ title: 'Salmon Drift Dev' });
    gui.domElement.style.position = 'fixed';
    gui.domElement.style.top = 'auto';
    gui.domElement.style.right = 'auto';
    gui.domElement.style.bottom = '10px';
    gui.domElement.style.left = '206px';
    gui.domElement.style.zIndex = '45';
    gui.close();
    const state = {
      showStatsGl: false,
      cameraFov: hooks.cameraFov,
      fogDensityScale: hooks.fogDensityScale,
      bloomIntensity: hooks.bloomIntensity,
      sunElevation: hooks.sunElevation,
    };
    gui.add(state, 'showStatsGl').name('stats-gl panel').onChange((v: boolean) => {
      if (statsInstance?.dom) statsInstance.dom.style.display = v ? 'block' : 'none';
    });
    gui.add(state, 'cameraFov', 52, 88, 1).name('Camera FOV').onChange((v: number) => {
      hooks.onChange({ cameraFov: v });
    });
    gui.add(state, 'fogDensityScale', 0, 2, 0.05).name('Fog Scale').onChange((v: number) => {
      hooks.onChange({ fogDensityScale: v });
    });
    gui.add(state, 'bloomIntensity', 0, 1.5, 0.02).name('Bloom').onChange((v: number) => {
      hooks.onChange({ bloomIntensity: v });
    });
    gui.add(state, 'sunElevation', 0.1, 0.9, 0.02).name('Sun Elev').onChange((v: number) => {
      hooks.onChange({ sunElevation: v });
    });
    guiInstance = gui;
  } catch {
    // Dev tooling is strictly optional
  }

  return {
    update: () => {
      if (!disposed) statsInstance?.update();
    },
    dispose: () => {
      disposed = true;
      if (statsInstance?.dom?.parentNode === container) {
        container.removeChild(statsInstance.dom);
      }
      guiInstance?.destroy();
    },
  };
}
