import type { Prompt } from '../core/contracts';
import type { Game } from './game';

const POOL: Prompt[] = Array.from({ length: 5 }, () => ({ verb: 'move', label: '' }));

/** What the player can do right now. At most five, most useful first. */
export function buildPrompts(g: Game, out: Prompt[]) {
  out.length = 0;
  const add = (verb: Prompt['verb'], label: string, hold = false, progress?: number, disabled = false) => {
    if (out.length >= 5) return;
    const p = POOL[out.length]; p.verb = verb; p.label = label; p.hold = hold; p.progress = progress; p.disabled = disabled; out.push(p);
  };
  const photo = () => { if (g.canPhoto()) add('photo', 'Take photo', true, g.photoHold); };
  if (g.phase === 'decorate') {
    const d = g.decorator;
    if (d.hovered !== null) add('remove', 'Take it off');
    if (d.def) { add('primary', 'Stick it on', false, undefined, !d.hit); add('rotate', 'Turn it'); if (g.bagKinds() > 1) add('next', 'Next thing'); }
    add('back', 'Done'); add('look', 'Look around'); return;
  }
  if (g.phase !== 'build') return;
  const pl = g.player, { sim } = g, T = pl.targets, ball = pl.heldBall ?? (T.ball === null ? null : sim.balls.get(T.ball) ?? null);
  switch (pl.state) {
    case 'roll':
      add('move', 'Steer'); add('lift', 'Lift', false, undefined, !!ball && sim.liftInfo(ball.id, pl.stamina).kind === 'impossible'); add('run', 'Push hard', true); return;
    case 'lift': add('lift', pl.lift?.kind === 'strain' ? 'Heave!' : 'Lift', true, pl.liftP); return;
    case 'carry':
      if (pl.near && pl.preview) {
        const p = pl.preview;
        add('primary', p.valid ? 'Set it on top' : p.reason === 'tooHigh' ? 'Too high' : p.reason === 'tooBig' ? 'Too big' : 'Get closer', false, undefined, !p.valid);
        add('look', 'Aim');
      }
      add('lift', 'Put down'); return;
    case 'ramp': add('primary', 'Push it up', true, pl.ramp.progress); add('lift', 'Never mind'); return;
    case 'pat': add('pat', 'Pat', true, ball?.packing ?? 0); return;
    case 'pack': case 'scoop':
      if (T.joint >= 0) add('scoop', 'Pack joint', true, sim.stacks.get(T.stack!)?.joints[T.joint]?.collar ?? 0);
      return;
    case 'shave': add('shave', 'Shave', true); return;
    case 'slip': case 'place': case 'start': return;
  }
  const thing = g.pickups.nearLabel(sim.player.pos);
  if (thing) add('primary', thing);
  if (!ball) {
    if (!thing) add('primary', 'Roll a snowball', true);
    if (pl.handful <= 0) add('scoop', 'Scoop snow');
    if (sim.balls.size === 0) add('run', 'Run', true);
    photo(); return;
  }
  const lone = pl.isLone(ball), top = pl.isTop(ball), lift = sim.liftInfo(ball.id, pl.stamina), no = lift.kind === 'impossible';
  if (lone && !thing) add('primary', 'Push', true);
  if (no && pl.rampPair()) add('ramp', 'Ramp it up');
  if (T.joint >= 0) add('scoop', pl.handful > 0 ? 'Pack joint' : 'Snow for joint', true);
  add('pat', 'Pat', true);
  if (lone) add('lift', no ? 'Too heavy' : 'Lift', lift.kind === 'strain', undefined, no);
  if (lone && no) add('shave', 'Shave', true);
  if (g.bagCount() > 0 && !lone) add('bag', 'Dress up');
  if (top || lone) add('flatten', 'Flatten top');
  photo();
}
