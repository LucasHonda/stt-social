import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { storageBase } from './storage';
export async function encryptionKey(){
 const key=await fs.readFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE||storageBase+'/config/social-encryption-key');
 if(key.length!==32)throw new Error('Social encryption key must contain exactly 32 binary bytes');
 return key;
}
export function encryptToken(token:string,accountId:string,key:Buffer){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(accountId));
 const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
 return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.');
}
export function decryptToken(value:string,accountId:string,key:Buffer){
 const [version,iv,tag,data,...extra]=value.split('.');
 if(version!=='v1'||!iv||!tag||!data||extra.length)throw new Error('Invalid encrypted social token');
 const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));decipher.setAAD(Buffer.from(accountId));decipher.setAuthTag(Buffer.from(tag,'base64url'));
 return Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString('utf8');
}
