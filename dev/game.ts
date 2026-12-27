/** The real game, dropped straight into a situation.
 *  ?phase=build|decorate|photo|survival|results &day=0..2 &hour=13 &demo=good|sloppy|huge &dress=11 */
import '../src/main';

const q = new URLSearchParams(location.search);
type Hooks = { state: string; setHour(h: number): void; buildDemo(k: string): number; decorateDemo(n?: number): number; gotoPhase(p: string, day?: number): void };
const hooks = () => (window as unknown as { __game?: Hooks }).__game;
const wait = setInterval(() => {
  const g = hooks();
  if (!g || g.state !== 'title') return;
  clearInterval(wait);
  const phase = q.get('phase') ?? 'build', demo = q.get('demo') ?? (phase === 'build' ? null : 'good');
  g.gotoPhase('build', Number(q.get('day') ?? 0));
  if (q.has('hour')) g.setHour(Number(q.get('hour')));
  if (demo) { g.buildDemo(demo); if (q.get('dress') !== '0') g.decorateDemo(q.has('dress') ? Number(q.get('dress')) : undefined); }
  if (phase !== 'build') g.gotoPhase(phase);
  (window as unknown as { ready: boolean }).ready = true;
}, 100);
