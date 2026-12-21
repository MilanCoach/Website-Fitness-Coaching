import {normalizeLanguage} from '../i18n/core.js';
// Original catalogue of common exercise names. No third-party assets or technique text.
const rows=[
 ['Bench press (barbell)','Bankdrücken (Langhantel)','Développé couché (barre)','Benč potisak (šipka)','weighted','bench press'],
 ['Bench press (dumbbell)','Bankdrücken (Kurzhanteln)','Développé couché (haltères)','Benč potisak (bučice)','weighted'],
 ['Incline bench press (barbell)','Schrägbankdrücken (Langhantel)','Développé incliné (barre)','Kosi benč potisak (šipka)','weighted'],
 ['Incline bench press (dumbbell)','Schrägbankdrücken (Kurzhanteln)','Développé incliné (haltères)','Kosi benč potisak (bučice)','weighted'],
 ['Chest press (machine)','Brustpresse (Maschine)','Presse à pectoraux (machine)','Potisak za grudi (mašina)','weighted'],
 ['Chest fly (machine)','Butterfly (Maschine)','Écarté (machine)','Letenje za grudi (mašina)','weighted','pec deck'],
 ['Cable fly','Kabel-Flys','Écarté à la poulie','Letenje na sajlama','weighted'],
 ['Push-up','Liegestütz','Pompes','Sklekovi','bodyweight'],
 ['Dip','Dips','Dips','Propadanja','bodyweight'],
 ['Assisted dip','Unterstützte Dips','Dips assistés','Propadanja uz asistenciju','assisted'],
 ['Pull-up','Klimmzug','Tractions','Zgibovi','bodyweight'],
 ['Chin-up','Klimmzug im Untergriff','Tractions en supination','Zgibovi pothvatom','bodyweight'],
 ['Assisted pull-up','Unterstützter Klimmzug','Tractions assistées','Zgibovi uz asistenciju','assisted'],
 ['Lat pulldown','Latzug','Tirage vertical','Lat povlačenje','weighted'],
 ['Seated cable row','Rudern am Kabel','Tirage horizontal','Sedeće veslanje na sajli','weighted'],
 ['Bent-over row (barbell)','Vorgebeugtes Rudern (Langhantel)','Rowing buste penché (barre)','Veslanje u pretklonu (šipka)','weighted','barbell row'],
 ['One-arm row (dumbbell)','Einarmiges Rudern (Kurzhantel)','Rowing à un bras (haltère)','Jednoručno veslanje (bučica)','weighted'],
 ['Chest-supported row','Brustgestütztes Rudern','Rowing avec appui thoracique','Veslanje uz oslonac za grudi','weighted'],
 ['Row (machine)','Rudern (Maschine)','Rowing (machine)','Veslanje (mašina)','weighted'],
 ['Face pull','Face Pull','Tirage au visage','Povlačenje ka licu','weighted'],
 ['Reverse fly','Reverse Fly','Oiseau','Obrnuto letenje','weighted'],
 ['Shoulder press (barbell)','Schulterdrücken (Langhantel)','Développé militaire (barre)','Potisak iznad glave (šipka)','weighted','overhead press'],
 ['Shoulder press (dumbbell)','Schulterdrücken (Kurzhanteln)','Développé épaules (haltères)','Potisak za ramena (bučice)','weighted'],
 ['Shoulder press (machine)','Schulterpresse (Maschine)','Développé épaules (machine)','Potisak za ramena (mašina)','weighted'],
 ['Lateral raise (dumbbell)','Seitheben (Kurzhanteln)','Élévation latérale (haltères)','Bočno podizanje (bučice)','weighted'],
 ['Lateral raise (cable)','Seitheben (Kabel)','Élévation latérale (poulie)','Bočno podizanje (sajla)','weighted'],
 ['Front raise','Frontheben','Élévation frontale','Prednje podizanje','weighted'],
 ['Shrug','Schulterheben','Haussement des épaules','Sleganje ramenima','weighted'],
 ['Biceps curl (barbell)','Bizepscurl (Langhantel)','Curl biceps (barre)','Biceps pregib (šipka)','weighted'],
 ['Biceps curl (dumbbell)','Bizepscurl (Kurzhanteln)','Curl biceps (haltères)','Biceps pregib (bučice)','weighted'],
 ['Hammer curl','Hammercurl','Curl marteau','Čekić pregib','weighted'],
 ['Preacher curl','Scottcurl','Curl au pupitre','Pregib na Skotovoj klupi','weighted'],
 ['Cable curl','Bizepscurl (Kabel)','Curl à la poulie','Biceps pregib na sajli','weighted'],
 ['Triceps pushdown','Trizepsdrücken (Kabel)','Extension triceps à la poulie','Triceps potisak na sajli','weighted'],
 ['Overhead triceps extension','Trizepsstrecken über Kopf','Extension triceps au-dessus de la tête','Triceps opružanje iznad glave','weighted'],
 ['Lying triceps extension','Trizepsstrecken liegend','Extension triceps couché','Ležeće triceps opružanje','weighted','skull crusher'],
 ['Squat (barbell)','Kniebeuge (Langhantel)','Squat (barre)','Čučanj (šipka)','weighted','back squat'],
 ['Front squat','Frontkniebeuge','Squat avant','Prednji čučanj','weighted'],
 ['Goblet squat','Goblet-Kniebeuge','Goblet squat','Goblet čučanj','weighted'],
 ['Hack squat','Hackenschmidt-Kniebeuge','Hack squat','Hak čučanj','weighted'],
 ['Leg press','Beinpresse','Presse à cuisses','Potisak nogama','weighted'],
 ['Leg extension','Beinstrecker','Extension des jambes','Opružanje nogu','weighted'],
 ['Leg curl (seated)','Beinbeuger (sitzend)','Flexion des jambes (assis)','Sedeći pregib nogu','weighted'],
 ['Leg curl (lying)','Beinbeuger (liegend)','Flexion des jambes (allongé)','Ležeći pregib nogu','weighted'],
 ['Deadlift','Kreuzheben','Soulevé de terre','Mrtvo dizanje','weighted'],
 ['Romanian deadlift','Rumänisches Kreuzheben','Soulevé de terre roumain','Rumunsko mrtvo dizanje','weighted','RDL'],
 ['Hip thrust','Hip Thrust','Hip thrust','Podizanje kukova','weighted'],
 ['Bulgarian split squat','Bulgarische Kniebeuge','Squat bulgare','Bugarski čučanj','weighted'],
 ['Lunge','Ausfallschritt','Fente','Iskorak','weighted'],
 ['Bodyweight squat','Kniebeuge ohne Gewicht','Squat au poids du corps','Čučanj bez opterećenja','bodyweight'],
 ['Calf raise (standing)','Wadenheben (stehend)','Mollets debout','Podizanje na prste (stojeći)','weighted'],
 ['Calf raise (seated)','Wadenheben (sitzend)','Mollets assis','Podizanje na prste (sedeći)','weighted'],
 ['Hip abduction','Hüftabduktion','Abduction de hanche','Abdukcija kuka','weighted'],
 ['Hip adduction','Hüftadduktion','Adduction de hanche','Adukcija kuka','weighted'],
 ['Back extension','Rückenstrecken','Extension du dos','Leđna ekstenzija','bodyweight'],
 ['Crunch','Crunch','Crunch','Trbušnjaci','reps'],
 ['Cable crunch','Kabel-Crunch','Crunch à la poulie','Trbušnjaci na sajli','weighted'],
 ['Hanging leg raise','Beinheben hängend','Relevé de jambes suspendu','Podizanje nogu u visu','reps'],
 ['Plank','Unterarmstütz','Gainage','Plank','time'],
 ['Side plank','Seitstütz','Gainage latéral','Bočni plank','time'],
 ['Wall sit','Wandsitz','Chaise au mur','Sedenje uz zid','time'],
 ['Running','Laufen','Course à pied','Trčanje','distance'],
 ['Walking','Gehen','Marche','Hodanje','distance'],
 ['Cycling','Radfahren','Vélo','Bicikl','distance'],
 ['Rowing ergometer','Ruderergometer','Rameur','Veslački ergometar','distance'],
 ['Swimming','Schwimmen','Natation','Plivanje','distance'],
 ['Jump rope','Seilspringen','Corde à sauter','Preskakanje vijače','time'],
 ['Stair climber','Treppensteiger','Escalier','Steper','time'],
 ['Elliptical','Crosstrainer','Vélo elliptique','Eliptični trenažer','time'],
 ['Burpee','Burpee','Burpee','Burpi','reps']
];
export const MUSCLE_GROUPS=['chest','back','shoulders','biceps','triceps','glutes','hamstrings','quadriceps','calves','core','adductors','abductors','fullBody'];
export const CATEGORIES=['machine','cardio','freeWeights','cable','bodyweight'];
const metadata=[
 ['freeWeights','chest','triceps'],['freeWeights','chest','triceps'],['freeWeights','chest','triceps'],['freeWeights','chest','triceps'],['machine','chest','triceps'],['machine','chest'],['cable','chest'],
 ['bodyweight','chest','triceps'],['bodyweight','chest','triceps'],['machine','chest','triceps'],['bodyweight','back','biceps'],['bodyweight','back','biceps'],['machine','back','biceps'],['cable','back','biceps'],['cable','back','biceps'],
 ['freeWeights','back','biceps'],['freeWeights','back','biceps'],['freeWeights','back','biceps'],['machine','back','biceps'],['cable','shoulders','back'],['freeWeights','shoulders'],
 ['freeWeights','shoulders','triceps'],['freeWeights','shoulders','triceps'],['machine','shoulders','triceps'],['freeWeights','shoulders'],['cable','shoulders'],['freeWeights','shoulders'],['freeWeights','back'],
 ['freeWeights','biceps'],['freeWeights','biceps'],['freeWeights','biceps'],['freeWeights','biceps'],['cable','biceps'],['cable','triceps'],['freeWeights','triceps'],['freeWeights','triceps'],
 ['freeWeights','quadriceps','glutes'],['freeWeights','quadriceps','glutes'],['freeWeights','quadriceps','glutes'],['machine','quadriceps','glutes'],['machine','quadriceps','glutes'],['machine','quadriceps'],['machine','hamstrings'],['machine','hamstrings'],
 ['freeWeights','glutes','hamstrings'],['freeWeights','glutes','hamstrings'],['freeWeights','glutes'],['freeWeights','quadriceps','glutes'],['freeWeights','quadriceps','glutes'],['bodyweight','quadriceps','glutes'],
 ['machine','calves'],['machine','calves'],['machine','abductors','glutes'],['machine','adductors'],['bodyweight','glutes','hamstrings','back'],['bodyweight','core'],['cable','core'],['bodyweight','core'],['bodyweight','core'],['bodyweight','core'],['bodyweight','quadriceps'],
 ['cardio','quadriceps','glutes'],['cardio','quadriceps','glutes'],['cardio','quadriceps'],['cardio','back','quadriceps'],['cardio','fullBody'],['cardio','calves'],['cardio','quadriceps','glutes'],['cardio','fullBody'],['bodyweight','fullBody']
];
export const CATALOGUE=rows.map(([en,de,fr,sr,type,...aliases],index)=>({id:'mg:'+en.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,''),name:en,names:{en,de,fr,sr},type,aliases,category:metadata[index][0],muscleGroups:metadata[index].slice(1)}));
export const matchExercise=name=>CATALOGUE.find(row=>[row.name,...Object.values(row.names),...row.aliases].some(value=>value.toLowerCase()===String(name).trim().toLowerCase()));
export function exerciseMetadata(exercise={}){
 const known=CATALOGUE.find(row=>row.id===(exercise.exerciseId||exercise.id))||matchExercise(exercise.name);
 return {category:exercise.category||known?.category||'',muscleGroups:Array.isArray(exercise.muscleGroups)?exercise.muscleGroups:known?.muscleGroups||[]};
}
export function searchExercises(custom=[],query='',{muscleGroup='',category='',language='en'}={}){
 language=normalizeLanguage(language);
 const words=query.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().split(/\s+/).filter(Boolean),fold=value=>String(value).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 return [...custom,...CATALOGUE].filter((row,index,all)=>{const meta=exerciseMetadata(row);return all.findIndex(other=>other.id===row.id)===index&&(!muscleGroup||meta.muscleGroups.includes(muscleGroup))&&(!category||meta.category===category)&&words.every(word=>fold([row.name,...Object.values(row.names||{}),...(row.aliases||[])].join(' ')).includes(word));}).sort((a,b)=>(a.names?.[language]||a.name).localeCompare(b.names?.[language]||b.name,language,{sensitivity:'base'}));
}
