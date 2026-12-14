export const APP_UPLOAD_MAX_BYTES=10*1024*1024;
export const DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const APP_IMAGE_TYPES={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic'};
export const APP_FILE_TYPES={...APP_IMAGE_TYPES,pdf:'application/pdf',docx:DOCX_MIME,txt:'text/plain'};
export const APP_FILE_ACCEPT=Object.keys(APP_FILE_TYPES).map(extension=>'.'+extension).join(',');
export const APP_IMAGE_ACCEPT=Object.keys(APP_IMAGE_TYPES).map(extension=>'.'+extension).join(',');
export const APP_FILE_HINT='Use JPG, PNG, WebP, HEIC, DOCX, PDF or TXT files, up to 10 MB each.';
export function appFileMime(name){const extension=String(name).match(/\.([^.]+)$/)?.[1].toLowerCase();return extension&&Object.hasOwn(APP_FILE_TYPES,extension)?APP_FILE_TYPES[extension]:null;}
