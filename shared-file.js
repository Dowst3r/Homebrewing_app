import {validate, SyncError} from './storage-data.js';

export const filename='mead-helper.json';
export const canChoose=typeof window.showDirectoryPicker==='function'&&window.isSecureContext;
export const canLink=window.isSecureContext&&typeof window.showOpenFilePicker==='function'&&
    typeof window.FileSystemFileHandle?.prototype.createWritable==='function';
export const locationName=handle=>handle.kind==='file'?handle.name:handle.name+' / '+filename;
const tooLarge=()=>new SyncError('This file is too large. Keep your existing copy and check your backup.');
const changed=()=>new SyncError('The file changed while you were saving. Your edits are still here. Check again.');
const limit=10*1024*1024;
const envelope=data=>JSON.stringify({format:'mead-helper-shared',schemaVersion:1,data},null,2);
const permission={mode:'readwrite'};

export async function parse(file){
    if(!file.size)throw new SyncError('This file is empty. Choose a different folder or restore your original file first.');
    if(file.size>limit)throw tooLarge();
    const text=await file.text();
    let obj;
    try{obj=JSON.parse(text)}catch{}
    if(obj?.format!=='mead-helper-shared'||obj.schemaVersion!==1||Object.keys(obj).length!==3){
        throw new SyncError('This is not a Mead Helper shared file. Choose mead-helper.json. For an older backup, use Restore in Settings.');
    }
    return {data:validate(obj.data,'file'),text};
}
export async function access(dir,ask=false,connecting=false){
    if(!dir)throw new SyncError('Link your file or folder again in Settings. Your data is still on this device.');
    if(dir.queryPermission&&await dir.queryPermission(permission)!=='granted'){
        if(!ask||!dir.requestPermission||await dir.requestPermission(permission)!=='granted'){
            throw new SyncError(connecting?'Access was not granted. Select the file or folder again and allow editing.':
                'Access paused. Tap Update file to allow access again.');
        }
    }
}
export async function read(dir){
    let handle;
    try{
        handle=dir.kind==='file'?dir:await dir.getFileHandle(filename);
        return await parse(await handle.getFile());
    }
    catch(e){if(e.name==='NotFoundError')return null;throw e}
}
export async function write(dir,data,prior,stillCurrent){
    const output=new Blob([envelope(data)],{type:'application/json'});
    if(output.size>limit)throw tooLarge();
    const handle=dir.kind==='file'?dir:await dir.getFileHandle(filename,{create:prior===null});
    const writable=await handle.createWritable({mode:'exclusive'});
    try{
        await writable.write(output);
        // Writable streams replace the old file on close. Re-read it before
        // committing so an intervening save can be reconciled on the next pass.
        const previous=await (await handle.getFile()).text();
        if(!stillCurrent()||previous!==(prior?.text??''))throw changed();
        await writable.close();
    }catch(e){
        try{await writable.abort()}catch{}
        throw e;
    }
}
export async function saveCopy(data,download=false,name=filename){
    const file=new File([envelope(data)],name,{type:'application/json'});
    if(file.size>limit)throw tooLarge();
    if(!download&&navigator.share&&navigator.canShare?.({files:[file]})){
        try{
            await navigator.share({files:[file]});
            return 'Check that Files saved '+name+' in the right folder. Open the saved copy to verify it.';
        }catch(e){if(e.name==='AbortError')throw e}
    }
    const url=URL.createObjectURL(file);
    const a=document.createElement('a');
    a.download=name;
    a.href=url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return 'Check Downloads. In Files, move this copy to your shared folder as '+name+'. Replace the old file only if it is still the version you opened.';
}
