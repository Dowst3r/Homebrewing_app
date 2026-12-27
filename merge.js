// Three-way reconciliation of the four Mead Helper lists. No wall-clock winner:
// edits can be made offline and the phone and laptop clocks can disagree.
const columns = {
    honeyDb: ['name', 'sugar', 'price', 'mass'],
    yeastDb: ['name', 'nReq', 'packetWeight', 'costPerPacket'],
    phAdjusterDb: ['name', 'type', 'hPerMol', 'molarMass', 'notes'],
    recipeDb_v1: ['name', 'text', 'createdAt', 'updatedAt']
};

function read(snapshot, key) {
    if (!Array.isArray(snapshot?.[key])) throw new Error('Incomplete data for ' + key);
    return snapshot[key].map(row => {
        if (typeof row?.name !== 'string' || !row.name.trim()) throw new Error('Invalid entry in ' + key);
        const clean = {};
        for (const field of columns[key]) {
            if (Object.hasOwn(row, field)) clean[field] = row[field];
        }
        return clean;
    });
}

const label = name => name.trim().normalize('NFC').toLowerCase();
const identity = row => row.createdAt != null ? 'time:' + row.createdAt : 'name:' + label(row.name);
// A save can bump updatedAt even if nothing else changed.
const signature = row => JSON.stringify(row, (key, value) => key === 'updatedAt' ? undefined : value);
const equal = (a, b) => a.length === b.length && a.every((r, i) => signature(r) === signature(b[i]));

function buckets(rows, by) {
    const groups = new Map();
    for (const row of rows) {
        const id = by(row);
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(row);
    }
    return groups;
}

function reconcile(base, local, remote) {
    if (equal(base, local) || equal(remote, local)) return {rows: remote, conflicts: 0};
    if (equal(base, remote)) return {rows: local, conflicts: 0};
    const [before, here, there] = [base, local, remote].map(rows => buckets(rows, identity));
    const names = buckets([...remote, ...local, ...base], row => label(row.name));
    const old = new Set(base.map(signature));
    const received = new Set(remote.map(signature));
    const keep = new Set();
    const copies = [];
    let conflicts = 0;

    function preserve(row) {
        for (let n = 1; ; n++) {
            const suffix = n === 1 ? ' (conflict)' : ' (conflict ' + n + ')';
            const stem = row.name.slice(0, 256 - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
            const copy = {...row, name: stem + suffix};
            const id = label(copy.name);
            const sig = signature(copy);
            // A successful write can lose its acknowledgement. Don't produce
            // another copy when retrying against that already-merged snapshot.
            if (received.has(sig) && !old.has(sig)) return;
            if (names.has(id)) continue;
            names.set(id, [copy]);
            copies.push(copy);
            conflicts++;
            return;
        }
    }

    for (const id of new Set([...there.keys(), ...here.keys()])) {
        const b = before.get(id) || [], l = here.get(id) || [], r = there.get(id) || [];
        if (equal(l, b) || equal(l, r)) {
            r.forEach(row => keep.add(row));
        } else if (equal(r, b)) {
            l.forEach(row => keep.add(row));
        } else {
            // Duplicate names and legacy timestamp collisions have no reliable
            // row order. Match only identical values, including multiplicity.
            const [B, L, R] = [b, l, r].map(rows => buckets(rows, signature));
            if (!l.length || !r.length) conflicts++; // Retain an edit over a deletion.
            for (const sig of new Set([...R.keys(), ...L.keys()])) {
                const count = B.get(sig)?.length || 0;
                const left = L.get(sig) || [], right = R.get(sig) || [];
                const total = Math.max(left.length, right.length) > count
                    ? Math.max(left.length, right.length) : Math.min(left.length, right.length);
                for (const row of right.slice(0, total)) keep.add(row);
                for (const row of left.slice(right.length, total)) {
                    if (r.length && !right.length) preserve(row);
                    else keep.add(row);
                }
            }
        }
    }
    return {rows: [...remote, ...local].filter(row => keep.has(row)).concat(copies), conflicts};
}

// A missing snapshot on first pairing is distinct from an agreed empty list.
// Incomplete snapshots must never be interpreted as deliberate deletions.
export function merge(base, local, remote) {
    const data = {};
    let conflicts = 0;
    for (const key of Object.keys(columns)) {
        const result = reconcile(base === null ? [] : read(base, key), read(local, key), read(remote, key));
        data[key] = result.rows;
        conflicts += result.conflicts;
    }
    return {data, conflicts};
}
