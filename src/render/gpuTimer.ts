import type * as THREE from 'three';

interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
export function createGpuTimer(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let ext: TimerExt | null = null, active: WebGLQuery | null = null, ms = NaN;
  const pending: WebGLQuery[] = [], samples: number[] = [];
  return {
    get ms() { return ms; },
    enable() { ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null; },
    begin() {
      if (!ext || pending.length > 6) return;
      active = gl.createQuery(); if (active) gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
    },
    end() {
      if (!ext) return;
      if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(active); active = null; }
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = pending.shift()!;
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          samples.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); if (samples.length > 60) samples.shift();
          ms = [...samples].sort((a, b) => a - b)[samples.length >> 1];
        }
        gl.deleteQuery(q);
      }
    },
  };
}
