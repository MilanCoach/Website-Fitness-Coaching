#!/usr/bin/env python3
"""Expand pinned Ciqual 2025 and import USDA SR Legacy as distinct, identified foods.

No fuzzy joins: a USDA record is never grafted onto a differently identified food.
Run with the official English Ciqual XLSX and April 2018 USDA CSV ZIP.
"""
import argparse,csv,hashlib,io,json,pathlib,re,zipfile
import openpyxl
ROOT=pathlib.Path(__file__).resolve().parents[1]
CIQUAL=['energyKJ','kcal','energyJonesKJ','energyJonesKcal','water','proteinJones','protein','carbs','fat','sugars','fructose','galactose','glucose','lactose','maltose','sucrose','starch','fibre','polyols','ash','alcohol','organicAcids','saturatedFat','monounsaturatedFat','polyunsaturatedFat','fa4','fa6','fa8','fa10','fa12','fa14','fa16','fa18','oleicAcid','linoleicAcid','ala','arachidonicAcid','epa','dha','cholesterol','salt','calcium','chloride','copper','iron','iodine','magnesium','manganese','phosphorus','potassium','selenium','sodium','zinc','vitaminA','retinol','betaCarotene','vitaminD','vitaminD2','vitaminD3','alphaTocopherol','vitaminE','vitaminK','vitaminK2','vitaminC','thiamin','riboflavin','niacin','vitaminB5','vitaminB6','folateDFE','folate','intrinsicFolate','folicAcid','vitaminB12']
# USDA nutrient IDs, never column-order matching. Different analytical definitions
# (e.g. vitamin A RAE) are deliberately not relabelled as Ciqual RE.
USDA={1003:'protein',1004:'fat',1005:'carbs',1007:'ash',1008:'kcal',1009:'starch',1010:'sucrose',1011:'glucose',1012:'fructose',1013:'lactose',1014:'maltose',1018:'alcohol',1051:'water',1062:'energyKJ',1075:'galactose',1079:'fibre',1087:'calcium',1089:'iron',1090:'magnesium',1091:'phosphorus',1092:'potassium',1093:'sodium',1095:'zinc',1098:'copper',1100:'iodine',1101:'manganese',1103:'selenium',1105:'retinol',1107:'betaCarotene',1109:'alphaTocopherol',1114:'vitaminD',1111:'vitaminD2',1112:'vitaminD3',1162:'vitaminC',1165:'thiamin',1166:'riboflavin',1167:'niacin',1170:'vitaminB5',1175:'vitaminB6',1177:'folate',1178:'vitaminB12',1180:'choline',1186:'folicAcid',1187:'intrinsicFolate',1190:'folateDFE',1185:'vitaminK',1253:'cholesterol',1257:'transFat',1258:'saturatedFat',1259:'fa4',1260:'fa6',1261:'fa8',1262:'fa10',1263:'fa12',1264:'fa14',1265:'fa16',1266:'fa18',1292:'monounsaturatedFat',1293:'polyunsaturatedFat',1316:'linoleicAcid',1404:'ala',1406:'arachidonicAcid',1272:'dha',1278:'epa',1280:'dpa',2000:'sugars'}
AMINO=['tryptophan','threonine','isoleucine','leucine','lysine','methionine','cystine','phenylalanine','tyrosine','valine','arginine','histidine','alanine','asparticAcid','glutamicAcid','glycine','proline','serine','hydroxyproline']
USDA.update({1210+i:key for i,key in enumerate(AMINO)})
def datum(value):
 if value is None:return None
 s=str(value).strip().replace(',','.')
 if s.lower() in ('trace','traces'):return {'qualifier':'trace'}
 if s in ('-','','NA'):return None
 if s.startswith('<'):return {'qualifier':'lt','value':float(s[1:].strip())}
 return float(s)
def main(args):
 path=ROOT/'assets/planner/ciqual-2025.json';catalogue=json.loads(path.read_text());foods={food['id']:food for food in catalogue['foods']}
 raw=pathlib.Path(args.ciqual).read_bytes()
 if hashlib.md5(raw).hexdigest()!='a953e8c473d8cee24a32f89a48fbd54d':raise ValueError('Ciqual source checksum mismatch')
 sheet=openpyxl.load_workbook(args.ciqual,read_only=True,data_only=True).worksheets[0];rows=iter(sheet.iter_rows(values_only=True));header=next(rows)
 if len(CIQUAL)!=74 or header[6]!='alim_code' or 'B12' not in header[82]:raise ValueError('Source layout changed')
 for row in rows:
  if not row[6]:continue
  food=foods['ciqual:2025:'+str(row[6])];food['nutrients']={key:datum(row[9+i]) for i,key in enumerate(CIQUAL)}
 catalogue['componentCount']=74;catalogue['provenanceModel']='Each nutrient inherits food source/sourceVersion/identity unless overridden by nutrientSources.'
 path.write_text(json.dumps(catalogue,ensure_ascii=False,separators=(',',':'))+'\n')
 with zipfile.ZipFile(args.usda) as z:
  prefix=next(n[:-len('food.csv')] for n in z.namelist() if n.endswith('/food.csv'))
  read=lambda name:csv.DictReader(io.TextIOWrapper(z.open(prefix+name),encoding='utf-8-sig'))
  definitions={int(row['id']):row for row in read('nutrient.csv')}
  # Validate the IDs used for amino acids and energy against official names/units.
  for i,key in enumerate(AMINO):
   if definitions[1210+i]['unit_name']!='G' or definitions[1210+i]['name'].lower().replace(' ','')!=key.lower():raise ValueError('USDA amino mapping changed: '+key)
  result={row['fdc_id']:{'id':'usda:sr-2018:'+row['fdc_id'],'name':row['description'],'names':{'en':row['description']},'source':'USDA FoodData Central','sourceVersion':'SR Legacy April 2018','state':' / '.join(label for label in ['raw','cooked','roasted','drained','fried'] if re.search(r'\b'+label+r'\b',row['description'],re.I)),'nutrients':{},'conversions':{}} for row in read('food.csv')}
  for row in read('food_nutrient.csv'):
   key=USDA.get(int(row['nutrient_id']));food=result.get(row['fdc_id'])
   if key and food is not None and row['amount']!='':
    # USDA D2+D3 is in micrograms (1114); never use the IU column.
    expected='KCAL' if key=='kcal' else 'kJ' if key=='energyKJ' else None
    if expected and definitions[int(row['nutrient_id'])]['unit_name']!=expected:raise ValueError('USDA unit mismatch')
    food['nutrients'][key]=float(row['amount'])
  for row in read('food_portion.csv'):
   food=result.get(row['fdc_id']);unit={'serving':'serving','piece':'piece','stalk':'stalk'}.get(row['modifier'].strip().lower())
   if food and unit and float(row['amount'] or 0)>0 and float(row['gram_weight'] or 0)>0 and unit not in food['conversions']:food['conversions'][unit]=float(row['gram_weight'])/float(row['amount'])
 data={'release':'USDA SR Legacy April 2018','basis':'per 100 g edible portion','source':'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip','sha256':hashlib.sha256(pathlib.Path(args.usda).read_bytes()).hexdigest(),'license':'CC0 1.0','attribution':'USDA Agricultural Research Service, FoodData Central. SR Legacy April 2018.','foods':list(result.values())}
 (ROOT/'assets/planner/nutrition/usda-sr-2018.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
 print('Ciqual:',len(foods),'foods × 74 constituents; USDA:',len(result),'distinct source records. No automatic cross-database joins.')
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--ciqual',required=True);p.add_argument('--usda',required=True);main(p.parse_args())
