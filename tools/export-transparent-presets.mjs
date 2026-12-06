// Export the same transparent style used by the application, for import on another computer.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const context={window:{},document:{body:{dataset:{}}},structuredClone};
vm.runInNewContext(fs.readFileSync(path.join(root,'web/popup-style.js'),'utf8'),context);
const S=context.window.SpeechPopupStyle;
const output=path.resolve(process.argv[2]||path.join(root,'docs/presets'));
fs.mkdirSync(output,{recursive:true});
for(const kind of S.kinds){
 const style=S.preset(kind,'transparent');
 const file={format:'realtime-speech-popup-style',version:2,name:'完全透明（无边框）',kind,style};
 fs.writeFileSync(path.join(output,'fully-transparent-'+kind+'.json'),JSON.stringify(file,null,2)+'\n');
}
console.log('Exported three fully transparent, borderless popup presets.');
