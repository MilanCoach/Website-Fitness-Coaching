export function spreadsheetCell(value){const text=String(value??''),probe=text.normalize('NFKC').trimStart();return /^[=+@-]/.test(probe)&&!/^[-+]?\d+(?:[.,]\d+)?$/.test(probe)?"'"+text:text;}
export function csvText(rows){return rows.map(row=>row.map(value=>'"'+spreadsheetCell(value).replace(/"/g,'""')+'"').join(',')).join('\r\n')+'\r\n';}
export function parseCSV(text){
 const first=text.split(/\r?\n/,1)[0],counts=[',',';','\t'].map(delimiter=>({delimiter,count:first.split(delimiter).length})).sort((a,b)=>b.count-a.count),delimiter=counts[0].delimiter,rows=[];let row=[],cell='',quoted=false,closed=false;
 const finish=()=>{row.push(cell);cell='';closed=false;if(row.length>1000)throw new Error('invalid_csv');};
 for(let index=0;index<text.length;index++){const char=text[index];
  if(quoted){if(char==='"'){if(text[index+1]==='"'){cell+='"';index++;}else{quoted=false;closed=true;}}else cell+=char;}
  else if(char==='"'){if(cell||closed)throw new Error('invalid_csv');quoted=true;}
  else if(char===delimiter)finish();
  else if(char==='\r'||char==='\n'){if(char==='\r'&&text[index+1]==='\n')index++;finish();rows.push(row);row=[];if(rows.length>50000)throw new Error('invalid_csv');}
  else{if(closed&&!/\s/.test(char))throw new Error('invalid_csv');if(!closed)cell+=char;}
  if(cell.length>1000000)throw new Error('invalid_csv');
 }
 if(quoted)throw new Error('invalid_csv');if(cell||row.length||closed){finish();rows.push(row);}return rows;
}
export function validPlainText(bytes){
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new Error('invalid_text_file');}
 text=text.replace(/^\uFEFF/,'');if(!text.trim()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))throw new Error('invalid_text_file');return text.replace(/\r\n?/g,'\n');
}
