/** Every number worth turning. SI units unless noted. "h" = game-clock hour. */
export const T = {
  // ── snow field
  FIELD_ROWS_PER_STEP: 4,        // rows evolved per step; full sweep = 128 steps
  FIELD_DIRTY_EVERY: 2.0,        // s, minimum gap between full-field dirty flags caused by weather
  WET_SUN: 0.012,                // wetness/h in full sun (dry snow; halves once it is damp)
  WET_AIR: 0.0019,               // wetness/h per degree above 0
  REFREEZE: 0.0015,              // wetness/h per degree below 0
  THIN_SUN: 0.006, THIN_AIR: 0.0022, // m/h of depth lost to sun / per degree above 0
  SNOWFALL: 0.006,               // m/h at snowfall = 1

  // ── balls
  STARTER_R: 0.12, STARTER_MIN_DEPTH: 0.05, STARTER_MIN_WET: 0.007, STARTER_MAX_WET: 0.15,
  MIN_MASS: 0.5,                 // kg, below this a ball is just crumbs
  MAX_STACK: 5,

  // ── rolling
  ROLL_GAIN: 0.46,               // share of lifted snow that ends up on the ball at stickiness 1 (rest: berm and squash)
  ROLL_LIFT_A: 0.036, ROLL_LIFT_B: 1.65, // strip depth lifted = A + B r^2
  ROLL_WIDTH: 0.6,               // strip half width / radius
  ROLL_BERM: 0.3,                // share thrown to the sides
  ROLL_FOCUS: 0.44,              // share of new snow that lands on the contact patch (rest coats evenly)
  ROLL_PACK: 0.12,               // packing of freshly rolled snow
  SHED: 0.03,                    // mass fraction per metre a dry ball sheds
  PUSH_SPEED: 1.75, PUSH_MASS: 95, // m/s for a weightless ball; mass that halves it
  PUSH_TAU: 0.16, PUSH_TAU_MASS: 240, // s response, plus mass/this
  PUSH_TURN: 4.6, PUSH_TURN_HEAVY: 2.1, // rad/s for light / 90 kg
  PUSH_SLOPE: 0.6,               // how much of gravity the pusher feels
  PUSH_MAX: 3.4,                 // m/s, never outruns the kid
  FREE_RESIST: 1.1, FREE_DRAG: 0.22, // m/s2 rolling resistance; quadratic drag 1/m
  REST_SLOPE: 0.17,              // gradient a resting ball holds on

  // ── kid
  WALK_MAX: 4.2, KID_R: 0.22, KID_HALF: 0.35, // capsule: 2*(HALF+R) = 1.14 m
  CHEST: 0.78, REACH: 1.15,
  LIFT_EASY: 16, LIFT_MAX: 38, LIFT_TIRED: 20,

  // ── structure (kPa)
  TENSILE: 30, COMPRESSIVE: 110, CRUSH: 34,
  SQUASH: 0.1,                   // contact squash depth / smaller radius
  LEAN: 0.03,                    // rad of elastic lean at full bending load
  CRACK_LEAN: 0.15,              // rad of extra lean when cracked through
  CRACK_TIME: 2.7,               // s from first crack to failure at load just above 1
  CRACK_GRACE: 0.3,              // s of overload tolerated before cracking
  CREEP: 0.012,                  // rad/h at load 1
  BOND_START: 0.62, BOND_COLD: 0.25, BOND_WARM: 0.06, // initial bond and sinter per h below / above 0 C
  COLLAR_STRENGTH: 0.3, COLLAR_RADIUS: 0.28, // what a full collar adds to strength / contact radius (x smaller radius)
  COLLAR_KG: 12,                 // kg per m of contact radius for a full collar
  MELT_LEAN: 0.6,                // lean per unit of sunny-side undercut
  CARRY_SEAT_MAX: 1.45, RAMP_SEAT_MAX: 1.7,

  // ── ramp
  PLANK: 2.2, RAMP_FORCE: 540, RAMP_SPEED: 0.55, RAMP_FRICTION: 0.06,

  // ── melt (m/h of 350 kg/m3 snow)
  MELT_SUN: 0.052, MELT_SKY: 0.004, MELT_AIR: 0.00095,
  CHILL: 7.5, CHILL_HOLD: 0.88,  // degree-hours that use up the night's cold; share of melt it holds back
  MELT_WET: 5, MELT_DIRT: 0.5, MELT_HEAT: 2.2,
  MELT_SOAK: 0.0075,             // wetness/h at thaw 1 for a 0.3 m ball
  MELT_NECK: 0.17, MELT_COLLAR: 5.5,                // share of local melt that eats the joint's contact radius
  DRIP_RATE: 12,                 // drips/s cap for the whole yard
};
