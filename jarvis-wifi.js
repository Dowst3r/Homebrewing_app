// One phone is the writer. Only a user-initiated pairing enables LAN requests.
// Pairing credentials stay in this browser and are never included in a backup.
const KEY = 'meadHelper.jarvis.wifi.v1';
const DB = 'recipeDb_v1';
const panel = document.getElementById('jarvis-panel');
const el = name => document.getElementById('jarvis-' + name);
const enc = new TextEncoder();
let timer, backoff = 3000, currentRequest, busy = false, again = false;

function validIp(address) {
    const parts = address.split('.');
    if (parts.length !== 4 || !parts.every(x => /^(0|[1-9]\d{0,2})$/.test(x) && +x < 256)) return false;
    const [a,b] = parts.map(Number);
    return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function connection() {
    try {
        const c = JSON.parse(localStorage.getItem(KEY));
        if (c && validIp(c.ip) && /^[A-Za-z0-9_-]{43}$/.test(c.token) &&
            Number.isSafeInteger(c.revision) && c.revision >= 0) return c;
    } catch {}
    return null;
}

function status(message, label) {
    el('status').textContent = message;
    el('badge').textContent = label;
}
function display(c) {
    el('setup').hidden = !!c;
    el('connected').hidden = !c;
    if (c) el('address').textContent = c.ip;
    else status('Optional. Connect only on your home Wi-Fi.', 'Off');
}
function recipes() {
    const raw = localStorage.getItem(DB);
    // A missing storage key might indicate cleared storage. An intentional final
    // deletion, by contrast, saves an explicit empty array.
    if (raw === null) return null;
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) throw Error('invalid');
    const list = rows.map(row => {
        if (!row || typeof row.name !== 'string' || !row.name.trim() ||
            typeof row.text !== 'string' || !row.text.trim()) throw Error('invalid');
        const out = {name:row.name, text:row.text};
        for (const k of ['createdAt','updatedAt']) {
            if (k in row) {
                if (!Number.isFinite(row[k]) || row[k] < 0) throw Error('invalid');
                out[k] = row[k];
            }
        }
        return out;
    });
    return JSON.stringify(list);
}
async function post(ip, path, data, token) {
    if (!validIp(ip)) throw Error('address');
    const controller = new AbortController();
    currentRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 14000);
    try {
        const headers = {'Content-Type':'application/json'};
        if (token) headers.Authorization = 'Bearer ' + token;
        const res = await fetch('https://' + ip + ':47631/' + path, {
            method:'POST', headers, body:JSON.stringify(data), signal:controller.signal,
            mode:'cors', credentials:'omit', redirect:'error', cache:'no-store', referrerPolicy:'no-referrer'
        });
        if (!res.ok) throw Error(String(res.status));
        return await res.json();
    } finally {
        clearTimeout(timeout);
        if (currentRequest === controller) currentRequest = null;
    }
}

