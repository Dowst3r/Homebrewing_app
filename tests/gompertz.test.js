import test from 'node:test';
import assert from 'node:assert/strict';
import { fitGompertz } from '../gompertz.js';
import { abvHmrc } from '../meadMath.js';

const FLOOR = 0.996;

function near(actual, expected, tolerance = 1e-6) {
    assert.ok(Number.isFinite(actual), `Expected a finite value, got ${actual}`);
    assert.ok(Math.abs(actual - expected) <= tolerance,
        `${actual} differs from ${expected} by more than ${tolerance}`);
}

function fitted(times, sgs) {
    const result = fitGompertz(times, sgs, FLOOR);
    assert.equal(result.error, undefined, result.error);
    assert.ok(Number.isFinite(result.k) && result.k > 0);
    assert.ok(Number.isFinite(result.lag) && result.lag >= 0);
    assert.ok(Number.isFinite(result.rate) && result.rate > 0);
    assert.equal(typeof result.sgAt, 'function');
    return result;
}

function rejected(times, sgs, floor = FLOOR) {
    const result = fitGompertz(times, sgs, floor);
    assert.equal(typeof result.error, 'string');
    assert.ok(result.error.trim().length > 0);
}

test('two readings recover a known zero-lag curve and report the assumption', () => {
    const model = fitted([0, 5], [1.080, 1.0446585738966288]);
    assert.equal(model.mode, 'assumed');
    near(model.k, 0.25, 1e-8);
    near(model.lag, 0, 1e-12);
    near(model.sgAt(0), 1.080, 1e-12);
    near(model.sgAt(5), 1.0446585738966288);
    near(model.sgAt(30), 0.9961351096246900);
    near(model.rate, 0.008271273346687917, 1e-8);
});

test('the existing realistic tracker example produces a finite declining forecast', () => {
    const model = fitted([0, 12.8993], [1.071, 1.060]);
    near(model.k, 0.04134613049512239, 1e-8);
    near(model.sgAt(12.8993), 1.060);
    assert.ok(model.sgAt(30) < 1.060);
    assert.ok(model.sgAt(30) > FLOOR);
});

test('three compatible readings recover a positive lag and rate', () => {
    const times = [0, 4, 9];
    const sgs = [1.100, 1.0887431375309930, 1.0499686652620654];
    const model = fitted(times, sgs);
    assert.equal(model.mode, 'fitted');
    near(model.k, 0.22, 1e-5);
    near(model.lag, 3, 1e-4);
    times.forEach((time, index) => near(model.sgAt(time), sgs[index]));
    near(model.sgAt(30), 0.9967452974938970);
    near(model.rate, 0.008461069753847549, 1e-6);
});

test('a strongly delayed curve remains stable when the initial CDF underflows', () => {
    const model = fitted([0, 12, 13.5],
        [1.090, 1.0837971246305407, 1.0435393047111860]);
    assert.equal(model.mode, 'fitted');
    near(model.k, 0.9, 1e-5);
    near(model.lag, 12, 1e-4);
    near(model.sgAt(0), 1.090, 1e-12);
    near(model.sgAt(13.5), 1.0435393047111860);
    near(model.sgAt(30), 0.9960000235424510);
});

test('incompatible third readings use an explicit zero-lag compromise', () => {
    const times = [0, 5, 10];
    const sgs = [1.080, 1.040, 1.030];
    const model = fitted(times, sgs);
    assert.equal(model.mode, 'approximate');
    near(model.lag, 0, 1e-12);
    const firstOnly = fitted([0, 5], [1.080, 1.040]);
    const lastOnly = fitted([0, 10], [1.080, 1.030]);
    assert.ok(model.k > Math.min(firstOnly.k, lastOnly.k));
    assert.ok(model.k < Math.max(firstOnly.k, lastOnly.k));
    assert.ok(Math.abs(model.sgAt(5) - sgs[1]) > 1e-5);
    assert.ok(Math.abs(model.sgAt(10) - sgs[2]) > 1e-5);
});

test('a third reading on the zero-lag boundary still fits without negative lag', () => {
    const model = fitted([0, 5, 30],
        [1.080, 1.0446585738966288, 0.9961351096246900]);
    assert.equal(model.mode, 'fitted');
    near(model.k, 0.25, 1e-5);
    near(model.lag, 0, 1e-4);
});

