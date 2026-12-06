import {createHash} from 'node:crypto';
import {z} from 'zod';
import {EngineError} from './contracts';
import {safeRelative} from './paths';
import {requestIdentity} from './job-contracts';

const artifact=z.object({provider:z.literal('mega'),sha256:z.string().regex(/^[a-f0-9]{64}$/).optional(),path:z.string().max(500).refine(p=>{try{return /^rendered\/(reels|carousels|thumbnails)\//.test(safeRelative(p));}catch{return false;}},'Only final rendered artifacts are allowed')}).strict();
export const publicationSchema=z.object({
 schemaVersion:z.literal('1.0'),accountId:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),projectId:z.string().max(100).optional(),
 type:z.enum(['PHOTO','REEL','CAROUSEL']),title:z.string().max(200).optional(),caption:z.string().max(2200).transform(v=>v.normalize('NFC').replace(/\r\n?/g,'\n').trim()),
 hashtags:z.array(z.string().regex(/^[\p{L}\p{N}_]+$/u).max(100)).max(30).default([]),media:z.array(artifact).min(1).max(20),cover:artifact.optional(),
 publication:z.object({mode:z.literal('MANUAL_APPROVAL').default('MANUAL_APPROVAL'),scheduledAt:z.string().nullable().default(null),timezone:z.string().default('America/Sao_Paulo')}).strict().default({mode:'MANUAL_APPROVAL',scheduledAt:null,timezone:'America/Sao_Paulo'}),
 options:z.object({shareToFeed:z.boolean().optional(),thumbOffset:z.number().min(0).max(900000).optional(),transportRemux:z.boolean().optional()}).strict().default({})
}).strict().superRefine((p,ctx)=>{
 const issue=(message:string)=>ctx.addIssue({code:'custom',message});
 if(p.type==='CAROUSEL'&&(p.media.length<2||p.cover))issue('Carousel requires 2–20 items and no separate cover');
 if(p.type!=='CAROUSEL'&&p.media.length!==1)issue('Single publication requires exactly one media artifact');
 if(p.type==='REEL'&&!/\.mp4$/i.test(p.media[0].path))issue('Reel requires final MP4');
 if(p.type==='PHOTO'&&!/\.jpe?g$/i.test(p.media[0].path))issue('Photo requires JPEG');
 if(p.type!=='REEL'&&(p.cover||Object.keys(p.options).length))issue('Cover/shareToFeed/thumbOffset apply only to Reels');
 if(p.type==='CAROUSEL'&&p.media.some(m=>! /\.(jpe?g|mp4)$/i.test(m.path)))issue('Carousel accepts JPEG/MP4 only');
 if(p.cover&&!/\.jpe?g$/i.test(p.cover.path))issue('Cover must be JPEG');
 if(new Set(p.media.map(m=>m.path)).size!==p.media.length)issue('Duplicate media artifact');
 if(new Set(p.hashtags.map(t=>t.toLocaleLowerCase())).size!==p.hashtags.length)issue('Duplicate hashtag');
 if(captionText(p).length>2200)issue('Caption including hashtags exceeds 2200 characters');
 try{new Intl.DateTimeFormat('en',{timeZone:p.publication.timezone}).format();if(p.publication.scheduledAt)scheduleInstant(p.publication.scheduledAt,p.publication.timezone);}catch{issue('Invalid schedule or IANA timezone');}
});
export type PublicationPlan=z.infer<typeof publicationSchema>;
export function parsePublication(value:unknown):PublicationPlan{return publicationSchema.parse(value);}
export function captionText(p:{caption:string;hashtags:string[]}){return p.caption+(p.hashtags.length?'\n\n'+p.hashtags.map(t=>'#'+t).join(' '):'');}
export function publicationHash(plan:unknown){return requestIdentity(plan);}
export function secretHash(value:string){return createHash('sha256').update(value).digest('hex');}
export function approvalMatches(a:any,version:number,hash:string){return Boolean(a&&a.decision==='APPROVED'&&a.version===version&&a.plan_hash===hash);}
export function scheduleInstant(value:string,timezone:string):Date{
 new Intl.DateTimeFormat('en',{timeZone:timezone}).format();
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(value))throw new EngineError('INVALID_SCHEDULE','Explicit UTC offset required');
 const date=new Date(value);if(!Number.isFinite(date.getTime()))throw new EngineError('INVALID_SCHEDULE','Invalid date');return date;
}
export function mayPublish(settings:any,account:any,status:string,approved:boolean){return settings.mode==='SUPERVISED'&&settings.enabled===true&&account.publishing_enabled===true&&approved&&!['PUBLICATION_UNKNOWN','PUBLISHED','CANCELLED','REJECTED'].includes(status);}
export function resolveProvider(name:string){if(name!=='instagram')throw new EngineError('CAPABILITY_UNSUPPORTED','Provider unsupported');return 'instagram' as const;}
export function validId(id:string){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw new EngineError('JOB_NOT_FOUND','Publication not found');return id;}
