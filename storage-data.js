import {defaultsForStorage} from './app.js';
import {validators} from './backup.js';
import {merge} from './merge.js';
export class SyncError extends Error {}

const fields={honeyDb:['name','sugar','price','mass'],yeastDb:['name','nReq','packetWeight','costPerPacket'],
    phAdjusterDb:['name','type','hPerMol','molarMass','notes'],recipeDb_v1:['name','text','createdAt','updatedAt']};
export const keys=Object.keys(fields);
const each=fn=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const raw=()=>each(k=>localStorage.getItem(k));
export const modeKey='mead.storage.mode.v1';
export function validate(data,source){
    const invalid=()=>new SyncError('Check the '+source+' data. A list is missing or invalid. Nothing was replaced.');
    if(!data||typeof data!=='object'||Object.keys(data).length!==4)throw invalid();
    const result=each(k=>{
        if(!validators[k](data[k]))throw invalid();
        return data[k].map(row=>{
            if(row.name.trim().length>256||Object.keys(row).some(f=>!fields[k].includes(f)))throw invalid();
            return Object.fromEntries(fields[k].filter(f=>Object.hasOwn(row,f)).map(f=>[f,row[f]]));
        });
    });
    return result;
}
export function localData(before=raw()){
    const defaults=defaultsForStorage();
    return validate(each(k=>{
        if(before[k]===null)return defaults[k];
        try{return JSON.parse(before[k])}
        catch{throw new SyncError('A saved list could not be read. Check your backup before continuing.')}
    }),'device');
}
export function prepare(before,base,remote){
    const local=localData(before);
    const merged=merge(base,local,remote);
    const data=validate(merged.data,'combined');
    return {data,changes:keys.filter(k=>!same(local[k],data[k])),
        conflicts:merged.conflicts,write:!same(data,remote)};
}
export function editing(){
    return !!document.querySelector('#modal-overlay:not(.hidden), #honey-cancel-edit-btn:not(.hidden), #yeast-cancel-edit-btn:not(.hidden), #ph-cancel-edit-btn:not(.hidden)');
}
export function commit(before,data,changes){
    if(!changes.length)return;
    try{for(const k of changes)localStorage.setItem(k,JSON.stringify(data[k]))}
    catch{
        for(const k of changes)localStorage.removeItem(k);
        for(const k of changes)if(before[k]!==null)localStorage.setItem(k,before[k]);
        throw new SyncError('The new copy will not fit on this device. Free up space and try again.');
    }
    window.dispatchEvent(new CustomEvent('mead-storage-applied',{detail:changes}));
}
// Folder permissions and recovery copies stay in this browser.

export async function store(name,value){
    const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('mead-helper-files-v1',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('items');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
    });
    try{
        return await new Promise((resolve,reject)=>{
            const tx=db.transaction('items',value===undefined?'readonly':'readwrite');
            const table=tx.objectStore('items');
            const req=value===undefined?table.get(name):value===null?table.delete(name):table.put(value,name);
            tx.oncomplete=()=>resolve(req.result);
            tx.onabort=()=>reject(tx.error);
        });
    }finally{db.close()}
}