test('forecast queries are deterministic, bounded, and independent of query order', () => {
    const times = [0, 4, 9];
    const sgs = [1.100, 1.0887431375309930, 1.0499686652620654];
    const originalTimes = [...times];
    const originalSgs = [...sgs];
    const model = fitted(times, sgs);
    const before = model.sgAt(12);
    near(model.sgAt(1e6), FLOOR, 1e-12);
    near(model.sgAt(0), sgs[0], 1e-12);
    near(model.sgAt(12), before, 1e-12);
    near(fitted(times, sgs).sgAt(12), before, 1e-12);
    let previous = sgs[0];
    for (const day of [0, 1, 4, 9, 12, 30, 365, 1e6]) {
        const sg = model.sgAt(day);
        assert.ok(Number.isFinite(sg) && sg >= FLOOR && sg <= sgs[0]);
        assert.ok(sg <= previous);
        previous = sg;
    }
    assert.deepEqual(times, originalTimes);
    assert.deepEqual(sgs, originalSgs);
});

test('peak decline is measured in SG per day and agrees with the curve slope', () => {
    const model = fitted([0, 4, 9],
        [1.100, 1.0887431375309930, 1.0499686652620654]);
    const peakDay = model.lag + 1 / model.k;
    const h = 0.001;
    const numericalDecline = (model.sgAt(peakDay - h) - model.sgAt(peakDay + h)) / (2 * h);
    near(model.rate, numericalDecline, 1e-7);
    assert.ok(model.rate < 0.1, 'Rate must not be converted to gravity points per day');
});

test('predicted SG composes consistently with the existing ABV conversion', () => {
    const model = fitted([0, 5], [1.080, 1.0446585738966288]);
    near(abvHmrc(1.080, model.sgAt(0)), 0, 1e-12);
    near(abvHmrc(1.080, model.sgAt(5)), 4.779722758739834, 1e-5);
    assert.ok(abvHmrc(1.080, model.sgAt(30)) > abvHmrc(1.080, model.sgAt(5)));
});

test('small measurable drops and readings near the floor remain finite', () => {
    for (const sg of [1.0799, 0.99601]) {
        const model = fitted([0, 14], [1.080, sg]);
        near(model.sgAt(14), sg);
        near(model.sgAt(1e6), FLOOR, 1e-12);
    }
});

test('flat, rising, and at-or-below-floor readings return useful errors', () => {
    for (const sgs of [
        [1.080, 1.080], [1.080, 1.081],
        [1.080, 1.040, 1.041], [1.080, 1.040, 1.040],
        [1.080, 1.080, 1.040],
        [1.080, FLOOR], [1.080, 0.995], [FLOOR, 0.995],
    ]) {
        rejected(sgs.length === 2 ? [0, 5] : [0, 5, 10], sgs);
    }
});

test('invalid arrays, times, gravities, and floors return errors', () => {
    for (const [times, sgs] of [
        [[], []], [[0], [1.080]], [[0, 1, 2, 3], [1.080, 1.070, 1.060, 1.050]],
        [[0, 5], [1.080]], [null, [1.080, 1.040]], [[0, 5], null],
        [[1, 5], [1.080, 1.040]], [[0, 0], [1.080, 1.040]],
        [[0, -1], [1.080, 1.040]], [[0, 10, 5], [1.080, 1.040, 1.030]],
        [[0, 5, 5], [1.080, 1.040, 1.030]],
        [[0, NaN], [1.080, 1.040]], [[0, Infinity], [1.080, 1.040]],
        [[0, 5], [1.080, NaN]], [[0, 5], [1.080, Infinity]],
    ]) {
        rejected(times, sgs);
    }
    rejected([0, 5], [1.080, 1.040], NaN);
    rejected([0, 5], [1.080, 1.040], Infinity);
    rejected([0, 5], [1.080, 1.040], 1.090);
});

test('an invalid fit does not prevent a subsequent valid fit', () => {
    rejected([0, 5], [1.080, 1.080]);
    rejected([0, 5], [1.080, FLOOR]);
    const model = fitted([0, 5], [1.080, 1.0446585738966288]);
    near(model.k, 0.25, 1e-8);
    near(model.sgAt(5), 1.0446585738966288);
});
