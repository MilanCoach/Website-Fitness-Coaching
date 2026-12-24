// Device classification for the phone layout, independent of viewport width.
export function isPhone(userAgent='',{mobile=null,maxTouchPoints=0}={}){
 if(/iPad|Tablet|Kindle|Silk|PlayBook|Nexus (?:7|9|10)|SM-T\w*/i.test(userAgent)||/Macintosh/i.test(userAgent)&&maxTouchPoints>1)return false;
 if(/Android/i.test(userAgent))return /Mobile/i.test(userAgent);
 if(/iPhone|iPod|Windows Phone/i.test(userAgent))return true;
 return mobile===true&&!/Macintosh|Windows NT|CrOS|X11/i.test(userAgent);
}
