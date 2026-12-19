export const GUIDE_TIMING={settle:2000,menuOpen:560,heading:2200,headingGap:220,swipe:2400};

// Match the cue to the sentence being read, rather than a fixed screen delay.
export function readingDuration(copy,{wordsPerMinute=220,pause=350}={}){
 const words=String(copy||'').trim().split(/\s+/).filter(Boolean).length;
 return Math.max(1000,Math.min(15000,Math.round(words/wordsPerMinute*60000+pause)));
}

// The heading's layout stays unchanged; only its text is transformed inside the
// measured free space. A neighbouring button and the divider remain untouched.
export function headingMotion({text,bounds,right=bounds.right,gap=6}){
 const lift=Math.max(0,Math.min(5,(text.top-bounds.top-gap)/2));
 const centre=(text.top+text.bottom)/2-lift;
 const availableHeight=2*Math.max(0,Math.min(centre-bounds.top-gap,bounds.bottom-gap-centre));
 const scale=Math.max(1,Math.min((right-gap-text.left)/Math.max(1,text.width),availableHeight/Math.max(1,text.height)));
 return {scale,lift};
}
