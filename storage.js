import {defaultsForStorage} from './app.js';
import {keys,modeKey,raw,same,localData,prepare,editing,commit,store,SyncError,validate} from './storage-data.js';
import * as shared from './shared-file.js';

const choice=document.getElementById('storage-choice');
const picker=document.getElementById('shared-file-input');
const buttons=[...document.querySelectorAll('[data-storage-action]')];
const control=name=>document.querySelector('#storage-settings [data-storage-action="'+name+'"]');
const shortcuts=document.getElementById('file-shortcuts');
const shortcut=name=>shortcuts.querySelector('[data-storage-action="'+name+'"]');
const label=document.getElementById('file-label');
// Keep the original IndexedDB key for existing directory links. In manual
// mode only a name and a copy of the last file we actually read are available.
const linkKey='folder';
const readMode=()=>localStorage.getItem(modeKey);
const linked=()=>mode==='folder'&&readMode()==='folder';
const lock=fn=>navigator.locks?navigator.locks.request('mead-helper-files',fn):fn();
const home='storage-home-message';
let mode,timer,busy=false,again=false,warning='',checking=false;
let currentLink=null;
const filename=()=>currentLink?.manualName||shared.filename;
function matchesLastFile(){
    if(!currentLink?.manualName)return false;
    try{return same(localData(),currentLink.base)}
    catch{return false}
}
function showLink(item){
    currentLink=item;
    render();
}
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
    const automatic=mode==='folder';
    const manual=mode==='manual';
    const fileLink=automatic&&currentLink?.dir?.kind==='file';
    const changed=manual&&!matchesLastFile();
    choice.querySelector('.storage-hint').textContent=shared.canChoose?
        'You can change this later in Settings.':
        'To start a new file, choose this device first. You can change this in Settings.';
    document.body.classList.toggle('storage-locked',!ready);
    if(!ready&&!choice.open)choice.showModal();
    if(ready&&choice.open)choice.close();
    for(const b of buttons){
        if(b.dataset.storageAction==='folder')b.hidden=!shared.canChoose;
        if(b.dataset.storageAction==='link')b.hidden=!shared.canLink;
        if(b.dataset.storageAction==='open'&&choice.contains(b))b.hidden=shared.canLink||shared.canChoose;
        if(b.dataset.storageAction==='sync')b.hidden=!automatic&&!manual;
        b.disabled=busy||(checking&&b.dataset.storageAction==='sync');
    }
    control('folder').textContent=automatic&&!fileLink?'Change folder':'Choose a folder';
    control('link').textContent=fileLink?'Change file':'Link an existing file';
    control('local').hidden=mode==='local';
    control('save').textContent=shared.canChoose?'Download a copy':'Save to Files';
    control('open').hidden=automatic;
    control('open').textContent=manual?'Open another file':shared.canLink?'Open once':'Open file';
    shortcuts.hidden=!manual&&!automatic&&(shared.canChoose||mode!=='local');
    shortcut('open').hidden=mode!=='local';
    shortcut('save').hidden=automatic||(manual&&!changed);
    shortcut('sync').classList.toggle('secondary',changed);
    label.hidden=!manual&&!automatic;
    const location=automatic&&currentLink?.dir?shared.locationName(currentLink.dir):'';
    label.textContent=automatic?location:manual?'Try Recents → '+filename():'';
    document.querySelector('[data-storage-mode]').textContent=fileLink?'Linked file':automatic?'Folder':manual?'Files · manual':'This device';
    document.getElementById('storage-description').textContent=automatic?
        'Changes save automatically while open. Use Update file to check now or allow access again.':
        manual?'Update file reads '+filename()+' from Files. Save to Files sends your changes back. Replace the same file only if it has not changed elsewhere.':
        shared.canChoose?'Choose a private folder for automatic saves. Use the same folder in Jarvis.':
        'Edits stay on this device. Open a shared file to get changes from another device, or tap Save to Files to create a copy.';
}
function change(next,item){
    clearTimeout(timer);
    mode=next;
    warning='';
    showLink(item??null);
    say(next==='local'?'Saved on this device.':'');
    if(item===undefined&&(mode==='manual'||mode==='folder')){
        store(linkKey).then(saved=>{
            if(next===mode&&!currentLink)showLink(saved??null);
        }).catch(report);
    }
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
function checkExisting(data,reason=''){
    return confirm(reason+'Would you like to use the data already stored?\n\n'+
        data.honeyDb.length+' honey entries, '+data.yeastDb.length+' yeasts, '+
        data.phAdjusterDb.length+' pH adjusters and '+data.recipeDb_v1.length+' saved recipes.\n\n'+
        'This opens the file in place of the lists on this device. If they differ, you can restore the previous copy in Settings.');
}
// Keep one local recovery point before replacing any previously saved lists.
// The chosen directory is never included in any exported or shared file.
async function adopt(before,data,next,item=null){
    checkStill(before);
    const prior=localData(before);
    const replaced=!same(prior,data)&&keys.some(k=>before[k]!==null);
    if(replaced)await store('undo',prior);
    const old=await store(linkKey);
    await store(linkKey,item);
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
        change(next,item);
    }catch(e){await store(linkKey,old??null);throw e}
}
async function useLocal(){
    if(mode==='folder'&&!confirm('Stop automatic saves to this file? Both copies will stay where they are.'))return;
    if(mode==='manual'&&!confirm('Keep working on this device? The file in Files will stay unchanged.'))return;
    const defaults=defaultsForStorage();
    for(const key of keys)if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(defaults[key]));
    const wasLinked=mode==='folder'||mode==='manual';
    remember('local');
    if(wasLinked)await store(linkKey,null);
}
async function connect(dir){
    const before=raw();
    checkStill(before);
    const direct=dir.kind==='file';
    await shared.access(dir,true,true);
    const file=await shared.read(dir);
    const data=file?file.data:localData(before);
    if(file){
        if(!checkExisting(data,'Changes will save automatically to '+shared.locationName(dir)+'.\n\n'))return;
        if((await shared.read(dir))?.text!==file.text)throw new SyncError('The file changed. Select it again to review the latest copy.');
    }else{
        if(direct)throw new SyncError('The file is missing. Link it again when it is available.');
        if(!confirm('Create mead-helper.json in “'+dir.name+'” with the databases, recipes and notes on this device? Choose a private folder.'))return;
        checkStill(before);
        await shared.write(dir,data,null,()=>unchanged(before));
    }
    checkStill(before);
    await adopt(before,data,'folder',{dir,base:data});
    say('Automatic saves are on.',true);
}
async function openFile(file,refresh){
    const before=raw();
    const {data}=await shared.parse(file);
    checkStill(before);
    const name=/\.json$/i.test(file.name)?file.name:shared.filename;
    const equal=mode==='manual'&&same(localData(before),data);
    if(refresh&&file.name!==filename()){
        throw new SyncError('Select '+filename()+' to update. To switch files, choose Open another file in Settings.');
    }
    // Matching names do not establish identity in Safari. Only skip the
    // replacement question if every value in all four lists already matches.
    const reason=mode==='manual'&&currentLink?.manualName&&!matchesLastFile()&&!equal?
        'Your device has changes that may not be in this file. Cancel to keep them.\n\n':'';
    if((!refresh||!equal)&&!checkExisting(data,reason))return;
    await adopt(before,data,'manual',{manualName:name,base:data});
    say(equal?'Up to date. The selected file matches this device.':'Opened '+name+'. Your lists are saved on this device.',true);
}
async function restore(){
    const before=raw();
    const data=validate(await store('undo'),'previous');
    if(!confirm('Restore your previous lists on this device? This stops file updates. Your shared file stays unchanged.'))return;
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
            if(editing()){say('Finish editing to check the shared file.',ask);queue(2500);return}
            const item=await store(linkKey);
            // A second tab can switch files without changing storage mode.
            currentLink=item;
            await shared.access(item?.dir,ask);
            const file=await shared.read(item.dir);
            if(!file)throw new SyncError('The linked file is missing. Your device copy is safe. Restore the file or link it again in Settings.');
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
                await store(linkKey,{dir:item.dir,base:result.data});
            }
            if(result.conflicts)warning='Two copies changed the same entry. Check for names marked “conflict”. Edits were kept over deletions.';
            if(ask&&!result.conflicts)warning='';
            say(warning||'Up to date in '+shared.locationName(item.dir)+'.',ask||!!warning);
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
    if(action==='open'||(action==='sync'&&mode==='manual')){
        // A modal dialog makes controls outside it inert.
        (choice.open?choice:document.body).append(picker);
        picker.value='';
        picker.dataset.action=action;
        picker.click();
    }else if(action==='folder'||action==='link'){
        run(async()=>{
            const handle=action==='folder'?
                await window.showDirectoryPicker({id:'mead-helper-data',mode:'readwrite'}):
                (await window.showOpenFilePicker({id:'mead-helper-data',multiple:false,
                    types:[{description:'Mead Helper file',accept:{'application/json':['.json']}}],
                    excludeAcceptAllOption:true}))[0];
            if(handle)await lock(()=>connect(handle));
        });
    }else if(action==='save'){
        // A successful share sheet cannot tell us which file was replaced.
        // Keep offering Save until the user opens a copy with matching data.
        run(async()=>say(await shared.saveCopy(localData(),shared.canChoose,filename()),true));
    }else if(action==='sync')checkFolder(true);
    else if(action==='undo')run(()=>lock(restore));
    else if(action==='local')run(()=>lock(useLocal));
}
choice.addEventListener('cancel',e=>e.preventDefault());
for(const b of buttons)b.addEventListener('click',()=>handle(b.dataset.storageAction));
picker.addEventListener('change',()=>{
    const file=picker.files[0],refresh=picker.dataset.action==='sync';
    if(file)run(()=>lock(()=>openFile(file,refresh)));
});
window.addEventListener('mead-database-saved',()=>{
    if(mode==='folder'){say('Saved on this device. Updating the file…',true);queue()}
    if(mode==='manual'){
        render();
        say(matchesLastFile()?'Your lists match the last file you opened.':'Saved on this device. Tap Save to Files to share your edits.',true);
    }
});
window.addEventListener('storage',e=>{
    if(e.key===modeKey||!e.key)change(readMode());
    if(mode==='manual'&&keys.includes(e.key))render();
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
