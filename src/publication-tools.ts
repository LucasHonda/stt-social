import {z} from 'zod';
import {EngineError} from './contracts';
import {publicationSchema} from './publication-contracts';
const accountId=z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),id=z.string().uuid();
const account=z.object({accountId}).strict(),identified=z.object({id}).strict();
const confirmed=z.object({id,confirm:z.literal(true),version:z.number().int().positive(),planHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const plan=z.object({plan:publicationSchema}).strict();
const schedule=confirmed.extend({scheduledAt:z.string(),timezone:z.string().optional()}).strict();
export const publicationToolSchemas={
 get_instagram_profile:account,get_account_capabilities:account,get_account_permissions:account,get_publication_limits:account,validate_account_connection:account,
 validate_publication:plan,create_draft:plan,update_draft:z.object({id,plan:publicationSchema}).strict(),delete_draft:identified,preview_publication:identified,
 publish_photo:confirmed,publish_reel:confirmed,publish_carousel:confirmed,schedule_publication:schedule,reschedule_publication:schedule,cancel_publication:identified,
 get_publication_status:identified,list_published_content:z.object({limit:z.number().int().min(1).max(100).default(20),offset:z.number().int().min(0).default(0)}).strict(),get_post_insights:identified,
 approve_publication:confirmed,reject_publication:identified,pause_publishing:z.object({accountId:accountId.optional()}).strict(),resume_publishing:z.object({confirm:z.literal(true),accountId:accountId.optional(),mode:z.enum(['TEST','SUPERVISED','AUTONOMOUS']).optional()}).strict()
} as const;
export type PublicationToolName=keyof typeof publicationToolSchemas;
export type PublicationToolInput<T extends PublicationToolName>=z.infer<(typeof publicationToolSchemas)[T]>;
export interface PublicationToolError{error:{code:string;message:string};correlationId:string;}
export interface PublicationPreview{ id:string;version:number;planHash:string;status:string;caption:string;approved:boolean;publicationSideEffects:false; }
export function parsePublicationTool(name:string,body:unknown):any{if(!Object.hasOwn(publicationToolSchemas,name))throw new EngineError('CAPABILITY_UNSUPPORTED','Unsupported publication tool');return publicationToolSchemas[name as PublicationToolName].parse(body);}
