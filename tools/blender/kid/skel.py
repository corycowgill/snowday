"""Rest skeleton. Every bone's rest rotation is identity in game space, so runtime rotations are plain character-space rotations."""
import numpy as np
A = np.array([.72, -.694, 0.])                     # rest arm direction (A-pose)
SH = np.array([.118, .668, -.006]); EL = SH + A * .128; WR = EL + A * .118
J = {  # name: (parent, head)
    'root': (None, (0, 0, 0)), 'hips': ('root', (0, .415, 0)), 'spine1': ('hips', (0, .47, -.004)), 'spine2': ('spine1', (0, .54, -.008)),
    'chest': ('spine2', (0, .61, -.008)), 'neck': ('chest', (0, .725, -.006)), 'head': ('neck', (0, .775, 0)),
    'pom': ('head', (0, 1.098, -.022)), 'hood': ('chest', (0, .705, -.085)),
    'scarfF1': ('chest', (.045, .715, .105)), 'scarfF2': ('scarfF1', (.052, .645, .135)), 'scarfF3': ('scarfF2', (.055, .575, .150)),
    'scarfB1': ('chest', (-.055, .730, -.105)), 'scarfB2': ('scarfB1', (-.062, .665, -.165)), 'scarfB3': ('scarfB2', (-.066, .585, -.180)),
    'eye_L': ('head', (.060, .925, .099)), 'tie_L': ('head', (.158, .815, .012)), 'tie2_L': ('tie_L', (.163, .765, .014)),
    'clav_L': ('chest', (.035, .685, -.004)), 'arm_L': ('clav_L', SH), 'armTw_L': ('arm_L', SH),
    'fore_L': ('arm_L', EL), 'foreTw_L': ('fore_L', EL + A * .06),
    'hand_L': ('fore_L', WR), 'mitt_L': ('hand_L', WR + A * .05), 'thumb_L': ('hand_L', WR + A * .018 + np.array([0, 0, .018])),
    'thigh_L': ('hips', (.064, .395, 0)), 'shin_L': ('thigh_L', (.069, .232, .006)),
    'foot_L': ('shin_L', (.071, .078, -.012)), 'toe_L': ('foot_L', (.074, .028, .060)),
}
for k in [k for k in J if k.endswith('_L')]:
    p, h = J[k]
    J[k[:-2] + '_R'] = (p[:-2] + '_R' if p.endswith('_L') else p, (-h[0], h[1], h[2]))
J = {k: (p, np.array(h, float)) for k, (p, h) in J.items()}
