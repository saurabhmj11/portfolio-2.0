export type Vec3 = [number, number, number];

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (v: Vec3): Vec3 => {
    const n = Math.hypot(...v) || 1;
    return [v[0] / n, v[1] / n, v[2] / n];
};

/**
 * A planet's own axes on screen (x right, y up, z towards the viewer). Y is its
 * pole: tipped towards the viewer by `lean`, then turned by `tilt` in the screen.
 */
export function axesFor(tilt: number, lean: number): { X: Vec3; Y: Vec3; Z: Vec3 } {
    const Y: Vec3 = [-Math.sin(tilt) * Math.cos(lean), Math.cos(tilt) * Math.cos(lean), Math.sin(lean)];
    const X = unit(cross(Y, [0, 0, 1]));
    return { X, Y, Z: cross(X, Y) };
}

/** Where a moon is after `laps`, circling the equator `far` away. Behind the planet when z < 0. */
export function moonAt(X: Vec3, Z: Vec3, far: number, laps: number): Vec3 {
    const a = laps * Math.PI * 2;
    return [0, 1, 2].map(i => far * (Math.sin(a) * X[i] + Math.cos(a) * Z[i])) as Vec3;
}
