import {readFile, writeFile} from 'node:fs/promises';
import {brotliCompressSync, constants} from 'node:zlib';
import {resolve} from 'node:path';

export async function prepareDoorwayLoaderAsset(directory) {
  const source=await readFile(resolve(directory,'doorway-ball.glb'));
  const jsonLength=source.readUInt32LE(12);
  const json=JSON.parse(source.toString('utf8',20,20+jsonLength));
  const binary=source.subarray(28+jsonLength);
  const index=json.extras.openingPoseView;
  const view=json.bufferViews[index];
  const restBytes=json.scenes[json.scene].nodes.length*10*Float32Array.BYTES_PER_ELEMENT;
  if(index!==json.bufferViews.length-1||view.byteLength!==restBytes*240
    ||view.byteOffset+view.byteLength!==json.buffers[0].byteLength) {
    throw Error('Unexpected doorway pose layout');
  }
  const rest=binary.subarray(view.byteOffset+view.byteLength-restBytes,view.byteOffset+view.byteLength);
  const body=Buffer.concat([binary.subarray(0,view.byteOffset),rest]);
  delete json.extras.openingPoseView;
  json.extras.doorwayRestPoseView=index;
  view.byteLength=restBytes;
  json.buffers[0].byteLength=body.length;

  const metadata=Buffer.from(JSON.stringify(json));
  const padded=Math.ceil(metadata.length/4)*4;
  const header=Buffer.alloc(28+padded);
  source.copy(header,0,0,20);
  header.writeUInt32LE(header.length+body.length,8);
  header.writeUInt32LE(padded,12);
  header.fill(32,20,20+padded);
  metadata.copy(header,20);
  header.writeUInt32LE(body.length,20+padded);
  header.writeUInt32LE(0x004e4942,24+padded);
  const glb=Buffer.concat([header,body]);
  const path=resolve(directory,'doorway-loader.glb');
  await writeFile(path,glb);
  await writeFile(path+'.br',brotliCompressSync(glb,{params:{[constants.BROTLI_PARAM_QUALITY]:6}}));
}
