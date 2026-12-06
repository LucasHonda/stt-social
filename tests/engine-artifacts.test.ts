import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {stageToolArtifacts} from '../src/tool-artifacts';
test('tool publishes only returned artifacts, never scratch text, and replaces ephemeral paths',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-artifacts-'));process.env.CACHE_ROOT=root;
 const scratch=path.join(root,'scratch'),output=path.join(root,'outputs');await fs.mkdir(scratch);await fs.mkdir(output);
 const media=path.join(scratch,'random.mp4');await fs.writeFile(media,'media');await fs.writeFile(path.join(scratch,'overlay.txt'),'private text');
 try{const names=await stageToolArtifacts({output:media},scratch,output,'rendered/thumbnails/test');assert.deepEqual(names,['result.json','artifact-01.mp4']);assert.equal(JSON.parse(await fs.readFile(path.join(output,'result.json'),'utf8')).output,'rendered/thumbnails/test/artifact-01.mp4');await assert.rejects(fs.access(path.join(output,'overlay.txt')));}finally{await fs.rm(root,{recursive:true,force:true});}
});
