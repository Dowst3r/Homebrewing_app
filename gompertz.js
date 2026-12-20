// Modified Gompertz applied to the drop in SG, anchored to the actual Day 0
// reading. The lower limit is shared with the tracker, not estimated here.
// Write a = 1 + k*lag and G(t) = exp(-exp(a - k*t)).
const gompertz = z => Math.exp(-Math.exp(z));

function curve(a, k, start, floor, mode) {
    const amplitude = (start - floor) / (1 - gompertz(a));
    const lag = (a - 1) / k;
    const rate = amplitude * k / Math.E;
    if (!(k > 0 && rate > 0) || ![lag, k, rate].every(Number.isFinite)) {
        return { error: "These times and readings cannot give a reliable curve." };
    }
    return {
        mode, k, lag, rate,
        sgAt(days) {
            if (!Number.isFinite(days) || days < 0) return NaN;
            if (days === 0) return start;
            // Equivalent to start - amplitude * (G(t) - G(0)). expm1
            // retains precision when the curve approaches its dry limit.
            const remaining = -Math.expm1(-Math.exp(a - k * days));
            return Math.min(start, floor + amplitude * remaining);
        }
    };
}

// For a fixed a, invert the progress observed on one day to recover k.
function rateConstant(a, progress, day) {
    const initial = gompertz(a);
    const observed = initial + (1 - initial) * progress;
    return (a - Math.log(-Math.log(observed))) / day;
}

// A short, steep early fall followed by a slowdown can require negative lag.
// In that case keep lag at zero and minimise squared SG errors for both days.
function fitWithoutLag(days, progress, lower, upper) {
    const initial = gompertz(1);
    function squaredError(logK) {
        const k = Math.exp(logK);
        const residual = i =>
            (gompertz(1 - k * days[i]) - initial) / (1 - initial) - progress[i];
        return residual(1) ** 2 + residual(2) ** 2;
    }
    // Outside the two single-reading rates both errors worsen together.
    // Search on a log scale, then refine the most promising interval.
    const left = Math.log(lower);
    const right = Math.log(upper);
    const step = (right - left) / 64;
    let best = left;
    let error = squaredError(left);
    for (let i = 1; i <= 64; i++) {
        const candidate = left + i * step;
        const score = squaredError(candidate);
        if (score < error) {
            best = candidate;
            error = score;
        }
    }
    let lo = Math.max(left, best - step);
    let hi = Math.min(right, best + step);
    for (let i = 0; i < 70; i++) {
        const third = (hi - lo) / 3;
        if (squaredError(lo + third) < squaredError(hi - third)) hi -= third;
        else lo += third;
    }
    return Math.exp((lo + hi) / 2);
}

// The calling screen sorts paired SG readings and elapsed days together.
export function fitGompertz(days, sgs, floor) {
    if (!Array.isArray(days) || !Array.isArray(sgs) || days.length !== sgs.length ||
        ![2, 3].includes(days.length) || days[0] !== 0 ||
        !days.every((d, i) => Number.isFinite(d) && (!i || d > days[i - 1]))) {
        return { error: "Use Day 0 and one or two distinct later days." };
    }
    if (!Number.isFinite(floor) || !sgs.every(sg => Number.isFinite(sg) && sg > floor)) {
        return { error: "The curve needs readings above the assumed dry SG of " + floor + "." };
    }
    if (sgs.some((sg, i) => i > 0 && sg >= sgs[i - 1])) {
        return { error: "SG stayed level or rose. These readings do not support a falling curve." };
    }

    const start = sgs[0];
    const progress = sgs.map(sg => (start - sg) / (start - floor));
    const first = rateConstant(1, progress[1], days[1]);
    if (days.length === 2) return curve(1, first, start, floor, "assumed");

    // At the fitted lag, both later readings imply the same k. Once a >= 7,
    // G(0) underflows to zero and the rate difference is linear in a.
    const second = rateConstant(1, progress[2], days[2]);
    if (Math.abs(first - second) <= 1e-12 * Math.max(first, second)) {
        return curve(1, first, start, floor, "fitted");
    }
    if (first > second) {
        return curve(1, fitWithoutLag(days, progress, second, first), start, floor, "approximate");
    }
    const difference = a => rateConstant(a, progress[1], days[1]) -
        rateConstant(a, progress[2], days[2]);
    let lo = 1;
    let hi = 2;
    while (hi < 2 ** 48 && difference(hi) < 0) hi *= 2;
    for (let i = 0; i < 64; i++) {
        const mid = (lo + hi) / 2;
        if (difference(mid) < 0) lo = mid;
        else hi = mid;
    }
    const a = (lo + hi) / 2;
    const fit = curve(a, rateConstant(a, progress[1], days[1]), start, floor, "fitted");
    if (fit.error || days.some((day, i) => Math.abs(fit.sgAt(day) - sgs[i]) > 1e-8)) {
        return { error: "These readings are too close together to estimate the delay reliably." };
    }
    return fit;
}
