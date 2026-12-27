/** Ramp plank, laid where the sim says its foot and lip are. */
import type { RenderApi, SimApi, WorldView } from '@/core/contracts';
import type { BallView } from './ballView';

export class PlankView {
  constructor(private r: RenderApi, private world: WorldView) { world.plank.visible = false; }
  update(sim: SimApi, views: Map<number, BallView>) {
    const pl = this.world.plank; let on = false;
    for (const v of views.values()) if (v.ball.state === 'ramp') on = true;
    pl.visible = on; if (!on) return;
    if (!pl.parent) this.r.scene.add(pl);
    const { from, to } = sim.driveRamp(0, 0);              // dt 0 only reports where the plank lies
    pl.position.set(from.x, from.y + 0.01, from.z); pl.lookAt(to.x, to.y, to.z);
  }
}