function schedule(delay=250) {
    clearTimeout(timer);
    if (!connection()) return;
    timer=setTimeout(flush,delay);
}
function savedLabel(c) {
    status('Last sent ' + new Date(c.sent).toLocaleString() + ' · ' + c.count + ' saved', 'Synced');
}
async function upload() {
    const c=connection();
    if (!c) return;
    let list;
    try { list=recipes(); } catch {
        status('Check Saved Recipes. The last laptop copy is unchanged.', 'Check data');
        return;
    }
    if (list === null) {
        status('No local recipes found. The laptop copy is unchanged.', 'Waiting');
        return;
    }
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(list))))
        .map(n => n.toString(16).padStart(2,'0')).join('');
    if (connection()?.token !== c.token) return;
    if (hash === c.hash && !c.pending) { savedLabel(c); return; }
    if (enc.encode(list).length > 8*1024*1024 - 512) {
        status('Saved Recipes exceeds the 8 MB transfer limit.', 'Too large');
        return;
    }
    if (!navigator.onLine) {
        status('Saved here. Reopen Mead Helper on your home Wi-Fi to send changes.', 'Queued');
        return;
    }
    const rows=JSON.parse(list);
    // Reserve the number before the network operation. An interrupted upload
    // is safe to repeat with a higher number, even if only the reply was lost.
    c.revision++;
    c.pending=true;
    localStorage.setItem(KEY,JSON.stringify(c));
    status('Sending Saved Recipes to Jarvis…','Sending');
    try {
        const body={format:'mead-helper-jarvis',schemaVersion:1,revision:c.revision,
                    exportedAt:new Date().toISOString(),data:{recipeDb_v1:rows}};
        const ack=await post(c.ip,'recipes',body,c.token);
        const now=connection();
        if (now?.token !== c.token || now.revision !== c.revision) return;
        if (ack.revision !== c.revision) throw Error('ack');
        Object.assign(c,{pending:false,hash,sent:Date.now(),count:rows.length});
        localStorage.setItem(KEY,JSON.stringify(c));
        backoff=3000;
        savedLabel(c);
        if (list!==recipes()) again=true;
    } catch (err) {
        if (connection()?.token!==c.token) return;
        if (['401','403','409'].includes(err.message)) {
            status('The connection has changed. Disconnect and pair again.', 'Pair again');
        } else if (['400','413','422'].includes(err.message)) {
            status('Jarvis could not accept this copy. Check the recipe names and text.', 'Check data');
        } else {
            status('Saved here. Keep Jarvis open on the same Wi-Fi. I’ll retry while this app is open.', 'Queued');
            schedule(backoff);
            backoff=Math.min(60000,2*backoff);
        }
    }
}

async function flush() {
    if (busy) { again=true; return; }
    busy=true;
    try {
        if (navigator.locks?.request) await navigator.locks.request(KEY,upload);
        else await upload();
    } catch {
        status('Could not save sync progress. Check browser storage and retry.', 'Paused');
    } finally {
        busy=false;
        if (again) { again=false; schedule(); }
    }
}

async function pair() {
    const ip=el('ip').value.trim();
    const code=el('code').value.trim().replace(/\s/g,'');
    if (!validIp(ip) || !/^\d{8}$/.test(code)) {
        status('Use the laptop address and eight digits shown by Jarvis.', 'Check details');
        return;
    }
    if (!window.isSecureContext || !crypto.subtle) {
        status('Open the HTTPS version of Mead Helper before pairing.', 'HTTPS needed');
        return;
    }
    let data;
    try { data=recipes(); } catch {
        status('Check the recipe names and text before pairing.', 'Check data');
        return;
    }
    if (data==='[]' || data===null) {
        status('No saved recipes here. Open the copy of Mead Helper that contains your runs first.', 'No recipes');
        return;
    }
    el('pair').disabled=true;
    status('Allow local network access if prompted.', 'Connecting');
    try {
        const {token,revision}=await post(ip,'pair',{code});
        if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !Number.isSafeInteger(revision) || revision<0) throw Error('response');
        const c = {ip,token,revision};
        localStorage.setItem(KEY,JSON.stringify(c));
        el('code').value='';
        display(c);
        schedule(0);
    } catch (e) {
        if (['401','403','429'].includes(e.message)) status('Check the code or start a new pairing in Jarvis.', 'Try again');
        else if (e.name==='QuotaExceededError') status('Allow website storage for this app.', 'Storage full');
        else status('Check the Wi-Fi, laptop address, certificate trust and local network permission.', 'Unreachable');
    } finally { el('pair').disabled=false; }
}

if (panel) {
    display(connection());
    el('pair').addEventListener('click',pair);
    el('retry').addEventListener('click',() => schedule(0));
    el('stop').addEventListener('click',() => {
        clearTimeout(timer);
        currentRequest?.abort();
        localStorage.removeItem(KEY);
        el('code').value='';
        display(null);
        status('Disconnected here. Use Forget phone in Jarvis to revoke the link. Saved copies remain.', 'Off');
    });
    window.addEventListener('mead-recipes-saved',() => schedule());
    window.addEventListener('online',() => schedule(0));
    window.addEventListener('pageshow',() => schedule());
    window.addEventListener('storage',e => {
        if (e.key===KEY || e.key===null) display(connection());
        if (e.key===DB) schedule();
    });
    document.addEventListener('visibilitychange',() => { if (!document.hidden) schedule(0); });
    schedule();
}

