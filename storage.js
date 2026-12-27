import {defaultsForStorage} from './app.js';
import {keys,modeKey,raw,same,localData,prepare,editing,commit,store,SyncError,validate} from './storage-data.js';
import * as shared from './shared-file.js';

const choice=document.getElementById('storage-choice');
const picker=document.getElementById('shared-file-input');
const buttons=[...document.querySelectorAll('[data-storage-action]')];
const control=name=>document.querySelector('#storage-settings [data-storage-action="'+name+'"]');
const readMode=()=>localStorage.getItem(modeKey);
const linked=()=>mode==='folder'&&readMode()==='folder';
const lock=fn=>navigator.locks?navigator.locks.request('mead-helper-files',fn):fn();
const home='storage-home-message';
let mode,timer,busy=false,again=false,warning='',checking=false;
function say(message='',important=false){
    for(const el of document.querySelectorAll('[data-storage-message]')){
        el.textContent=el.id===home&&!important?'':message;
    }
}
function report(error){
    if(error.name==='AbortError')return;
    const message=error instanceof SyncError?error.message:
        error.name==='QuotaExceededError'?'There is not enough free space to save. Keep your file and free up space.':
        'Could not access the file or folder. Check permissions and try again. Your device copy is still here.';
    say(message,true);
}
function render(){
    const ready=['local','manual','folder'].includes(mode);
    choice.querySelector('.storage-hint').textContent=shared.canChoose?
        'You can change this later in Settings.':
        'To start a new file, choose this device first. You can change this in Settings.';
    document.body.classList.toggle('storage-locked',!ready);
    if(!ready&&!choice.open)choice.showModal();
    if(ready&&choice.open)choice.close();
    for(const b of buttons){
        if(b.dataset.storageAction==='folder')b.hidden=!shared.canChoose;
        if(b.dataset.storageAction==='open'&&choice.contains(b))b.hidden=shared.canChoose;
        b.disabled=busy;
    }
    control('sync').hidden=mode!=='folder';
    control('sync').disabled=busy||checking;
    control('folder').textContent=mode==='folder'?'Change folder':'Choose a folder';
    control('local').hidden=mode==='local';
    control('save').textContent=shared.canChoose?'Download a copy':'Save to Files';
    control('open').hidden=mode==='folder';
    document.getElementById('file-shortcuts').hidden=mode!=='manual'&&(shared.canChoose||mode!=='local');
    document.querySelector('[data-storage-mode]').textContent=mode==='folder'?'Folder':mode==='manual'?'Files · manual':'This device';
    document.getElementById('storage-description').textContent=mode==='folder'?
        'Mead Helper checks mead-helper.json while open. Switching to this device stops updates and keeps both copies.':
        shared.canChoose?'A folder lets Mead Helper and Jarvis use the same mead-helper.json file. Choose a private folder just for brewing.':
        'Edits are saved on this device. Use Save to Files to update mead-helper.json. Pick the same file and replace it. Use Open file to get changes from another device.';
}
function change(next){
    clearTimeout(timer);
    mode=next;
    warning='';
    render();
    say(next==='local'?'Saved on this device.':next==='manual'?'Open the latest file before editing. Save back to Files when you finish.':'',next==='manual');
    store('undo').then(copy=>{control('undo').hidden=!copy}).catch(()=>{});
}
function remember(next){
    localStorage.setItem(modeKey,next);
    change(next);
}
function unchanged(before){
    return same(before,raw())&&mode===readMode()&&!editing();
}
function checkStill(before){
    if(!unchanged(before))throw new SyncError('Another edit is in progress. Finish editing and try again.');
}
function checkExisting(data){
    return confirm('Would you like to use the data already stored?\n\n'+
        data.honeyDb.length+' honey entries, '+data.yeastDb.length+' yeasts, '+
        data.phAdjusterDb.length+' pH adjusters and '+data.recipeDb_v1.length+' saved recipes.\n\n'+
        'This opens the file in place of the lists on this device. If they differ, you can restore the previous copy in Settings.');
}
// Keep one local recovery point before replacing any previously saved lists.
// The chosen directory is never included in any exported or shared file.
async function adopt(before,data,next,folder=null){
    checkStill(before);
    const prior=localData(before);
    const replaced=!same(prior,data)&&keys.some(k=>before[k]!==null);
    if(replaced)await store('undo',prior);
    const old=await store('folder');
    await store('folder',folder);
    try{
        checkStill(before);
        const changed=keys.filter(k=>before[k]===null||!same(prior[k],data[k]));
        // Reserve space for the new mode before touching the user's lists.
        localStorage.setItem(modeKey,next);
        try{commit(before,data,changed)}
        catch(e){
            if(mode)localStorage.setItem(modeKey,mode);else localStorage.removeItem(modeKey);
            throw e;
        }
        change(next);
    }catch(e){await store('folder',old??null);throw e}
}
async function useLocal(){
    if(mode==='folder'&&!confirm('Stop automatic saves to this folder? Both copies will stay where they are.'))return;
    if(mode==='manual'&&!confirm('Keep working on this device? The file in Files will stay unchanged.'))return;
    const defaults=defaultsForStorage();
    for(const key of keys)if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(defaults[key]));
    const wasFolder=mode==='folder';
    remember('local');
    if(wasFolder)await store('folder',null);
}
async function chooseDirectory(dir){
    const before=raw();
    checkStill(before);
    await shared.access(dir,true);
    const file=await shared.read(dir);
    const data=file?file.data:localData(before);
    if(file){
        if(!checkExisting(data))return;
        if((await shared.read(dir))?.text!==file.text)throw new SyncError('The file changed. Choose the folder again to review the latest copy.');
    }else{
        if(!confirm('Create mead-helper.json in “'+dir.name+'” with the databases, recipes and notes on this device? Choose a private folder.'))return;
        checkStill(before);
        await shared.write(dir,data,null,()=>unchanged(before));
    }
    checkStill(before);
    await adopt(before,data,'folder',{dir,base:data});
    say('Using '+dir.name+' / '+shared.filename+'. Automatic saves are on.');
}
async function openFile(file){
    const before=raw();
    const {data}=await shared.parse(file);
    if(!checkExisting(data))return;
    await adopt(before,data,'manual');
    say('Opened '+file.name+'. After editing, tap Save to Files and replace mead-helper.json in the same folder.',true);
}
async function restore(){
    const before=raw();
    const data=validate(await store('undo'),'previous');
    if(!confirm('Restore your previous lists on this device? This stops folder updates. Your shared file stays unchanged.'))return;
    await adopt(before,data,'local');
    say('Previous copy restored on this device. Your shared file has not changed.',true);
}
function queue(delay=550){
    if(mode!=='folder')return;
    clearTimeout(timer);
    timer=setTimeout(()=>checkFolder(false),delay);
}
async function checkFolder(ask){
    if(!linked())return;
    if(busy||checking){again=true;return}
    checking=true;
    render();
    try{
        await lock(async()=>{
            if(!linked())return;
            if(editing()){say('Finish editing to check the shared file.');queue(2500);return}
            const item=await store('folder');
            await shared.access(item?.dir,ask);
            const file=await shared.read(item.dir);
            if(!file)throw new SyncError('mead-helper.json is missing. Your device copy is safe. Restore the file or choose the folder again.');
            if(!linked()||editing())return;
            const before=raw();
            const result=prepare(before,validate(item.base,'previous folder'),file.data);
            if(result.write){
                await shared.write(item.dir,result.data,file,()=>linked()&&unchanged(before));
            }
            if(!linked()||!unchanged(before)){queue();return}
            if(result.changes.length||!same(item.base,result.data)){
                // Never accept malformed data or apply an update over an open editor.
                if(result.changes.length){
                    await store('undo',localData(before));
                    control('undo').hidden=false;
                    checkStill(before);
                    commit(before,result.data,result.changes);
                }
                await store('folder',{dir:item.dir,base:result.data});
            }
            if(result.conflicts)warning='Two copies changed the same entry. Check for names marked “conflict”. Edits were kept over deletions.';
            if(ask&&!result.conflicts)warning='';
            say(warning||'Up to date in '+item.dir.name+' / '+shared.filename+'.',!!warning);
        });
    }catch(e){report(e)}
    finally{checking=false;render();if(again){again=false;queue()}}
}
async function run(work){
    if(busy)return;
    busy=true;
    render();
    try{await work()}
    catch(e){report(e)}
    finally{busy=false;render();if(again){again=false;queue()}}
}
function handle(action){
    if(action==='open'){
        // A modal dialog makes controls outside it inert.
        (choice.open?choice:document.body).append(picker);
        picker.value='';
        picker.click();
    }else if(action==='folder'){
        run(async()=>{
            const dir=await window.showDirectoryPicker({id:'mead-helper-data',mode:'readwrite'});
            await lock(()=>chooseDirectory(dir));
        });
    }else if(action==='save'){
        run(async()=>say(await shared.saveCopy(localData(),shared.canChoose),true));
    }else if(action==='sync')checkFolder(true);
    else if(action==='undo')run(()=>lock(restore));
    else if(action==='local')run(()=>lock(useLocal));
}
choice.addEventListener('cancel',e=>e.preventDefault());
for(const b of buttons)b.addEventListener('click',()=>handle(b.dataset.storageAction));
picker.addEventListener('change',()=>{
    const file=picker.files[0];
    if(file)run(()=>lock(()=>openFile(file)));
});
window.addEventListener('mead-database-saved',()=>{
    if(mode==='folder'){say('Saved on this device. Updating the folder…',true);queue()}
    if(mode==='manual')say('Saved here. Tap Save to Files to update the shared file.',true);
});
window.addEventListener('storage',e=>{
    if(e.key===modeKey||!e.key)change(readMode());
    if(keys.includes(e.key)&&!editing()){
        window.dispatchEvent(new CustomEvent('mead-storage-applied',{detail:[e.key]}));
    }
    queue();
});
window.addEventListener('focus',()=>queue());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue(0)});
setInterval(()=>{if(!document.hidden)queue(0)},6000);
try{change(readMode());queue(0)}
catch{change(null);say('Allow website storage to keep your data on this device.')}
