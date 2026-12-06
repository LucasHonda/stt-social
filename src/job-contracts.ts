import { z } from 'zod';
import { createHash } from 'node:crypto';
import { safeRelative } from './paths';
import { EngineError } from './contracts';
import { validateTimeline } from './timeline';
export const toolNames=['inspect_media','extract_frames','detect_scenes','analyze_media_quality','trim_video','merge_clips','crop_video','resize_video','rotate_video','change_speed','apply_transition','color_grade','add_text','add_music','mix_audio','normalize_audio','generate_thumbnail','inspect_image','resize_image','crop_image','normalize_orientation','adjust_image','create_carousel'] as const;
const remote=z.string().max(1024).refine(s=>{try{return !s.includes(':')&&/^(inbox|library|assets|rendered)\//.test(safeRelative(s));}catch{return false;}},'Unauthorized source path');
const base={priority:z.number().int().min(1).max(100).default(10),outputPrefix:z.string().regex(/^rendered\/(reels|carousels|thumbnails)\/[a-zA-Z0-9_-]{1,100}$/).optional()};
const jobSchema=z.discriminatedUnion('type',[
 z.object({...base,type:z.literal('reel'),timeline:z.unknown()}).strict(),
 z.object({...base,type:z.literal('carousel'),sources:z.array(remote).min(1).max(20),options:z.record(z.string(),z.unknown()).default({})}).strict(),
 z.object({...base,type:z.literal('tool'),tool:z.enum(toolNames),sources:z.array(remote).min(1).max(20),options:z.record(z.string(),z.unknown()).default({})}).strict()
]);
export type JobRequest=z.infer<typeof jobSchema>;
export function parseJobRequest(value:unknown):JobRequest{
 const parsed=jobSchema.safeParse(value);
 if(!parsed.success)throw new EngineError('INVALID_REQUEST',parsed.error.message);
 const request=parsed.data;
 if(request.type==='reel')request.timeline=validateTimeline(request.timeline);
 if(request.outputPrefix){const category=request.type==='reel'?'reels':request.type==='carousel'?'carousels':'thumbnails';if(!request.outputPrefix.startsWith('rendered/'+category+'/'))throw new EngineError('INVALID_PATH','Output category differs from job type');}
 return request;
}
export function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
 return JSON.stringify(value);
}
export function requestIdentity(value:unknown){return createHash('sha256').update(canonical(value)).digest('hex');}
