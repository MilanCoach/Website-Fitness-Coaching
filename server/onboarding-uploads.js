import {validatedAttachment} from './uploads/sanitize.js';
import {fail} from './onboarding-core.js';
export const attachmentDownloadAllowed=(_env,file)=>file.id?.startsWith('attachment-')?validatedAttachment(file):['document','submitted-offer','contract-final','mandate-unsigned','record'].includes(file.id);
export async function secureAttachment(env,file,object){if(!attachmentDownloadAllowed(env,file))fail('file_sanitization_required',423);return {object,changed:false};}
