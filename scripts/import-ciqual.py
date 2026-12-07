#!/usr/bin/env python3
"""Rebuild the packaged Ciqual catalogue. Requires Python openpyxl; never used at runtime."""
import argparse,hashlib,json,pathlib,re,urllib.request,tempfile
import openpyxl
ROOT=pathlib.Path(__file__).resolve().parents[1]
SOURCES={
 'fr':('https://entrepot.recherche.data.gouv.fr/api/access/datafile/666260','0d9758ce23f3f13dd63a005bc1bb4f2c'),
 'en':('https://zenodo.org/records/17550133/files/Table%20Ciqual%202025_ENG_2025_11_03.xlsx?download=1','a953e8c473d8cee24a32f89a48fbd54d')}
# Explicit source column indices, validated against the pinned source files below.
COLUMNS={'kcal':10,'protein':15,'carbs':16,'fat':17,'sugars':18,'fibre':26,'saturatedFat':31,'salt':49,'calcium':50,'copper':52,'iron':53,'iodine':54,'magnesium':55,'manganese':56,'phosphorus':57,'potassium':58,'selenium':59,'sodium':60,'zinc':61,'vitaminA':62,'vitaminD':65,'vitaminE':69,'vitaminK':70,'vitaminC':72,'thiamin':73,'riboflavin':74,'niacin':75,'vitaminB6':77,'folate':79,'vitaminB12':82,'chloride':51,'retinol':63,'betaCarotene':64,'vitaminD2':66,'vitaminD3':67,'vitaminK2':71,'vitaminB5':76}
def datum(value):
 if value is None:return None
 s=str(value).strip().replace(',','.')
 if s in ('-','','traces','Traces','trace','NA'):return None
 if s.startswith('<'):
  try:return {'qualifier':'lt','value':float(s[1:].strip())}
  except ValueError:return None
 try:return float(s)
 except ValueError:raise ValueError('Unrecognised Ciqual cell '+repr(value))
def build(files):
 rows={}
 for language,p in files.items():
  raw=pathlib.Path(p).read_bytes()
  if hashlib.md5(raw).hexdigest()!=SOURCES[language][1]:raise ValueError('Ciqual checksum mismatch for '+language)
  sheet=openpyxl.load_workbook(p,read_only=True,data_only=True).worksheets[0]
  data=iter(sheet.iter_rows(values_only=True));headers=next(data)
  if headers[6]!='alim_code' or '100' not in headers[10] or 'B12' not in headers[82]:raise ValueError('Ciqual column layout changed')
  for row in data:
   if not row[6] or not row[7]:continue
   code=str(row[6]);entry=rows.setdefault(code,{'id':'ciqual:2025:'+code,'name':row[7],'names':{},'source':'Anses Ciqual','sourceVersion':'2025','nutrients':{},'conversions':{}})
   entry['names'][language]=row[7].replace('\n',' ')
   if language=='en':entry['name']=entry['names']['en']
   entry['group'+language.upper()]=' / '.join(str(row[i] or '').replace('\n',' ') for i in [3,4,5] if row[i] not in (None,'-'))
   nutrients={key:datum(row[index]) for key,index in COLUMNS.items()}
   if entry['nutrients'] and entry['nutrients']!=nutrients:raise ValueError('French/English nutrient values differ for '+code)
   entry['nutrients']=nutrients
   entry['qualifiers']={key:str(row[index]) for key,index in COLUMNS.items() if isinstance(row[index],str) and (row[index].strip().startswith('<') or row[index].strip().lower() in ('trace','traces'))}
 for entry in rows.values():
  description=entry['names'].get('en','').lower()
  entry['state']=' / '.join(label for label,pattern in [('raw',r'\braw\b'),('cooked',r'\bcooked\b|\bboiled\b|\bfried\b|\broasted\b'),('drained',r'\bdrained\b')] if re.search(pattern,description))
  entry['category']='vegetable' if str(entry.get('groupEN','')).startswith('fruits, vegetables, legumes and nuts / vegetables') else 'other'
 if len(rows)!=3484:raise ValueError('Expected 3484 foods, got '+str(len(rows)))
 catalogue={'release':'Ciqual 2025','basis':'per 100 g edible portion','energyBasis':'EU Regulation 1169/2011','proteinBasis':'N x 6.25','attribution':'Anses. 2025. Ciqual French food composition table.','sources':['https://doi.org/10.57745/RDMHWY','https://doi.org/10.5281/zenodo.17550133'],'license':'Etalab Open Licence 2.0 / CC BY 4.0','foods':list(rows.values())}
 out=ROOT/'assets/planner/ciqual-2025.json';out.write_text(json.dumps(catalogue,ensure_ascii=False,separators=(',',':'))+'\n')
 print(str(out)+': '+str(len(rows))+' foods, '+str(out.stat().st_size)+' bytes')
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--fr');parser.add_argument('--en');args=parser.parse_args()
 with tempfile.TemporaryDirectory() as tmp:
  files={}
  for language,(url,checksum) in SOURCES.items():
   p=getattr(args,language)
   if not p:p=str(pathlib.Path(tmp)/(language+'.xlsx'));urllib.request.urlretrieve(url,p)
   files[language]=p
  build(files)
